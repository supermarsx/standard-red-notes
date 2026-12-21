// Browser copy of server/packages/domain-core/src/Runtime/AccessPolicies.ts.
// The web build consumes a separate published domain-core without this contract.
export const effects = new Set(['ai', 'collaboration', 'liveSync', 'workflows', 'caldav', 'davBridge', 'ocr', 'mcp'])
export const limitKeys = ['aiRequests', 'aiFiveHourTokens', 'aiWeeklyTokens'] as const
const fields = ['id', 'name', 'enabled', 'everyone', 'users', 'groups', 'roles', 'domains', 'deny', 'limits']
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

export type AccessPolicy = {
  id: string
  name: string
  enabled: boolean
  everyone: boolean
  users: string[]
  groups: string[]
  roles: string[]
  domains: string[]
  deny: string[]
  limits: Partial<Record<(typeof limitKeys)[number], number>>
}

function record(value: unknown, allowed: readonly string[]): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const prototype = Object.getPrototypeOf(value)
  return (
    (prototype === Object.prototype || prototype === null) &&
    Reflect.ownKeys(value).every((key) => typeof key === 'string' && allowed.includes(key))
  )
}

function boundedArray(value: unknown): value is unknown[] {
  if (!Array.isArray(value) || value.length > 100) {
    return false
  }
  // Dense JSON arrays have one own property per entry plus length.
  const keys = Reflect.ownKeys(value)
  return (
    keys.length === value.length + 1 &&
    keys.every((key, index) => key === (index === value.length ? 'length' : String(index)))
  )
}

function list(value: unknown, valid: (entry: string) => boolean): value is string[] {
  if (!boundedArray(value)) {
    return false
  }
  const seen = new Set<string>()
  for (const entry of value) {
    if (typeof entry !== 'string' || seen.has(entry) || !valid(entry)) {
      return false
    }
    seen.add(entry)
  }
  return true
}

export function validDomain(domain: string): boolean {
  return domain.length <= 253 && domain.includes('.') && domain.split('.').every((part) => label.test(part))
}

function validPolicy(value: unknown): value is AccessPolicy {
  if (!record(value, fields) || !fields.every((key) => Object.hasOwn(value, key))) {
    return false
  }
  const { id, name, enabled, everyone, users, groups, roles, domains, deny, limits } = value
  if (
    typeof id !== 'string' ||
    !uuid.test(id) ||
    typeof name !== 'string' ||
    !name ||
    name.length > 80 ||
    name.trim() !== name ||
    typeof enabled !== 'boolean' ||
    typeof everyone !== 'boolean' ||
    !list(users, (user) => uuid.test(user)) ||
    !list(groups, (group) => uuid.test(group)) ||
    !list(roles, (role) => role.length > 0 && role.trim() === role) ||
    !list(domains, validDomain) ||
    !list(deny, (effect) => effects.has(effect)) ||
    !record(limits, limitKeys)
  ) {
    return false
  }
  const hasSelectors = users.length + groups.length + roles.length + domains.length > 0
  const caps = Object.getOwnPropertyNames(limits)
  return (
    everyone !== hasSelectors &&
    deny.length + caps.length > 0 &&
    caps.every((key) => {
      const cap = limits[key]
      return typeof cap === 'number' && Number.isInteger(cap) && cap > 0 && cap <= 2_147_483_647
    })
  )
}

export function validAccessPolicies(input: unknown): input is AccessPolicy[] {
  if (!boundedArray(input)) {
    return false
  }
  const ids = new Set<string>()
  for (const policy of input) {
    if (!validPolicy(policy) || ids.has(policy.id)) {
      return false
    }
    ids.add(policy.id)
  }
  return true
}

export function resolveAccessPolicies(
  policies: readonly AccessPolicy[],
  subject: { userUuid: string; email: string; groups: string[]; roles: string[] },
): { matched: string[]; deny: string[]; limits: AccessPolicy['limits'] } {
  const matched: string[] = []
  const deny = new Set<string>()
  const limits: AccessPolicy['limits'] = {}
  const user = subject.userUuid.toLowerCase()
  const groups = new Set(subject.groups.map((group) => group.toLowerCase()))
  const roles = new Set(subject.roles)
  const at = subject.email.indexOf('@')
  const domain = at > 0 ? subject.email.slice(at + 1).toLowerCase() : ''
  for (const policy of policies) {
    if (
      !policy.enabled ||
      !(
        policy.everyone ||
        policy.users.includes(user) ||
        policy.domains.includes(domain) ||
        policy.groups.some((group) => groups.has(group)) ||
        policy.roles.some((role) => roles.has(role))
      )
    ) {
      continue
    }
    matched.push(policy.id)
    for (const effect of policy.deny) {
      deny.add(effect)
    }
    for (const key of limitKeys) {
      const cap = policy.limits[key]
      if (cap !== undefined) {
        limits[key] = Math.min(limits[key] ?? cap, cap)
      }
    }
  }
  return { matched, deny: [...deny], limits }
}
