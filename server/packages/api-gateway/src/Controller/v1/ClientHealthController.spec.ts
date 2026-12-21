import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { json, type Request, type Response } from 'express'
import { Container } from 'inversify'
import { InversifyExpressServer } from 'inversify-express-utils'
import { sign } from 'jsonwebtoken'
import Redis from 'ioredis'
import { RoleName } from '@standardrednotes/domain-core'
import { TYPES } from '../../Bootstrap/Types'
import { RequiredCrossServiceTokenMiddleware } from '../RequiredCrossServiceTokenMiddleware'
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
integration('serves authenticated conflict reports and an admin-only aggregate over HTTP', async () => {
  const secret = randomUUID()
  const container = new Container()
  const redis = testRedis()
  container.bind(TYPES.ApiGateway_Redis).toConstantValue(redis)
  container.bind(TYPES.ApiGateway_RequiredCrossServiceTokenMiddleware).to(RequiredCrossServiceTokenMiddleware)
  container.bind(TYPES.ApiGateway_AUTH_JWT_SECRET).toConstantValue(secret)
  container.bind(TYPES.ApiGateway_CROSS_SERVICE_TOKEN_CACHE_TTL).toConstantValue(0)
  container.bind(TYPES.ApiGateway_CrossServiceTokenCache).toConstantValue({})
  container.bind(TYPES.ApiGateway_Timer).toConstantValue({})
  container.bind(TYPES.ApiGateway_Logger).toConstantValue({ debug: jest.fn(), error: jest.fn() })
  // Only the upstream session service is simulated. The gateway verifies the
  // signed response and projects the user, session and roles onto the request.
  container.bind(TYPES.ApiGateway_ServiceProxy).toConstantValue({
    validateSession: async ({ headers }: { headers: { authorization: string } }) => {
      const admin = headers.authorization === 'admin'
      const authToken = sign(
        {
          user: { uuid: admin ? 'admin-user' : 'regular-user' },
          session: { uuid: admin ? 'admin-session' : 'regular-session', readonly_access: false },
          roles: [{ name: admin ? RoleName.NAMES.AdminUser : RoleName.NAMES.CoreUser }],
        },
        secret,
      )
      return { status: 200, data: { authToken } }
    },
  })
  const app = await new InversifyExpressServer(container)
    .setConfig((router) => {
      router.use(json())
    })
    .build()
  const server = app.listen(0, '127.0.0.1')
  // Keep the heartbeat and the conflict batch in the same UTC day.
  const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2035, 0, 1, 12))
  try {
    await once(server, 'listening')
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/client-health`
    const post = (counts: Record<string, number>) =>
      fetch(url + '/report', {
        method: 'POST',
        headers: { Authorization: 'Bearer user', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, counts }),
      })
    const summary = (token: string) => fetch(url + '/summary', { headers: { Authorization: 'Bearer ' + token } })
    expect((await fetch(url + '/summary')).status).toBe(401)
    expect((await summary('user')).status).toBe(403)
    expect((await post({ unknown: 1 })).status).toBe(400)
    expect((await post({})).status).toBe(204)
    expect((await post({ 'conflict-copy': 2, 'conflict-items': 7, 'sync-409': 1 })).status).toBe(204)
    const result = await summary('admin')
    expect(result.status).toBe(200)
    expect(result.headers.get('cache-control')).toBe('no-store')
    const snapshot = (await result.json()) as Awaited<ReturnType<typeof healthSnapshot>>
    expect(snapshot.days[0]).toMatchObject({
      active: 1,
      affected: 1,
      releases: [{ ...body, counts: { reports: 2, 'conflict-copy': 2, 'conflict-items': 7, 'sync-409': 1 } }],
    })
    expect(JSON.stringify(snapshot)).not.toContain('regular-')
  } finally {
    clock.mockRestore()
    redis.disconnect()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

function testRedis() {
  return new Redis({
    lazyConnect: true,
    keyPrefix: randomUUID() + ':',
    host: '127.0.0.1',
    port: Number(process.env.CLIENT_HEALTH_TEST_REDIS_PORT),
  })
}

integration('deduplicates sessions across releases, limits writes and expires daily summaries', async () => {
  const redis = testRedis()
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
    for (let i = 0; i < 9; i++) {
      expect(await recordHealth(redis, 'alice', 'one', report, now)).toBe(1)
    }
    expect(await recordHealth(redis, 'alice', 'one', report, now)).toBe(0)
  } finally {
    redis.disconnect()
  }
})
