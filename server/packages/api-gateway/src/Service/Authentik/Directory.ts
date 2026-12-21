import { randomUUID } from 'node:crypto'
import { Email } from '@standardrednotes/domain-core'
import { hasOnlyKeys, isJsonObject, SecureJsonFileStore } from '../../Infra/SecureJsonFileStore'

export type DirectoryUser = {
  id: string
  userName: string
  email: string
  externalId: string
  active: boolean
  validAfter: number
}
export type DirectoryGroup = { id: string; displayName: string; members: string[]; externalId?: string }
export type Directory = { users: DirectoryUser[]; groups: DirectoryGroup[] }
export type Collection = 'Users' | 'Groups'
type Attributes = Record<string, unknown>

export class ScimError extends Error {
  constructor(
    public status: number,
    public scimType?: string,
  ) {
    super('SCIM request rejected')
  }
}

function check(condition: unknown, type = 'invalidValue'): asserts condition {
  if (!condition) {
    throw new ScimError(400, type)
  }
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value)
}

function name(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 255 && !!value && value.trim() === value && !/\p{Cc}/u.test(value)
}

function subject(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && /^[\x20-\x7e]{1,255}$/.test(value)
}

function email(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 254 &&
    !/[\s\p{Cc}]/u.test(value) &&
    value === value.toLowerCase() &&
    !Email.create(value).isFailed()
  )
}

function validDirectory(value: unknown): value is Directory {
  if (!hasOnlyKeys(value, ['users', 'groups']) || !Array.isArray(value.users) || !Array.isArray(value.groups)) {
    return false
  }
  const ids = new Set<string>()
  const keys = new Set<string>()
  function unique(key: string) {
    if (keys.has(key)) {
      return false
    }
    keys.add(key)
    return true
  }
  for (const user of value.users) {
    if (
      !hasOnlyKeys(user, ['id', 'userName', 'externalId', 'email', 'active', 'validAfter']) ||
      !identifier(user.id) ||
      !unique(user.id) ||
      !name(user.userName) ||
      !unique('u:' + user.userName.toLowerCase()) ||
      !subject(user.externalId) ||
      !unique('s:' + user.externalId) ||
      !email(user.email) ||
      !unique('e:' + user.email) ||
      typeof user.active !== 'boolean' ||
      typeof user.validAfter !== 'number' ||
      !Number.isSafeInteger(user.validAfter) ||
      user.validAfter < 0
    ) {
      return false
    }
    ids.add(user.id)
  }
  return value.groups.every(
    (group) =>
      hasOnlyKeys(group, ['id', 'displayName', 'members', 'externalId']) &&
      identifier(group.id) &&
      unique(group.id) &&
      name(group.displayName) &&
      unique('g:' + group.displayName.toLowerCase()) &&
      (group.externalId === undefined || (name(group.externalId) && unique('x:' + group.externalId))) &&
      Array.isArray(group.members) &&
      group.members.every((id) => ids.has(id)) &&
      new Set(group.members).size === group.members.length,
  )
}

function store() {
  const path = process.env.SERVER_SETTINGS_PATH
  if (!path?.trim()) {
    throw new ScimError(503)
  }
  return new SecureJsonFileStore<Directory>({
    filePath: path + '.authentik.json',
    validate: validDirectory,
    maxBytes: 16 * 1024 * 1024,
  })
}

// Provisioning can be tested before OIDC sign-in is enabled.
export async function readProvisioningDirectory(): Promise<Directory> {
  return (await store().read()) ?? { users: [], groups: [] }
}

export async function readDirectory(): Promise<Directory> {
  const enforce = process.env.AUTHENTIK_SCIM_ENFORCE ?? 'false'
  if (enforce !== 'false' && (enforce !== 'true' || process.env.AUTHENTIK_MODE?.trim().toLowerCase() !== 'required')) {
    throw new ScimError(503)
  }
  const data = await store().read()
  if (!data && enforce === 'true') {
    throw new ScimError(503)
  }
  return data ?? { users: [], groups: [] }
}

export async function revokeSubject(sub: string, issuedAtMs: number): Promise<void> {
  check(subject(sub) && Number.isSafeInteger(issuedAtMs) && issuedAtMs >= 0)
  await store().runExclusive(async (transaction) => {
    const data = await transaction.read()
    const user = data?.users.find((entry) => entry.externalId === sub)
    if (data && user && issuedAtMs > user.validAfter) {
      user.validAfter = issuedAtMs
      await transaction.write(data)
    }
  })
}

function address(attrs: Attributes): unknown {
  if (attrs.emails === undefined) {
    return attrs.email
  }
  check(
    Array.isArray(attrs.emails) &&
      attrs.emails.length > 0 &&
      attrs.emails.every(
        (item) =>
          isJsonObject(item) &&
          typeof item.value === 'string' &&
          email(item.value.toLowerCase()) &&
          (item.primary === undefined || typeof item.primary === 'boolean'),
      ),
  )
  const primary = attrs.emails.filter((item) => item.primary === true)
  check(primary.length <= 1)
  const selected = (primary[0] ?? attrs.emails[0]).value.toLowerCase()
  check(attrs.email === undefined || (typeof attrs.email === 'string' && attrs.email.toLowerCase() === selected))
  return selected
}

function setActive(user: DirectoryUser, active: boolean) {
  if (user.active !== active) {
    user.active = active
    user.validAfter = Math.max(Date.now(), user.validAfter + 1)
  }
}

