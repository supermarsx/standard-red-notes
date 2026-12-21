import 'reflect-metadata'
import type { Request, Response } from 'express'
import Redis from 'ioredis'
import { RoleName } from '@standardrednotes/domain-core'
import { AuthentikController } from './AuthentikController'
import { allowIdentity, configuration, cookieName } from '../../Service/Authentik/Identity'
import { exchangeCode } from '../../Service/Authentik/Provider'
import { ActionsController } from './ActionsController'
import { ActionsControllerV2 } from '../v2/ActionsControllerV2'
import { UsersController } from './UsersController'

jest.mock('../../Service/Authentik/Provider', () => ({
  authorizationUrl: jest.fn(async (_config, state) => 'https://id.example/authorize?state=' + state),
  exchangeCode: jest.fn(async () => ({ email: 'Alice@example.org', sub: 'id' })),
  checkDiscovery: jest.fn(),
}))

const env = process.env
beforeEach(() => {
  process.env = {
    ...env,
    AUTHENTIK_MODE: 'required',
    AUTHENTIK_ISSUER: 'https://id.example/application/o/red-notes/',
    AUTHENTIK_CLIENT_ID: 'client',
    AUTHENTIK_CLIENT_SECRET: 'never-disclose',
    AUTHENTIK_REDIRECT_URI: 'https://notes.example/v1/authentik/callback',
  }
})
afterEach(() => {
  process.env = env
  jest.clearAllMocks()
})

const request = (cookie = '', query = {}, email = 'alice@example.org') =>
  ({
    get: (key: string) => (key === 'host' ? 'notes.example' : undefined),
    cookies: { [cookieName]: cookie },
    query,
    body: { email },
  }) as unknown as Request
function response() {
  const mock = {
    cookie: jest.fn(),
    clearCookie: jest.fn(),
    redirect: jest.fn(),
    setHeader: jest.fn(),
    status: jest.fn().mockReturnThis(),
    send: jest.fn(),
    json: jest.fn(),
    end: jest.fn(),
    locals: {},
  }
  return { mock, res: mock as unknown as Response }
}
function memory() {
  const data = new Map<string, string>()
  return {
    get: async (k: string) => data.get(k),
    getdel: async (k: string) => {
      const v = data.get(k)
      data.delete(k)
      return v
    },
    set: async (k: string, v: string) => data.set(k, v),
  } as unknown as Redis
}

it('leaves normal sign-in alone unless configured and fails closed on invalid required settings', async () => {
  const { res } = response()
  process.env.AUTHENTIK_MODE = 'off'
  expect(await allowIdentity(request(), res)).toBe(true)
  process.env.AUTHENTIK_MODE = 'requred'
  expect(configuration().config).toBeUndefined()
  expect(await allowIdentity(request(), res)).toBe(false)
  process.env.AUTHENTIK_MODE = 'required'
  process.env.AUTHENTIK_REDIRECT_URI = 'http://notes.example/v1/authentik/callback'
  expect(await allowIdentity(request(), res, memory())).toBe(false)
  process.env.AUTHENTIK_MODE = 'optional'
  expect(await allowIdentity(request(), res)).toBe(true)
})

it('requires verification before either login version, recovery, or registration reaches auth', async () => {
  const callAuthServer = jest.fn()
  const proxy = { callAuthServer } as never
  const resolver = { resolveEndpointOrMethodIdentifier: jest.fn() } as never
  const store = memory()
  const v1 = new ActionsController(proxy, resolver, '', store)
  const v2 = new ActionsControllerV2(proxy, resolver, store)
  const users = new UsersController(proxy, resolver, {} as never, undefined, store)
  const { res, mock } = response()
  await v1.login(request(), res)
  await v2.login(request(), res)
  await v1.recoveryLogin(request(), res)
  await users.register(request(), res)
  expect(callAuthServer).not.toHaveBeenCalled()
  expect(mock.status.mock.calls).toEqual([[403], [403], [403], [403]])
})

it('checks the verified action before spending a grant and binds it to the current policy', async () => {
  process.env.AUTHENTIK_REGISTRATION_GROUPS = 'Writers'
  process.env.AUTHENTIK_RECOVERY_GROUPS = 'Recovery'
  const redis = memory()
  const api = new AuthentikController(redis)
  const { res, mock } = response()
  await api.start(request(), res)
  const state = new URL(mock.redirect.mock.calls[0][1]).searchParams.get('state')
  jest
    .mocked(exchangeCode)
    .mockResolvedValueOnce({ email: 'alice@example.org', sub: 'id', registration: true, recovery: false })
  await api.callback(request(mock.cookie.mock.calls[0][1], { state, code: 'once' }), res)
  const req = request(mock.cookie.mock.calls[1][1])
  await api.status(req, res)
  expect(mock.json).toHaveBeenCalledWith(expect.objectContaining({ recovery: false, email: 'alice@example.org' }))
  req.body.username = req.body.email
  expect(await allowIdentity(req, res, redis, 'recovery')).toBe(false)
  process.env.AUTHENTIK_REGISTRATION_GROUPS = 'New policy'
  expect(await allowIdentity(req, res, redis, 'registration')).toBe(false)
  process.env.AUTHENTIK_REGISTRATION_GROUPS = 'Writers'
  expect(await allowIdentity(req, res, redis, 'registration')).toBe(true)
  expect(await allowIdentity(req, res, redis, 'registration')).toBe(false)
})

