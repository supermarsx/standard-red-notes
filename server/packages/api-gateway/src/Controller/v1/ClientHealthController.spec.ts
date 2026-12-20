import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { Request, Response } from 'express'
import Redis from 'ioredis'
import { RoleName } from '@standardrednotes/domain-core'
import { ClientHealthController, parseHealthReport, healthSnapshot, recordHealth } from './ClientHealthController'

const body = {
  platform: 'web',
  version: '1.2.3',
  build: 'abcdef0123',
  counts: { 'error-editor-type': 2, 'sync-ok': 1 },
}
it('accepts heartbeats and bounded counters only', () => {
  expect(parseHealthReport({ ...body, counts: {} })).toBeDefined()
  for (const fields of [
    { message: 'secret' },
    { version: 'secret' },
    { platform: 'other' },
    { build: 'private' },
    { counts: { stack: 1 } },
    { counts: { database: 1001 } },
    { counts: { database: -1 } },
    { counts: { database: 0.1 } },
    { counts: { database: '1' } },
  ]) {
    expect(parseHealthReport({ ...body, ...fields })).toBeUndefined()
  }
})
it('requires a session to write and the admin role to read, excluding MCP credentials', async () => {
  const api = new ClientHealthController()
  const check = async (method: 'report' | 'summary', locals: unknown, status: number) => {
    const response = { locals, status: jest.fn().mockReturnThis(), end: jest.fn(), setHeader: jest.fn() }
    await api[method]({ body } as Request, response as unknown as Response)
    expect(response.status).toHaveBeenCalledWith(status)
  }
  const account = { user: { uuid: 'user' }, session: { uuid: 'session' } }
  const admin = { ...account, roles: [{ name: RoleName.NAMES.AdminUser }] }
  await check('report', {}, 403)
  await check('report', { ...account, readOnlyAccess: true }, 403)
  await check('report', { ...account, mcpScope: {} }, 403)
  await check('summary', account, 403)
  await check('summary', { ...admin, mcpScope: {} }, 403)
  await check('summary', admin, 503)
  await check('report', account, 503)
})

const integration = process.env.CLIENT_HEALTH_TEST_REDIS_PORT ? it : it.skip
integration('deduplicates sessions across releases, limits writes and expires daily summaries', async () => {
  const redis = new Redis({
    keyPrefix: randomUUID() + ':',
    host: '127.0.0.1',
    port: Number(process.env.CLIENT_HEALTH_TEST_REDIS_PORT),
  })
  const now = Date.UTC(2035, 0, 1)
  try {
    const report = parseHealthReport(body)!
    await recordHealth(redis, 'alice', 'one', report, now)
    await recordHealth(redis, 'alice', 'one', report, now)
    await recordHealth(redis, 'alice', 'one', parseHealthReport({ ...body, version: '1.2.4' })!, now)
    await recordHealth(redis, 'bob', 'two', parseHealthReport({ ...body, counts: { 'sync-ok': 2 } })!, now)
    const snapshot = await healthSnapshot(redis, now)
    expect(snapshot.days).toHaveLength(7)
    expect(snapshot.days[0]).toMatchObject({ active: 2, affected: 1 })
    expect(snapshot.days[0].releases.find((r) => r.version === body.version)).toMatchObject({
      active: 2,
      affected: 1,
      counts: { 'error-editor-type': 4, 'sync-ok': 4 },
    })
    expect(snapshot.days[1].active).toBe(0)
    expect(JSON.stringify(snapshot)).not.toContain('alice')
    expect(await redis.ttl('client-health:{2035-01-01}:active')).toBeGreaterThan(0)
    for (let i = 0; i < 9; i++) {expect(await recordHealth(redis, 'alice', 'one', report, now)).toBe(1)}
    expect(await recordHealth(redis, 'alice', 'one', report, now)).toBe(0)
  } finally {
    redis.disconnect()
  }
})