function setUser(attrs: Attributes, user?: DirectoryUser): DirectoryUser {
  const userName = attrs.userName === undefined ? user?.userName : attrs.userName
  const externalId = attrs.externalId === undefined ? user?.externalId : attrs.externalId
  const active = attrs.active === undefined ? (user?.active ?? true) : attrs.active
  const raw = address(attrs)
  const normalized = raw === undefined ? user?.email : typeof raw === 'string' ? raw.toLowerCase() : undefined
  check(name(userName) && subject(externalId) && email(normalized) && typeof active === 'boolean')
  if (!user) {
    return { id: randomUUID(), userName, externalId, email: normalized, active, validAfter: 0 }
  }
  if (user.externalId !== externalId || user.email !== normalized) {
    throw new ScimError(400, 'mutability')
  }
  setActive(user, active)
  user.userName = userName
  return user
}

export const maxPatchOperations = 1000

// Keep ordered changes in memory until the entire PATCH has validated.
function editMembership(data: Directory, group: DirectoryGroup) {
  const users = new Set(data.users.map((user) => user.id))
  const members = new Set(group.members)
  return {
    apply(op: string, value: unknown) {
      check(Array.isArray(value))
      if (op === 'replace') {
        members.clear()
      }
      for (const item of value) {
        check(isJsonObject(item) && identifier(item.value) && users.has(item.value))
        if (op === 'remove') {
          members.delete(item.value)
        } else {
          members.add(item.value)
        }
      }
    },
    finish() {
      group.members = [...members]
    },
  }
}

function setGroupAttributes(attrs: Attributes, group: DirectoryGroup) {
  const displayName = attrs.displayName === undefined ? group.displayName : attrs.displayName
  check(name(displayName))
  group.displayName = displayName
  if (attrs.externalId !== undefined) {
    check(name(attrs.externalId))
    if (group.externalId !== undefined && group.externalId !== attrs.externalId) {
      throw new ScimError(400, 'mutability')
    }
    group.externalId = attrs.externalId
  }
}

function replaceGroup(
  data: Directory,
  attrs: Attributes,
  group: DirectoryGroup = { id: randomUUID(), displayName: '', members: [] },
) {
  check(name(attrs.displayName))
  setGroupAttributes(attrs, group)
  const membership = editMembership(data, group)
  membership.apply('replace', attrs.members === undefined ? [] : attrs.members)
  membership.finish()
  return group
}

function patch(data: Directory, entry: DirectoryUser | DirectoryGroup, body: Attributes) {
  const operations = body.Operations ?? body.operations
  check(Array.isArray(operations) && operations.length > 0 && operations.length <= maxPatchOperations, 'invalidSyntax')
  const membership = 'members' in entry ? editMembership(data, entry) : undefined
  for (const operation of operations) {
    check(isJsonObject(operation) && typeof operation.op === 'string', 'invalidSyntax')
    const op = operation.op.toLowerCase()
    check(['add', 'remove', 'replace'].includes(op), 'invalidSyntax')
    const { value } = operation
    const path = op === 'replace' ? (operation.path ?? undefined) : operation.path
    check(path === undefined || typeof path === 'string', 'invalidPath')
    if (membership && op === 'remove' && path) {
      const match = /^members\[\s*value\s+eq\s+"([^"]+)"\s*\]$/i.exec(path)
      if (match) {
        membership.apply(op, [{ value: match[1] }])
        continue
      }
      if (path.toLowerCase() === 'members') {
        if (value === undefined) {
          membership.apply('replace', [])
        } else {
          membership.apply(op, value)
        }
        continue
      }
    }
    check(op !== 'remove', 'mutability')
    const fields =
      'members' in entry
        ? ['displayName', 'externalId', 'members']
        : ['active', 'userName', 'externalId', 'emails', 'email']
    let attrs: Attributes
    if (path === undefined) {
      check(isJsonObject(value) && fields.some((field) => Object.hasOwn(value, field)), 'invalidPath')
      attrs = value
    } else {
      const field = fields.find((key) => key.toLowerCase() === path.toLowerCase())
      check(field && value !== undefined, 'invalidPath')
      attrs = { [field]: value }
    }
    if ('members' in entry) {
      setGroupAttributes(attrs, entry)
      if (attrs.members !== undefined) {
        membership?.apply(op, attrs.members)
      }
    } else {
      setUser(attrs, entry)
    }
  }
  membership?.finish()
}

export async function provision(collection: Collection, method: string, id: string | undefined, body: unknown) {
  check(['POST', 'PUT', 'PATCH', 'DELETE'].includes(method), 'invalidSyntax')
  return store().runExclusive(async (transaction) => {
    const data: Directory = (await transaction.read()) ?? { users: [], groups: [] }
    const entries = collection === 'Users' ? data.users : data.groups
    let entry = entries.find((item) => item.id === id)
    if (method === 'DELETE') {
      if (!entry) {
        throw new ScimError(404)
      }
      if ('active' in entry) {
        setActive(entry, false)
        for (const group of data.groups) {
          group.members = group.members.filter((member) => member !== id)
        }
      } else {
        data.groups = data.groups.filter((group) => group.id !== id)
      }
    } else {
      check(isJsonObject(body), 'invalidSyntax')
      if (method === 'POST') {
        if (collection === 'Users') {
          entry = setUser(body)
          data.users.push(entry)
        } else {
          entry = replaceGroup(data, body)
          data.groups.push(entry)
        }
      } else {
        if (!entry) {
          throw new ScimError(404)
        }
        check(body.id === undefined || body.id === id, 'mutability')
        if (method === 'PATCH') {
          patch(data, entry, body)
        } else if ('active' in entry) {
          check(name(body.userName))
          setUser(body, entry)
        } else {
          replaceGroup(data, body, entry)
        }
      }
    }
    if (!validDirectory(data)) {
      throw new ScimError(409, 'uniqueness')
    }
    await transaction.write(data)
    return entry
  })
}