it.each(['*.org', 'a..b', 'company.org,', '@company.org'])('rejects invalid domain filter %s', (domain) => {
  process.env.AUTHENTIK_ALLOWED_DOMAINS = domain
  expect(configuration().config).toBeUndefined()
})

async function flow(redis: Redis) {
  const api = new AuthentikController(redis)
  const { res, mock } = response()
  await api.start(request(), res)
  const pending = mock.cookie.mock.calls[0][1]
  await api.status(request(pending), res)
  const { attempt } = mock.json.mock.calls[0][0]
  expect(attempt).toEqual(expect.any(String))
  expect(attempt).not.toBe(pending)
  expect(mock.cookie).toHaveBeenCalledWith(
    cookieName,
    pending,
    expect.objectContaining({ httpOnly: true, secure: true, sameSite: 'lax', maxAge: 300000 }),
  )
  const state = new URL(mock.redirect.mock.calls[0][1]).searchParams.get('state')
  const query = { state, code: 'once' }
  await api.callback(request('', query), res)
  await api.callback(request(pending, { ...query, state: 'wrong' }), res)
  expect(exchangeCode).not.toHaveBeenCalled()
  await api.callback(request(pending, query), res)
  await api.callback(request(pending, query), res)
  expect(exchangeCode).toHaveBeenCalledTimes(1)
  const proof = mock.cookie.mock.calls[1][1]
  expect(proof).not.toBe(pending)
  await api.status(request(proof), res)
  expect(mock.json).toHaveBeenCalledWith({ mode: 'required', available: true, attempt, email: 'alice@example.org' })
  expect(JSON.stringify(mock.json.mock.calls)).not.toContain('never-disclose')
  expect(await allowIdentity(request(proof, {}, 'bob@example.org'), res, redis)).toBe(false)
  const attempts = await Promise.all([
    allowIdentity(request(proof), res, redis),
    allowIdentity(request(proof), res, redis),
  ])
  expect(attempts.sort()).toEqual([false, true])
  expect(await allowIdentity(request(proof), res, redis)).toBe(false)
}

it('binds state to the initiating browser and atomically spends a matching grant', async () => flow(memory()))

it('reports a denied authorization without disclosing the provider error', async () => {
  const api = new AuthentikController(memory())
  const { res, mock } = response()
  await api.start(request(), res)
  const state = new URL(mock.redirect.mock.calls[0][1]).searchParams.get('state')
  await api.callback(
    request(mock.cookie.mock.calls[0][1], { state, error: 'denied', error_description: 'private' }),
    res,
  )
  await api.status(request(mock.cookie.mock.calls[1][1]), res)
  expect(mock.json).toHaveBeenCalledWith({
    mode: 'required',
    available: true,
    attempt: expect.any(String),
    error: 'verification_failed',
  })
  expect(exchangeCode).not.toHaveBeenCalled()
})

it('keeps discovery diagnostics admin-only and never returns credentials', async () => {
  const api = new AuthentikController({ ...memory(), ping: async () => 'PONG' } as unknown as Redis)
  const { res, mock } = response()
  await api.diagnostics(request(), res)
  expect(mock.status).toHaveBeenCalledWith(403)
  res.locals.roles = [{ name: RoleName.NAMES.AdminUser }]
  await api.diagnostics(request(), res)
  expect(mock.json).toHaveBeenCalledWith({
    mode: 'required',
    storage: true,
    configured: true,
    discovery: true,
    groupFilter: false,
    domainFilter: false,
    denyFilter: false,
    registrationFilter: false,
    recoveryFilter: false,
  })
})

const integration = process.env.AUTHENTIK_TEST_REDIS_PORT ? it : it.skip
integration('consumes a grant only once across concurrent requests to Redis', async () => {
  const redis = new Redis({ host: '127.0.0.1', port: Number(process.env.AUTHENTIK_TEST_REDIS_PORT) })
  try {
    await flow(redis)
  } finally {
    redis.disconnect()
  }
})
