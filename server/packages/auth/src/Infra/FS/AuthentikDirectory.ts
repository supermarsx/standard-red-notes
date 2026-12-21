import { Email } from '@standardrednotes/domain-core'
import { createHash } from 'node:crypto'
import { promises as fs, type BigIntStats } from 'node:fs'
import type { Env } from '../../Bootstrap/Env'

type Member = {
  id: string
  binding: string
  active: boolean
  validAfter: number
  groups: string[]
}

type Directory = { byEmail: Map<string, Member>; byId: Map<string, Member>; subjects: Set<string> }
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const digest = (value: string) => createHash('sha256').update(value).digest('hex')

function valid(condition: unknown): asserts condition {
  if (!condition) {
    throw new Error('Invalid Authentik directory')
  }
}

function name(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 255 &&
    value === value.trim() &&
    !/\p{Cc}/u.test(value)
  )
}

function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key))
  )
}

// Mirror the gateway's directory schema. Only opaque identity digests, cutoff,
// status and selector IDs survive parsing. No names or remote role information.
function indexDirectory(data: unknown, previous?: Directory): Directory {
  valid(fields(data, ['users', 'groups']) && Array.isArray(data.users) && Array.isArray(data.groups))
  const byEmail = new Map<string, Member>()
  const byId = new Map<string, Member>()
  const subjects = new Set<string>()
  const seen = new Set<string>()
  function unique(key: string) {
    valid(!seen.has(key))
    seen.add(key)
  }
  for (const row of data.users) {
    valid(fields(row, ['id', 'userName', 'email', 'externalId', 'active', 'validAfter']))
    const { id, userName, email, externalId, active, validAfter } = row
    valid(name(id) && uuid.test(id) && name(userName))
    unique(id)
    unique('u:' + userName.toLowerCase())
    valid(
      name(email) &&
        email.length <= 254 &&
        !/\s/.test(email) &&
        email === email.toLowerCase() &&
        !Email.create(email).isFailed(),
    )
    valid(typeof externalId === 'string' && !!externalId.trim() && /^[\x20-\x7e]{1,255}$/.test(externalId))
    valid(
      typeof active === 'boolean' &&
        typeof validAfter === 'number' &&
        Number.isSafeInteger(validAfter) &&
        validAfter >= 0,
    )
    const address = digest(email)
    const subject = digest(externalId)
    valid(!byEmail.has(address) && !subjects.has(subject))
    const binding = digest(address + subject)
    // The writer owns durable continuity. Reject identity swaps and rollback
    // between snapshots observed by this process as well.
    const prior = previous?.byId.get(id)
    if (prior) {
      valid(binding === prior.binding && validAfter >= prior.validAfter)
      valid(prior.active === active || validAfter > prior.validAfter)
    } else {
      valid(!previous?.byEmail.has(address) && !previous?.subjects.has(subject))
    }
    const member: Member = { id, binding, active, validAfter, groups: [] }
    byEmail.set(address, member)
    byId.set(id, member)
    subjects.add(subject)
  }
  for (const row of data.groups) {
    valid(fields(row, ['id', 'displayName', 'members', 'externalId']))
    const { id, displayName, members, externalId } = row
    valid(name(id) && uuid.test(id) && name(displayName) && Array.isArray(members))
    unique(id)
    unique('g:' + displayName.toLowerCase())
    if (externalId !== undefined) {
      valid(name(externalId))
      unique('x:' + externalId)
    }
    valid(new Set(members).size === members.length)
    for (const userId of members) {
      const member = byId.get(userId)
      valid(member)
      member.groups.push(id)
    }
  }
  return { byEmail, byId, subjects }
}

function stamp(stat: BigIntStats) {
  valid(stat.isFile() && stat.size <= 16n * 1024n * 1024n)
  return [stat.dev, stat.ino, stat.ctimeNs, stat.mtimeNs, stat.size].join(':')
}

export class AuthentikDirectory {
  static fromEnv(env: Env) {
    return new AuthentikDirectory(
      env.getDirectorySetting('AUTHENTIK_SCIM_ENFORCE'),
      env.getDirectorySetting('SERVER_SETTINGS_PATH'),
    )
  }

  private cache?: { stamp: string; directory: Directory }
  private loading?: Promise<void>
  private readonly path?: string
  readonly enforced: boolean

  constructor(mode = process.env.AUTHENTIK_SCIM_ENFORCE, settingsPath = process.env.SERVER_SETTINGS_PATH) {
    this.enforced = mode !== undefined && mode !== 'false'
    if (mode === 'true' && settingsPath?.trim()) {
      this.path = settingsPath + '.authentik.json'
    }
  }

  private async load(path: string, expected: string) {
    const file = await fs.open(path, 'r')
    try {
      valid(stamp(await file.stat({ bigint: true })) === expected)
      const bytes = await file.readFile()
      const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      const directory = indexDirectory(parsed, this.cache?.directory)
      valid(
        stamp(await file.stat({ bigint: true })) === expected &&
          stamp(await fs.lstat(path, { bigint: true })) === expected,
      )
      this.cache = { stamp: expected, directory }
    } finally {
      await file.close()
    }
  }

  // Check metadata on every request. Never fall back to stale records on failure.
  // undefined = enforcement off. null = unavailable, invalid or unprovisioned.
  async member(email: string): Promise<Member | undefined | null> {
    if (!this.enforced) {
      return undefined
    }
    try {
      const path = this.path
      valid(path)
      const current = stamp(await fs.lstat(path, { bigint: true }))
      if (this.cache?.stamp !== current) {
        this.loading ??= this.load(path, current).finally(() => {
          this.loading = undefined
        })
        await this.loading
      }
      valid(this.cache?.stamp === current)
      return this.cache.directory.byEmail.get(digest(email.trim().toLowerCase())) ?? null
    } catch {
      return null
    }
  }
}

// Ephemeral sessions are JSON-backed and carry ISO timestamps instead of Dates.
export function scimAllows(member: Member | undefined | null, createdAt: unknown): boolean {
  if (member === undefined) {
    return true
  }
  if (!member?.active) {
    return false
  }
  if (createdAt instanceof Date) {
    return createdAt.getTime() > member.validAfter
  }
  if (typeof createdAt !== 'string') {
    return false
  }
  const parsed = new Date(createdAt)
  return parsed.getTime() > member.validAfter && parsed.toISOString() === createdAt
}
