import 'reflect-metadata'

import { AxiosError, AxiosInstance } from 'axios'
import { Request, Response } from 'express'
import { IAuthClient } from '@standardrednotes/grpc'
import { Status } from '@grpc/grpc-js/build/src/constants'
import type { AttachedGateway } from '@standard-red-notes/websocket-gateway'

import { webSocketGatewayAccessService } from '../Sync/SyncWebSocketRuntime'

import { CrossServiceTokenCacheInterface } from '../Cache/CrossServiceTokenCacheInterface'
import { GRPCServiceProxy } from './GRPCServiceProxy'
import { GRPCSyncingServerServiceProxy } from './GRPCSyncingServerServiceProxy'
import { HttpServiceProxy } from '../Http/HttpServiceProxy'
import { grpcTransportFallbackDiagnostics } from './GrpcTransportFallbackDiagnostics'
import { computeSyncCommandDigest, logicalSyncCommandPayload } from '../Sync/SyncCommandDigest'

describe('GRPCServiceProxy', () => {
  let httpClient: AxiosInstance
  let crossServiceTokenCache: CrossServiceTokenCacheInterface
  let logger: { error: jest.Mock; debug: jest.Mock; info: jest.Mock; warn: jest.Mock }
  let timer: { sleep: jest.Mock }
  let authClient: IAuthClient
  let syncingServerProxy: GRPCSyncingServerServiceProxy

  let send: jest.Mock
  let status: jest.Mock
  let setHeader: jest.Mock
  let redirect: jest.Mock

  const urls = {
    auth: 'http://auth',
    syncing: 'http://syncing',
    payments: 'http://payments',
    files: 'http://files',
    ws: 'http://ws',
    revisions: 'http://revisions',
    email: 'http://email',
  }

  const buildProxy = (overrides: Partial<typeof urls> = {}): GRPCServiceProxy => {
    const u = { ...urls, ...overrides }
    return new GRPCServiceProxy(
      httpClient,
      u.auth,
      u.syncing,
      u.payments,
      u.files,
      u.ws,
      u.revisions,
      u.email,
      1000,
      crossServiceTokenCache,
      logger as never,
      timer as never,
      authClient,
      syncingServerProxy,
    )
  }

  const buildRequest = (overrides: Partial<Request> = {}): Request =>
    ({
      method: 'POST',
      url: '/v1/items',
      headers: {},
      query: {},
      socket: { remoteAddress: '1.1.1.1' },
      ...overrides,
    }) as unknown as Request

  const buildResponse = (locals: Record<string, unknown> = {}): Response =>
    ({ locals, setHeader, status, send, redirect }) as unknown as Response

  const serviceResponse = (overrides: Record<string, unknown> = {}) => ({
    status: 200,
    data: { ok: true },
    headers: { 'content-type': 'application/json' },
    request: { _redirectable: { _redirectCount: 0 }, res: { responseUrl: 'http://final' } },
    ...overrides,
  })

  const sentConfig = () => (httpClient.request as jest.Mock).mock.calls[0][0]

  /** The grpc ServiceError shape the proxy reads error details from. */
  const grpcError = (entries: Record<string, string[]>, extra: Record<string, unknown> = {}) =>
    ({ metadata: { get: (key: string) => entries[key] ?? [] }, ...extra }) as never

  beforeEach(() => {
    httpClient = { request: jest.fn().mockResolvedValue(serviceResponse()) } as unknown as AxiosInstance
    crossServiceTokenCache = {
      get: jest.fn(),
      set: jest.fn(),
      invalidate: jest.fn(),
    } as unknown as CrossServiceTokenCacheInterface
    logger = { error: jest.fn(), debug: jest.fn(), info: jest.fn(), warn: jest.fn() }
    timer = { sleep: jest.fn().mockResolvedValue(undefined) }

    authClient = {
      validate: jest.fn((_request, _metadata, _options, callback) => {
        callback(null, { getCrossServiceToken: () => 'cross-service-token' })
      }),
    } as unknown as IAuthClient

    // A REAL syncing proxy with only `sync` stubbed. The replay-safety decision
    // on the failure path asks it `durableCommandReplayKeyPresent`, and that
    // answer is what authorises re-delivering an item write over HTTP — so it
    // has to be the production predicate, not a fixture's opinion of it.
    syncingServerProxy = new GRPCSyncingServerServiceProxy(
      {} as never,
      {} as never,
      {} as never,
      logger as never,
      {} as never,
      undefined,
      'a'.repeat(64),
    )
    jest.spyOn(syncingServerProxy, 'sync').mockResolvedValue({ status: 200, data: { retrieved_items: [] } })

    send = jest.fn()
    status = jest.fn().mockReturnValue({ send })
    setHeader = jest.fn()
    redirect = jest.fn()

    grpcTransportFallbackDiagnostics.clear()
  })

  afterEach(() => {
    grpcTransportFallbackDiagnostics.clear()
  })

  describe('validateSession', () => {
    const dto = (overrides: Record<string, unknown> = {}) => ({
      headers: { authorization: 'token' },
      requestMetadata: { url: '/items/sync', method: 'POST', snjs: '2.1.0', application: '3.4.5', ip: '2.2.2.2' },
      ...overrides,
    })

    const sentRequest = () => (authClient.validate as jest.Mock).mock.calls[0][0]
    const sentMetadata = () => (authClient.validate as jest.Mock).mock.calls[0][1]

    it('returns the cross service token issued by the auth service', async () => {
      const start = Date.now()
      const result = await buildProxy().validateSession(dto())

      const deadline = (authClient.validate as jest.Mock).mock.calls[0][2].deadline
      expect(deadline).toBeGreaterThanOrEqual(start + 1000)
      expect(deadline).toBeLessThanOrEqual(Date.now() + 1000)
      expect(result).toEqual({
        status: 200,
        data: { authToken: 'cross-service-token' },
        headers: { contentType: 'application/json' },
      })
    })

    it('sends the bearer token on the validation request', async () => {
      await buildProxy().validateSession(dto())

      expect(sentRequest().getBearerToken()).toBe('token')
    })

    it('carries the client version and origin metadata on the gRPC call', async () => {
      await buildProxy().validateSession(dto())

      expect(sentMetadata().get('x-snjs-version')).toEqual(['2.1.0'])
      expect(sentMetadata().get('x-application-version')).toEqual(['3.4.5'])
      expect(sentMetadata().get('x-origin-ip')).toEqual(['2.2.2.2'])
      expect(sentMetadata().get('x-origin-url')).toEqual(['/items/sync'])
      expect(sentMetadata().get('x-origin-method')).toEqual(['POST'])
    })

    it('omits x-origin-ip entirely when the caller could not resolve an IP', async () => {
      await buildProxy().validateSession(dto({ requestMetadata: { url: '/u', method: 'GET' } }))

      expect(sentMetadata().get('x-origin-ip')).toEqual([])
    })

    it('translates every cookie value into its own Cookie message', async () => {
      await buildProxy().validateSession(
        dto({
          cookies: new Map([
            ['a', ['1', '3']],
            ['b', ['2']],
          ]),
        }),
      )

      const cookies = sentRequest().getCookieList()
      expect(
        cookies.map((c: { getName: () => string; getValue: () => string }) => [c.getName(), c.getValue()]),
      ).toEqual([
        ['a', '1'],
        ['a', '3'],
        ['b', '2'],
      ])
    })

    it('sets the shared vault owner context only when the caller supplied one', async () => {
      await buildProxy().validateSession(dto())
      expect(sentRequest().getSharedVaultOwnerContext()).toBe('')

      jest.clearAllMocks()
      await buildProxy().validateSession(dto({ headers: { authorization: 't', sharedVaultOwnerContext: 'owner-1' } }))
      expect(sentRequest().getSharedVaultOwnerContext()).toBe('owner-1')
    })

    it('maps an auth error carrying a response code into that HTTP status and body', async () => {
      ;(authClient.validate as jest.Mock).mockImplementation((_r, _m, _options, callback) => {
        callback(
          grpcError({
            'x-auth-error-response-code': ['401'],
            'x-auth-error-message': ['Invalid login credentials.'],
            'x-auth-error-tag': ['invalid-auth'],
          }),
          undefined,
        )
      })

      const result = await buildProxy().validateSession(dto())

      expect(result).toEqual({
        status: 401,
        data: { error: { message: 'Invalid login credentials.', tag: 'invalid-auth' } },
        headers: { contentType: 'application/json' },
      })
    })

    /**
     * `Status.UNKNOWN` is the ONLY code the auth server's own catch-all answers
     * with (`AuthServer.validate`), and it attaches no response-code metadata.
     * So it means the call arrived and the handler faulted — HTTP terminates in
     * the same `AuthenticateRequest` use case and must not be asked again.
     */
    it('rethrows an auth-server fault with no response code metadata, without trying HTTP', async () => {
      ;(authClient.validate as jest.Mock).mockImplementation((_r, _m, _options, callback) => {
        callback(grpcError({}, { code: Status.UNKNOWN, message: 'internal' }), undefined)
      })

      await expect(buildProxy().validateSession(dto())).rejects.toMatchObject({ message: 'internal' })
      expect(httpClient.request).not.toHaveBeenCalled()
    })

    it('retries an UNAVAILABLE auth service and succeeds on the retry', async () => {
      ;(authClient.validate as jest.Mock)
        .mockImplementationOnce((_r, _m, _options, callback) => {
          callback(grpcError({}, { code: Status.UNAVAILABLE }), undefined)
        })
        .mockImplementationOnce((_r, _m, _options, callback) => {
          callback(null, { getCrossServiceToken: () => 'retried-token' })
        })

      const result = await buildProxy().validateSession(dto())

      expect(timer.sleep).toHaveBeenCalledWith(50)
      expect(result.data).toEqual({ authToken: 'retried-token' })
      expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('after 1 retries'))
    })

    it('spends exactly 3 retries on a persistently UNAVAILABLE auth service before degrading', async () => {
      ;(authClient.validate as jest.Mock).mockImplementation((_r, _m, _options, callback) => {
        callback(grpcError({}, { code: Status.UNAVAILABLE }), undefined)
      })

      const result = await buildProxy().validateSession(dto())

      expect(authClient.validate).toHaveBeenCalledTimes(4)
      expect(timer.sleep).toHaveBeenCalledTimes(3)
      expect(httpClient.request).toHaveBeenCalledTimes(1)
      expect(result.status).toBe(200)
    })

    it('does NOT retry an error that is not UNAVAILABLE', async () => {
      ;(authClient.validate as jest.Mock).mockImplementation((_r, _m, _options, callback) => {
        callback(grpcError({}, { code: Status.PERMISSION_DENIED }), undefined)
      })

      await expect(buildProxy().validateSession(dto())).rejects.toBeDefined()
      expect(authClient.validate).toHaveBeenCalledTimes(1)
      expect(timer.sleep).not.toHaveBeenCalled()
      expect(httpClient.request).not.toHaveBeenCalled()
    })
  })

  /**
   * Standard Red Notes: the degradation path. Before it, any gRPC failure other
   * than `UNAVAILABLE` propagated out of `validateSession` — which runs on
   * EVERY authenticated request — so one dead gRPC listener took the whole
   * authenticated API down while the HTTP transport sat unused beside it.
   *
   * Each test below pins ONE half of the contract. The "falls back" tests are
   * worth nothing without the "does not fall back" ones, so both appear for
   * every class that matters.
   */
  describe('session validation degrading to HTTP', () => {
    const dto = (overrides: Record<string, unknown> = {}) => ({
      headers: { authorization: 'token' },
      requestMetadata: { url: '/items/sync', method: 'POST', snjs: '2.1.0', application: '3.4.5', ip: '2.2.2.2' },
      ...overrides,
    })

    const failValidateWith = (extra: Record<string, unknown>) => {
      ;(authClient.validate as jest.Mock).mockImplementation((_r, _m, _options, callback) => {
        callback(grpcError({}, extra), undefined)
      })
    }

    it.each([
      ['UNAVAILABLE', Status.UNAVAILABLE, 'channel-unavailable'],
      ['DEADLINE_EXCEEDED', Status.DEADLINE_EXCEEDED, 'deadline-exceeded'],
      ['UNIMPLEMENTED', Status.UNIMPLEMENTED, 'method-unimplemented'],
      ['INTERNAL', Status.INTERNAL, 'transport-internal'],
      ['RESOURCE_EXHAUSTED', Status.RESOURCE_EXHAUSTED, 'message-limit'],
    ])('serves the validation over HTTP after a %s gRPC failure', async (_name, code, failureClass) => {
      failValidateWith({ code })

      const result = await buildProxy().validateSession(dto())

      expect(result).toEqual({
        status: 200,
        data: { ok: true },
        headers: { contentType: 'application/json' },
      })
      expect(sentConfig().url).toBe('http://auth/sessions/validate')
      expect(grpcTransportFallbackDiagnostics.report().lanes['session-validation']).toMatchObject({
        degradedCalls: 1,
        refusedCalls: 0,
        lastFailureClass: failureClass,
      })
    })

    it('serves the validation over HTTP when the auth client throws before dispatching', async () => {
      ;(authClient.validate as jest.Mock).mockImplementation(() => {
        throw new Error('channel closed')
      })

      const result = await buildProxy().validateSession(dto())

      expect(result.status).toBe(200)
      expect(grpcTransportFallbackDiagnostics.report().lanes['session-validation']).toMatchObject({
        degradedCalls: 1,
        lastFailureClass: 'never-dispatched',
      })
    })

    it.each([
      ['UNKNOWN, the auth server catch-all', Status.UNKNOWN, 'server-fault'],
      ['CANCELLED', Status.CANCELLED, 'cancelled'],
      ['PERMISSION_DENIED', Status.PERMISSION_DENIED, 'application'],
      ['NOT_FOUND', Status.NOT_FOUND, 'application'],
      ['FAILED_PRECONDITION', Status.FAILED_PRECONDITION, 'application'],
    ])('surfaces a %s gRPC failure instead of trying HTTP', async (_name, code, failureClass) => {
      failValidateWith({ code })

      await expect(buildProxy().validateSession(dto())).rejects.toMatchObject({ code })

      expect(httpClient.request).not.toHaveBeenCalled()
      expect(grpcTransportFallbackDiagnostics.report().lanes['session-validation']).toMatchObject({
        degradedCalls: 0,
        refusedCalls: 1,
        lastFailureClass: failureClass,
      })
      expect(logger.error).toHaveBeenCalledWith(
        'Session validation failed over gRPC and is not eligible for the HTTP transport.',
        expect.objectContaining({ action: 'service-proxy.grpc-fallback-refused', failureClass }),
      )
    })

    it('logs every degradation at error level with the running count', async () => {
      failValidateWith({ code: Status.UNIMPLEMENTED })

      const proxy = buildProxy()
      await proxy.validateSession(dto())
      await proxy.validateSession(dto())

      expect(logger.error).toHaveBeenNthCalledWith(
        1,
        'Auth gRPC transport failed; serving this session validation over HTTP instead.',
        {
          action: 'service-proxy.grpc-fallback',
          lane: 'session-validation',
          failureClass: 'method-unimplemented',
          degradedCalls: 1,
        },
      )
      expect(logger.error).toHaveBeenNthCalledWith(
        2,
        'Auth gRPC transport failed; serving this session validation over HTTP instead.',
        {
          action: 'service-proxy.grpc-fallback',
          lane: 'session-validation',
          failureClass: 'method-unimplemented',
          degradedCalls: 2,
        },
      )
      expect(grpcTransportFallbackDiagnostics.report().everDegraded).toBe(true)
    })

    /**
     * The ORIGINAL gRPC failure is what the caller sees, so the primary
     * transport's diagnosis survives and the existing error contract does not
     * change shape depending on which transport failed second.
     */
    it('rethrows the original gRPC failure when HTTP also fails, and logs the HTTP failure safely', async () => {
      failValidateWith({ code: Status.UNAVAILABLE, message: 'grpc-said-this' })
      ;(httpClient.request as jest.Mock).mockRejectedValue(
        Object.assign(new Error('http-secret-sentinel'), { code: 'ECONNREFUSED' }),
      )

      await expect(buildProxy().validateSession(dto())).rejects.toMatchObject({
        code: Status.UNAVAILABLE,
        message: 'grpc-said-this',
      })

      expect(logger.error).toHaveBeenCalledWith(
        'The HTTP fallback for session validation also failed; surfacing the gRPC failure.',
        expect.objectContaining({
          action: 'service-proxy.grpc-fallback-failed',
          endpoint: 'http://auth/sessions/validate',
          failureClass: 'channel-unavailable',
        }),
      )
      expect(JSON.stringify(logger.error.mock.calls)).not.toContain('http-secret-sentinel')
    })

    it('makes exactly ONE HTTP attempt, without a second retry budget', async () => {
      failValidateWith({ code: Status.UNAVAILABLE })
      ;(httpClient.request as jest.Mock).mockRejectedValue({ code: 'ETIMEDOUT' })

      await expect(buildProxy().validateSession(dto())).rejects.toBeDefined()

      expect(httpClient.request).toHaveBeenCalledTimes(1)
    })

    /**
     * Drift guard for the duplicated request builder: a fallback that validates
     * sessions DIFFERENTLY from the deployment's own HTTP mode is not a
     * fallback. Both proxies are driven against the same stubbed Axios instance
     * and their request configurations are compared.
     */
    it('issues exactly the request HttpServiceProxy.validateSession would issue', async () => {
      const captured: Record<string, unknown>[] = []
      httpClient = {
        request: jest.fn((config: Record<string, unknown>) => {
          captured.push(config)

          return Promise.resolve(serviceResponse())
        }),
      } as unknown as AxiosInstance
      failValidateWith({ code: Status.UNIMPLEMENTED })

      const validationDto = dto({
        headers: { authorization: 'token', sharedVaultOwnerContext: 'owner-1' },
        cookies: new Map([
          ['sid', ['s-1', 's-2']],
          ['other', ['o-1']],
        ]),
        requestMetadata: {
          url: '/v1/items',
          method: 'POST',
          snjs: '2.1.0',
          application: '3.4.5',
          userAgent: 'agent',
          secChUa: 'ua',
          ip: '2.2.2.2',
        },
      })

      await buildProxy().validateSession(validationDto)
      await new HttpServiceProxy(
        httpClient,
        urls.auth,
        urls.syncing,
        urls.payments,
        urls.files,
        urls.ws,
        urls.revisions,
        urls.email,
        1000,
        crossServiceTokenCache,
        logger as never,
        timer as never,
        '',
      ).validateSession(validationDto)

      expect(captured).toHaveLength(2)
      const [fromFallback, fromHttpProxy] = captured
      expect({ ...fromFallback, validateStatus: null }).toEqual({ ...fromHttpProxy, validateStatus: null })

      const fallbackWindow = fromFallback.validateStatus as (status: number) => boolean
      const httpWindow = fromHttpProxy.validateStatus as (status: number) => boolean
      for (const httpStatus of [199, 200, 299, 400, 404, 499, 500, 503]) {
        expect(fallbackWindow(httpStatus)).toBe(httpWindow(httpStatus))
      }
    })
  })

  /**
   * The dangerous half. `items/sync` carries ITEM MUTATIONS, and `UNAVAILABLE`
   * does not prove the mutation was not applied — a connection that drops after
   * the request bytes went out reports it too. Re-sending the same item hashes
   * with their now-stale `updated_at` would make the syncing server answer with
   * a sync conflict, which the client materialises as a duplicate "conflicted
   * copy" note. So the mutation tests here are about what does NOT happen.
   */
  describe('item sync degrading to HTTP', () => {
    const pollPayload = { api: '20200115', sync_token: 'token', limit: 150 }
    const savePayload = { api: '20200115', items: [{ uuid: 'i-1', content: 'enc', updated_at: '2026-01-01' }] }

    const failSyncWith = (extra: Record<string, unknown>) => {
      ;(syncingServerProxy.sync as jest.Mock).mockRejectedValue(
        Object.assign(new Error('sync failed'), { metadata: { get: () => [] }, ...extra }),
      )
    }

    const commandHeadersFor = (payload: Record<string, unknown>) => ({
      'x-sync-command-id': 'command-1',
      'x-sync-command-digest': computeSyncCommandDigest(logicalSyncCommandPayload(payload)),
    })

    /** Whatever was last written to the client, which on a refusal is the whole answer. */
    const lastSentBody = () => send.mock.calls.at(-1)?.[0] as unknown

    /**
     * A refusal answers the status it always answered, with a closed-enum body
     * and NOTHING else — no header (a `Retry-After` would say "retry" in the
     * envelope while the body says "reconcile"), no second write, no HTTP leg.
     */
    const expectRefusedWith = (code: string) => {
      expect(httpClient.request).not.toHaveBeenCalled()
      expect(status).toHaveBeenCalledTimes(1)
      expect(status).toHaveBeenCalledWith(500)
      expect(send).toHaveBeenCalledTimes(1)
      expect(setHeader).not.toHaveBeenCalled()
      expect(lastSentBody()).toEqual({ error: { code, message: expect.any(String), retryable: false } })
    }

    it('serves a READ-ONLY sync over HTTP when the gRPC transport fails', async () => {
      failSyncWith({ code: Status.UNAVAILABLE })

      await buildProxy().callSyncingServer(
        buildRequest(),
        buildResponse({ user: { uuid: 'u-1' } }),
        'items/sync',
        pollPayload,
      )

      expect(sentConfig().url).toBe('http://syncing/items/sync')
      expect(sentConfig().data).toEqual(pollPayload)
      expect(grpcTransportFallbackDiagnostics.report().lanes['items-sync']).toMatchObject({
        degradedCalls: 1,
        refusedCalls: 0,
        lastFailureClass: 'channel-unavailable',
      })
      expect(logger.error).toHaveBeenCalledWith(
        'Syncing gRPC transport failed; serving this item sync over HTTP instead.',
        expect.objectContaining({ lane: 'items-sync', replaySafety: 'read-only', userId: 'u-1' }),
      )
    })

    /**
     * EVERY gRPC status, not a sample. `GRPC_FALLBACK_ELIGIBILITY` for an
     * un-deduplicated write is the empty set, and the cost of that set quietly
     * growing an entry is a duplicated user note — so the taxonomy is pinned
     * here at the proxy, by enumeration, as well as in the module's own spec.
     * A widened set makes one of these rows take the HTTP leg, and both the
     * "no HTTP attempt" and the refusal-body assertions fail.
     */
    it.each(
      (Object.values(Status).filter((value) => typeof value === 'number') as number[]).map((code) => [
        Status[code] ?? String(code),
        code,
      ]) as [string, number][],
    )('NEVER re-delivers an un-deduplicated item write after a %s failure', async (_name, code) => {
      failSyncWith({ code })

      await buildProxy().callSyncingServer(
        buildRequest(),
        buildResponse({ user: { uuid: 'u-1' } }),
        'items/sync',
        savePayload,
      )

      expectRefusedWith('SYNC_WRITE_OUTCOME_UNKNOWN')
      expect(grpcTransportFallbackDiagnostics.report().lanes['items-sync']).toMatchObject({
        degradedCalls: 0,
        refusedCalls: 1,
      })
      expect(logger.error).toHaveBeenCalledWith(
        'Item sync failed over gRPC and must NOT be re-delivered over HTTP; surfacing the failure.',
        expect.objectContaining({
          replaySafety: 'non-idempotent-mutation',
          refusalCode: 'SYNC_WRITE_OUTCOME_UNKNOWN',
        }),
      )
    })

    it('NEVER re-delivers an un-deduplicated item write even when nothing was dispatched', async () => {
      ;(syncingServerProxy.sync as jest.Mock).mockRejectedValue(new Error('mapper exploded'))

      await buildProxy().callSyncingServer(
        buildRequest(),
        buildResponse({ user: { uuid: 'u-1' } }),
        'items/sync',
        savePayload,
      )

      expectRefusedWith('SYNC_WRITE_OUTCOME_UNKNOWN')
      expect(grpcTransportFallbackDiagnostics.report().lanes['items-sync']).toMatchObject({
        refusedCalls: 1,
        lastFailureClass: 'never-dispatched',
      })
    })

    /**
     * The defect this answers (measured live at `44c3c59b`): the refusal was a
     * bare `500` with an empty body, so the one failure the design expects the
     * client to RECOVER from was indistinguishable from any other `500`.
     *
     * The body must carry the code and the retryability flag and nothing the
     * caller sent or the gateway knows. Every sentinel below is planted in an
     * input that reaches `fallBackFromSyncGRPC`: the request path and endpoint,
     * the item uuid, the user uuid, the upstream gRPC error's own message,
     * details and stack, and the gateway's syncing-server URL. The failure class
     * and the lane are checked too — those are the gateway's, not the client's.
     */
    it('answers a coded refusal that leaks neither the request nor the transport', async () => {
      failSyncWith({
        code: Status.UNAVAILABLE,
        message: 'grpc-message-sentinel',
        details: 'grpc-details-sentinel',
        stack: 'Error: grpc-stack-sentinel\n    at nowhere',
      })

      await buildProxy().callSyncingServer(
        buildRequest({
          url: '/v1/items?path-sentinel=1',
          query: { 'query-sentinel': '1' } as never,
          headers: { 'x-snjs-version': 'snjs-sentinel' } as never,
        }),
        buildResponse({ user: { uuid: 'user-uuid-sentinel' }, roles: ['role-sentinel'] }),
        // The gRPC lane is only taken for this exact endpoint, so the endpoint
        // cannot carry a sentinel; the literal is asserted absent below instead.
        'items/sync',
        { api: '20200115', items: [{ uuid: 'item-uuid-sentinel', content: 'content-sentinel' }] },
      )

      const serialized = JSON.stringify(lastSentBody())
      expect(JSON.parse(serialized)).toEqual({
        error: { code: 'SYNC_WRITE_OUTCOME_UNKNOWN', message: expect.any(String), retryable: false },
      })
      for (const sentinel of [
        'path-sentinel',
        'query-sentinel',
        'snjs-sentinel',
        'item-uuid-sentinel',
        'content-sentinel',
        'user-uuid-sentinel',
        'role-sentinel',
        'grpc-message-sentinel',
        'grpc-details-sentinel',
        'grpc-stack-sentinel',
        'http://syncing',
        'http://files',
        'items/sync',
        'channel-unavailable',
        'items-sync',
        String(Status.UNAVAILABLE),
      ]) {
        expect(serialized).not.toContain(sentinel)
      }
    })

    /**
     * The refusal must not read as "retry", and the one field a client would key
     * a retry on has to say so. A mutation flipping this to `true` is the one
     * that would cost a user a duplicated note.
     */
    it('never tells the client an un-deduplicated write is safe to repeat', async () => {
      failSyncWith({ code: Status.UNAVAILABLE })

      await buildProxy().callSyncingServer(
        buildRequest(),
        buildResponse({ user: { uuid: 'u-1' } }),
        'items/sync',
        savePayload,
      )

      const body = lastSentBody() as { error: { message: string; retryable: boolean } }
      expect(body.error.retryable).toBe(false)
      expect(body.error.message).toMatch(/\bunknown\b/iu)
      expect(body.error.message).toMatch(/\breconcile\b/iu)
      expect(body.error.message).not.toMatch(/retry|try again|resend|send it again/iu)
      expect(setHeader).not.toHaveBeenCalledWith('Retry-After', expect.anything())
    })

    /**
     * The one shape in which an item write MAY cross transports: a durable
     * command id + digest that the syncing server's shared ledger deduplicates.
     * `callServer` must carry both headers and the body through, or the HTTP hop
     * would apply the write a second time instead of replaying the stored result.
     */
    it('re-delivers a DURABLE-COMMAND item write over HTTP, carrying the ledger key', async () => {
      failSyncWith({ code: Status.UNAVAILABLE })
      const headers = commandHeadersFor(savePayload)

      await buildProxy().callSyncingServer(
        buildRequest({ headers: headers as never }),
        buildResponse({ user: { uuid: 'u-1' } }),
        'items/sync',
        savePayload,
      )

      expect(sentConfig().url).toBe('http://syncing/items/sync')
      expect(sentConfig().headers['x-sync-command-id']).toBe('command-1')
      expect(sentConfig().headers['x-sync-command-digest']).toBe(headers['x-sync-command-digest'])
      expect(sentConfig().data).toEqual(savePayload)
      expect(grpcTransportFallbackDiagnostics.report().lanes['items-sync']).toMatchObject({
        degradedCalls: 1,
        refusedCalls: 0,
      })
      expect(logger.error).toHaveBeenCalledWith(
        'Syncing gRPC transport failed; serving this item sync over HTTP instead.',
        expect.objectContaining({ replaySafety: 'idempotent-mutation' }),
      )
    })

    /**
     * RESOURCE_EXHAUSTED is how the syncing server says "this user is over
     * their content limit", and the gateway publishes a ContentSizesFixRequested
     * event on it. Replaying it over HTTP would re-ask an answered question and
     * risk firing that event twice — so even a ledger-keyed write stops here.
     *
     * A refused ledger-keyed write gets its OWN code: the outcome is unknown,
     * but unlike an un-deduplicated one it is discoverable, because the command
     * id the client supplied is what the syncing server's ledger keys its stored
     * result on. "Ask what became of that id" is a different remedy from
     * "reconcile against server state", so it is a different code.
     */
    it('refuses to re-deliver a durable-command write on RESOURCE_EXHAUSTED', async () => {
      failSyncWith({ code: Status.RESOURCE_EXHAUSTED })

      await buildProxy().callSyncingServer(
        buildRequest({ headers: commandHeadersFor(savePayload) as never }),
        buildResponse({ user: { uuid: 'u-1' } }),
        'items/sync',
        savePayload,
      )

      expectRefusedWith('SYNC_COMMAND_OUTCOME_UNKNOWN')
      expect(grpcTransportFallbackDiagnostics.report().lanes['items-sync']).toMatchObject({
        degradedCalls: 0,
        refusedCalls: 1,
        lastFailureClass: 'message-limit',
      })
    })

    it('treats a command key whose digest disagrees with the body as un-deduplicated', async () => {
      failSyncWith({ code: Status.UNAVAILABLE })

      await buildProxy().callSyncingServer(
        buildRequest({
          headers: { 'x-sync-command-id': 'command-1', 'x-sync-command-digest': 'b'.repeat(64) } as never,
        }),
        buildResponse({ user: { uuid: 'u-1' } }),
        'items/sync',
        savePayload,
      )

      expectRefusedWith('SYNC_WRITE_OUTCOME_UNKNOWN')
      expect(logger.error).toHaveBeenCalledWith(
        'Item sync failed over gRPC and must NOT be re-delivered over HTTP; surfacing the failure.',
        expect.objectContaining({ replaySafety: 'non-idempotent-mutation' }),
      )
    })

    /**
     * A refused READ is a third case and says so. It is only reachable on the
     * classes the backend's own handler answered with — every transport fault a
     * read may cross transports on was already served over HTTP — so the copy
     * reports that nothing was written rather than an unknown outcome.
     */
    it.each([
      ['UNKNOWN, the backend catch-all', Status.UNKNOWN],
      ['CANCELLED', Status.CANCELLED],
      ['PERMISSION_DENIED', Status.PERMISSION_DENIED],
    ])('surfaces a %s failure even for a read-only sync', async (_name, code) => {
      failSyncWith({ code })

      await buildProxy().callSyncingServer(
        buildRequest(),
        buildResponse({ user: { uuid: 'u-1' } }),
        'items/sync',
        pollPayload,
      )

      expectRefusedWith('SYNC_TRANSPORT_READ_FAILED')
      expect(grpcTransportFallbackDiagnostics.report().lanes['items-sync']).toMatchObject({ refusedCalls: 1 })
    })

    /**
     * The other half of the contract: changing how a refusal is REPORTED must
     * not change what is refused. An eligible read still takes the HTTP leg and
     * the client gets the service's answer in the ordinary envelope — never a
     * refusal body.
     */
    it('leaves an ELIGIBLE failure on the HTTP leg, with no refusal body in sight', async () => {
      failSyncWith({ code: Status.UNAVAILABLE })

      await buildProxy().callSyncingServer(
        buildRequest(),
        buildResponse({ user: { uuid: 'u-1' } }),
        'items/sync',
        pollPayload,
      )

      expect(httpClient.request).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(lastSentBody())).not.toContain('SYNC_')
      expect(grpcTransportFallbackDiagnostics.report().lanes['items-sync']).toMatchObject({
        degradedCalls: 1,
        refusedCalls: 0,
      })
    })

    it('leaves the response untouched by the failed gRPC attempt before handing it to HTTP', async () => {
      failSyncWith({ code: Status.UNAVAILABLE })

      await buildProxy().callSyncingServer(
        buildRequest(),
        buildResponse({ user: { uuid: 'u-1' } }),
        'items/sync',
        pollPayload,
      )

      expect(setHeader).not.toHaveBeenCalledWith('X-Sync-Command-Status', expect.anything())
      expect(send).toHaveBeenCalledTimes(1)
      expect(send).toHaveBeenCalledWith({
        meta: { auth: { userUuid: 'u-1', roles: undefined }, server: { filesServerUrl: 'http://files' } },
        data: { ok: true },
      })
    })

    it('keeps the two lanes counted apart', async () => {
      failSyncWith({ code: Status.UNAVAILABLE })
      ;(authClient.validate as jest.Mock).mockImplementation((_r, _m, _options, callback) => {
        callback(grpcError({}, { code: Status.UNIMPLEMENTED }), undefined)
      })

      const proxy = buildProxy()
      await proxy.callSyncingServer(buildRequest(), buildResponse({ user: { uuid: 'u-1' } }), 'items/sync', pollPayload)
      await proxy.validateSession({
        headers: { authorization: 'token' },
        requestMetadata: { url: '/items/sync', method: 'POST' },
      })

      const report = grpcTransportFallbackDiagnostics.report()
      expect(report.lanes['items-sync'].lastFailureClass).toBe('channel-unavailable')
      expect(report.lanes['session-validation'].lastFailureClass).toBe('method-unimplemented')
      expect(report.lanes['items-sync'].degradedCalls).toBe(1)
      expect(report.lanes['session-validation'].degradedCalls).toBe(1)
    })
  })

  describe('syncing server routing', () => {
    it.each([{ vaultUuid: 'listing' }, { folderScoped: true }])(
      'keeps signed resource scope on HTTP %#',
      async (scope) => {
        await buildProxy().callSyncingServer(
          buildRequest(),
          buildResponse({ authToken: 'signed', mcpScope: { access: 'read', ...scope } }),
          'items/sync',
          { api: '20200115', items: [] },
        )
        expect(syncingServerProxy.sync).not.toHaveBeenCalled()
        expect(sentConfig().headers).toMatchObject({ 'X-Auth-Token': 'signed' })
      },
    )

    it('routes an api=20200115 items/sync over gRPC instead of HTTP', async () => {
      await buildProxy().callSyncingServer(buildRequest(), buildResponse({ user: { uuid: 'u-1' } }), 'items/sync', {
        api: '20200115',
      })

      expect(syncingServerProxy.sync).toHaveBeenCalled()
      expect(httpClient.request).not.toHaveBeenCalled()
      expect(send).toHaveBeenCalledWith({
        meta: { auth: { userUuid: 'u-1', roles: undefined }, server: { filesServerUrl: 'http://files' } },
        data: { retrieved_items: [] },
      })
      expect(setHeader).not.toHaveBeenCalledWith('X-Sync-Command-Status', expect.anything())
      expect(setHeader).not.toHaveBeenCalledWith('X-Sync-Command-Replayed', expect.anything())
    })

    it('falls back to HTTP for items/sync on an older api version', async () => {
      await buildProxy().callSyncingServer(buildRequest(), buildResponse(), 'items/sync', { api: '20190520' })

      expect(syncingServerProxy.sync).not.toHaveBeenCalled()
      expect(sentConfig().url).toBe('http://syncing/items/sync')
    })

    it('preserves the current 20240226 HTTP route and forwards durable command headers unchanged', async () => {
      const digest = 'a'.repeat(64)
      await buildProxy().callSyncingServer(
        buildRequest({
          headers: {
            'x-sync-command-id': 'command-1',
            'x-sync-command-digest': digest,
          },
        }),
        buildResponse(),
        'items/sync',
        { api: '20240226', items: [] },
      )

      expect(syncingServerProxy.sync).not.toHaveBeenCalled()
      expect(sentConfig().url).toBe('http://syncing/items/sync')
      expect(sentConfig().headers['x-sync-command-id']).toBe('command-1')
      expect(sentConfig().headers['x-sync-command-digest']).toBe(digest)
      expect(sentConfig().data).toEqual({ api: '20240226', items: [] })
    })

    it('falls back to HTTP for a non-sync endpoint even on the latest api version', async () => {
      await buildProxy().callSyncingServer(buildRequest(), buildResponse(), 'items/check', { api: '20200115' })

      expect(syncingServerProxy.sync).not.toHaveBeenCalled()
      expect(sentConfig().url).toBe('http://syncing/items/check')
    })

    it('falls back to HTTP when the payload is a raw string or absent', async () => {
      for (const payload of ['raw-body', undefined]) {
        jest.clearAllMocks()
        await buildProxy().callSyncingServer(buildRequest(), buildResponse(), 'items/sync', payload as never)
        expect(syncingServerProxy.sync).not.toHaveBeenCalled()
      }
    })

    it('propagates the status the gRPC sync returned', async () => {
      ;(syncingServerProxy.sync as jest.Mock).mockResolvedValue({ status: 207, data: {} })

      await buildProxy().callSyncingServer(buildRequest(), buildResponse(), 'items/sync', { api: '20200115' })

      expect(status).toHaveBeenCalledWith(207)
    })

    it('emits committed/replayed headers without changing the existing response envelope', async () => {
      ;(syncingServerProxy.sync as jest.Mock).mockResolvedValue({
        status: 200,
        replayed: true,
        data: {
          retrieved_items: [],
          command: { id: 'command-1', digest: 'a'.repeat(64), status: 'committed' },
        },
      })

      await buildProxy().callSyncingServer(buildRequest(), buildResponse({ user: { uuid: 'u-1' } }), 'items/sync', {
        api: '20200115',
      })

      expect(setHeader).toHaveBeenCalledWith('X-Sync-Command-Status', 'committed')
      expect(setHeader).toHaveBeenCalledWith('X-Sync-Command-Replayed', 'true')
      expect(send).toHaveBeenCalledWith({
        meta: { auth: { userUuid: 'u-1', roles: undefined }, server: { filesServerUrl: 'http://files' } },
        data: {
          retrieved_items: [],
          command: { id: 'command-1', digest: 'a'.repeat(64), status: 'committed' },
        },
      })
    })

    it('emits Retry-After for a pending command response', async () => {
      ;(syncingServerProxy.sync as jest.Mock).mockResolvedValue({
        status: 409,
        data: { error: { code: 'sync_command_pending', message: 'pending', retryable: true } },
      })

      await buildProxy().callSyncingServer(buildRequest(), buildResponse(), 'items/sync', { api: '20200115' })

      expect(setHeader).toHaveBeenCalledWith('Retry-After', '1')
      expect(status).toHaveBeenCalledWith(409)
    })
  })

  describe('outgoing HTTP request construction', () => {
    it('strips host and content-length but keeps the other client headers', async () => {
      await buildProxy().callAuthServer(
        buildRequest({ headers: { host: 'gateway.example', 'content-length': '42', 'x-custom': 'kept' } as never }),
        buildResponse(),
        'sessions',
      )

      expect(sentConfig().headers.host).toBeUndefined()
      expect(sentConfig().headers['content-length']).toBeUndefined()
      expect(sentConfig().headers['x-custom']).toBe('kept')
    })

    it('attaches the cross service token or the offline token, never both', async () => {
      await buildProxy().callAuthServer(buildRequest(), buildResponse({ authToken: 'cst' }), 'sessions')
      expect(sentConfig().headers['X-Auth-Token']).toBe('cst')
      expect(sentConfig().headers['X-Auth-Offline-Token']).toBeUndefined()

      jest.clearAllMocks()
      await buildProxy().callAuthServer(buildRequest(), buildResponse({ offlineAuthToken: 'off' }), 'sessions')
      expect(sentConfig().headers['X-Auth-Offline-Token']).toBe('off')
      expect(sentConfig().headers['X-Auth-Token']).toBeUndefined()
    })

    it('drops an empty payload and forwards a non-empty one', async () => {
      for (const payload of ['', {}, undefined]) {
        jest.clearAllMocks()
        await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions', payload as never)
        expect(sentConfig().data).toBeUndefined()
      }

      jest.clearAllMocks()
      await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions', { a: 1 })
      expect(sentConfig().data).toEqual({ a: 1 })
    })

    it('forwards the query string and applies the configured call timeout', async () => {
      await buildProxy().callAuthServer(buildRequest({ query: { page: '2' } as never }), buildResponse(), 'sessions')

      expect(sentConfig().params).toEqual({ page: '2' })
      expect(sentConfig().timeout).toBe(1000)
    })

    it('treats every status below 500 as non-throwing', async () => {
      await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions')

      const validateStatus = sentConfig().validateStatus as (s: number) => boolean
      expect(validateStatus(404)).toBe(true)
      expect(validateStatus(500)).toBe(false)
      expect(validateStatus(199)).toBe(false)
    })
  })

  describe('response handling', () => {
    it('decorates the service response with auth and server metadata', async () => {
      await buildProxy().callAuthServer(
        buildRequest(),
        buildResponse({ user: { uuid: 'u-1' }, roles: [{ name: 'CORE_USER' }] }),
        'sessions',
      )

      expect(send).toHaveBeenCalledWith({
        meta: {
          auth: { userUuid: 'u-1', roles: [{ name: 'CORE_USER' }] },
          server: { filesServerUrl: 'http://files' },
        },
        data: { ok: true },
      })
    })

    it('does NOT wrap an HTML response in the JSON envelope', async () => {
      ;(httpClient.request as jest.Mock).mockResolvedValue(
        serviceResponse({ data: '<html></html>', headers: { 'content-type': 'TEXT/HTML' } }),
      )

      await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions')

      expect(send).toHaveBeenCalledWith('<html></html>')
    })

    it('copies only the allow-listed headers back to the client', async () => {
      ;(httpClient.request as jest.Mock).mockResolvedValue(
        serviceResponse({
          headers: {
            'content-type': 'application/json',
            authorization: 'Bearer new',
            'set-cookie': ['a=1'],
            'access-control-expose-headers': 'authorization',
            'x-captcha-required': 'true',
            'x-secret-internal': 'leak',
          },
        }),
      )

      await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions')

      const copied = setHeader.mock.calls.map((call) => call[0] as string)
      expect(copied).toEqual([
        'content-type',
        'authorization',
        'set-cookie',
        'access-control-expose-headers',
        'x-captcha-required',
      ])
      expect(copied).not.toContain('x-secret-internal')
    })

    it('invalidates the cross service token cache when the service asks it to', async () => {
      ;(httpClient.request as jest.Mock).mockResolvedValue(
        serviceResponse({ headers: { 'content-type': 'application/json', 'x-invalidate-cache': 'u-9' } }),
      )

      await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions')

      expect(crossServiceTokenCache.invalidate).toHaveBeenCalledWith('u-9')
    })
  })

  describe('legacy format', () => {
    it('sends the raw service body with no envelope', async () => {
      await buildProxy().callAuthServerWithLegacyFormat(buildRequest(), buildResponse(), 'sessions')

      expect(status).toHaveBeenCalledWith(200)
      expect(send).toHaveBeenCalledWith({ ok: true })
      expect(redirect).not.toHaveBeenCalled()
    })

    it('turns a followed redirect into a 302 to the final URL', async () => {
      ;(httpClient.request as jest.Mock).mockResolvedValue(
        serviceResponse({
          request: { _redirectable: { _redirectCount: 2 }, res: { responseUrl: 'http://final/target' } },
        }),
      )

      await buildProxy().callLegacySyncingServer(buildRequest(), buildResponse(), 'items')

      expect(status).toHaveBeenCalledWith(302)
      expect(redirect).toHaveBeenCalledWith('http://final/target')
    })
  })

  describe('per-service routing and configuration guards', () => {
    it('routes each helper at its own configured base URL', async () => {
      const cases: [string, string][] = [
        ['callAuthServer', 'http://auth/e'],
        ['callRevisionsServer', 'http://revisions/e'],
        ['callEmailServer', 'http://email/e'],
        ['callLegacySyncingServer', 'http://syncing/e'],
        ['callPaymentsServer', 'http://payments/e'],
        ['callAuthServerWithLegacyFormat', 'http://auth/e'],
      ]

      for (const [method, expectedUrl] of cases) {
        jest.clearAllMocks()
        const proxy = buildProxy() as unknown as Record<string, (...args: unknown[]) => Promise<void>>
        await proxy[method](buildRequest(), buildResponse(), 'e')
        expect(sentConfig().url).toBe(expectedUrl)
      }
    })

    it('rejects a revisions call with 400 when no revisions server is configured', async () => {
      await buildProxy({ revisions: '' }).callRevisionsServer(buildRequest(), buildResponse(), 'revisions')

      expect(status).toHaveBeenCalledWith(400)
      expect(send).toHaveBeenCalledWith({ message: 'Revisions Server not configured' })
      expect(httpClient.request).not.toHaveBeenCalled()
    })

    it('rejects an email call with 400 when no email server is configured', async () => {
      await buildProxy({ email: '' }).callEmailServer(buildRequest(), buildResponse(), 'send')

      expect(status).toHaveBeenCalledWith(400)
      expect(send).toHaveBeenCalledWith({ message: 'Email Server not configured' })
      expect(httpClient.request).not.toHaveBeenCalled()
    })

    it('silently skips a payments call when that server is unconfigured', async () => {
      await buildProxy({ payments: '' }).callPaymentsServer(buildRequest(), buildResponse(), 'subscriptions')

      expect(httpClient.request).not.toHaveBeenCalled()
      expect(status).not.toHaveBeenCalled()
    })

    // R4: an empty WEB_SOCKET_SERVER_URL used to `return` without a response.
    it('answers 503 when no websocket server is configured and no gateway is attached', async () => {
      await buildProxy({ ws: '' }).callWebSocketServer(buildRequest(), buildResponse(), 'push')

      expect(httpClient.request).not.toHaveBeenCalled()
      expect(status).toHaveBeenCalledWith(503)
      expect(send).toHaveBeenCalledWith({ error: { message: 'Websockets server is not available.' } })
    })

    it('mints in-process, decorated, when the realtime gateway is attached', async () => {
      const handleMintToken = jest.fn((request, response) => {
        expect(request.headers['x-auth-token']).toBe('signed-auth')
        response.writeHead(200)
        response.end(JSON.stringify({ token: 'ws-token' }))
      })
      webSocketGatewayAccessService.setProvider({ handleMintToken } as unknown as AttachedGateway)
      try {
        await buildProxy({ ws: '' }).callWebSocketServer(
          buildRequest(),
          buildResponse({ user: { uuid: 'u-1' }, session: { uuid: 's-1' }, authToken: 'signed-auth' }),
          'sockets/tokens',
        )
      } finally {
        webSocketGatewayAccessService.clearProvider()
      }

      expect(handleMintToken).toHaveBeenCalledTimes(1)
      expect(httpClient.request).not.toHaveBeenCalled()
      expect(status).toHaveBeenCalledWith(200)
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({ meta: expect.anything(), data: { token: 'ws-token' } }),
      )
    })

    it('keeps a gateway-originated websocket call in the minimal legacy format', async () => {
      await buildProxy().callWebSocketServer(
        buildRequest({ headers: { connectionid: 'c-1' } as never }),
        buildResponse({ user: { uuid: 'u-1' } }),
        'push',
      )

      expect(send).toHaveBeenCalledWith({ ok: true })
    })

    it('decorates a client-originated websocket call', async () => {
      await buildProxy().callWebSocketServer(buildRequest(), buildResponse({ user: { uuid: 'u-1' } }), 'push')

      expect(send).toHaveBeenCalledWith(expect.objectContaining({ meta: expect.anything(), data: { ok: true } }))
    })
  })

  describe('downstream error handling', () => {
    it('retries a timed-out downstream call and succeeds on the retry', async () => {
      ;(httpClient.request as jest.Mock)
        .mockRejectedValueOnce({ code: 'ETIMEDOUT' })
        .mockResolvedValueOnce(serviceResponse())

      await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions')

      expect(httpClient.request).toHaveBeenCalledTimes(2)
      expect(timer.sleep).toHaveBeenCalledWith(50)
      expect(status).toHaveBeenCalledWith(200)
    })

    it('retries a 503 and a 504 from the downstream service', async () => {
      for (const responseStatus of [503, 504]) {
        jest.clearAllMocks()
        ;(httpClient.request as jest.Mock)
          .mockRejectedValueOnce({ response: { status: responseStatus } })
          .mockResolvedValueOnce(serviceResponse())

        await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions')

        expect(httpClient.request).toHaveBeenCalledTimes(2)
      }
    })

    it('gives up after 3 retries and reports the timeout to the client', async () => {
      ;(httpClient.request as jest.Mock).mockRejectedValue({ code: 'ETIMEDOUT' })

      await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions')

      expect(httpClient.request).toHaveBeenCalledTimes(4)
      expect(logger.error).toHaveBeenCalledWith(
        'Request to underlying service exhausted its retry budget.',
        expect.objectContaining({
          action: 'service-proxy.retry-exhausted',
          retryAttempt: 3,
        }),
      )
      expect(status).toHaveBeenCalledWith(500)
    })

    it('does NOT retry an error that reached the destination', async () => {
      ;(httpClient.request as jest.Mock).mockRejectedValue(new Error('ECONNRESET'))

      await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions')

      expect(httpClient.request).toHaveBeenCalledTimes(1)
      expect(status).toHaveBeenCalledWith(500)
      expect(send).toHaveBeenCalledWith({
        error: {
          tag: 'service-unavailable',
          message: 'The requested service is temporarily unavailable.',
        },
      })
    })

    it('logs a sanitized target URL together with the acting user', async () => {
      ;(httpClient.request as jest.Mock).mockRejectedValue(new Error('ECONNRESET'))

      await buildProxy().callAuthServer(buildRequest(), buildResponse({ user: { uuid: 'u-1' } }), 'sessions')

      expect(logger.error).toHaveBeenCalledWith(
        'Could not complete request on underlying service.',
        expect.objectContaining({
          action: 'service-proxy.request',
          endpoint: 'http://auth/sessions',
          method: 'POST',
          userId: 'u-1',
        }),
      )
    })

    it('keeps an axios error body and content-type private while preserving an upstream 5xx status', async () => {
      const error = new AxiosError('Request failed', '502')
      error.response = {
        status: 502,
        data: { error: 'bad gateway' },
        headers: { 'content-type': 'application/problem+json' },
      } as never
      ;(httpClient.request as jest.Mock).mockRejectedValue(error)

      await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions')

      expect(setHeader).not.toHaveBeenCalled()
      expect(status).toHaveBeenCalledWith(502)
      expect(send).toHaveBeenCalledWith({
        error: {
          tag: 'service-unavailable',
          message: 'The requested service is temporarily unavailable.',
        },
      })
    })

    it('never logs or returns auth, cookie, query, body, message, or circular axios data', async () => {
      const error: Record<string, unknown> = {
        name: 'AxiosError',
        code: 'ERR_BAD_RESPONSE',
        message: 'access-token-sentinel',
        response: {
          status: 503,
          data: {
            refreshToken: 'refresh-token-sentinel',
            content: 'encrypted-content-sentinel',
          },
          headers: { 'set-cookie': 'cookie-sentinel' },
        },
        config: {
          headers: {
            Authorization: 'Bearer access-token-sentinel',
            Cookie: 'cookie-sentinel',
          },
          url: 'http://auth/sessions?code_verifier=pkce-sentinel#fragment-sentinel',
        },
      }
      error.circular = error
      ;(httpClient.request as jest.Mock).mockRejectedValue(error)

      await buildProxy().callAuthServer(
        buildRequest({
          headers: {
            authorization: 'Bearer access-token-sentinel',
            cookie: 'sid=cookie-sentinel',
          } as never,
          query: { access_token: 'query-token-sentinel' } as never,
        }),
        buildResponse({ user: { uuid: 'u-1' } }),
        'sessions',
        { content: 'encrypted-content-sentinel' },
      )

      const serialized = JSON.stringify({
        logs: {
          error: logger.error.mock.calls,
          debug: logger.debug.mock.calls,
        },
        response: send.mock.calls,
      })
      for (const sentinel of [
        'access-token-sentinel',
        'refresh-token-sentinel',
        'encrypted-content-sentinel',
        'cookie-sentinel',
        'pkce-sentinel',
        'fragment-sentinel',
        'query-token-sentinel',
      ]) {
        expect(serialized).not.toContain(sentinel)
      }
    })

    it('does not send an envelope after an error response has already been written', async () => {
      ;(httpClient.request as jest.Mock).mockRejectedValue(new Error('ECONNRESET'))

      await buildProxy().callAuthServer(buildRequest(), buildResponse(), 'sessions')

      expect(send).toHaveBeenCalledTimes(1)
      expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ meta: expect.anything() }))
    })
  })
})
