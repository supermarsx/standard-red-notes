import { createHash } from 'node:crypto'
import { Request, Response } from 'express'
import { inject, optional } from 'inversify'
import { BaseHttpController, controller, httpGet, httpPost } from 'inversify-express-utils'
import type { Redis } from 'ioredis'
import { RoleName } from '@standardrednotes/domain-core'
import { TYPES } from '../../Bootstrap/Types'
import type { ResponseLocals } from '../ResponseLocals'

const metrics = new Set([
  'sync-ok',
  'sync-failed',
  'conflict-copy',
  'conflict-items',
  'startup',
  'database',
  'session-invalid',
  'rate-limit',
  'timeout',
  'network',
  'server',
  'sync-409',
  'sync-rejected',
])
for (const region of [
  'editor',
  'assistant',
  'navigation',
  'notes',
  'pdf',
  'drawing',
  'constellation',
  'dashboard',
  'home',
  'reminders',
  'calendar',
  'todos',
  'research',
  'bookmarks',
  'workflows',
  'other',
  'uncaught',
  'promise',
]) {
  for (const kind of ['type', 'range', 'reference', 'syntax', 'chunk', 'other'])
    {metrics.add('error-' + region + '-' + kind)}
}
const dayMs = 86400000
const expiry = 7 * 86400
function date(time: number) {
  return new Date(time).toISOString().slice(0, 10)
}
function prefix(day: string) {
  return 'client-health:{' + day + '}:'
}

export function parseHealthReport(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {return}
  const { platform, version, build, counts } = raw as Record<string, unknown>
  if (
    Object.keys(raw).some((k) => !['platform', 'version', 'build', 'counts'].includes(k)) ||
    typeof platform !== 'string' ||
    !['web', 'desktop', 'mobile'].includes(platform) ||
    typeof version !== 'string' ||
    !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version) ||
    typeof build !== 'string' ||
    !/^([a-f0-9]{10}|unknown)$/.test(build) ||
    !counts ||
    typeof counts !== 'object' ||
    Array.isArray(counts)
  )
    {return}
  const entries = Object.entries(counts)
  if (entries.some(([key, count]) => !metrics.has(key) || !Number.isInteger(count) || count <= 0 || count > 1000))
    {return}
  return { release: [platform, version, build].join('/'), entries }
}

// One UTC day per Redis hash slot. Bounded by authenticated account, release
// cardinality and a closed metric vocabulary. HLLs never store session IDs.
const recordScript = `
local rate=redis.call('INCR',KEYS[1])
if rate==1 then redis.call('EXPIRE',KEYS[1],60) end
if rate>12 then return 0 end
if redis.call('SISMEMBER',KEYS[2],ARGV[1])==0 and redis.call('SCARD',KEYS[2])>=64 then return 0 end
redis.call('SADD',KEYS[2],ARGV[1])
for i=4,#ARGV,2 do redis.call('HINCRBY',KEYS[3],ARGV[i],ARGV[i+1]) end
redis.call('HINCRBY',KEYS[3],'reports',1)
redis.call('PFADD',KEYS[4],ARGV[2])
redis.call('PFADD',KEYS[6],ARGV[2])
if ARGV[3]=='1' then
 redis.call('PFADD',KEYS[5],ARGV[2])
 redis.call('PFADD',KEYS[7],ARGV[2])
end
for i=2,7 do redis.call('EXPIRE',KEYS[i],${expiry}) end
return 1`

export async function recordHealth(
  redis: Redis,
  user: string,
  session: string,
  report: NonNullable<ReturnType<typeof parseHealthReport>>,
  now = Date.now(),
) {
  const { release, entries } = report
  const key = prefix(date(now))
  const hash = (value: string) =>
    createHash('sha256')
      .update(key + value)
      .digest('hex')
  const keys = [
    'rate:' + hash(user),
    'releases',
    'counts:' + release,
    'active:' + release,
    'affected:' + release,
    'active',
    'affected',
  ].map((s) => key + s)
  return redis.eval(
    recordScript,
    keys.length,
    ...keys,
    release,
    hash(session),
    entries.some(([k]) => k !== 'sync-ok') ? '1' : '0',
    ...entries.flat(),
  )
}

export async function healthSnapshot(redis: Redis, now = Date.now()) {
  const days = await Promise.all(
    Array.from({ length: 7 }, async (_, i) => {
      const day = date(now - i * dayMs)
      const key = prefix(day)
      const releases = await redis.smembers(key + 'releases')
      const pipeline = redis
        .pipeline()
        .pfcount(key + 'active')
        .pfcount(key + 'affected')
      for (const release of releases)
        {pipeline
          .hgetall(key + 'counts:' + release)
          .pfcount(key + 'active:' + release)
          .pfcount(key + 'affected:' + release)}
      const results = await pipeline.exec()
      if (!results || results.some(([error]) => !!error)) {throw new Error('Client health unavailable')}
      return {
        day,
        active: Number(results[0][1]),
        affected: Number(results[1][1]),
        releases: releases.map((release, j) => {
          const offset = 2 + j * 3
          const [platform, version, build] = release.split('/')
          const counts = Object.fromEntries(
            Object.entries(results[offset][1] as Record<string, string>).map(([k, v]) => [k, Number(v)]),
          )
          return {
            platform,
            version,
            build,
            counts,
            active: Number(results[offset + 1][1]),
            affected: Number(results[offset + 2][1]),
          }
        }),
      }
    }),
  )
  return { days, capturedAt: new Date(now).toISOString() }
}

@controller('/v1/client-health')
export class ClientHealthController extends BaseHttpController {
  constructor(@inject(TYPES.ApiGateway_Redis) @optional() private redis?: Redis) {
    super()
  }

  @httpPost('/report', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async report(request: Request, response: Response) {
    const { user, session, mcpScope, readOnlyAccess } = response.locals as ResponseLocals
    response.setHeader('Cache-Control', 'no-store')
    if (!user?.uuid || !session?.uuid || mcpScope || readOnlyAccess) {
      response.status(403).end()
      return
    }
    const parsed = parseHealthReport(request.body)
    if (!parsed) {
      response.status(400).end()
      return
    }
    if (!this.redis) {
      response.status(503).end()
      return
    }
    try {
      const recorded = await recordHealth(this.redis, user.uuid, session.uuid, parsed)
      response.status(recorded === 1 ? 204 : 429).end()
    } catch {
      response.status(503).end()
    }
  }

  @httpGet('/summary', TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware)
  async summary(_request: Request, response: Response) {
    const { roles, mcpScope } = response.locals as ResponseLocals
    response.setHeader('Cache-Control', 'no-store')
    if (mcpScope || !roles?.some((role) => role.name === RoleName.NAMES.AdminUser)) {
      response.status(403).end()
      return
    }
    if (!this.redis) {
      response.status(503).end()
      return
    }
    try {
      response.json(await healthSnapshot(this.redis))
    } catch {
      response.status(503).end()
    }
  }
}
