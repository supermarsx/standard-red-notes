import { SYNC_API_RPC_REFUSAL_ERROR_NAME } from '@standard-red-notes/websocket-gateway'

import { LoopbackSyncApiRpcAdapter } from './LoopbackSyncApiRpcAdapter'

const identity = {
  userUuid: 'user-1',
  sessionUuid: 'session-1',
  deviceId: 'device-1',
  authorization: 'Bearer session-token',
}

describe('LoopbackSyncApiRpcAdapter', () => {
  it.each([
    ['PUT', '/v1/admin/server-settings'],
    ['POST', '/v1/mcp-tokens/presence'],
    ['POST', '/v1/client-health/report'],
    ['POST', '/v1/mcp-tokens/relay'],
    ['POST', '/v1/admin/email-delivery/test'],
    ['DELETE', '/v1/admin/invite-links/link-1'],
    ['PUT', '/v1/users/user-1/settings'],
    ['GET', '/v1/users/user-1/subscription-settings/file_upload_bytes_used'],
    ['GET', '/v1/sessions'],
    ['GET', '/v1/items/dc3dd910-2982-47d2-9cf6-6609c0ab75b3'],
  ] as const)(
    'routes reviewed settings %s %s through the existing authenticated HTTP middleware',
    async (method, path) => {
      const fetch = jest.fn(async () => Response.json({ accepted: true }))
      const adapter = new LoopbackSyncApiRpcAdapter({
        origin: 'http://127.0.0.1:3000',
        operations: ['API_RPC'],
        fetch: fetch as typeof globalThis.fetch,
      })
      const input = {
        identity,
        method,
        path,
        headers: {},
        body:
          method === 'GET'
            ? undefined
            : path === '/v1/mcp-tokens/relay'
              ? { action: 'take', bounded: true }
              : { enabled: true },
        idempotencyKey: method === 'GET' ? undefined : 'settings-once',
        stream: false,
      }
      expect((await adapter.execute(input, new AbortController().signal)).status).toBe(200)
      const calls = fetch.mock.calls as unknown as Array<[string, RequestInit]>
      expect(String(calls[0][0])).toBe(`http://127.0.0.1:3000${path}`)
      expect(calls[0][1].method).toBe(method)
      if (method !== 'GET') {
        await expect(
          adapter.execute({ ...input, idempotencyKey: undefined }, new AbortController().signal),
        ).rejects.toThrow()
        expect(fetch).toHaveBeenCalledTimes(1)
      }
    },
  )
  it.each(['acquire', 'renew', 'release'])(
    'permits only the exact keyed chat run-lease %s route',
    async (operation) => {
      const fetch = jest.fn(async () => Response.json({ accepted: true }))
      const adapter = new LoopbackSyncApiRpcAdapter({
        origin: 'http://127.0.0.1:3000',
        operations: ['API_RPC'],
        fetch: fetch as typeof globalThis.fetch,
      })
      const input = {
        identity,
        method: 'POST' as const,
        path: `/v1/assistant/chats/run-lease/${operation}`,
        headers: {},
        body: { chatId: 'legacy', requestId: 'request' },
        idempotencyKey: `lease-${operation}`,
        stream: false,
      }
      expect((await adapter.execute(input, new AbortController().signal)).status).toBe(200)
      await expect(
        adapter.execute({ ...input, path: `${input.path}/other` }, new AbortController().signal),
      ).rejects.toThrow()
      await expect(
        adapter.execute({ ...input, idempotencyKey: undefined }, new AbortController().signal),
      ).rejects.toThrow()
      expect(fetch).toHaveBeenCalledTimes(1)
    },
  )
  it.each([
    '/v1/web/search',
    '/v1/web/fetch',
    '/v1/web/research',
    '/v1/web/pdf',
    '/v1/assistant/telegram/pair',
    '/v1/assistant/telegram/reply',
    '/v1/assistant/subscription/start',
    '/v1/assistant/subscription/complete',
    '/v1/assistant/subscription/unpair',
    '/v1/assistant/subscription/unpair-all',
  ])('permits only the reviewed keyed AI POST: %s', async (path) => {
    const fetch = jest.fn(async () => Response.json({ accepted: true }))
    const adapter = new LoopbackSyncApiRpcAdapter({
      origin: 'http://127.0.0.1:3000',
      operations: ['API_RPC'],
      fetch: fetch as typeof globalThis.fetch,
    })
    const input = {
      identity,
      method: 'POST' as const,
      path,
      headers: {},
      body: {},
      idempotencyKey: 'ai-call-1',
      stream: false,
    }
    expect((await adapter.execute(input, new AbortController().signal)).status).toBe(200)
    for (const rejected of [
      { ...input, method: 'PUT' as const },
      { ...input, path: `${path}/other` },
      { ...input, path: `${path}-extra` },
      { ...input, idempotencyKey: undefined },
    ]) {
      await expect(adapter.execute(rejected, new AbortController().signal)).rejects.toThrow()
    }
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('permits only an idempotency-keyed authenticated POST on the activity route while keeping other session operations blocked', async () => {
    const fetch = jest.fn(async () => Response.json({ data: { active: true } }))
    const adapter = new LoopbackSyncApiRpcAdapter({
      origin: 'http://127.0.0.1:3000',
      operations: ['API_RPC'],
      fetch: fetch as typeof globalThis.fetch,
    })
    const input = {
      identity,
      method: 'POST' as const,
      path: '/v1/sessions/activity',
      headers: {},
      body: { device_id: 'profile' },
      idempotencyKey: 'heartbeat-1',
      stream: false,
    }
    expect((await adapter.execute(input, new AbortController().signal)).status).toBe(200)
    expect(fetch).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        method: 'POST',
        headers: expect.any(Headers),
      }),
    )
    expect(fetch.mock.calls[0][1].headers.get('idempotency-key')).toBe('heartbeat-1')
    for (const path of ['/v1/sessions/refresh', '/v1/sessions', '/v1/sessions/activity/other']) {
      await expect(adapter.execute({ ...input, path }, new AbortController().signal)).rejects.toMatchObject({
        code: 'RPC_PATH_FORBIDDEN',
      })
    }
    await expect(adapter.execute({ ...input, method: 'GET' }, new AbortController().signal)).rejects.toMatchObject({
      code: 'RPC_PATH_FORBIDDEN',
    })
    await expect(
      adapter.execute({ ...input, idempotencyKey: undefined }, new AbortController().signal),
    ).rejects.toThrow()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('rejects every non-loopback or path-bearing origin', () => {
    expect(
      () => new LoopbackSyncApiRpcAdapter({ origin: 'https://api.example.test', operations: ['API_RPC'] }),
    ).toThrow(/loopback/i)
    expect(
      () => new LoopbackSyncApiRpcAdapter({ origin: 'http://127.0.0.1:3000/prefix', operations: ['API_RPC'] }),
    ).toThrow(/loopback/i)
  })

  it('injects the ticket identity and durable attempt key into the canonical local request', async () => {
    const fetch = jest.fn(async () =>
      Response.json(
        { used: 2, limit: 10 },
        {
          headers: {
            'cache-control': 'private, no-store',
            'set-cookie': 'never-forward=1',
            'x-request-id': 'request-1',
          },
        },
      ),
    )
    const adapter = new LoopbackSyncApiRpcAdapter({
      origin: 'http://127.0.0.1:3000',
      operations: ['API_RPC', 'STREAM_ASSISTANT'],
      fetch: fetch as typeof globalThis.fetch,
    })

    await expect(
      adapter.execute(
        {
          identity,
          method: 'POST',
          path: '/v1/assistant/stream',
          headers: { accept: 'text/event-stream', 'content-type': 'application/json' },
          body: { messages: [] },
          idempotencyKey: 'attempt-1',
          stream: false,
        },
        new AbortController().signal,
      ),
    ).resolves.toEqual({
      status: 200,
      headers: {
        'cache-control': 'private, no-store',
        'content-type': 'application/json',
        'x-request-id': 'request-1',
      },
      body: { used: 2, limit: 10 },
    })

    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit]
    expect(url.toString()).toBe('http://127.0.0.1:3000/v1/assistant/stream')
    const headers = init.headers as Headers
    expect(headers.get('authorization')).toBe('Bearer session-token')
    expect(headers.get('idempotency-key')).toBe('attempt-1')
    expect(headers.get('x-standardnotes-transport')).toBe('websocket-rpc-v1')
    expect(init.body).toBe(JSON.stringify({ messages: [] }))
  })

  it('never double-routes durable item sync or session issuance', async () => {
    const fetch = jest.fn()
    const adapter = new LoopbackSyncApiRpcAdapter({
      origin: 'http://localhost:3000',
      operations: ['API_RPC'],
      fetch: fetch as typeof globalThis.fetch,
    })

    for (const path of ['/v1/items', '/v1/items/check-integrity', '/v1/sessions', '/v1/users']) {
      await expect(
        adapter.execute(
          { identity, method: 'POST', path, headers: {}, idempotencyKey: 'attempt-1', stream: false },
          new AbortController().signal,
        ),
      ).rejects.toMatchObject({ name: SYNC_API_RPC_REFUSAL_ERROR_NAME, code: 'RPC_PATH_FORBIDDEN' })
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('rejects arbitrary mutations even with an idempotency key and permits only reviewed POST routes', async () => {
    const fetch = jest.fn(async () => Response.json({ authorized: false }))
    const adapter = new LoopbackSyncApiRpcAdapter({
      origin: 'http://127.0.0.1:3000',
      operations: ['API_RPC', 'STREAM_ASSISTANT'],
      fetch: fetch as typeof globalThis.fetch,
    })

    for (const request of [
      { method: 'POST' as const, path: '/v1/workflows/status' },
      { method: 'PUT' as const, path: '/v1/assistant/stream' },
      { method: 'DELETE' as const, path: '/v1/collaboration/authorize' },
    ]) {
      await expect(
        adapter.execute(
          { ...request, identity, headers: {}, idempotencyKey: 'reviewed-attempt', stream: false },
          new AbortController().signal,
        ),
      ).rejects.toThrow(/unavailable/i)
    }

    await expect(
      adapter.execute(
        {
          identity,
          method: 'POST',
          path: '/v1/collaboration/authorize',
          headers: {},
          body: { noteUuid: 'note-1' },
          idempotencyKey: 'collaboration-attempt',
          stream: false,
        },
        new AbortController().signal,
      ),
    ).resolves.toMatchObject({ status: 200, body: { authorized: false } })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('returns response bytes as an async stream without buffering the provider response', async () => {
    const fetch = jest.fn(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('data: one\n\n'))
              controller.enqueue(new TextEncoder().encode('data: two\n\n'))
              controller.close()
            },
          }),
          { headers: { 'content-type': 'text/event-stream', 'set-cookie': 'hidden=1' } },
        ),
    )
    const adapter = new LoopbackSyncApiRpcAdapter({
      origin: 'http://[::1]:3000',
      operations: ['API_RPC', 'STREAM_ASSISTANT'],
      fetch: fetch as typeof globalThis.fetch,
    })
    const result = await adapter.execute(
      {
        identity,
        method: 'POST',
        path: '/v1/assistant/stream',
        headers: {},
        body: {},
        idempotencyKey: 'attempt-stream',
        stream: true,
      },
      new AbortController().signal,
    )
    const chunks: Uint8Array[] = []
    for await (const chunk of result.stream ?? []) {
      chunks.push(chunk)
    }
    expect(new TextDecoder().decode(Buffer.concat(chunks))).toBe('data: one\n\ndata: two\n\n')
    expect(result.headers).toEqual({ 'content-type': 'text/event-stream' })
  })
})

