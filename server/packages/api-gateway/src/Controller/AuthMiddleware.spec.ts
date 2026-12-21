import 'reflect-metadata'

import { NextFunction, Request, Response } from 'express'
import { SettingName } from '@standardrednotes/domain-core'
import { CrossServiceTokenData } from '@standardrednotes/security'

import { CrossServiceTokenCacheInterface } from '../Service/Cache/CrossServiceTokenCacheInterface'
import { ServiceProxyInterface } from '../Service/Proxy/ServiceProxyInterface'
import { RequiredCrossServiceTokenMiddleware } from './RequiredCrossServiceTokenMiddleware'
import { CaldavTokensController } from './v1/CaldavTokensController'
import { CaldavService } from '../Service/Caldav/CaldavService'

import { verify } from 'jsonwebtoken'

jest.mock('jsonwebtoken')

describe('AuthMiddleware settings projection', () => {
  const mockedVerify = verify as unknown as jest.Mock

  let serviceProxy: ServiceProxyInterface
  let crossServiceTokenCache: CrossServiceTokenCacheInterface
  let timer: { getTimestampInSeconds: jest.Mock; convertStringDateToSeconds: jest.Mock }
  let logger: { debug: jest.Mock; error: jest.Mock }

  const baseToken = (): CrossServiceTokenData => ({
    user: { uuid: '1-2-3', email: 'test@test.te' },
    roles: [{ uuid: 'r-1', name: 'CORE_USER' } as unknown as CrossServiceTokenData['roles'][number]],
  })

  const createMiddleware = () =>
    // crossServiceTokenCacheTTL = 0 disables the cache path so the handler decodes the token directly.
    new RequiredCrossServiceTokenMiddleware(
      serviceProxy,
      'jwt-secret',
      0,
      crossServiceTokenCache,
      timer as never,
      logger as never,
    )

  const runWith = async (decoded: CrossServiceTokenData): Promise<Record<string, unknown>> => {
    mockedVerify.mockReturnValue(decoded)

    const request = {
      headers: { authorization: 'Bearer token' },
      socket: { remoteAddress: '1.1.1.1' },
    } as unknown as Request

    const locals: Record<string, unknown> = {}
    const response = { locals } as unknown as Response
    const next = jest.fn() as unknown as NextFunction

    await createMiddleware().handler(request, response, next)

    expect(next).toHaveBeenCalled()
    return (locals.settings ?? {}) as Record<string, unknown>
  }

  beforeEach(() => {
    serviceProxy = {
      validateSession: jest.fn().mockResolvedValue({ status: 200, data: { authToken: 'encoded' }, headers: {} }),
    } as unknown as ServiceProxyInterface

    crossServiceTokenCache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn(),
    } as unknown as CrossServiceTokenCacheInterface

    timer = {
      getTimestampInSeconds: jest.fn().mockReturnValue(0),
      convertStringDateToSeconds: jest.fn().mockReturnValue(0),
    }

    logger = { debug: jest.fn(), error: jest.fn() }
  })

  it.each(['submit', 'status', 'take', 'finish'])(
    'limits signed relay access to submit/status (%s)',
    async (action) => {
      const mcp_scope = { access: 'read', folderScoped: true, relayTokenUuid: '11111111-1111-4111-8111-111111111111' }
      mockedVerify.mockReturnValue({ ...baseToken(), session: { readonly_access: true }, mcp_scope })
      const request = {
        method: 'POST',
        originalUrl: '/v1/mcp-tokens/relay',
        headers: { authorization: 'Bearer token' },
        socket: {},
        body: { action },
      } as unknown as Request
      const response = { locals: {}, status: jest.fn().mockReturnThis(), send: jest.fn() }
      const next = jest.fn()
      await createMiddleware().handler(request, response as unknown as Response, next)
      expect(next).toHaveBeenCalledTimes(['submit', 'status'].includes(action) ? 1 : 0)
      expect(serviceProxy.validateSession).toHaveBeenCalledWith(
        expect.objectContaining({
          requestMetadata: expect.objectContaining({ url: '/v1/mcp-tokens/relay' }),
        }),
      )
    },
  )

  it.each([
    ['POST', '/v1/items', true],
    ['POST', '/v1/mcp-tokens/relay', false],
    ['GET', '/v1/items/note-id', false],
    ['POST', '/v1/items/check-integrity', false],
    ['GET', '/v1/items/sync-command/previous', false],
    ['POST', '/v1/mcp-tokens', false],
    ['GET', '/v1/mcp-tokens/keys/other-token', false],
    ['POST', '/v1/sockets/tokens', false],
    ['POST', '/v1/files', false],
  ] as const)('limits MCP vault credentials to ordinary sync (%s %s)', async (method, originalUrl, allowed) => {
    const mcp_scope = {
      access: 'write',
      vaultUuid: '11111111-1111-4111-8111-111111111111',
      vaultSystemIdentifier: '22222222-2222-4222-8222-222222222222',
    }
    mockedVerify.mockReturnValue({ ...baseToken(), mcp_scope })
    const request = {
      method,
      originalUrl,
      headers: { authorization: 'Bearer token' },
      socket: {},
    } as unknown as Request
    const response = { locals: {}, status: jest.fn().mockReturnThis(), send: jest.fn() }
    const next = jest.fn()
    await createMiddleware().handler(request, response as unknown as Response, next)
    if (allowed) {
      expect(next).toHaveBeenCalledTimes(1)
      expect(response.locals).toMatchObject({ mcpScope: mcp_scope })
    } else {
      expect(next).not.toHaveBeenCalled()
      expect(response.status).toHaveBeenCalledWith(403)
    }
  })

  it('keeps policy caps distinct from per-account overrides until server defaults are resolved', async () => {
    const caps = { aiRequests: 12, aiFiveHourTokens: 300, aiWeeklyTokens: 1500 }
    const settings = await runWith({ ...baseToken(), ai_policy_limits: caps, ai_request_limit: 4 })
    expect(settings.aiPolicyLimits).toEqual(caps)
    expect(settings[SettingName.NAMES.AiRequestLimit]).toBe(4)
    expect(settings[SettingName.NAMES.AiWeeklyTokenLimit]).toBeUndefined()
  })

  it('projects ocr_server_allowed onto locals.settings when the token carries it', async () => {
    const settings = await runWith({ ...baseToken(), ocr_server_allowed: true })
    expect(settings[SettingName.NAMES.OcrServerAllowed]).toBe('true')
  })

  it('does NOT project ocr_server_allowed when the token omits it (fail-closed)', async () => {
    const settings = await runWith(baseToken())
    expect(settings[SettingName.NAMES.OcrServerAllowed]).toBeUndefined()
  })

  it('does NOT project ocr_server_allowed when the token carries a non-true value', async () => {
    const settings = await runWith({ ...baseToken(), ocr_server_allowed: false })
    expect(settings[SettingName.NAMES.OcrServerAllowed]).toBeUndefined()
  })

  it('projects ocr_server_allowed alongside the existing ai/workflows flags (same shape)', async () => {
    const settings = await runWith({
      ...baseToken(),
      ai_enabled: true,
      workflows_enabled: true,
      ocr_server_allowed: true,
    })
    expect(settings[SettingName.NAMES.AiEnabled]).toBe('true')
    expect(settings[SettingName.NAMES.WorkflowsEnabled]).toBe('true')
    expect(settings[SettingName.NAMES.OcrServerAllowed]).toBe('true')
  })

  it('projects only a literal caldav_enabled opt-in and otherwise fails closed', async () => {
    const enabled = await runWith({ ...baseToken(), caldav_enabled: true })
    const absent = await runWith(baseToken())
    const falseValue = await runWith({ ...baseToken(), caldav_enabled: false })

    expect(enabled[SettingName.NAMES.CaldavEnabled]).toBe('true')
    expect(absent[SettingName.NAMES.CaldavEnabled]).toBeUndefined()
    expect(falseValue[SettingName.NAMES.CaldavEnabled]).toBeUndefined()
  })

  it('distinguishes explicit DAV policy denial from absent and non-boolean claims', async () => {
    const allowed = await runWith({ ...baseToken(), dav_bridge_allowed: true })
    const absent = await runWith(baseToken())
    const falseValue = await runWith({ ...baseToken(), dav_bridge_allowed: false })
    const falseString = await runWith({ ...baseToken(), dav_bridge_allowed: 'false' as unknown as boolean })
    const truthyString = await runWith({
      ...baseToken(),
      dav_bridge_allowed: 'true' as unknown as boolean,
    })
    const otherOptIns = await runWith({ ...baseToken(), caldav_enabled: true, workflows_enabled: true })

    expect(allowed[SettingName.NAMES.DavBridgeAllowed]).toBe('true')
    expect(absent[SettingName.NAMES.DavBridgeAllowed]).toBeUndefined()
    expect(falseValue[SettingName.NAMES.DavBridgeAllowed]).toBe('false')
    expect(falseString[SettingName.NAMES.DavBridgeAllowed]).toBeUndefined()
    expect(truthyString[SettingName.NAMES.DavBridgeAllowed]).toBeUndefined()
    expect(otherOptIns[SettingName.NAMES.DavBridgeAllowed]).toBeUndefined()
  })

  const runReturningLocals = async (decoded: CrossServiceTokenData): Promise<Record<string, unknown>> => {
    mockedVerify.mockReturnValue(decoded)
    const request = {
      headers: { authorization: 'Bearer token' },
      socket: { remoteAddress: '1.1.1.1' },
    } as unknown as Request
    const locals: Record<string, unknown> = {}
    const response = { locals } as unknown as Response
    const next = jest.fn() as unknown as NextFunction
    await createMiddleware().handler(request, response, next)
    return locals
  }

  it('carries the decoded CalDAV opt-in through middleware into the real config controller', async () => {
    const controller = new CaldavTokensController(
      { isEnabled: () => true } as unknown as CaldavService,
      '/calendar-api',
    )
    const configFor = async (decoded: CrossServiceTokenData): Promise<Record<string, unknown>> => {
      const locals = await runReturningLocals(decoded)
      const json = jest.fn()
      await controller.config({} as Request, { locals, json } as unknown as Response)
      return json.mock.calls[0][0] as Record<string, unknown>
    }

    await expect(configFor({ ...baseToken(), caldav_enabled: true })).resolves.toEqual(
      expect.objectContaining({ allowed: true, available: true, basePath: '/calendar-api' }),
    )
    await expect(configFor(baseToken())).resolves.toEqual(expect.objectContaining({ allowed: false, available: false }))
  })

  it('projects shadowBanned=true onto locals when the token carries shadow_banned', async () => {
    const locals = await runReturningLocals({ ...baseToken(), shadow_banned: true })
    expect(locals.shadowBanned).toBe(true)
  })

  it('projects shadowBanned=false when the token omits shadow_banned', async () => {
    const locals = await runReturningLocals(baseToken())
    expect(locals.shadowBanned).toBe(false)
  })

  it('enforces an MCP read scope as read-only even when the session is writable', async () => {
    const locals = await runReturningLocals({
      ...baseToken(),
      session: {
        uuid: 'session-1',
        api_version: '20200115',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
        device_info: 'test',
        readonly_access: false,
        access_expiration: '2026-01-02T00:00:00.000Z',
        refresh_expiration: '2026-01-03T00:00:00.000Z',
      },
      mcp_scope: { access: 'read', tagUuids: ['tag-1'] },
    })

    expect(locals.readOnlyAccess).toBe(true)
    expect(locals.mcpScope).toEqual({ access: 'read', tagUuids: ['tag-1'] })
  })

  it('keeps a writable MCP scope writable when the session is writable', async () => {
    const locals = await runReturningLocals({
      ...baseToken(),
      mcp_scope: { access: 'write' },
    })

    expect(locals.readOnlyAccess).toBe(false)
  })

  it('projects downstream sync gates and content-limit state', async () => {
    const locals = await runReturningLocals({
      ...baseToken(),
      collaboration_enabled: false,
      live_sync_enabled: false,
      hasContentLimit: true,
    })

    expect(locals.collaborationEnabled).toBe(false)
    expect(locals.liveSyncEnabled).toBe(false)
    expect(locals.hasContentLimit).toBe(true)
  })

  it('uses compatibility-safe defaults when optional downstream gates are absent', async () => {
    const locals = await runReturningLocals(baseToken())

    expect(locals.collaborationEnabled).toBe(true)
    expect(locals.liveSyncEnabled).toBe(true)
    expect(locals.hasContentLimit).toBe(false)
    expect(locals.readOnlyAccess).toBe(false)
  })
})

