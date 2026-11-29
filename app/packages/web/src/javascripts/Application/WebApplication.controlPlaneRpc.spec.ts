import { AuthenticatedRpcError } from '@/Services/SyncTransport/WebSocketSyncTransport'
import { WebApplication } from './WebApplication'

type TransportMock = {
  openAuthenticatedRpcStream: jest.Mock
}

function applicationWith(transport?: TransportMock): WebApplication {
  return {
    _webSocketSyncTransport: transport,
    getHost: { execute: () => ({ getValue: () => 'https://notes.example.test' }) },
    sessions: { getSession: () => ({ accessToken: 'session-token' }) },
    // The helpers under test are invoked off the prototype against this plain
    // object, so the private lane they delegate to has to be carried across too.
    controlPlaneRpc: (WebApplication.prototype as unknown as Record<string, unknown>).controlPlaneRpc,
  } as unknown as WebApplication
}

function get<T>(application: WebApplication, path: string): Promise<{ status: number; ok: boolean; data: T }> {
  return WebApplication.prototype.serverGetJsonRequest.call(application, path) as Promise<{
    status: number
    ok: boolean
    data: T
  }>
}

function post<T>(
  application: WebApplication,
  path: string,
  body: unknown,
): Promise<{ status: number; ok: boolean; data: T }> {
  return WebApplication.prototype.serverJsonRequest.call(application, path, body) as Promise<{
    status: number
    ok: boolean
    data: T
  }>
}