/**
 * The block-list is only load-bearing for GET. `isAllowedRpcRequest` already
 * restricts POST to two exact reviewed paths and refuses every other method, so
 * a test that asserts a forbidden path with POST proves nothing about the
 * block-list — which is precisely why the dead entries survived. Every case here
 * uses GET, and every path is the REAL route string taken from the controller
 * that mounts it.
 */
describe('LoopbackSyncApiRpcAdapter forbidden route families', () => {
  const adapterWithSpy = (): { adapter: LoopbackSyncApiRpcAdapter; fetch: jest.Mock } => {
    const fetch = jest.fn()
    return {
      adapter: new LoopbackSyncApiRpcAdapter({
        origin: 'http://127.0.0.1:3000',
        operations: ['API_RPC', 'STREAM_ASSISTANT'],
        fetch: fetch as unknown as typeof globalThis.fetch,
      }),
      fetch,
    }
  }

  /**
   * A refusal answers with its own closed-enum code. It used to throw a plain
   * Error, which the gateway reported as BACKEND_ERROR — the same code a dead
   * backend gets — so a blocked route and a broken service were indistinguishable
   * on the wire. Asserting the CODE here is also what keeps that from regressing:
   * a plain `toThrow(/unavailable/)` passed both before and after.
   *
   * The refused path is never echoed back. It arrives on a client frame, so every
   * case below also asserts it appears nowhere in the error.
   */
  const refusesGet = async (path: string): Promise<void> => {
    const { adapter, fetch } = adapterWithSpy()
    const error = await adapter
      .execute({ identity, method: 'GET', path, headers: {}, stream: false }, new AbortController().signal)
      .then(
        () => undefined,
        (reason: unknown) => reason,
      )

    expect(error).toMatchObject({ name: SYNC_API_RPC_REFUSAL_ERROR_NAME, code: 'RPC_PATH_FORBIDDEN' })
    expect(`${String((error as Error).message)} ${String((error as Error).stack)}`).not.toContain(path)
    expect(fetch).not.toHaveBeenCalled()
  }

  // Real route strings: SyncWebSocketController mounts @controller('/v1/sockets/sync')
  // with @httpGet('/capabilities') and @httpPost('/ticket') — SINGULAR — and
  // WebSocketsController mounts @controller('/v1/sockets') with '/tokens' and
  // '/connections'. The old list named '/v1/sockets/sync/tickets' and only
  // '/sockets/', so none of these were matched.
  it.each([
    '/v1/sockets/sync/ticket',
    '/v1/sockets/sync/capabilities',
    '/v1/sockets/tokens',
    '/v1/sockets/connections',
    '/sockets/tokens',
    '/sockets/sync/capabilities',
  ])('refuses the socket handshake route %s', refusesGet)

  // UsersController mounts these under @controller('/v1/users'). The old entry
  // was the bare '/v1/users' with no subtree match, so all of them were reachable.
  it.each([
    '/v1/users/user-1/mfa-secret',
    '/v1/users/user-1/params',
    '/v1/users/user-1/settings/mfa_secret',
    '/v1/users/user-1/attributes/credentials',
  ])('refuses the per-user credential route %s', refusesGet)

  it.each([
    '/v1/items',
    '/v1/items/item-1',
    '/v1/items/sync-command/command-1',
    '/v1/items/item-1/revisions',
    '/v1/login-params',
    '/v1/users',
  ])('keeps refusing the previously-listed route %s', refusesGet)

  // Express routes case-insensitively and non-strictly by default, so each of
  // these reaches the same controller as its canonical form.
  it.each([
    '/V1/Users/user-1/mfa-secret',
    '/v1/users/',
    '/v1//users//user-1',
    '/v1/%73ockets/tokens',
    '/v1/items/../users/user-1/mfa-secret',
  ])('refuses the equivalent form %s that reaches the same route', refusesGet)

  it('refuses a malformed percent-encoding rather than comparing it raw', async () => {
    await refusesGet('/v1/%ZZ')
  })

  // The other half of the contract: only a blocked ROUTE gets the refusal code.
  // A lane that was never negotiated, and a method the lane does not carry on an
  // otherwise permitted route, are not route-policy refusals and must not borrow
  // the code — otherwise it stops meaning anything.
  it.each([
    [
      'a lane that negotiated no API_RPC',
      { operations: [] as const, method: 'GET' as const, path: '/v1/workflows/status' },
    ],
    [
      'a method this lane does not carry',
      { operations: ['API_RPC'] as const, method: 'PUT' as const, path: '/v1/workflows/status' },
    ],
  ])('does not report a route refusal for %s', async (_case, request) => {
    const fetch = jest.fn()
    const adapter = new LoopbackSyncApiRpcAdapter({
      origin: 'http://127.0.0.1:3000',
      operations: [...request.operations],
      fetch: fetch as unknown as typeof globalThis.fetch,
    })
    const error = await adapter
      .execute(
        {
          identity,
          method: request.method,
          path: request.path,
          headers: {},
          idempotencyKey: 'attempt-1',
          stream: false,
        },
        new AbortController().signal,
      )
      .then(
        () => undefined,
        (reason: unknown) => reason,
      )

    expect(error).toBeInstanceOf(Error)
    expect((error as { name: string }).name).not.toBe(SYNC_API_RPC_REFUSAL_ERROR_NAME)
    expect(error).not.toHaveProperty('code')
    expect(fetch).not.toHaveBeenCalled()
  })

  // The guard against over-blocking: the families must not swallow the control
  // plane this lane exists to carry.
  it.each(['/v1/admin/sync-diagnostics', '/v1/workflows/status', '/v1/assistant/config', '/v1/subscription-invites'])(
    'still permits the control-plane read %s',
    async (path) => {
      const fetch = jest.fn(async () => Response.json({ ok: true }))
      const adapter = new LoopbackSyncApiRpcAdapter({
        origin: 'http://127.0.0.1:3000',
        operations: ['API_RPC'],
        fetch: fetch as unknown as typeof globalThis.fetch,
      })

      await expect(
        adapter.execute({ identity, method: 'GET', path, headers: {}, stream: false }, new AbortController().signal),
      ).resolves.toMatchObject({ status: 200 })
      expect(fetch).toHaveBeenCalledTimes(1)
    },
  )
})