describe('AuthMiddleware client IP for session validation', () => {
  const mockedVerify = verify as unknown as jest.Mock

  let serviceProxy: ServiceProxyInterface
  let crossServiceTokenCache: CrossServiceTokenCacheInterface
  let timer: { getTimestampInSeconds: jest.Mock; convertStringDateToSeconds: jest.Mock }
  let logger: { debug: jest.Mock; error: jest.Mock }

  const createMiddleware = (clientIpHeader = '') =>
    // crossServiceTokenCacheTTL = 0 forces the validateSession path (no cache hit).
    new RequiredCrossServiceTokenMiddleware(
      serviceProxy,
      'jwt-secret',
      0,
      crossServiceTokenCache,
      timer as never,
      logger as never,
      clientIpHeader,
    )

  beforeEach(() => {
    mockedVerify.mockReturnValue({
      user: { uuid: '1-2-3', email: 'test@test.te' },
      roles: [{ uuid: 'r-1', name: 'CORE_USER' }],
    })

    serviceProxy = {
      validateSession: jest.fn().mockResolvedValue({ status: 200, data: { authToken: 'encoded' }, headers: {} }),
    } as unknown as ServiceProxyInterface

    crossServiceTokenCache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn(),
    } as unknown as CrossServiceTokenCacheInterface

    timer = {
      getTimestampInSeconds: jest.fn().mockReturnValue(0),
      convertStringDateToSeconds: jest.fn().mockReturnValue(0),
    }

    logger = { debug: jest.fn(), error: jest.fn() }
  })

  const runWithRequest = async (request: Partial<Request>, clientIpHeader = ''): Promise<string | undefined> => {
    const response = { locals: {} } as unknown as Response
    const next = jest.fn() as unknown as NextFunction

    await createMiddleware(clientIpHeader).handler(request as Request, response, next)

    const call = (serviceProxy.validateSession as jest.Mock).mock.calls[0]?.[0]
    return call?.requestMetadata?.ip as string | undefined
  }

  it('removes query credentials from session-validation request metadata', async () => {
    const response = { locals: {} } as unknown as Response
    const next = jest.fn() as unknown as NextFunction
    const request = {
      headers: { authorization: 'Bearer token' },
      socket: { remoteAddress: '1.1.1.1' },
      url: '/v1/subscriptions?subscription_token=bearer-secret&mode=full#private',
    } as unknown as Request

    await createMiddleware().handler(request, response, next)

    const call = (serviceProxy.validateSession as jest.Mock).mock.calls[0]?.[0]
    expect(call.requestMetadata.url).toBe('/v1/subscriptions [query-parameter-count=2]')
    expect(JSON.stringify(call.requestMetadata)).not.toContain('subscription_token')
    expect(JSON.stringify(call.requestMetadata)).not.toContain('bearer-secret')
    expect(JSON.stringify(call.requestMetadata)).not.toContain('private')
  })

  it('uses request.ip (TRUST_PROXY-resolved) and ignores a spoofed X-Forwarded-For', async () => {
    const ip = await runWithRequest({
      headers: { authorization: 'Bearer token', 'x-forwarded-for': '9.9.9.9, 8.8.8.8' } as never,
      socket: { remoteAddress: '1.1.1.1' } as never,
      ip: '2.2.2.2',
    })

    expect(ip).toBe('2.2.2.2')
  })

  it('falls back to the socket remote address when request.ip is undefined', async () => {
    const ip = await runWithRequest({
      headers: { authorization: 'Bearer token' } as never,
      socket: { remoteAddress: '1.1.1.1' } as never,
    })

    expect(ip).toBe('1.1.1.1')
  })

  it('normalizes an IPv4-mapped IPv6 request.ip to dotted-quad', async () => {
    const ip = await runWithRequest({
      headers: { authorization: 'Bearer token' } as never,
      socket: { remoteAddress: '::ffff:203.0.113.9' } as never,
      ip: '::ffff:203.0.113.9',
    })

    expect(ip).toBe('203.0.113.9')
  })

  it('honors CLIENT_IP_HEADER (when configured) over request.ip', async () => {
    const ip = await runWithRequest(
      {
        headers: { authorization: 'Bearer token', 'x-real-ip': '203.0.113.5' } as never,
        socket: { remoteAddress: '1.1.1.1' } as never,
        ip: '2.2.2.2',
      },
      'x-real-ip',
    )

    expect(ip).toBe('203.0.113.5')
  })
})