describe('WebApplication control-plane websocket RPC lane', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it.each([
    ['PUT', '/v1/admin/server-settings'],
    ['DELETE', '/v1/admin/email-delivery/queue/entry-1'],
    ['POST', '/v1/admin/invite-links'],
    ['PUT', '/v1/users/user-1/settings'],
  ] as const)('gives reviewed settings %s %s a unique mutation identity without HTTP', async (method, path) => {
    const transport: TransportMock = {
      openAuthenticatedRpcStream: jest.fn().mockResolvedValue({ status: 200, headers: {}, body: { ok: true } }),
    }
    const application = applicationWith(transport)
    globalThis.fetch = jest.fn()
    await (method === 'POST'
      ? post(application, path, { enabled: true })
      : WebApplication.prototype.serverJsonRequestWithMethod.call(application, path, method, { enabled: true }))
    await (method === 'POST'
      ? post(application, path, { enabled: true })
      : WebApplication.prototype.serverJsonRequestWithMethod.call(application, path, method, { enabled: true }))
    const [first, second] = transport.openAuthenticatedRpcStream.mock.calls.map(([request]) => request)
    expect(first.method).toBe(method)
    expect(first.idempotencyKey).toMatch(/^[a-f0-9-]{36}$/i)
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it.each([
    '/v1/web/search',
    '/v1/web/fetch',
    '/v1/assistant/subscription/start',
    '/v1/assistant/subscription/complete',
    '/v1/assistant/subscription/unpair',
    '/v1/assistant/subscription/unpair-all',
    '/v1/web/search?api=20240226',
  ])('gives each reviewed Assistant command its own socket request identity: %s', async (path) => {
    const transport: TransportMock = {
      openAuthenticatedRpcStream: jest.fn().mockResolvedValue({ status: 200, headers: {}, body: { ok: true } }),
    }
    globalThis.fetch = jest.fn()
    const application = applicationWith(transport)
    await post(application, path, {})
    await post(application, path, {})
    const keys = transport.openAuthenticatedRpcStream.mock.calls.map(([request]) => request.idempotencyKey)
    expect(keys[0]).toMatch(/^[a-f0-9-]{36}$/i)
    expect(keys[1]).not.toBe(keys[0])
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('does not give unrelated mutations an Assistant request identity', async () => {
    const transport: TransportMock = {
      openAuthenticatedRpcStream: jest.fn().mockResolvedValue({ status: 200, headers: {}, body: {} }),
    }
    await post(applicationWith(transport), '/v1/assistant/subscription/start-extra', {})
    expect(transport.openAuthenticatedRpcStream.mock.calls[0][0]).not.toHaveProperty('idempotencyKey')
  })

  it.each(['/v1/workflows/status', '/v1/admin/editor-policy', '/v1/admin/language-policy'])(
    'carries GET %s over the socket without issuing an HTTP request',
    async (path) => {
      const transport: TransportMock = {
        openAuthenticatedRpcStream: jest.fn().mockResolvedValue({
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: { enabled: true },
          transport: 'websocket',
        }),
      }
      globalThis.fetch = jest.fn()

      await expect(get(applicationWith(transport), path)).resolves.toEqual({
        status: 200,
        ok: true,
        data: { enabled: true },
      })
      expect(globalThis.fetch).not.toHaveBeenCalled()
      expect(transport.openAuthenticatedRpcStream).toHaveBeenCalledWith(
        expect.objectContaining({ method: 'GET', path }),
      )
    },
  )

  it('reports a non-2xx socket response as not ok rather than retrying over HTTP', async () => {
    const transport: TransportMock = {
      openAuthenticatedRpcStream: jest.fn().mockResolvedValue({
        status: 404,
        headers: {},
        body: {},
        transport: 'websocket',
      }),
    }
    globalThis.fetch = jest.fn()

    await expect(get(applicationWith(transport), '/v1/workflows/status')).resolves.toMatchObject({
      status: 404,
      ok: false,
    })
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('never routes the socket handshake through the socket it establishes', async () => {
    const transport: TransportMock = { openAuthenticatedRpcStream: jest.fn() }
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ capabilities: [] }),
    } as unknown as Response)

    await get(applicationWith(transport), '/v1/sockets/sync/capabilities')

    expect(transport.openAuthenticatedRpcStream).not.toHaveBeenCalled()
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it('falls back to HTTP when the socket proves no request bytes were sent', async () => {
    const transport: TransportMock = {
      openAuthenticatedRpcStream: jest
        .fn()
        .mockRejectedValue(new AuthenticatedRpcError('SOCKET_UNAVAILABLE', true, true)),
    }
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ enabled: true }),
    } as unknown as Response)
    globalThis.fetch = fetchMock

    await expect(get(applicationWith(transport), '/v1/workflows/status')).resolves.toMatchObject({
      status: 200,
      ok: true,
      data: { enabled: true },
    })
    expect(fetchMock).toHaveBeenCalledWith('https://notes.example.test/v1/workflows/status', expect.anything())
  })

  it('never replays an ambiguous or post-send mutation over HTTP', async () => {
    const transport: TransportMock = {
      openAuthenticatedRpcStream: jest.fn().mockRejectedValue(new AuthenticatedRpcError('WORKER_ERROR', true, false)),
    }
    globalThis.fetch = jest.fn()

    await expect(post(applicationWith(transport), '/v1/github/publish', { note: 'x' })).rejects.toMatchObject({
      code: 'WORKER_ERROR',
      safeToFallback: false,
    })
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  /**
   * The lane replays the Authorization header captured when the socket was
   * ticketed, and the worker scope deliberately survives an access-token
   * rotation — so a rotated session strands the lane while HTTP stays healthy.
   * Auth answers 498 while its cooldown window holds and 401 once it lapses,
   * and both used to surface as a dead admin pane reading "failed, check the
   * server logs" on a stack whose HTTP API was answering 200 the whole time.
   */
  it.each([401, 498])(
    'retries a control-plane GET over HTTP when the socket lane answers %i with its stranded credential',
    async (status) => {
      const transport: TransportMock = {
        openAuthenticatedRpcStream: jest.fn().mockResolvedValue({
          status,
          headers: {},
          body: { error: { tag: 'invalid-auth' } },
          transport: 'websocket',
        }),
      }
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ relays: [] }),
      } as unknown as Response)
      globalThis.fetch = fetchMock

      await expect(get(applicationWith(transport), '/v1/admin/email-delivery/relays')).resolves.toEqual({
        status: 200,
        ok: true,
        data: { relays: [] },
      })
      expect(transport.openAuthenticatedRpcStream).toHaveBeenCalledTimes(1)
      expect(fetchMock).toHaveBeenCalledWith(
        'https://notes.example.test/v1/admin/email-delivery/relays',
        expect.anything(),
      )
    },
  )

  it('still surfaces a 401 when the HTTP leg refuses the caller too, so a real auth failure is not masked', async () => {
    const transport: TransportMock = {
      openAuthenticatedRpcStream: jest.fn().mockResolvedValue({
        status: 401,
        headers: {},
        body: {},
        transport: 'websocket',
      }),
    }
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: { tag: 'invalid-auth' } }),
    } as unknown as Response)

    await expect(get(applicationWith(transport), '/v1/admin/sync-diagnostics')).resolves.toMatchObject({
      status: 401,
      ok: false,
    })
  })

  /**
   * The net has to stay narrow. A lane that authenticates correctly answers
   * every other status on its own authority, and quietly re-asking over HTTP
   * would hide a disagreement between the two transports rather than report it.
   */
  it.each([403, 404, 409, 500, 503])('answers %i from the socket without a second HTTP attempt', async (status) => {
    const transport: TransportMock = {
      openAuthenticatedRpcStream: jest.fn().mockResolvedValue({
        status,
        headers: {},
        body: { error: { message: 'from the lane' } },
        transport: 'websocket',
      }),
    }
    globalThis.fetch = jest.fn()

    await expect(get(applicationWith(transport), '/v1/admin/email-delivery/relays')).resolves.toMatchObject({
      status,
      ok: false,
      data: { error: { message: 'from the lane' } },
    })
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('never replays a mutation over HTTP on a 401, however the lane answered', async () => {
    const transport: TransportMock = {
      openAuthenticatedRpcStream: jest.fn().mockResolvedValue({
        status: 401,
        headers: {},
        body: {},
        transport: 'websocket',
      }),
    }
    globalThis.fetch = jest.fn()

    await expect(post(applicationWith(transport), '/v1/github/publish', { note: 'x' })).resolves.toMatchObject({
      status: 401,
      ok: false,
    })
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('uses HTTP unchanged when no socket transport is installed', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ enabled: false }),
    } as unknown as Response)
    globalThis.fetch = fetchMock

    await expect(get(applicationWith(undefined), '/v1/workflows/status')).resolves.toMatchObject({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  /**
   * The silent degradation, counted at the one `if` that performs it.
   *
   * These refusals leave no other trace anywhere: the socket stays open, note
   * syncing is unaffected, the caller gets its answer from HTTP and nothing reaches
   * the screen. A client that could not count them here could not report them at
   * all, which is the whole reason the admin pane's lane-degradation ledger exists.
   * Counted inside the branch rather than inferred from an RPC status elsewhere, so
   * the counter and the behaviour cannot drift apart.
   */
  it.each([401, 498])('records the %i refusal it just degraded to HTTP, against that status', async (status) => {
    const recordControlPlaneRejection = jest.fn()
    const transport = {
      openAuthenticatedRpcStream: jest.fn().mockResolvedValue({
        status,
        headers: {},
        body: {},
        transport: 'websocket',
      }),
      recordControlPlaneRejection,
    }
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ relays: [] }),
    } as unknown as Response)

    await get(applicationWith(transport as unknown as TransportMock), '/v1/admin/email-delivery/relays')

    expect(recordControlPlaneRejection).toHaveBeenCalledTimes(1)
    expect(recordControlPlaneRejection).toHaveBeenCalledWith(status)
  })

  it('records nothing for a status it did not degrade on', async () => {
    const recordControlPlaneRejection = jest.fn()
    const transport = {
      openAuthenticatedRpcStream: jest.fn().mockResolvedValue({
        status: 503,
        headers: {},
        body: {},
        transport: 'websocket',
      }),
      recordControlPlaneRejection,
    }
    globalThis.fetch = jest.fn()

    await get(applicationWith(transport as unknown as TransportMock), '/v1/admin/email-delivery/relays')

    expect(recordControlPlaneRejection).not.toHaveBeenCalled()
  })

  /**
   * A diagnostic counter must never be able to break the read it is counting. The
   * transport doubles in this file are hand-built objects with one method, and a
   * control-plane GET has to keep working against one.
   */
  it('degrades to HTTP unharmed against a transport that cannot record anything', async () => {
    const transport: TransportMock = {
      openAuthenticatedRpcStream: jest.fn().mockResolvedValue({
        status: 401,
        headers: {},
        body: {},
        transport: 'websocket',
      }),
    }
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ relays: [] }),
    } as unknown as Response)
    globalThis.fetch = fetchMock

    await expect(get(applicationWith(transport), '/v1/admin/email-delivery/relays')).resolves.toMatchObject({
      status: 200,
      ok: true,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