describe('fresh authorization with warm or late-written credential caches', () => {
  const decoded = (): CrossServiceTokenData => ({
    user: { uuid: 'user-1', email: 'fixture@example.test' },
    auth_generation: 0,
    roles: [],
    session: {
      uuid: 'session-1',
      api_version: '20200115',
      created_at: '',
      updated_at: '',
      device_info: '',
      readonly_access: false,
      access_expiration: '2099-01-01T00:00:00Z',
      refresh_expiration: '2099-01-01T00:00:00Z',
    },
  })
  const response = () => {
    const value = { locals: {}, status: jest.fn(), send: jest.fn(), setHeader: jest.fn() }
    value.status.mockReturnValue(value)
    return value as unknown as Response
  }
  const request = () =>
    ({
      headers: { authorization: 'Bearer credential' },
      method: 'GET',
      url: '/v1/sessions',
      socket: { remoteAddress: '127.0.0.1' },
    }) as unknown as Request
  const timer = { getTimestampInSeconds: () => 1, convertStringDateToSeconds: () => 10000 }
  const logger = { debug: jest.fn(), error: jest.fn() }
  it.each([true, false])(
    'refuses revoked credentials despite a warm cached grant (sessionBound=%s)',
    async (sessionBound) => {
      const token = decoded()
      if (!sessionBound) {
        delete token.session
      }
      ;(verify as unknown as jest.Mock).mockReturnValue(token)
      const proxy = {
        validateSession: jest.fn().mockResolvedValue({
          status: 401,
          data: { error: { tag: 'invalid-auth', message: 'Invalid login credentials.' } },
          headers: {},
        }),
      }
      const cache = { get: jest.fn().mockResolvedValue('stale-grant'), set: jest.fn() }
      const middleware = new RequiredCrossServiceTokenMiddleware(
        proxy as never,
        'secret',
        600,
        cache as never,
        timer as never,
        logger as never,
      )
      const reply = response(),
        next = jest.fn()
      await middleware.handler(request(), reply, next)
      expect(proxy.validateSession).toHaveBeenCalledTimes(1)
      expect(reply.status).toHaveBeenCalledWith(401)
      expect(next).not.toHaveBeenCalled()
      expect(cache.set).not.toHaveBeenCalled()
    },
  )
  it('rejects new requests after reset even if an already-authorized request writes an old grant after invalidation', async () => {
    ;(verify as unknown as jest.Mock).mockReturnValue(decoded())
    let entered!: () => void, release!: () => void
    const setting = new Promise<void>((done) => {
        entered = done
      }),
      hold = new Promise<void>((done) => {
        release = done
      })
    const entries = new Map<string, string>()
    const cache = {
      get: jest.fn(async (key: string) => entries.get(key) ?? null),
      set: jest.fn(async (value: { key: string; encodedCrossServiceToken: string }) => {
        entered()
        await hold
        entries.set(value.key, value.encodedCrossServiceToken)
      }),
    }
    const proxy = {
      validateSession: jest.fn().mockResolvedValue({ status: 200, data: { authToken: 'old-grant' }, headers: {} }),
    }
    const middleware = new RequiredCrossServiceTokenMiddleware(
      proxy as never,
      'secret',
      600,
      cache as never,
      timer as never,
      logger as never,
    )
    const before = jest.fn(),
      pending = middleware.handler(request(), response(), before)
    await setting
    entries.clear()
    proxy.validateSession.mockResolvedValue({
      status: 401,
      data: { error: { tag: 'invalid-auth', message: 'Invalid login credentials.' } },
      headers: {},
    } as never)
    const during = jest.fn(),
      duringReply = response()
    await middleware.handler(request(), duringReply, during)
    expect(duringReply.status).toHaveBeenCalledWith(401)
    expect(during).not.toHaveBeenCalled()
    release()
    await pending
    expect(before).toHaveBeenCalledTimes(1)
    expect(entries.get('Bearer credential')).toBe('old-grant')
    const after = jest.fn(),
      afterReply = response()
    await middleware.handler(request(), afterReply, after)
    expect(afterReply.status).toHaveBeenCalledWith(401)
    expect(after).not.toHaveBeenCalled()
    expect(proxy.validateSession).toHaveBeenCalledTimes(3)
  })
})
