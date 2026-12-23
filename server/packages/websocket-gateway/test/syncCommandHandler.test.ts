import { describe, expect, it, vi } from 'vitest'

import { InMemorySyncAuthTicketStore } from '../src/auth.js'
import {
  InMemorySyncCommandLeaseRegistry,
  InMemorySyncSocketBudget,
  type SyncCommandLeaseRegistry,
  type SyncSocketBudget,
} from '../src/registry.js'
import {
  SyncCommandHandler,
  SyncCommandBackendRefusalError,
  type SyncApiRpcAdapter,
  type SyncCollaborationAuthorizationAdapter,
  type SyncCommandBackendAdapter,
  type SyncCommandHandlerOptions,
  type SyncCommandMetrics,
  type SyncLiveAuthorizationAdapter,
  type SyncSocket,
  type SyncInviteEventsAdapter,
} from '../src/syncCommandHandler.js'
import { DEFAULT_SYNC_WEBSOCKET_INGRESS_LIMITS } from '../src/gateway.js'
import { type SyncFilesAdapter } from '../src/filesSession.js'
import {
  encodeFileBinaryFrame,
  sha256Hex,
  MAX_FILE_BINARY_FRAME_BYTES,
  MAX_FILE_CHUNK_BYTES,
  MAX_FILE_TRANSFER_CREDIT_BYTES,
} from '../src/filesProtocol.js'
import {
  MAX_SYNC_BUFFERED_BYTES,
  MAX_SYNC_EGRESS_BUFFERED_BYTES,
  MAX_SYNC_QUEUED_BINARY_BYTES,
  MAX_SYNC_QUEUED_BINARY_FRAMES,
  MAX_SYNC_QUEUED_BYTES,
  MAX_SYNC_QUEUED_FRAMES,
  MAX_SYNC_FRAME_BYTES,
  MAX_SYNC_COMMITTED_FRAME_BYTES,
  MAX_SYNC_RESULT_BYTES,
  MAX_SYNC_RESUME_SEQUENCE,
  SYNC_RESULT_CHUNK_BYTES,
  SYNC_API_RPC_REFUSAL_ERROR_NAME,
  SyncApiRpcRefusalError,
  createSyncServerFrame,
  digestSyncCommandBody,
  parseSyncClientFrame,
  syncPayloadLength,
  type JsonObject,
} from '../src/syncProtocol.js'

class FakeSocket implements SyncSocket {
  bufferedAmount = 0
  throwOnSend = false
  throwOnClose = false
  readonly frames: JsonObject[] = []
  readonly closes: Array<{ code?: number; reason?: string }> = []

  send(data: string): void {
    if (this.throwOnSend) {
      throw new Error('socket send failed')
    }
    this.frames.push(JSON.parse(data) as JsonObject)
  }

  close(code?: number, reason?: string): void {
    if (this.throwOnClose) {
      throw new Error('socket close failed')
    }
    this.closes.push({ code, reason })
  }
}

function rawFrame(frame: JsonObject): string {
  return JSON.stringify(frame)
}

function authFrame(ticket: string, deviceId = 'device-1', resumeSequence?: number): JsonObject {
  const payload = { ticket, deviceId, ...(resumeSequence === undefined ? {} : { resumeSequence }) }
  return {
    version: 1,
    channel: 'sync',
    type: 'AUTH',
    requestId: 'auth-request',
    commandId: 'auth-command',
    sequence: 0,
    payloadLength: syncPayloadLength(payload),
    payload,
  }
}

function commandFrame(
  commandId: string,
  sequence: number,
  body: JsonObject = { api: '20200115', items: [] },
): JsonObject {
  const payload = { command: 'SYNC_ITEMS', body }
  return {
    version: 1,
    channel: 'sync',
    type: 'COMMAND',
    requestId: `request-${commandId}`,
    commandId,
    sequence,
    payloadLength: syncPayloadLength(payload),
    payload,
    digest: digestSyncCommandBody(body),
  }
}

function collaborationAuthorizationFrame(
  sequence: number,
  payload: JsonObject = {
    noteUuid: 'note-1',
    collaborationProtocolVersion: 3,
    epochDiscovery: true,
  },
  requestId = `collaboration-request-${sequence}`,
): JsonObject {
  return {
    version: 1,
    channel: 'sync',
    type: 'COLLABORATION_AUTHORIZE',
    requestId,
    commandId: `collaboration-command-${sequence}`,
    sequence,
    payloadLength: syncPayloadLength(payload),
    payload,
  }
}

function statusFrame(commandId: string, sequence: number, digest: string): JsonObject {
  return {
    version: 1,
    channel: 'sync',
    type: 'STATUS',
    requestId: `status-${commandId}`,
    commandId,
    sequence,
    payloadLength: 2,
    payload: {},
    digest,
  }
}

function pingFrame(sequence: number): JsonObject {
  return {
    version: 1,
    channel: 'sync',
    type: 'PING',
    requestId: 'ping-request',
    commandId: 'ping-command',
    sequence,
    payloadLength: 2,
    payload: {},
  }
}

function syncResultControl(sequence: number, reply?: JsonObject, index?: number): JsonObject {
  const payload = reply ? { index } : { enabled: true }
  return {
    version: 1,
    channel: 'sync',
    type: reply ? 'SYNC_RESULT_CREDIT' : 'SYNC_RESULT_CONFIG',
    requestId: reply?.requestId ?? 'sync-result-config',
    commandId: reply?.commandId ?? 'sync-result-config',
    sequence,
    payloadLength: syncPayloadLength(payload),
    payload,
    ...(reply ? { digest: reply.digest } : {}),
  }
}

function rpcFrame(
  sequence: number,
  overrides: Partial<{
    requestId: string
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
    path: string
    body: unknown
    stream: boolean
    initialCreditBytes: number
    deadlineMs: number
    idempotencyKey: string
  }> = {},
): JsonObject {
  const payload = {
    method: overrides.method ?? 'GET',
    path: overrides.path ?? '/v1/users/me',
    deadlineMs: overrides.deadlineMs ?? 30_000,
    initialCreditBytes: overrides.initialCreditBytes ?? 256 * 1024,
    stream: overrides.stream ?? false,
    ...(Object.hasOwn(overrides, 'body') ? { body: overrides.body } : {}),
    ...(overrides.idempotencyKey ? { idempotencyKey: overrides.idempotencyKey } : {}),
  }
  const requestId = overrides.requestId ?? `rpc-request-${sequence}`
  return {
    version: 1,
    channel: 'sync',
    type: 'RPC_REQUEST',
    requestId,
    commandId: requestId,
    sequence,
    payloadLength: syncPayloadLength(payload),
    payload,
  }
}

function rpcCreditFrame(sequence: number, targetRequestId: string, creditBytes: number): JsonObject {
  const payload = { targetRequestId, creditBytes }
  return {
    version: 1,
    channel: 'sync',
    type: 'RPC_CREDIT',
    requestId: `rpc-credit-${sequence}`,
    commandId: `rpc-credit-${sequence}`,
    sequence,
    payloadLength: syncPayloadLength(payload),
    payload,
  }
}

function rpcCancelFrame(sequence: number, targetRequestId: string): JsonObject {
  const payload = { targetRequestId }
  return {
    version: 1,
    channel: 'sync',
    type: 'RPC_CANCEL',
    requestId: `rpc-cancel-${sequence}`,
    commandId: `rpc-cancel-${sequence}`,
    sequence,
    payloadLength: syncPayloadLength(payload),
    payload,
  }
}

function inviteSubscribeFrame(sequence: number, cursor?: string, limit = 1): JsonObject {
  const payload = { ...(cursor === undefined ? {} : { cursor }), limit }
  return {
    version: 1,
    channel: 'sync',
    type: 'INVITE_SUBSCRIBE',
    requestId: 'invite-subscription',
    commandId: 'invite-subscription',
    sequence,
    payloadLength: syncPayloadLength(payload),
    payload,
  }
}

function inviteAckFrame(sequence: number, cursor: string): JsonObject {
  const payload = { cursor }
  return {
    version: 1,
    channel: 'sync',
    type: 'INVITE_ACK',
    requestId: `invite-ack-${sequence}`,
    commandId: `invite-ack-${sequence}`,
    sequence,
    payloadLength: syncPayloadLength(payload),
    payload,
  }
}

const optionalString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

// FakeSocket records frames as JsonObject (Record<string, unknown>), so `.payload` is
// unknown. Narrow it by checking, not asserting: a frame that never arrived or that
// carries a non-object payload fails here with a readable message instead of a
// downstream `undefined is not an object`.
const isJsonObject = (value: unknown): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

function payloadOf(frame: JsonObject | undefined): JsonObject {
  const payload = frame?.payload
  if (!isJsonObject(payload)) {
    throw new Error(`expected a frame with an object payload, got ${JSON.stringify(frame)}`)
  }
  return payload
}

function enqueue(handler: SyncCommandHandler, frame: JsonObject): void {
  const raw = rawFrame(frame)
  handler.enqueue(raw, Buffer.byteLength(raw))
}

// vi.fn() infers its implementation's return type before the assignment, so a bare
// `async () => ({ authorized: true })` widens to `{ authorized: boolean }` and no
// longer matches the discriminated union. Passing the adapter's own method type as
// the type argument contextually types the implementation instead, which keeps the
// literal discriminants and makes the compiler demand every partner field.
const allowAuthorization = (): SyncLiveAuthorizationAdapter => ({
  ready: () => true,
  authorize: vi.fn<SyncLiveAuthorizationAdapter['authorize']>(async () => ({ authorized: true })),
})

const committingBackend = (): SyncCommandBackendAdapter => ({
  ready: () => true,
  execute: vi.fn<SyncCommandBackendAdapter['execute']>(async (input) => ({
    digest: input.digest,
    payload: { saved: true },
  })),
  status: vi.fn<SyncCommandBackendAdapter['status']>(async (input) => ({
    status: 'COMMITTED',
    digest: input.digest,
    payload: { saved: true },
  })),
})

async function authenticatedHandler(
  options: {
    tickets?: InMemorySyncAuthTicketStore
    leases?: SyncCommandLeaseRegistry
    socket?: FakeSocket
    authorization?: SyncLiveAuthorizationAdapter
    backend?: SyncCommandBackendAdapter
    collaborationAuthorization?: SyncCollaborationAuthorizationAdapter
    apiRpc?: SyncApiRpcAdapter
    inviteEvents?: SyncInviteEventsAdapter
    requireSharedState?: boolean
    metrics?: SyncCommandMetrics
    deviceId?: string
    resumeSequence?: number
    backendTimeoutMs?: number
    maxBufferedBytes?: number
    trafficLimits?: SyncCommandHandlerOptions['trafficLimits']
    isEnabled?: () => boolean
    socketBudget?: SyncSocketBudget
    ownerId?: string
    leaseRenewIntervalMs?: number
    socketBudgetRenewIntervalMs?: number
    socketBudgetRenewRetryDelayMs?: number
    logRefusal?: SyncCommandHandlerOptions['logRefusal']
    collaborationRoomEpochResolver?: SyncCommandHandlerOptions['collaborationRoomEpochResolver']
    collaborationRoomEpochResolverTimeoutMs?: number
    files?: SyncFilesAdapter
  } = {},
): Promise<{ handler: SyncCommandHandler; socket: FakeSocket; tickets: InMemorySyncAuthTicketStore }> {
  const tickets = options.tickets ?? new InMemorySyncAuthTicketStore()
  const socket = options.socket ?? new FakeSocket()
  const deviceId = options.deviceId ?? 'device-1'
  const issued = await tickets.issue({
    userUuid: 'user-1',
    sessionUuid: 'session-1',
    deviceId,
    authorization: 'Bearer session-token',
  })
  const handler = new SyncCommandHandler({
    socket,
    ownerId: options.ownerId ?? `owner-${Math.random()}`,
    tickets,
    leases: options.leases ?? new InMemorySyncCommandLeaseRegistry(),
    socketBudget: options.socketBudget ?? new InMemorySyncSocketBudget(),
    authorization: options.authorization ?? allowAuthorization(),
    backend: options.backend ?? committingBackend(),
    collaborationAuthorization: options.collaborationAuthorization,
    apiRpc: options.apiRpc,
    inviteEvents: options.inviteEvents,
    requireSharedState: options.requireSharedState,
    metrics: options.metrics,
    isEnabled: options.isEnabled ?? (() => true),
    backendTimeoutMs: options.backendTimeoutMs,
    maxBufferedBytes: options.maxBufferedBytes,
    trafficLimits: options.trafficLimits,
    leaseRenewIntervalMs: options.leaseRenewIntervalMs,
    socketBudgetRenewIntervalMs: options.socketBudgetRenewIntervalMs,
    socketBudgetRenewRetryDelayMs: options.socketBudgetRenewRetryDelayMs,
    logRefusal: options.logRefusal,
    collaborationRoomEpochResolver: options.collaborationRoomEpochResolver,
    collaborationRoomEpochResolverTimeoutMs: options.collaborationRoomEpochResolverTimeoutMs,
    ...(options.files ? { files: options.files } : {}),
  })
  enqueue(handler, authFrame(issued.ticket, deviceId, options.resumeSequence))
  await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('AUTHENTICATED'))
  return { handler, socket, tickets }
}

describe('SyncCommandHandler', () => {
  it('also releases connection-owned RPC resources when a protocol failure closes the socket', async () => {
    const disconnect = vi.fn().mockResolvedValue(undefined)
    const { handler, socket } = await authenticatedHandler({
      apiRpc: {
        idempotencyScope: 'shared-durable',
        ready: () => true,
        operations: () => ['API_RPC'],
        execute: vi.fn(),
        disconnect,
      },
    })
    handler.enqueue('not json', 8)
    await vi.waitFor(() => expect(socket.closes).toHaveLength(1))
    await handler.stop()
    expect(disconnect).toHaveBeenCalledTimes(1)
  })
  it('releases connection-owned RPC resources once and waits for cleanup during shutdown', async () => {
    let complete!: () => void
    const disconnect = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve
        }),
    )
    const { handler } = await authenticatedHandler({
      apiRpc: {
        idempotencyScope: 'shared-durable',
        ready: () => true,
        operations: () => ['API_RPC'],
        execute: vi.fn(),
        disconnect,
      },
    })
    handler.disconnect()
    handler.disconnect()
    expect(disconnect).toHaveBeenCalledTimes(1)
    let stopped = false
    const stop = handler.stop().then(() => {
      stopped = true
    })
    await Promise.resolve()
    expect(stopped).toBe(false)
    complete()
    await stop
    expect(stopped).toBe(true)
  })
  it('reports a proved fence refusal without retaining an uncertain backend failure', async () => {
    const backend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn().mockRejectedValue(new SyncCommandBackendRefusalError('note-1')),
      status: vi.fn(),
    }
    const { handler, socket } = await authenticatedHandler({ backend })
    enqueue(handler, commandFrame('fence-refused', 1))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toMatchObject({ code: 'NOT_AUTHORIZED' }))
    expect(socket.frames.at(-1)?.payload).toMatchObject({
      refusalScope: 'collaboration-save-fence',
      refusedItems: ['note-1'],
    })
    expect(socket.frames.some((frame) => frame.type === 'COMMITTED')).toBe(false)
    expect(socket.closes).toHaveLength(0)
    await handler.stop()
  })
  it('rejects invalid distributed renewal intervals at construction', () => {
    const base = {
      socket: new FakeSocket(),
      ownerId: 'owner',
      tickets: new InMemorySyncAuthTicketStore(),
      leases: new InMemorySyncCommandLeaseRegistry(),
      socketBudget: new InMemorySyncSocketBudget(),
      authorization: allowAuthorization(),
      backend: committingBackend(),
      isEnabled: () => true,
    }
    expect(() => new SyncCommandHandler({ ...base, leaseRenewIntervalMs: 0 })).toThrow(/renewal interval/i)
    expect(() => new SyncCommandHandler({ ...base, socketBudgetRenewIntervalMs: 1.5 })).toThrow(/renewal interval/i)
    expect(() => new SyncCommandHandler({ ...base, socketBudgetRenewRetryDelayMs: 0 })).toThrow(/renewal interval/i)
    expect(() => new SyncCommandHandler({ ...base, collaborationRoomEpochResolverTimeoutMs: 0 })).toThrow(
      /resolver timeout/i,
    )
  })

  it('replays and live-delivers durable invite batches only after the exact prior cursor is acknowledged', async () => {
    const eventOne = {
      version: 1,
      eventId: '11111111-1111-4111-8111-111111111111',
      streamPosition: 'cursor-1',
      kind: 'shared-vault-invite',
      action: 'created',
      inviteUuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      sharedVaultUuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      occurredAt: 1,
    }
    const eventTwo = {
      version: 1,
      eventId: '22222222-2222-4222-8222-222222222222',
      streamPosition: 'cursor-2',
      kind: 'subscription-invite',
      action: 'updated',
      inviteUuid: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      occurredAt: 2,
    }
    const eventThree = {
      version: 1,
      eventId: '33333333-3333-4333-8333-333333333333',
      streamPosition: 'cursor-3',
      kind: 'subscription-invite',
      action: 'accepted',
      inviteUuid: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      occurredAt: 3,
    }
    const events = [eventOne, eventTwo]
    const listeners = new Set<() => void>()
    let authoritativeApplyCompleted = false
    const positions = new Map([
      ['cursor-0', 0],
      ['cursor-1', 1],
      ['cursor-2', 2],
      ['cursor-3', 3],
    ])
    const readAfter = vi.fn(async (_userUuid: string, cursor: string, limit: number) => {
      if (cursor === 'cursor-1') {
        expect(authoritativeApplyCompleted).toBe(true)
      }
      const after = positions.get(cursor) ?? 0
      const available = events.slice(after)
      const selected = available.slice(0, limit)
      return {
        previousCursor: cursor,
        events: selected,
        nextCursor: selected.at(-1)?.streamPosition ?? cursor,
        hasMore: available.length > selected.length,
      }
    })
    const inviteEvents: SyncInviteEventsAdapter = {
      distribution: 'shared',
      ready: () => true,
      tail: vi.fn(async () => `cursor-${events.length}`),
      readAfter,
      subscribeAvailability: vi.fn((_userUuid, listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }),
    }

    const { handler, socket } = await authenticatedHandler({ inviteEvents, requireSharedState: true })
    expect(socket.frames[0].payload).toMatchObject({ operations: ['SYNC_ITEMS', 'INVITE_EVENTS'] })

    enqueue(handler, inviteSubscribeFrame(1, 'cursor-0'))
    await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'INVITE_BATCH')).toHaveLength(1))
    expect(socket.frames.at(-1)?.payload).toMatchObject({
      previousCursor: 'cursor-0',
      events: [eventOne],
      nextCursor: 'cursor-1',
      hasMore: true,
    })
    expect(readAfter).toHaveBeenCalledTimes(1)
    expect(readAfter).toHaveBeenLastCalledWith('user-1', 'cursor-0', 1, expect.any(AbortSignal))

    for (const listener of listeners) {
      listener()
    }
    await Promise.resolve()
    expect(readAfter).toHaveBeenCalledTimes(1)
    expect(socket.frames.filter((frame) => frame.type === 'INVITE_BATCH')).toHaveLength(1)

    authoritativeApplyCompleted = true
    enqueue(handler, inviteAckFrame(2, 'cursor-1'))
    await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'INVITE_BATCH')).toHaveLength(2))
    expect(socket.frames.at(-1)?.payload).toMatchObject({
      previousCursor: 'cursor-1',
      events: [eventTwo],
      nextCursor: 'cursor-2',
      hasMore: false,
    })

    enqueue(handler, inviteAckFrame(3, 'cursor-2'))
    await vi.waitFor(() => expect(readAfter).toHaveBeenCalledTimes(3))
    expect(socket.frames.filter((frame) => frame.type === 'INVITE_BATCH')).toHaveLength(2)

    events.push(eventThree)
    for (const listener of listeners) {
      listener()
    }
    await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'INVITE_BATCH')).toHaveLength(3))
    expect(socket.frames.at(-1)?.payload).toMatchObject({
      previousCursor: 'cursor-2',
      events: [eventThree],
      nextCursor: 'cursor-3',
      hasMore: false,
    })

    handler.disconnect()
    expect(listeners.size).toBe(0)
  })

  it('strictly replays every membership and application-state invalidation shape', async () => {
    const sharedVaultUuid = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    const memberUserUuid = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    const membershipUuid = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    const inviteUuid = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
    const membershipDetails = [
      { action: 'invited', inviteUuid, role: 'write' },
      { action: 'accepted', membershipUuid, inviteUuid, role: 'write' },
      { action: 'joined', membershipUuid, role: 'read' },
      { action: 'left', membershipUuid },
      { action: 'revoked', membershipUuid },
      // `role-changed` carries the NEW role, which is the whole content of the event: a
      // member promoted read -> write (or demoted) learns of it only here.
      { action: 'role-changed', membershipUuid, role: 'write' },
    ]
    const membershipEvents = membershipDetails.map((details, index) => ({
      version: 1,
      eventId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      streamPosition: `cursor-${index + 1}`,
      kind: 'shared-vault-membership',
      sharedVaultUuid,
      memberUserUuid,
      revision: String(index + 1),
      occurredAt: index + 1,
      ...details,
    }))
    // Numbered to continue AFTER the membership events above; `membershipDetails.length`
    // rather than a literal, so adding a membership action cannot collide with these on
    // eventId or streamPosition (a duplicated stream position is rejected by the replay
    // validator, which looks exactly like the action being refused).
    const applicationEvents = ['updated', 'invalidated'].map((action, index) => ({
      version: 1,
      eventId: `00000000-0000-4000-8000-${String(index + membershipDetails.length + 1).padStart(12, '0')}`,
      streamPosition: `cursor-${index + membershipDetails.length + 1}`,
      kind: 'application-state',
      action,
      resource: index === 0 ? 'files-metadata' : 'account',
      ...(index === 0 ? { resourceUuid: sharedVaultUuid } : {}),
      revision: String(index + membershipDetails.length + 1),
      occurredAt: index + membershipDetails.length + 1,
    }))
    const finalCursor = `cursor-${membershipDetails.length + applicationEvents.length}`
    const events = [...membershipEvents, ...applicationEvents]
    const inviteEvents: SyncInviteEventsAdapter = {
      distribution: 'shared',
      ready: () => true,
      tail: vi.fn(async () => finalCursor),
      readAfter: vi.fn(async (_userUuid, cursor) => ({
        previousCursor: cursor,
        events,
        nextCursor: finalCursor,
        hasMore: false,
      })),
      subscribeAvailability: vi.fn(() => () => undefined),
    }

    const { handler, socket } = await authenticatedHandler({ inviteEvents, requireSharedState: true })
    enqueue(handler, inviteSubscribeFrame(1, 'cursor-0', events.length))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('INVITE_BATCH'))
    expect(socket.frames.at(-1)?.payload).toMatchObject({ events, nextCursor: finalCursor })
    handler.disconnect()
  })

  it('fails a live invite subscription with a retryable error when the store goes away, so the client re-subscribes', async () => {
    const metrics: SyncCommandMetrics = { increment: vi.fn() }
    let ready = true
    const listeners = new Set<() => void>()
    const unsubscribe = vi.fn(() => undefined)
    const inviteEvents: SyncInviteEventsAdapter = {
      distribution: 'shared',
      ready: () => ready,
      tail: vi.fn(async () => 'cursor-0'),
      readAfter: vi.fn(async (_userUuid, cursor) => ({
        previousCursor: cursor,
        events: [],
        nextCursor: cursor,
        hasMore: false,
      })),
      subscribeAvailability: vi.fn((_userUuid, listener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
          unsubscribe()
        }
      }),
    }
    const { handler, socket } = await authenticatedHandler({ inviteEvents, requireSharedState: true, metrics })
    enqueue(handler, inviteSubscribeFrame(1, 'cursor-0'))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('INVITE_READY'))
    expect(listeners.size).toBe(1)
    expect(inviteEvents.readAfter).toHaveBeenCalledTimes(1)

    // The store (or its bus) leaves ready under the live subscription; the next
    // wake-up used to be skipped silently, leaving the client subscribed to
    // nothing. A retryable error is what makes it send a fresh INVITE_SUBSCRIBE,
    // which is the only thing that re-issues a rejected SUBSCRIBE on the bus.
    ready = false
    for (const listener of [...listeners]) {
      listener()
    }
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'INVITE_STORE_UNAVAILABLE', retryable: true })
    expect(metrics.increment).toHaveBeenCalledWith('invite_events', 'unavailable')
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    expect(listeners.size).toBe(0)
    // The unready store was never read.
    expect(inviteEvents.readAfter).toHaveBeenCalledTimes(1)
    // The socket itself is untouched: a fresh INVITE_SUBSCRIBE re-arms the stream.
    expect(socket.closes).toHaveLength(0)
    ready = true
    enqueue(handler, inviteSubscribeFrame(2, 'cursor-0'))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('INVITE_READY'))
    expect(listeners.size).toBe(1)
    handler.disconnect()
  })

  it.each([
    ['an extra field', { extra: true }],
    ['binary-shaped data', Buffer.from('not-json')],
  ])('fails closed when an application-state replay contains %s', async (_label, invalidValue) => {
    const validEvent = {
      version: 1,
      eventId: '11111111-1111-4111-8111-111111111111',
      streamPosition: 'cursor-1',
      kind: 'application-state',
      action: 'updated',
      resource: 'items',
      revision: '1',
      occurredAt: 1,
    }
    const event = Buffer.isBuffer(invalidValue) ? invalidValue : { ...validEvent, ...invalidValue }
    const inviteEvents: SyncInviteEventsAdapter = {
      distribution: 'shared',
      ready: () => true,
      tail: vi.fn(async () => 'cursor-1'),
      readAfter: vi.fn(async (_userUuid, cursor) => ({
        previousCursor: cursor,
        events: [event as unknown as JsonObject],
        nextCursor: 'cursor-1',
        hasMore: false,
      })),
      subscribeAvailability: vi.fn(() => () => undefined),
    }

    const { handler, socket } = await authenticatedHandler({ inviteEvents, requireSharedState: true })
    enqueue(handler, inviteSubscribeFrame(1, 'cursor-0'))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(socket.frames.at(-1)?.payload).toMatchObject({ code: 'INVITE_STORE_UNAVAILABLE' })
    expect(socket.frames.some((frame) => frame.type === 'INVITE_BATCH')).toBe(false)
    handler.disconnect()
  })

  it('rejects every malformed durable invite replay boundary before exposing event metadata', async () => {
    const sharedInvite = {
      version: 1,
      eventId: '11111111-1111-4111-8111-111111111111',
      streamPosition: 'cursor-1',
      kind: 'shared-vault-invite',
      action: 'created',
      inviteUuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      sharedVaultUuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      occurredAt: 1,
    }
    const subscriptionInvite = {
      version: 1,
      eventId: '22222222-2222-4222-8222-222222222222',
      streamPosition: 'cursor-1',
      kind: 'subscription-invite',
      action: 'updated',
      inviteUuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      occurredAt: 1,
    }
    const acceptedMembership = {
      version: 1,
      eventId: '33333333-3333-4333-8333-333333333333',
      streamPosition: 'cursor-1',
      kind: 'shared-vault-membership',
      action: 'accepted',
      sharedVaultUuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      memberUserUuid: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      membershipUuid: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      inviteUuid: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      role: 'write',
      revision: '1',
      occurredAt: 1,
    }
    const invitedMembership = {
      ...acceptedMembership,
      action: 'invited',
      membershipUuid: undefined,
    }
    const leftMembership = {
      ...acceptedMembership,
      action: 'left',
      inviteUuid: undefined,
      role: undefined,
    }
    /**
     * `role-changed` is a known action again, emitted by the syncing-server's
     * `UpdateSharedVaultUserPermission`. The well-formed shape is relayed (see the batch
     * test above); what stays malformed is a role-LESS one -- an event claiming a
     * permission changed without saying to what -- and one carrying an invite, since
     * nobody invited anybody.
     */
    const roleChangedMembership = {
      ...acceptedMembership,
      action: 'role-changed',
      inviteUuid: undefined,
    }
    const applicationState = {
      version: 1,
      eventId: '44444444-4444-4444-8444-444444444444',
      streamPosition: 'cursor-1',
      kind: 'application-state',
      action: 'updated',
      resource: 'items',
      revision: '1',
      occurredAt: 1,
    }
    const replayWith = (event: unknown): unknown => ({
      previousCursor: 'cursor-0',
      events: [event],
      nextCursor: 'cursor-1',
      hasMore: false,
    })
    const malformedEvents: unknown[] = [
      null,
      [],
      'event',
      { ...sharedInvite, version: 2 },
      { ...sharedInvite, eventId: 1 },
      { ...sharedInvite, eventId: 'invalid' },
      { ...sharedInvite, streamPosition: 1 },
      { ...sharedInvite, streamPosition: '' },
      { ...sharedInvite, streamPosition: 'x'.repeat(2_049) },
      { ...sharedInvite, occurredAt: 1.5 },
      { ...sharedInvite, occurredAt: 0 },
      { ...sharedInvite, kind: 1 },
      { ...sharedInvite, kind: 'unknown' },
      { ...sharedInvite, extra: true },
      { ...sharedInvite, action: 1 },
      { ...sharedInvite, action: 'unknown' },
      { ...sharedInvite, inviteUuid: 1 },
      { ...sharedInvite, inviteUuid: 'invalid' },
      { ...sharedInvite, sharedVaultUuid: undefined },
      { ...subscriptionInvite, extra: true },
      { ...subscriptionInvite, action: 1 },
      { ...subscriptionInvite, action: 'unknown' },
      { ...subscriptionInvite, inviteUuid: undefined },
      { ...acceptedMembership, extra: true },
      { ...acceptedMembership, action: 1 },
      { ...acceptedMembership, action: 'unknown' },
      { ...acceptedMembership, sharedVaultUuid: 'invalid' },
      { ...acceptedMembership, memberUserUuid: undefined },
      { ...acceptedMembership, revision: 1 },
      { ...acceptedMembership, revision: '0' },
      { ...acceptedMembership, membershipUuid: undefined },
      { ...acceptedMembership, inviteUuid: undefined },
      { ...acceptedMembership, role: undefined },
      { ...invitedMembership, membershipUuid: acceptedMembership.membershipUuid },
      { ...invitedMembership, inviteUuid: undefined },
      { ...invitedMembership, role: undefined },
      { ...leftMembership, inviteUuid: acceptedMembership.inviteUuid },
      { ...leftMembership, role: 'read' },
      { ...roleChangedMembership, role: undefined },
      { ...roleChangedMembership, inviteUuid: acceptedMembership.inviteUuid },
      { ...roleChangedMembership, membershipUuid: undefined },
      { ...roleChangedMembership, role: 'owner' },
      { ...applicationState, extra: true },
      { ...applicationState, action: 1 },
      { ...applicationState, action: 'unknown' },
      { ...applicationState, resource: 1 },
      { ...applicationState, resource: 'unknown' },
      { ...applicationState, resourceUuid: 1 },
      { ...applicationState, resourceUuid: 'invalid' },
      { ...applicationState, revision: undefined },
      { ...applicationState, revision: '0' },
    ]
    const malformedReplays: unknown[] = [
      null,
      [],
      'replay',
      { previousCursor: 'wrong', events: [], nextCursor: 'cursor-0', hasMore: false },
      { previousCursor: 'cursor-0', events: [], nextCursor: 1, hasMore: false },
      { previousCursor: 'cursor-0', events: [], nextCursor: '', hasMore: false },
      { previousCursor: 'cursor-0', events: [], nextCursor: 'x'.repeat(2_049), hasMore: false },
      { previousCursor: 'cursor-0', events: {}, nextCursor: 'cursor-0', hasMore: false },
      {
        previousCursor: 'cursor-0',
        events: [sharedInvite, sharedInvite, sharedInvite],
        nextCursor: 'cursor-1',
        hasMore: false,
      },
      { previousCursor: 'cursor-0', events: [], nextCursor: 'cursor-0', hasMore: 'false' },
      { previousCursor: 'cursor-0', events: [], nextCursor: 'cursor-other', hasMore: false },
      { previousCursor: 'cursor-0', events: [], nextCursor: 'cursor-0', hasMore: true },
      {
        previousCursor: 'cursor-0',
        events: [sharedInvite, { ...subscriptionInvite, eventId: '55555555-5555-4555-8555-555555555555' }],
        nextCursor: 'cursor-1',
        hasMore: false,
      },
      { previousCursor: 'cursor-0', events: [sharedInvite], nextCursor: 'cursor-other', hasMore: false },
      ...malformedEvents.map(replayWith),
    ]
    let replayIndex = 0
    const readAfter = vi.fn(async () => malformedReplays[replayIndex++] as never)
    const inviteEvents: SyncInviteEventsAdapter = {
      distribution: 'shared',
      ready: () => true,
      tail: vi.fn(async () => 'cursor-tail'),
      readAfter,
      subscribeAvailability: vi.fn(() => () => undefined),
    }
    const { handler, socket } = await authenticatedHandler({ inviteEvents, requireSharedState: true })

    for (const [index] of malformedReplays.entries()) {
      enqueue(handler, inviteSubscribeFrame(index + 1, 'cursor-0', 2))
      await vi.waitFor(() => expect(readAfter).toHaveBeenCalledTimes(index + 1))
      await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'ERROR')).toHaveLength(index + 1))
      expect(socket.frames.at(-1)?.payload).toMatchObject({ code: 'INVITE_STORE_UNAVAILABLE' })
    }

    expect(socket.frames.some((frame) => frame.type === 'INVITE_BATCH')).toBe(false)
    handler.disconnect()
  })

  it('requires authoritative bootstrap before subscribing and fails closed on an invalid invite ACK', async () => {
    const listeners = new Set<() => void>()
    const inviteEvents: SyncInviteEventsAdapter = {
      distribution: 'shared',
      ready: () => true,
      tail: vi.fn(async () => 'cursor-tail'),
      readAfter: vi.fn(async (_userUuid, cursor) => ({
        previousCursor: cursor,
        events: [
          {
            version: 1,
            eventId: '11111111-1111-4111-8111-111111111111',
            streamPosition: 'cursor-1',
            kind: 'subscription-invite',
            action: 'created',
            inviteUuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            occurredAt: 1,
          },
        ],
        nextCursor: 'cursor-1',
        hasMore: false,
      })),
      subscribeAvailability: vi.fn((_userUuid, listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }),
    }
    const bootstrap = await authenticatedHandler({ inviteEvents, requireSharedState: true })
    enqueue(bootstrap.handler, inviteSubscribeFrame(1))
    await vi.waitFor(() => expect(bootstrap.socket.frames.at(-1)?.type).toBe('INVITE_RECONCILE'))
    expect(bootstrap.socket.frames.at(-1)?.payload).toEqual({
      reason: 'BOOTSTRAP_REQUIRED',
      cursor: 'cursor-tail',
    })
    expect(inviteEvents.readAfter).not.toHaveBeenCalled()
    expect(inviteEvents.subscribeAvailability).not.toHaveBeenCalled()

    const invalidAck = await authenticatedHandler({ inviteEvents, requireSharedState: true })
    enqueue(invalidAck.handler, inviteSubscribeFrame(1, 'cursor-0'))
    await vi.waitFor(() => expect(invalidAck.socket.frames.at(-1)?.type).toBe('INVITE_BATCH'))
    enqueue(invalidAck.handler, inviteAckFrame(2, 'cursor-wrong'))
    await vi.waitFor(() => expect(invalidAck.socket.closes).toHaveLength(1))
    expect(invalidAck.socket.frames.at(-1)?.payload).toMatchObject({ code: 'INVITE_ACK_INVALID' })
    expect(listeners.size).toBe(0)

    bootstrap.handler.disconnect()
  })

  it('enforces the first-frame auth deadline', async () => {
    const socket = new FakeSocket()
    const metrics = { increment: vi.fn() }
    new SyncCommandHandler({
      socket,
      ownerId: 'owner',
      tickets: new InMemorySyncAuthTicketStore(),
      leases: new InMemorySyncCommandLeaseRegistry(),
      socketBudget: new InMemorySyncSocketBudget(),
      authorization: allowAuthorization(),
      backend: committingBackend(),
      isEnabled: () => true,
      authDeadlineMs: 5,
      metrics,
    })

    await vi.waitFor(() => expect(socket.closes.at(-1)?.code).toBe(1008))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'AUTH_TIMEOUT', retryable: false })
    expect(metrics.increment).toHaveBeenCalledWith('auth', 'timeout')
  })

  it('rejects non-AUTH first frames, malformed frames, and disabled adapters', async () => {
    const build = (isEnabled = true, authorization = allowAuthorization()) => {
      const socket = new FakeSocket()
      const handler = new SyncCommandHandler({
        socket,
        ownerId: 'owner',
        tickets: new InMemorySyncAuthTicketStore(),
        leases: new InMemorySyncCommandLeaseRegistry(),
        socketBudget: new InMemorySyncSocketBudget(),
        authorization,
        backend: committingBackend(),
        isEnabled: () => isEnabled,
      })
      return { socket, handler }
    }

    const authRequired = build()
    enqueue(authRequired.handler, pingFrame(0))
    await vi.waitFor(() =>
      expect(authRequired.socket.frames.at(-1)?.payload).toEqual({ code: 'AUTH_REQUIRED', retryable: false }),
    )

    const malformed = build()
    malformed.handler.enqueue('{', 1)
    await vi.waitFor(() =>
      expect(malformed.socket.frames.at(-1)?.payload).toEqual({ code: 'MALFORMED_JSON', retryable: false }),
    )

    // 1013 "try again later", not 1012 "service restart": nothing is
    // restarting. The lane is switched off, or one of the fleet-shared stores
    // it needs to ADMIT a socket was not ready, and the client's move is to
    // re-ticket later. The reason string and the SYNC_DISABLED error frame are
    // unchanged, and `syncCloseFallbackReason` handles 1012 and 1013 in one
    // arm, so this is a truthfulness fix with no client-visible change.
    const disabled = build(false)
    enqueue(disabled.handler, pingFrame(0))
    await vi.waitFor(() => expect(disabled.socket.closes.at(-1)?.code).toBe(1013))
    expect(disabled.socket.frames.at(-1)?.payload).toEqual({ code: 'SYNC_DISABLED', retryable: true })

    const adapterNotReady = build(true, { ready: () => false, authorize: vi.fn() })
    enqueue(adapterNotReady.handler, pingFrame(0))
    await vi.waitFor(() => expect(adapterNotReady.socket.closes.at(-1)?.code).toBe(1013))
  })

  it('fails over with a retryable signal when shared authentication state disappears mid-frame', async () => {
    const socket = new FakeSocket()
    const handler = new SyncCommandHandler({
      socket,
      ownerId: 'owner',
      tickets: {
        distribution: 'shared',
        ready: () => true,
        issue: vi.fn(async () => {
          throw new Error('not used')
        }),
        consume: vi.fn(async () => {
          throw new Error('redis outage')
        }),
      },
      leases: new InMemorySyncCommandLeaseRegistry(),
      socketBudget: new InMemorySyncSocketBudget(),
      authorization: allowAuthorization(),
      backend: committingBackend(),
      isEnabled: () => true,
    })
    enqueue(handler, authFrame('x'.repeat(43)))
    await vi.waitFor(() => expect(socket.closes.at(-1)?.code).toBe(1013))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'SYNC_DISABLED', retryable: true })
    await handler.stop()
  })

  it('bounds queued input and ignores work after closure', async () => {
    const socket = new FakeSocket()
    const handler = new SyncCommandHandler({
      socket,
      ownerId: 'owner',
      tickets: new InMemorySyncAuthTicketStore(),
      leases: new InMemorySyncCommandLeaseRegistry(),
      socketBudget: new InMemorySyncSocketBudget(),
      authorization: allowAuthorization(),
      backend: committingBackend(),
      isEnabled: () => true,
      maxQueuedFrames: 1,
    })
    handler.enqueue('{}', -1)
    await vi.waitFor(() => expect(socket.closes.at(-1)?.code).toBe(1013))
    const frameCount = socket.frames.length
    handler.enqueue('{}', 2)
    handler.disconnect()
    expect(socket.frames).toHaveLength(frameCount)
  })

  it('applies live queue-frame changes without relaxing the retained byte bound', async () => {
    const limits = { maxQueuedFrames: 2, maxQueuedBytes: 512 * 1024 }
    const { handler, socket } = await authenticatedHandler({ trafficLimits: () => limits })
    const ping = (sequence: number) =>
      JSON.stringify({
        version: 1,
        channel: 'sync',
        type: 'PING',
        requestId: `live-queue-${sequence}`,
        commandId: `live-queue-${sequence}`,
        sequence,
        payloadLength: 2,
        payload: {},
      })
    handler.enqueue(ping(1), 1024)
    handler.enqueue(ping(2), 1024)
    limits.maxQueuedFrames = 4
    handler.enqueue(ping(3), 1024)
    handler.enqueue(ping(4), 1024)
    expect(socket.closes).toEqual([])
    handler.enqueue(ping(5), 1024)
    expect(socket.closes).toEqual([{ code: 1013, reason: 'Sync command queue is full.' }])
    handler.disconnect()
  })

  it.each(['complete', 'gap', 'tamper'])('validates a segmented upload before durable dispatch (%s)', async (mode) => {
    const { handler, socket } = await authenticatedHandler()
    const body = { api: '20240226', items: [{ content: 'x'.repeat(600_000) }] }
    const command = commandFrame('large', 1, body)
    const data = JSON.stringify(body)
    const size = 96 * 1024
    const total = Math.ceil(data.length / size)
    for (let index = 0; index < total; index++) {
      const payload = {
        index: mode === 'gap' && index === 1 ? 2 : index,
        total,
        data: data.slice(index * size, (index + 1) * size),
      }
      if (mode === 'tamper' && index === 1) {
        payload.data = 'y' + payload.data.slice(1)
      }
      enqueue(handler, {
        ...command,
        type: 'SYNC_COMMAND_PART',
        sequence: index + 1,
        payload,
        payloadLength: syncPayloadLength(payload),
      })
    }
    await vi.waitFor(() =>
      expect(socket.frames.some((f) => f.type === 'COMMITTED') || socket.closes.length > 0).toBe(true),
    )
    expect(socket.frames.filter((f) => f.type === 'ACCEPTED')).toHaveLength(mode === 'complete' ? 1 : 0)
    expect(socket.frames.filter((f) => f.type === 'COMMITTED')).toHaveLength(mode === 'complete' ? 1 : 0)
    handler.disconnect()
  })

  it('authenticates once and emits the frozen ACCEPTED then COMMITTED payloads', async () => {
    const { handler, socket } = await authenticatedHandler()
    const command = commandFrame('command-1', 1)
    enqueue(handler, command)

    await vi.waitFor(() => expect(socket.frames.map((frame) => frame.type)).toContain('COMMITTED'))
    expect(socket.frames[0].payload).toEqual({
      capability: 'ws-sync',
      protocolVersion: 1,
      operations: ['SYNC_ITEMS'],
      nextClientSequence: 1,
      syncResultChunks: true,
      syncCommandParts: true,
    })
    expect(socket.frames[1]).toMatchObject({
      type: 'ACCEPTED',
      digest: command.digest,
      payload: { status: 'ACCEPTED' },
    })
    expect(socket.frames[2]).toMatchObject({
      type: 'COMMITTED',
      digest: command.digest,
      payload: { status: 'COMMITTED', result: { saved: true } },
    })
    expect(JSON.stringify(socket.frames[2])).toBe(
      JSON.stringify(
        createSyncServerFrame({
          type: 'COMMITTED',
          requestId: command.requestId as string,
          commandId: command.commandId as string,
          sequence: 3,
          payload: { status: 'COMMITTED', result: { saved: true } },
          digest: command.digest as string,
        }),
      ),
    )
    handler.disconnect()
  })

  // -------------------------------------------------------------------------
  // SYNC_ITEMS is the ONLY capability that depends on the durable command
  // backend. These cover the socket that opens without it: every other lane
  // negotiates normally and the client syncs over HTTP, instead of the whole
  // socket closing and dropping five gRPC-independent capabilities with it.
  // -------------------------------------------------------------------------
  const unreadyBackend = (): SyncCommandBackendAdapter => ({
    ready: () => false,
    execute: vi.fn<SyncCommandBackendAdapter['execute']>(async () => {
      throw new Error('the durable backend must never be entered when it is unready')
    }),
    status: vi.fn<SyncCommandBackendAdapter['status']>(async () => {
      throw new Error('the durable backend must never be entered when it is unready')
    }),
  })

  it('withholds SYNC_ITEMS when the durable backend is unready, and still negotiates the rest', async () => {
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC', 'STREAM_ASSISTANT'],
      execute: vi.fn(),
    }
    const collaborationAuthorization = {
      collaborationAuthorizationReady: () => true,
      authorizeCollaboration: vi.fn(),
    } as unknown as SyncCollaborationAuthorizationAdapter

    const { handler, socket } = await authenticatedHandler({
      backend: unreadyBackend(),
      apiRpc,
      collaborationAuthorization,
    })

    expect(socket.frames[0].type).toBe('AUTHENTICATED')
    expect(socket.frames[0].payload).toEqual({
      capability: 'ws-sync',
      protocolVersion: 1,
      operations: ['AUTHORIZE_COLLABORATION', 'API_RPC', 'STREAM_ASSISTANT'],
      nextClientSequence: 1,
      syncResultChunks: true,
      syncCommandParts: true,
    })
    expect(socket.closes).toHaveLength(0)
    handler.disconnect()
  })

  it('keeps the advertised list byte-identical when the durable backend IS ready', async () => {
    // The protection for every deployment NOT affected by this change: making
    // SYNC_ITEMS conditional must not reorder or drop anything when the durable
    // port is bound, which is the state a gRPC-configured gateway runs in.
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC', 'STREAM_ASSISTANT'],
      execute: vi.fn(),
    }
    const collaborationAuthorization = {
      collaborationAuthorizationReady: () => true,
      authorizeCollaboration: vi.fn(),
    } as unknown as SyncCollaborationAuthorizationAdapter

    const { handler, socket } = await authenticatedHandler({ apiRpc, collaborationAuthorization })

    expect(socket.frames[0].payload).toEqual({
      capability: 'ws-sync',
      protocolVersion: 1,
      operations: ['SYNC_ITEMS', 'AUTHORIZE_COLLABORATION', 'API_RPC', 'STREAM_ASSISTANT'],
      nextClientSequence: 1,
      syncResultChunks: true,
      syncCommandParts: true,
    })
    handler.disconnect()
  })

  it('refuses a COMMAND with OPERATION_UNAVAILABLE without taking a lease or closing the socket', async () => {
    const leases = new InMemorySyncCommandLeaseRegistry()
    const acquire = vi.spyOn(leases, 'acquire')
    const backend = unreadyBackend()
    const { handler, socket } = await authenticatedHandler({ backend, leases })

    enqueue(handler, commandFrame('command-1', 1))

    await vi.waitFor(() => expect(socket.frames.map((frame) => frame.type)).toContain('ERROR'))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'OPERATION_UNAVAILABLE', retryable: true })
    // A socket that never advertised SYNC_ITEMS must not be able to reserve
    // durable-command leases, so the refusal precedes lease acquisition.
    expect(acquire).not.toHaveBeenCalled()
    expect(backend.execute).not.toHaveBeenCalled()
    // Non-fatal: the invite, collaboration, RPC and files lanes stay usable.
    expect(socket.closes).toHaveLength(0)
    handler.disconnect()
  })

  it('refuses a STATUS with OPERATION_UNAVAILABLE without entering the backend', async () => {
    const backend = unreadyBackend()
    const { handler, socket } = await authenticatedHandler({ backend })

    enqueue(handler, statusFrame('command-1', 1, 'a'.repeat(64)))

    await vi.waitFor(() => expect(socket.frames.map((frame) => frame.type)).toContain('ERROR'))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'OPERATION_UNAVAILABLE', retryable: true })
    expect(backend.status).not.toHaveBeenCalled()
    expect(socket.closes).toHaveLength(0)
    handler.disconnect()
  })

  it('discovers an opaque epoch without a capability, then grants once for the exact one-use challenge', async () => {
    const roomEpoch = 'room_epoch_00000001'
    const securityEpoch = 'security_epoch_0001'
    const authorizeCollaboration = vi.fn<SyncCollaborationAuthorizationAdapter['authorizeCollaboration']>(
      async ({ request }) =>
        request.epochDiscovery === true
          ? {
              authorized: true,
              epochDiscovery: true,
              room: request.noteUuid,
              serverUpdatedAtTimestamp: 123,
              collaborationProtocolVersion: 3,
              roomEpoch,
              collaborationSecurityEpoch: securityEpoch,
            }
          : {
              authorized: true,
              capability: 'collaboration-capability',
              room: request.noteUuid,
              expiresIn: 300,
              serverUpdatedAtTimestamp: 123,
              collaborationProtocolVersion: 3,
              roomEpoch,
              collaborationSecurityEpoch: securityEpoch,
              // SyncCollaborationAuthorizationPayload is `JsonObject & (union)`, so an
              // unnarrowed read lands on the index signature and yields unknown.
              // Narrow at runtime rather than assert: a string still echoes back
              // unchanged, which is what this test asserts on the granted frame.
              leaseRequestId: optionalString(request.leaseRequestId),
              bootstrapChallenge: optionalString(request.bootstrapChallenge),
            },
    )
    const collaborationAuthorization: SyncCollaborationAuthorizationAdapter = {
      collaborationAuthorizationReady: () => true,
      authorizeCollaboration,
    }
    const { handler, socket } = await authenticatedHandler({ collaborationAuthorization })
    enqueue(
      handler,
      collaborationAuthorizationFrame(1, {
        noteUuid: 'note-1',
        collaborationProtocolVersion: 3,
        epochDiscovery: true,
      }),
    )

    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('COLLABORATION_AUTHORIZED'))
    const discovery = socket.frames.at(-1) as JsonObject
    expect(discovery.payload).toMatchObject({
      epochDiscovery: true,
      room: 'note-1',
      collaborationProtocolVersion: 3,
      roomEpoch,
      collaborationSecurityEpoch: securityEpoch,
      epochDiscoveryRequestId: 'collaboration-request-1',
      epochDiscoveryChallenge: expect.any(String),
      challengeExpiresAt: expect.any(Number),
    })
    expect(discovery.payload).not.toHaveProperty('capability')
    expect(discovery.payload).not.toHaveProperty('expiresIn')
    expect(socket.frames.some((frame) => String(frame.type).startsWith('ROOM_'))).toBe(false)
    expect(authorizeCollaboration).toHaveBeenCalledTimes(1)

    const grantPayload = {
      noteUuid: 'note-1',
      collaborationProtocolVersion: 3,
      expectedRoomEpoch: roomEpoch,
      epochDiscoveryChallenge: payloadOf(discovery).epochDiscoveryChallenge,
      epochDiscoveryRequestId: payloadOf(discovery).epochDiscoveryRequestId,
      leaseRequestId: 'lease-1',
      bootstrapChallenge: 'challenge-1',
    }
    enqueue(handler, collaborationAuthorizationFrame(2, grantPayload))
    await vi.waitFor(() =>
      expect(socket.frames.at(-1)?.payload).toMatchObject({ capability: 'collaboration-capability' }),
    )
    expect(socket.frames.at(-1)?.payload).toEqual({
      capability: 'collaboration-capability',
      room: 'note-1',
      expiresIn: 300,
      serverUpdatedAtTimestamp: 123,
      collaborationProtocolVersion: 3,
      roomEpoch,
      collaborationSecurityEpoch: securityEpoch,
      leaseRequestId: 'lease-1',
      bootstrapChallenge: 'challenge-1',
    })
    expect(authorizeCollaboration).toHaveBeenCalledTimes(2)

    // The one-use challenge is consumed: presenting it again finds nothing
    // outstanding, which is CHALLENGE_EXPIRED (re-discover), not a policy denial.
    enqueue(handler, collaborationAuthorizationFrame(3, grantPayload))
    await vi.waitFor(() =>
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'CHALLENGE_EXPIRED', retryable: true }),
    )
    expect(authorizeCollaboration).toHaveBeenCalledTimes(2)
    handler.disconnect()
  })

  // -------------------------------------------------------------------------
  // Standard Red Notes: a stale credential and a policy denial used to leave
  // this lane as the SAME `NOT_AUTHORIZED`, so a client could not tell "refresh
  // your credential" from "you are not allowed to do this" -- and a client that
  // guessed would turn every legitimate denial into a pointless ticket mint plus
  // a session-plane call. The adapter now marks the one refusal whose cause is
  // an unusable credential; everything else must stay byte-identical.
  // -------------------------------------------------------------------------

  it('keeps an undecidable authorization retryable on the live socket', async () => {
    const authorizeCollaboration = vi.fn(async () => ({
      authorized: false as const,
      code: 'AUTHORIZATION_UNAVAILABLE' as const,
    }))
    const { handler, socket } = await authenticatedHandler({
      collaborationAuthorization: { collaborationAuthorizationReady: () => true, authorizeCollaboration },
    })
    try {
      enqueue(handler, collaborationAuthorizationFrame(1))
      await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'ERROR')).toHaveLength(1))
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'BACKEND_ERROR', retryable: true })
      enqueue(handler, collaborationAuthorizationFrame(2))
      await vi.waitFor(() => expect(authorizeCollaboration).toHaveBeenCalledTimes(2))
    } finally {
      handler.disconnect()
    }
  })

  it('publishes SESSION_STALE only when the adapter says the credential is unusable', async () => {
    const authorizeCollaboration = vi.fn(async () => ({ authorized: false as const, code: 'SESSION_STALE' as const }))
    const { handler, socket } = await authenticatedHandler({
      collaborationAuthorization: { collaborationAuthorizationReady: () => true, authorizeCollaboration },
    })
    try {
      enqueue(handler, collaborationAuthorizationFrame(1))
      await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'ERROR')).toHaveLength(1))

      // Retryable, exactly as the sync lane's SESSION_STALE already is: one code,
      // one meaning, so a client has one thing to learn.
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'SESSION_STALE', retryable: true })
    } finally {
      handler.disconnect()
    }
  })

  it.each([
    ['an unqualified policy denial', { authorized: false as const }],
    // A revoked session is NOT refreshable, so it stays on the denial code and
    // stays indistinguishable from "that note does not exist".
    ['a refusal carrying no recognised code', { authorized: false, code: 'SESSION_REVOKED' } as unknown],
  ])('keeps %s on the byte-identical NOT_AUTHORIZED', async (_label, result) => {
    const authorizeCollaboration = vi.fn(async () => result as never)
    const { handler, socket } = await authenticatedHandler({
      collaborationAuthorization: { collaborationAuthorizationReady: () => true, authorizeCollaboration },
    })
    try {
      enqueue(handler, collaborationAuthorizationFrame(1))
      await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'ERROR')).toHaveLength(1))

      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'NOT_AUTHORIZED', retryable: false })
    } finally {
      handler.disconnect()
    }
  })

  it('consumes a discovery challenge even when the first exact grant attempt mismatches', async () => {
    const authorizeCollaboration = vi.fn(async () => ({
      authorized: true as const,
      epochDiscovery: true as const,
      room: 'note-1',
      serverUpdatedAtTimestamp: 123,
      collaborationProtocolVersion: 3 as const,
      roomEpoch: 'room_epoch_00000001',
      collaborationSecurityEpoch: 'security_epoch_0001',
    }))
    const { handler, socket } = await authenticatedHandler({
      collaborationAuthorization: { collaborationAuthorizationReady: () => true, authorizeCollaboration },
    })
    enqueue(
      handler,
      collaborationAuthorizationFrame(1, {
        noteUuid: 'note-1',
        collaborationProtocolVersion: 3,
        epochDiscovery: true,
      }),
    )
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('COLLABORATION_AUTHORIZED'))
    const discovery = socket.frames.at(-1) as JsonObject
    const grant = {
      noteUuid: 'note-1',
      collaborationProtocolVersion: 3,
      expectedRoomEpoch: 'room_epoch_00000001',
      epochDiscoveryRequestId: payloadOf(discovery).epochDiscoveryRequestId,
      epochDiscoveryChallenge: 'wrong_challenge_abcdefghijklmnopqrstuvwxyz',
    }

    enqueue(handler, collaborationAuthorizationFrame(2, grant))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toEqual({ code: 'NOT_AUTHORIZED', retryable: false }))
    enqueue(
      handler,
      collaborationAuthorizationFrame(3, {
        ...grant,
        epochDiscoveryChallenge: payloadOf(discovery).epochDiscoveryChallenge,
      }),
    )
    await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'ERROR')).toHaveLength(2))
    expect(authorizeCollaboration).toHaveBeenCalledTimes(1)
    handler.disconnect()
  })

  it('rejects an expired discovery challenge before invoking the grant backend', async () => {
    let now = 1_000_000
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now)
    const authorizeCollaboration = vi.fn(async () => ({
      authorized: true as const,
      epochDiscovery: true as const,
      room: 'note-1',
      serverUpdatedAtTimestamp: 123,
      collaborationProtocolVersion: 3 as const,
      roomEpoch: 'room_epoch_00000001',
      collaborationSecurityEpoch: 'security_epoch_0001',
    }))
    const { handler, socket } = await authenticatedHandler({
      collaborationAuthorization: { collaborationAuthorizationReady: () => true, authorizeCollaboration },
    })
    try {
      enqueue(handler, collaborationAuthorizationFrame(1))
      await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('COLLABORATION_AUTHORIZED'))
      const discovery = socket.frames.at(-1) as JsonObject
      now += 10_001
      enqueue(
        handler,
        collaborationAuthorizationFrame(2, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: 'room_epoch_00000001',
          epochDiscoveryRequestId: payloadOf(discovery).epochDiscoveryRequestId,
          epochDiscoveryChallenge: payloadOf(discovery).epochDiscoveryChallenge,
        }),
      )
      await vi.waitFor(() =>
        expect(socket.frames.at(-1)?.payload).toEqual({ code: 'CHALLENGE_EXPIRED', retryable: true }),
      )
      expect(authorizeCollaboration).toHaveBeenCalledTimes(1)
    } finally {
      handler.disconnect()
      nowSpy.mockRestore()
    }
  })

  // -------------------------------------------------------------------------
  // v3 epoch-discovery challenge handling, asserted at the GRANT BACKEND
  // boundary. `authorizeCollaboration` is the only door to the collaboration
  // capability minter, so every case below asserts on its call count: a
  // NOT_AUTHORIZED response with the backend already invoked would mean an
  // unauthenticated challenge still reached the grant path.
  // -------------------------------------------------------------------------
  const collaborationEpochs = { roomEpoch: 'room_epoch_00000001', securityEpoch: 'security_epoch_0001' }
  // Mirrors IDENTIFIER_PATTERN in src/syncProtocol.ts, which every requestId,
  // commandId and epoch-discovery challenge on the wire must satisfy.
  const SYNC_IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u

  function twoPhaseCollaborationAdapter(epochs = collaborationEpochs) {
    const authorizeCollaboration = vi.fn(
      async ({ request }: Parameters<SyncCollaborationAuthorizationAdapter['authorizeCollaboration']>[0]) =>
        request.epochDiscovery === true
          ? {
              authorized: true as const,
              epochDiscovery: true as const,
              room: request.noteUuid,
              serverUpdatedAtTimestamp: 123,
              collaborationProtocolVersion: 3 as const,
              roomEpoch: epochs.roomEpoch,
              collaborationSecurityEpoch: epochs.securityEpoch,
            }
          : {
              authorized: true as const,
              capability: 'collaboration-capability',
              room: request.noteUuid,
              expiresIn: 300,
              serverUpdatedAtTimestamp: 123,
              collaborationProtocolVersion: 3 as const,
              roomEpoch: epochs.roomEpoch,
              collaborationSecurityEpoch: epochs.securityEpoch,
              ...(typeof request.leaseRequestId === 'string' ? { leaseRequestId: request.leaseRequestId } : {}),
              ...(typeof request.bootstrapChallenge === 'string'
                ? { bootstrapChallenge: request.bootstrapChallenge }
                : {}),
            },
    )
    const adapter: SyncCollaborationAuthorizationAdapter = {
      collaborationAuthorizationReady: () => true,
      authorizeCollaboration,
    }
    return { adapter, authorizeCollaboration }
  }

  // These waits are keyed on frame COUNTS rather than "the last frame", so they
  // are independent of unrelated frames arriving in between. The short poll
  // interval matters: each handshake step costs one poll, and the default 50ms
  // interval makes a four-step test spend most of its budget sleeping once the
  // whole suite is competing for the event loop.
  const FRAME_WAIT = { timeout: 15_000, interval: 5 }
  /** Generous per-test budget; these tests take tens of milliseconds unloaded. */
  const CHALLENGE_TEST_TIMEOUT = 30_000

  async function discover(
    handler: SyncCommandHandler,
    socket: FakeSocket,
    sequence: number,
    noteUuid = 'note-1',
  ): Promise<{ epochDiscoveryChallenge: string; epochDiscoveryRequestId: string }> {
    const before = socket.frames.filter((frame) => frame.type === 'COLLABORATION_AUTHORIZED').length
    enqueue(
      handler,
      collaborationAuthorizationFrame(sequence, {
        noteUuid,
        collaborationProtocolVersion: 3,
        epochDiscovery: true,
      }),
    )
    let payload: JsonObject | undefined
    await vi.waitFor(() => {
      const granted = socket.frames.filter((frame) => frame.type === 'COLLABORATION_AUTHORIZED')
      expect(granted).toHaveLength(before + 1)
      payload = granted.at(-1)?.payload as JsonObject
      expect(payload.epochDiscovery).toBe(true)
    }, FRAME_WAIT)
    const epochDiscoveryChallenge = (payload as JsonObject).epochDiscoveryChallenge as string
    // A challenge the client cannot echo back is unusable. See the dedicated
    // regression test below: the minter emits base64url, whose leading `_`/`-`
    // the envelope identifier validator rejects.
    expect(
      SYNC_IDENTIFIER_PATTERN.test(epochDiscoveryChallenge),
      `minted challenge "${epochDiscoveryChallenge}" is not a valid protocol identifier, so the client can never present it`,
    ).toBe(true)
    return {
      epochDiscoveryChallenge,
      epochDiscoveryRequestId: (payload as JsonObject).epochDiscoveryRequestId as string,
    }
  }

  /**
   * Wait until exactly `count` ERROR frames exist, the newest being a denial.
   * NOT_AUTHORIZED (permanent) is a binding/challenge mismatch or a policy
   * denial; CHALLENGE_EXPIRED (retryable) means no usable discovery is
   * outstanding (never discovered, consumed, past TTL, superseded) and the
   * client re-runs discovery. Either way the grant backend is never reached.
   */
  async function expectDenials(
    socket: FakeSocket,
    count: number,
    code: 'NOT_AUTHORIZED' | 'CHALLENGE_EXPIRED' = 'NOT_AUTHORIZED',
  ): Promise<void> {
    await vi.waitFor(() => {
      const errors = socket.frames.filter((frame) => frame.type === 'ERROR')
      expect(errors).toHaveLength(count)
      expect(errors.at(-1)?.payload).toEqual({ code, retryable: code === 'CHALLENGE_EXPIRED' })
    }, FRAME_WAIT)
  }

  /** Wait until exactly `count` capability grants have been issued. */
  async function expectGrants(socket: FakeSocket, count: number): Promise<void> {
    await vi.waitFor(() => {
      const granted = socket.frames.filter(
        (frame) => frame.type === 'COLLABORATION_AUTHORIZED' && (frame.payload as JsonObject).capability !== undefined,
      )
      expect(granted).toHaveLength(count)
      expect(granted.at(-1)?.payload).toMatchObject({ capability: 'collaboration-capability' })
    }, FRAME_WAIT)
  }

  /** Protocol error code the wire parser rejects a challenge echo with, if any. */
  function echoRejectionCode(challenge: string): string | undefined {
    const frame = collaborationAuthorizationFrame(1, {
      noteUuid: 'note-1',
      collaborationProtocolVersion: 3,
      expectedRoomEpoch: collaborationEpochs.roomEpoch,
      epochDiscoveryChallenge: challenge,
      epochDiscoveryRequestId: 'collaboration-request-1',
    })
    try {
      parseSyncClientFrame(rawFrame(frame))
      return undefined
    } catch (error) {
      return (error as { code?: string }).code
    }
  }

  // REGRESSION. The one-use challenge is minted by the server and echoed back
  // verbatim by the client, so it must satisfy IDENTIFIER_PATTERN in
  // src/syncProtocol.ts, whose FIRST character must be alphanumeric.
  //
  // It was minted as `randomBytes(32).toString('base64url')`, which leads with
  // `-` or `_` 2/64 = 3.125% of the time. Those challenges could never be
  // presented: the echo failed envelope validation and failAndClose() tore down
  // the WHOLE sync socket with close code 1008, taking sync, files and invite
  // streams with it — not just the collaboration request. It failed closed (no
  // unauthorized grant), so the defect was availability, not authorization.
  it('mints an epoch-discovery challenge the client can actually present', { timeout: 30_000 }, async () => {
    // The trap, pinned deterministically: these are exactly the bytes
    // randomBytes yields when the first six random bits are set.
    const unpresentable = Buffer.alloc(32, 0xfc).toString('base64url')
    expect(unpresentable.startsWith('_')).toBe(true)
    expect(SYNC_IDENTIFIER_PATTERN.test(unpresentable)).toBe(false)
    expect(echoRejectionCode(unpresentable)).toBe('INVALID_ENVELOPE')

    // The same bytes under the encoding the minter now uses.
    const presentable = Buffer.alloc(32, 0xfc).toString('hex')
    expect(SYNC_IDENTIFIER_PATTERN.test(presentable)).toBe(true)
    expect(echoRejectionCode(presentable)).toBeUndefined()

    // And end to end against the real minter: whatever the handler hands out
    // must survive the envelope check on the way back in. `discover()` already
    // asserts the pattern; this pins the actual round trip.
    const { adapter } = twoPhaseCollaborationAdapter()
    const { handler, socket } = await authenticatedHandler({ collaborationAuthorization: adapter })
    try {
      for (let attempt = 1; attempt <= 8; attempt += 1) {
        const { epochDiscoveryChallenge } = await discover(handler, socket, attempt)
        expect(epochDiscoveryChallenge).toMatch(/^[0-9a-f]{64}$/)
        expect(echoRejectionCode(epochDiscoveryChallenge)).toBeUndefined()
      }
    } finally {
      handler.disconnect()
    }
  })

  it(
    'MISSING challenge: a grant request with no prior discovery never reaches the grant backend',
    { timeout: CHALLENGE_TEST_TIMEOUT },
    async () => {
      const metrics: SyncCommandMetrics = { increment: vi.fn() }
      const { adapter, authorizeCollaboration } = twoPhaseCollaborationAdapter()
      const { handler, socket } = await authenticatedHandler({ collaborationAuthorization: adapter, metrics })

      // Well-formed on the wire, but this socket never performed epoch discovery.
      enqueue(
        handler,
        collaborationAuthorizationFrame(1, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: collaborationEpochs.roomEpoch,
          epochDiscoveryChallenge: 'fabricated_challenge_abcdefghijklmnop',
          epochDiscoveryRequestId: 'fabricated-request',
          leaseRequestId: 'lease-1',
        }),
      )

      // Nothing is outstanding on this socket, so the answer is the retryable
      // "re-discover" code rather than a policy denial; the backend stays untouched.
      await expectDenials(socket, 1, 'CHALLENGE_EXPIRED')
      expect(authorizeCollaboration).not.toHaveBeenCalled()
      expect(metrics.increment).toHaveBeenCalledWith('collaboration_authorization', 'epoch_challenge_expired')
      expect(metrics.increment).not.toHaveBeenCalledWith('collaboration_authorization', 'epoch_challenge_invalid')
      expect(socket.frames.some((frame) => frame.type === 'COLLABORATION_AUTHORIZED')).toBe(false)

      // Control: this exact spy DOES record a call once the handshake is real, so
      // the zero-call assertion above is not vacuous.
      const challenge = await discover(handler, socket, 2)
      enqueue(
        handler,
        collaborationAuthorizationFrame(3, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: collaborationEpochs.roomEpoch,
          leaseRequestId: 'lease-1',
          ...challenge,
        }),
      )
      await expectGrants(socket, 1)
      expect(authorizeCollaboration).toHaveBeenCalledTimes(2)
      handler.disconnect()
    },
  )

  it(
    'MISSING challenge: a grant frame omitting the challenge fields is rejected at the envelope',
    { timeout: CHALLENGE_TEST_TIMEOUT },
    async () => {
      const { adapter, authorizeCollaboration } = twoPhaseCollaborationAdapter()
      const { handler, socket } = await authenticatedHandler({ collaborationAuthorization: adapter })
      await discover(handler, socket, 1)
      expect(authorizeCollaboration).toHaveBeenCalledTimes(1)

      enqueue(
        handler,
        collaborationAuthorizationFrame(2, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: collaborationEpochs.roomEpoch,
          leaseRequestId: 'lease-1',
        }),
      )

      await vi.waitFor(() => expect(socket.closes).toHaveLength(1), FRAME_WAIT)
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'INVALID_ENVELOPE', retryable: false })
      expect(socket.closes[0].code).toBe(1008)
      // The discovery call is the only one; the grant backend was never reached.
      expect(authorizeCollaboration).toHaveBeenCalledTimes(1)
      handler.disconnect()
    },
  )

  it.each([
    [
      'another note',
      (challenge: { epochDiscoveryChallenge: string; epochDiscoveryRequestId: string }) => ({
        noteUuid: 'note-2',
        collaborationProtocolVersion: 3,
        expectedRoomEpoch: collaborationEpochs.roomEpoch,
        ...challenge,
      }),
      'NOT_AUTHORIZED' as const,
    ],
    [
      'another room epoch',
      (challenge: { epochDiscoveryChallenge: string; epochDiscoveryRequestId: string }) => ({
        noteUuid: 'note-1',
        collaborationProtocolVersion: 3,
        expectedRoomEpoch: 'room_epoch_00000002',
        ...challenge,
      }),
      'NOT_AUTHORIZED' as const,
    ],
    [
      // A request id the socket never minted: whatever is outstanding was
      // superseded from the client's point of view, so it may re-discover.
      'another discovery request id',
      (challenge: { epochDiscoveryChallenge: string; epochDiscoveryRequestId: string }) => ({
        noteUuid: 'note-1',
        collaborationProtocolVersion: 3,
        expectedRoomEpoch: collaborationEpochs.roomEpoch,
        epochDiscoveryChallenge: challenge.epochDiscoveryChallenge,
        epochDiscoveryRequestId: 'some-other-discovery',
      }),
      'CHALLENGE_EXPIRED' as const,
    ],
    [
      'a challenge value from nowhere',
      (challenge: { epochDiscoveryChallenge: string; epochDiscoveryRequestId: string }) => ({
        noteUuid: 'note-1',
        collaborationProtocolVersion: 3,
        expectedRoomEpoch: collaborationEpochs.roomEpoch,
        epochDiscoveryChallenge: 'unrelated_challenge_abcdefghijklmnop',
        epochDiscoveryRequestId: challenge.epochDiscoveryRequestId,
      }),
      'NOT_AUTHORIZED' as const,
    ],
  ])(
    'MISMATCHED challenge bound to %s never reaches the grant backend',
    { timeout: CHALLENGE_TEST_TIMEOUT },
    async (_description, buildGrant, expectedCode) => {
      const { adapter, authorizeCollaboration } = twoPhaseCollaborationAdapter()
      const { handler, socket } = await authenticatedHandler({ collaborationAuthorization: adapter })
      const challenge = await discover(handler, socket, 1)
      expect(authorizeCollaboration).toHaveBeenCalledTimes(1)

      enqueue(handler, collaborationAuthorizationFrame(2, buildGrant(challenge)))

      await expectDenials(socket, 1, expectedCode)
      expect(authorizeCollaboration).toHaveBeenCalledTimes(1)
      expect(socket.frames.filter((frame) => frame.type === 'COLLABORATION_AUTHORIZED')).toHaveLength(1)
      handler.disconnect()
    },
  )

  it(
    'MISMATCHED challenge: a challenge issued to one socket never reaches another socket grant backend',
    { timeout: CHALLENGE_TEST_TIMEOUT },
    async () => {
      const issuer = twoPhaseCollaborationAdapter()
      const victim = twoPhaseCollaborationAdapter()
      const issuerHandler = await authenticatedHandler({ collaborationAuthorization: issuer.adapter })
      const victimHandler = await authenticatedHandler({ collaborationAuthorization: victim.adapter })
      const challenge = await discover(issuerHandler.handler, issuerHandler.socket, 1)
      expect(victim.authorizeCollaboration).not.toHaveBeenCalled()

      enqueue(
        victimHandler.handler,
        collaborationAuthorizationFrame(1, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: collaborationEpochs.roomEpoch,
          ...challenge,
        }),
      )

      // The victim socket has no discovery outstanding, so it answers the
      // retryable re-discover code; the grant backend is still never reached.
      await expectDenials(victimHandler.socket, 1, 'CHALLENGE_EXPIRED')
      // The challenge is bound to the socket that discovered it; the second
      // socket's grant backend is never consulted.
      expect(victim.authorizeCollaboration).not.toHaveBeenCalled()
      expect(issuer.authorizeCollaboration).toHaveBeenCalledTimes(1)

      // Control: the second socket's own discovery does reach its own backend.
      await discover(victimHandler.handler, victimHandler.socket, 2)
      expect(victim.authorizeCollaboration).toHaveBeenCalledTimes(1)
      issuerHandler.handler.disconnect()
      victimHandler.handler.disconnect()
    },
  )

  it(
    'STALE challenge: a superseded discovery challenge never reaches the grant backend',
    { timeout: CHALLENGE_TEST_TIMEOUT },
    async () => {
      const { adapter, authorizeCollaboration } = twoPhaseCollaborationAdapter()
      const { handler, socket } = await authenticatedHandler({ collaborationAuthorization: adapter })
      const first = await discover(handler, socket, 1)
      const second = await discover(handler, socket, 2)
      expect(first.epochDiscoveryChallenge).not.toBe(second.epochDiscoveryChallenge)
      expect(authorizeCollaboration).toHaveBeenCalledTimes(2)

      enqueue(
        handler,
        collaborationAuthorizationFrame(3, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: collaborationEpochs.roomEpoch,
          ...first,
        }),
      )

      // Superseded by the second discovery: retryable, and the backend is not consulted.
      await expectDenials(socket, 1, 'CHALLENGE_EXPIRED')
      expect(authorizeCollaboration).toHaveBeenCalledTimes(2)

      // Only ONE challenge is ever outstanding, and a failed attempt burns it.
      // The superseding challenge is therefore dead too — presenting a stale
      // challenge cannot be used to probe whether a newer one is still live.
      enqueue(
        handler,
        collaborationAuthorizationFrame(4, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: collaborationEpochs.roomEpoch,
          ...second,
        }),
      )
      await expectDenials(socket, 2, 'CHALLENGE_EXPIRED')
      expect(authorizeCollaboration).toHaveBeenCalledTimes(2)

      // Control: a fresh discovery still grants, so the rejections above are
      // about challenge staleness rather than a wedged handshake.
      const third = await discover(handler, socket, 5)
      enqueue(
        handler,
        collaborationAuthorizationFrame(6, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: collaborationEpochs.roomEpoch,
          ...third,
        }),
      )
      await expectGrants(socket, 1)
      expect(authorizeCollaboration).toHaveBeenCalledTimes(4)
      handler.disconnect()
    },
  )

  it(
    'REPLAYED challenge: a consumed challenge cannot be rebound to a different lease request',
    { timeout: CHALLENGE_TEST_TIMEOUT },
    async () => {
      const { adapter, authorizeCollaboration } = twoPhaseCollaborationAdapter()
      const { handler, socket } = await authenticatedHandler({ collaborationAuthorization: adapter })
      const challenge = await discover(handler, socket, 1)

      enqueue(
        handler,
        collaborationAuthorizationFrame(2, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: collaborationEpochs.roomEpoch,
          leaseRequestId: 'lease-1',
          ...challenge,
        }),
      )
      await expectGrants(socket, 1)
      expect(authorizeCollaboration).toHaveBeenCalledTimes(2)

      // Same one-use challenge, different lease binding: a second capability for
      // the same epoch would let one authorization mint two room leases.
      enqueue(
        handler,
        collaborationAuthorizationFrame(3, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: collaborationEpochs.roomEpoch,
          leaseRequestId: 'lease-2',
          ...challenge,
        }),
      )

      // Consumed on the first grant: nothing outstanding, no second capability.
      await expectDenials(socket, 1, 'CHALLENGE_EXPIRED')
      expect(authorizeCollaboration).toHaveBeenCalledTimes(2)
      expect(socket.frames.filter((frame) => frame.type === 'COLLABORATION_AUTHORIZED')).toHaveLength(2)
      handler.disconnect()
    },
  )

  it(
    'REPLAYED challenge: a rejected grant burns the challenge so a retry cannot reach the backend',
    { timeout: CHALLENGE_TEST_TIMEOUT },
    async () => {
      const { adapter, authorizeCollaboration } = twoPhaseCollaborationAdapter()
      const { handler, socket } = await authenticatedHandler({ collaborationAuthorization: adapter })
      const challenge = await discover(handler, socket, 1)

      // First attempt fails the binding check, which still consumes the challenge.
      enqueue(
        handler,
        collaborationAuthorizationFrame(2, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: 'room_epoch_00000099',
          ...challenge,
        }),
      )
      await expectDenials(socket, 1)
      expect(authorizeCollaboration).toHaveBeenCalledTimes(1)

      // The now-burned challenge must not become usable again on a correct retry.
      enqueue(
        handler,
        collaborationAuthorizationFrame(3, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: collaborationEpochs.roomEpoch,
          ...challenge,
        }),
      )
      // The burned challenge leaves nothing outstanding: retryable, backend untouched.
      await expectDenials(socket, 2, 'CHALLENGE_EXPIRED')
      expect(authorizeCollaboration).toHaveBeenCalledTimes(1)
      handler.disconnect()
    },
  )

  it('fails collaboration authorization closed when unavailable, denied, malformed, or errored', async () => {
    const malformedResults = [
      { capability: 1, room: 'note-1', expiresIn: 300, serverUpdatedAtTimestamp: 123, collaborationProtocolVersion: 2 },
      {
        capability: '',
        room: 'note-1',
        expiresIn: 300,
        serverUpdatedAtTimestamp: 123,
        collaborationProtocolVersion: 2,
      },
      {
        capability: 'capability',
        room: 'note-1',
        expiresIn: 1.5,
        serverUpdatedAtTimestamp: 123,
        collaborationProtocolVersion: 2,
      },
      {
        capability: 'capability',
        room: 'note-1',
        expiresIn: 0,
        serverUpdatedAtTimestamp: 123,
        collaborationProtocolVersion: 2,
      },
      {
        capability: 'capability',
        room: 'note-1',
        expiresIn: 300,
        serverUpdatedAtTimestamp: 1.5,
        collaborationProtocolVersion: 2,
      },
      {
        capability: 'capability',
        room: 'note-1',
        expiresIn: 300,
        serverUpdatedAtTimestamp: 0,
        collaborationProtocolVersion: 2,
      },
      {
        capability: 'capability',
        room: 'note-1',
        expiresIn: 300,
        serverUpdatedAtTimestamp: 123,
        collaborationProtocolVersion: 1,
      },
      {
        capability: 'capability',
        room: 'note-1',
        expiresIn: 300,
        serverUpdatedAtTimestamp: 123,
        collaborationProtocolVersion: 2,
        leaseRequestId: 'wrong-lease',
      },
      {
        capability: 'capability',
        room: 'note-1',
        expiresIn: 300,
        serverUpdatedAtTimestamp: 123,
        collaborationProtocolVersion: 2,
        leaseRequestId: 'lease-1',
        bootstrapChallenge: 'wrong-challenge',
      },
    ]
    const cases: Array<{
      adapter?: SyncCollaborationAuthorizationAdapter
      expectedCode: string
      expectedMetric?: string
    }> = [
      { expectedCode: 'OPERATION_UNAVAILABLE' },
      {
        adapter: {
          collaborationAuthorizationReady: () => false,
          authorizeCollaboration: vi.fn(),
        },
        expectedCode: 'OPERATION_UNAVAILABLE',
      },
      {
        adapter: {
          collaborationAuthorizationReady: () => true,
          authorizeCollaboration: vi.fn<SyncCollaborationAuthorizationAdapter['authorizeCollaboration']>(async () => ({
            authorized: false,
          })),
        },
        expectedCode: 'NOT_AUTHORIZED',
      },
      {
        adapter: {
          collaborationAuthorizationReady: () => true,
          // Another misbehaving adapter, like malformedResults below: the wrong room
          // and a v2 protocol version are outside the result union on purpose, and the
          // handler must answer BACKEND_ERROR rather than trust them.
          authorizeCollaboration: vi.fn(
            async () =>
              ({
                authorized: true,
                capability: 'capability',
                room: 'wrong-note',
                expiresIn: 300,
                serverUpdatedAtTimestamp: 123,
                collaborationProtocolVersion: 2,
              }) as never,
          ),
        },
        expectedCode: 'BACKEND_ERROR',
      },
      ...malformedResults.map((result) => ({
        adapter: {
          collaborationAuthorizationReady: () => true,
          authorizeCollaboration: vi.fn(async () => ({ authorized: true, ...result }) as never),
        },
        expectedCode: 'BACKEND_ERROR',
      })),
      {
        adapter: {
          collaborationAuthorizationReady: () => true,
          authorizeCollaboration: vi.fn(async () => Promise.reject(new Error('authorization unavailable'))),
        },
        expectedCode: 'BACKEND_ERROR',
        expectedMetric: 'error',
      },
    ]

    for (const { adapter, expectedCode, expectedMetric } of cases) {
      const metrics: SyncCommandMetrics = { increment: vi.fn() }
      const active = await authenticatedHandler({ collaborationAuthorization: adapter, metrics })
      enqueue(active.handler, collaborationAuthorizationFrame(1))
      await vi.waitFor(() =>
        expect(active.socket.frames.at(-1)?.payload).toEqual({
          code: expectedCode,
          retryable: expectedCode === 'OPERATION_UNAVAILABLE' || expectedCode === 'BACKEND_ERROR',
        }),
      )
      if (expectedMetric) {
        expect(metrics.increment).toHaveBeenCalledWith('collaboration_authorization', expectedMetric)
      }
      active.handler.disconnect()
    }
  })

  it('times out collaboration authorization and records the timeout metric', async () => {
    const metrics: SyncCommandMetrics = { increment: vi.fn() }
    const collaborationAuthorization: SyncCollaborationAuthorizationAdapter = {
      collaborationAuthorizationReady: () => true,
      authorizeCollaboration: vi.fn<SyncCollaborationAuthorizationAdapter['authorizeCollaboration']>(
        () => new Promise(() => undefined),
      ),
    }
    const active = await authenticatedHandler({
      collaborationAuthorization,
      backendTimeoutMs: 5,
      metrics,
    })

    enqueue(active.handler, collaborationAuthorizationFrame(1))

    await vi.waitFor(() =>
      expect(active.socket.frames.at(-1)?.payload).toEqual({ code: 'BACKEND_TIMEOUT', retryable: true }),
    )
    expect(metrics.increment).toHaveBeenCalledWith('collaboration_authorization', 'timeout')
    await active.handler.stop()
  })

  it('negotiates authenticated API RPC and streams only when client credit is available', async () => {
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC'],
      execute: vi.fn(async () => ({
        status: 200,
        headers: { 'content-type': 'application/octet-stream', 'set-cookie': 'must-not-cross-the-socket=1' },
        stream: (async function* () {
          yield Buffer.from('12345678')
        })(),
      })),
    }
    const { handler, socket } = await authenticatedHandler({ apiRpc })
    expect(socket.frames[0].payload).toMatchObject({ operations: ['SYNC_ITEMS', 'API_RPC'] })

    enqueue(
      handler,
      rpcFrame(1, {
        requestId: 'rpc-stream',
        path: '/v1/users/me',
        stream: true,
        initialCreditBytes: 4,
      }),
    )
    await vi.waitFor(() => expect(socket.frames.map((frame) => frame.type)).toContain('RPC_RESPONSE'))
    expect(socket.frames.map((frame) => frame.type)).not.toContain('RPC_CHUNK')

    enqueue(handler, rpcCreditFrame(2, 'rpc-stream', 8))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('RPC_END'))
    const response = socket.frames.find((frame) => frame.type === 'RPC_RESPONSE')
    expect(response?.payload).toEqual({
      status: 200,
      headers: { 'content-type': 'application/octet-stream' },
      stream: true,
    })
    expect(socket.frames.find((frame) => frame.type === 'RPC_CHUNK')?.payload).toEqual({
      index: 0,
      bytes: Buffer.from('12345678').toString('base64'),
      byteLength: 8,
    })
    handler.disconnect()
  })

  it('aborts and fully cleans a credit-blocked RPC stream when the handler disconnects', async () => {
    let streamFinalized = false
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC'],
      execute: vi.fn(async () => ({
        status: 200,
        stream: (async function* () {
          try {
            yield Buffer.from('blocked-on-credit')
          } finally {
            streamFinalized = true
          }
        })(),
      })),
    }
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout')
    const { handler, socket } = await authenticatedHandler({ apiRpc })
    const internals = handler as unknown as {
      activeRpcs: Map<
        string,
        {
          controller: AbortController
          waiters: Set<() => void>
          deadlineTimer?: ReturnType<typeof setTimeout>
        }
      >
    }
    try {
      enqueue(
        handler,
        rpcFrame(1, {
          requestId: 'rpc-credit-blocked',
          path: '/v1/users/me',
          stream: true,
          initialCreditBytes: 1,
        }),
      )
      await vi.waitFor(() => expect(socket.frames.map((frame) => frame.type)).toContain('RPC_RESPONSE'))
      await vi.waitFor(() => expect(internals.activeRpcs.get('rpc-credit-blocked')?.waiters.size).toBe(1))
      const active = internals.activeRpcs.get('rpc-credit-blocked') as NonNullable<
        ReturnType<typeof internals.activeRpcs.get>
      >
      const framesBeforeDisconnect = socket.frames.length

      handler.disconnect()
      await handler.stop()

      expect(active.controller.signal.aborted).toBe(true)
      expect(active.waiters.size).toBe(0)
      expect(internals.activeRpcs.size).toBe(0)
      expect(streamFinalized).toBe(true)
      expect(clearTimeoutSpy).toHaveBeenCalledWith(active.deadlineTimer)
      expect(socket.frames).toHaveLength(framesBeforeDisconnect)
      expect(socket.frames.some((frame) => frame.type === 'RPC_CHUNK' || frame.type === 'RPC_END')).toBe(false)
    } finally {
      clearTimeoutSpy.mockRestore()
    }
  })

  it('keeps item sync on durable COMMAND and gates assistant streaming behind its negotiated operation', async () => {
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC'],
      execute: vi.fn(async () => ({ status: 200, body: { ok: true } })),
    }
    const { handler, socket } = await authenticatedHandler({ apiRpc })

    enqueue(
      handler,
      rpcFrame(1, {
        requestId: 'rpc-items',
        method: 'POST',
        path: '/v1/items',
        body: { items: [] },
        idempotencyKey: 'item-write-attempt',
      }),
    )
    await vi.waitFor(() =>
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'OPERATION_UNAVAILABLE', retryable: true }),
    )
    enqueue(
      handler,
      rpcFrame(2, {
        requestId: 'rpc-assistant',
        method: 'POST',
        path: '/v1/assistant/stream',
        body: { prompt: 'hi' },
        stream: true,
        idempotencyKey: 'assistant-attempt',
      }),
    )
    await vi.waitFor(() =>
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'OPERATION_UNAVAILABLE', retryable: true }),
    )
    expect(apiRpc.execute).not.toHaveBeenCalled()
    handler.disconnect()
  })

  it.each(['/v1/assistant/stream', '/v1/assistant/personal/stream'])(
    'forwards SSE comments and completion bytes on one assistant RPC for %s',
    async (path) => {
      const chunks = [': keepalive\n\n', 'data: {"kind":"finish","stopReason":"end_turn"}\n\n']
      const apiRpc: SyncApiRpcAdapter = {
        idempotencyScope: 'shared-durable',
        ready: () => true,
        operations: () => ['API_RPC', 'STREAM_ASSISTANT'],
        execute: vi.fn(async () => ({
          status: 200,
          stream: (async function* () {
            for (const chunk of chunks) {
              yield Buffer.from(chunk)
            }
          })(),
        })),
      }
      const { handler, socket } = await authenticatedHandler({ apiRpc })
      enqueue(handler, rpcFrame(1, { method: 'POST', path, stream: true, idempotencyKey: 'assistant-stream' }))
      await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('RPC_END'))
      expect(socket.frames.filter((frame) => frame.type === 'RPC_CHUNK').map((frame) => frame.payload)).toEqual(
        chunks.map((chunk, index) => ({
          index,
          bytes: Buffer.from(chunk).toString('base64'),
          byteLength: Buffer.byteLength(chunk),
        })),
      )
      expect(apiRpc.execute).toHaveBeenCalledTimes(1)
      handler.disconnect()
    },
  )

  it('rejects arbitrary mutating RPC routes even when they carry an idempotency key', async () => {
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC', 'STREAM_ASSISTANT'],
      execute: vi.fn(async () => ({ status: 200, body: { shouldNotRun: true } })),
    }
    const { handler, socket } = await authenticatedHandler({ apiRpc })

    enqueue(
      handler,
      rpcFrame(1, {
        method: 'POST',
        path: '/v1/workflows/status',
        body: { enabled: true },
        idempotencyKey: 'arbitrary-mutation-attempt',
      }),
    )

    await vi.waitFor(() =>
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'OPERATION_UNAVAILABLE', retryable: true }),
    )
    expect(apiRpc.execute).not.toHaveBeenCalled()
    handler.disconnect()
  })

  it.each([
    ['PUT', '/v1/admin/server-settings'],
    ['POST', '/v1/admin/email-delivery/test'],
    ['DELETE', '/v1/admin/invite-links/link-1'],
    ['PUT', '/v1/users/user-1/settings'],
  ] as const)(
    'admits only keyed reviewed settings %s %s and never repeats an uncertain write',
    async (method, path) => {
      const apiRpc: SyncApiRpcAdapter = {
        idempotencyScope: 'shared-durable',
        ready: () => true,
        operations: () => ['API_RPC'],
        execute: vi.fn(async () => ({ status: 200, body: { ok: true } })),
      }
      const { handler, socket } = await authenticatedHandler({ apiRpc })
      const command = { method, path, body: { enabled: true }, idempotencyKey: 'one-settings-intent' }
      enqueue(handler, rpcFrame(1, { requestId: 'settings-first', ...command }))
      await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('RPC_END'))
      enqueue(handler, rpcFrame(2, { requestId: 'settings-duplicate', ...command }))
      await vi.waitFor(() =>
        expect(socket.frames.at(-1)?.payload).toEqual({ code: 'DUPLICATE_REQUEST', retryable: false }),
      )
      expect(apiRpc.execute).toHaveBeenCalledTimes(1)
      enqueue(handler, rpcFrame(3, { method, path }))
      await vi.waitFor(() =>
        expect(socket.frames.at(-1)?.payload).toEqual({ code: 'IDEMPOTENCY_KEY_REQUIRED', retryable: false }),
      )
      expect(apiRpc.execute).toHaveBeenCalledTimes(1)
      handler.disconnect()
    },
  )
  it('completes an exact keyed session heartbeat over the negotiated RPC protocol and rejects neighboring mutations', async () => {
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC'],
      execute: vi.fn(async () => ({ status: 200, body: { active: true, last_seen_at: '2026-10-15T00:00:00.000Z' } })),
    }
    const { handler, socket } = await authenticatedHandler({ apiRpc })
    enqueue(
      handler,
      rpcFrame(1, {
        method: 'POST',
        path: '/v1/sessions/activity',
        body: { device_id: 'routing-fixture' },
        idempotencyKey: 'heartbeat-once',
        stream: false,
      }),
    )
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('RPC_END'))
    expect(apiRpc.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        path: '/v1/sessions/activity',
        body: { device_id: 'routing-fixture' },
        idempotencyKey: 'heartbeat-once',
        identity: expect.objectContaining({ userUuid: 'user-1' }),
      }),
      expect.anything(),
    )
    expect(socket.frames.some((frame) => frame.type === 'RPC_RESPONSE' && payloadOf(frame).status === 200)).toBe(true)
    const rejected = [
      rpcFrame(2, { method: 'POST', path: '/v1/sessions/activity' }),
      rpcFrame(3, { method: 'POST', path: '/v1/sessions/activity/other', idempotencyKey: 'subtree' }),
      rpcFrame(4, { method: 'POST', path: '/v1/sessions/refresh', idempotencyKey: 'refresh' }),
      rpcFrame(5, { method: 'POST', path: '/v1/items', idempotencyKey: 'items' }),
    ]
    for (const [index, frame] of rejected.entries()) {
      enqueue(handler, frame)
      await vi.waitFor(() =>
        expect(socket.frames.at(-1)?.payload).toEqual(
          index === 0
            ? { code: 'IDEMPOTENCY_KEY_REQUIRED', retryable: false }
            : { code: 'OPERATION_UNAVAILABLE', retryable: true },
        ),
      )
    }
    expect(apiRpc.execute).toHaveBeenCalledTimes(1)
    handler.disconnect()
  })

  it.each(['acquire', 'renew', 'release'])(
    'allows only exact keyed chat run-lease %s RPC requests',
    async (operation) => {
      const apiRpc: SyncApiRpcAdapter = {
        idempotencyScope: 'shared-durable',
        ready: () => true,
        operations: () => ['API_RPC'],
        execute: vi.fn(async () => ({ status: 200, body: { accepted: true } })),
      }
      const { handler, socket } = await authenticatedHandler({ apiRpc })
      const path = `/v1/assistant/chats/run-lease/${operation}`
      enqueue(
        handler,
        rpcFrame(1, { method: 'POST', path, body: { chatId: 'legacy' }, idempotencyKey: `lease-${operation}` }),
      )
      await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('RPC_END'))
      expect(apiRpc.execute).toHaveBeenCalledTimes(1)
      enqueue(handler, rpcFrame(2, { method: 'POST', path: `${path}/other`, idempotencyKey: 'neighbor' }))
      await vi.waitFor(() =>
        expect(socket.frames.at(-1)?.payload).toEqual({ code: 'OPERATION_UNAVAILABLE', retryable: true }),
      )
      expect(apiRpc.execute).toHaveBeenCalledTimes(1)
      handler.disconnect()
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
  ])('allows only the reviewed keyed AI POST: %s', async (path) => {
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC'],
      execute: vi.fn(async () => ({ status: 200, body: {} })),
    }
    const { handler, socket } = await authenticatedHandler({ apiRpc })
    enqueue(handler, rpcFrame(1, { method: 'POST', path, body: {}, idempotencyKey: 'ai-call-1' }))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('RPC_END'))
    let sequence = 2
    for (const rejected of [
      { method: 'PUT' as const, path, idempotencyKey: 'wrong-method' },
      { method: 'POST' as const, path: `${path}/other`, idempotencyKey: 'subroute' },
      { method: 'POST' as const, path: `${path}-extra`, idempotencyKey: 'neighbor' },
      { method: 'POST' as const, path },
    ]) {
      const requestId = `rpc-request-${sequence}`
      enqueue(handler, rpcFrame(sequence++, rejected))
      await vi.waitFor(() => expect(socket.frames.at(-1)).toMatchObject({ type: 'ERROR', requestId }))
    }
    expect(apiRpc.execute).toHaveBeenCalledTimes(1)
    handler.disconnect()
  })

  it('fails closed for unavailable adapters, file reads, unsupported verbs, and unkeyed reviewed writes', async () => {
    const unavailableAdapters: Array<SyncApiRpcAdapter | undefined> = [
      undefined,
      {
        idempotencyScope: 'shared-durable',
        ready: () => false,
        operations: () => ['API_RPC'],
        execute: vi.fn(),
      },
      {
        idempotencyScope: 'shared-durable',
        ready: () => true,
        operations: () => ['STREAM_ASSISTANT'],
        execute: vi.fn(),
      },
    ]
    for (const apiRpc of unavailableAdapters) {
      const unavailable = await authenticatedHandler({ apiRpc })
      enqueue(unavailable.handler, rpcFrame(1))
      await vi.waitFor(() =>
        expect(unavailable.socket.frames.at(-1)?.payload).toEqual({
          code: 'OPERATION_UNAVAILABLE',
          retryable: true,
        }),
      )
      unavailable.handler.disconnect()
    }

    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC', 'STREAM_ASSISTANT'],
      execute: vi.fn(async () => ({ status: 200, body: { shouldNotRun: true } })),
    }
    const active = await authenticatedHandler({ apiRpc })
    const rejected = [
      rpcFrame(1, { path: '/v1/files' }),
      rpcFrame(2, { method: 'PUT', path: '/v1/assistant/stream', idempotencyKey: 'put-attempt' }),
      rpcFrame(3, { method: 'POST', path: '/v1/assistant/stream' }),
    ]
    const expectedErrors = [
      { code: 'OPERATION_UNAVAILABLE', retryable: true },
      { code: 'OPERATION_UNAVAILABLE', retryable: true },
      { code: 'IDEMPOTENCY_KEY_REQUIRED', retryable: false },
    ]
    for (const [index, frame] of rejected.entries()) {
      enqueue(active.handler, frame)
      await vi.waitFor(() => expect(active.socket.frames.at(-1)?.payload).toEqual(expectedErrors[index]))
    }
    expect(apiRpc.execute).not.toHaveBeenCalled()
    active.handler.disconnect()
  })

  it('bounds concurrent RPCs and handles duplicate ids plus known and unknown flow-control targets', async () => {
    const releases: Array<() => void> = []
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC'],
      execute: vi.fn<SyncApiRpcAdapter['execute']>(
        (_input, signal) =>
          new Promise((resolve, reject) => {
            releases.push(() => resolve({ status: 200, body: { ok: true } }))
            signal.addEventListener('abort', () => reject(signal.reason), { once: true })
          }),
      ),
    }
    const { handler, socket } = await authenticatedHandler({ apiRpc })
    enqueue(handler, rpcFrame(1, { requestId: 'rpc-active-1' }))
    await vi.waitFor(() => expect(apiRpc.execute).toHaveBeenCalledTimes(1))
    enqueue(handler, rpcFrame(2, { requestId: 'rpc-active-1' }))
    await vi.waitFor(() =>
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'DUPLICATE_REQUEST', retryable: false }),
    )
    for (let index = 2; index <= 8; index += 1) {
      enqueue(handler, rpcFrame(index + 1, { requestId: `rpc-active-${index}` }))
    }
    await vi.waitFor(() => expect(apiRpc.execute).toHaveBeenCalledTimes(8))
    enqueue(handler, rpcFrame(10, { requestId: 'rpc-over-limit' }))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toEqual({ code: 'BUSY', retryable: true }))

    enqueue(handler, rpcCreditFrame(11, 'rpc-missing', 1))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toEqual({ code: 'UNKNOWN_REQUEST', retryable: false }))
    enqueue(handler, rpcCancelFrame(12, 'rpc-missing'))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toEqual({ code: 'UNKNOWN_REQUEST', retryable: false }))
    enqueue(handler, rpcCancelFrame(13, 'rpc-active-1'))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toEqual({ code: 'CANCELLED', retryable: false }))
    for (const release of releases) {
      release()
    }
    await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'RPC_END')).toHaveLength(7))
    handler.disconnect()
  })

  it('keeps socket-local idempotency conflict detection while allowing the two reviewed POST routes', async () => {
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC', 'STREAM_ASSISTANT'],
      execute: vi.fn(async () => ({ status: 200, body: { ok: true } })),
    }
    const { handler, socket } = await authenticatedHandler({ apiRpc })
    const assistant = {
      method: 'POST' as const,
      path: '/v1/assistant/stream',
      body: { prompt: 'same' },
      idempotencyKey: 'assistant-once',
    }
    enqueue(handler, rpcFrame(1, { requestId: 'assistant-first', ...assistant }))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('RPC_END'))
    enqueue(handler, rpcFrame(2, { requestId: 'assistant-duplicate', ...assistant }))
    await vi.waitFor(() =>
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'DUPLICATE_REQUEST', retryable: false }),
    )
    enqueue(handler, rpcFrame(3, { requestId: 'assistant-conflict', ...assistant, body: { prompt: 'different' } }))
    await vi.waitFor(() =>
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'IDEMPOTENCY_KEY_CONFLICT', retryable: false }),
    )
    enqueue(
      handler,
      rpcFrame(4, {
        requestId: 'collaboration-reviewed',
        method: 'POST',
        path: '/v1/collaboration/authorize',
        body: { noteUuid: 'note-1' },
        idempotencyKey: 'collaboration-once',
      }),
    )
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('RPC_END'))
    expect(apiRpc.execute).toHaveBeenCalledTimes(2)
    handler.disconnect()
  })

  it('rejects malformed adapter output and streams reviewed body forms without unsafe headers', async () => {
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC'],
      execute: vi.fn(async (input) => {
        if (input.path === '/v1/rpc/invalid-status') {
          return { status: 99 }
        }
        if (input.path === '/v1/rpc/invalid-stream') {
          return { status: 200, stream: {} as AsyncIterable<Uint8Array> }
        }
        if (input.path === '/v1/rpc/invalid-chunk') {
          return {
            status: 200,
            stream: (async function* () {
              yield 'not-bytes' as unknown as Uint8Array
            })(),
          }
        }
        const body =
          input.path === '/v1/rpc/bytes'
            ? new Uint8Array([1, 2])
            : input.path === '/v1/rpc/string'
              ? 'hello'
              : undefined
        return {
          status: 200,
          headers: {
            'x-request-id': 'safe',
            'Content-Type': 'uppercase-is-not-forwarded',
            etag: 7 as unknown as string,
            'retry-after': 'bad\nvalue',
          },
          body,
        }
      }),
    }
    const { handler, socket } = await authenticatedHandler({ apiRpc })
    const paths = [
      '/v1/rpc/invalid-status',
      '/v1/rpc/invalid-stream',
      '/v1/rpc/invalid-chunk',
      '/v1/rpc/empty',
      '/v1/rpc/bytes',
      '/v1/rpc/string',
    ]
    for (const [index, path] of paths.entries()) {
      enqueue(handler, rpcFrame(index + 1, { requestId: `rpc-shape-${index}`, path, stream: index >= 2 }))
      if (index < 3) {
        await vi.waitFor(() =>
          expect(socket.frames.at(-1)?.payload).toEqual({ code: 'BACKEND_ERROR', retryable: true }),
        )
      } else {
        await vi.waitFor(() =>
          expect(
            socket.frames.some((frame) => frame.type === 'RPC_END' && frame.requestId === `rpc-shape-${index}`),
          ).toBe(true),
        )
      }
    }
    const safeHeaders = payloadOf(
      socket.frames.find((frame) => frame.type === 'RPC_RESPONSE' && frame.requestId === 'rpc-shape-5'),
    ).headers
    expect(safeHeaders).toEqual({ 'x-request-id': 'safe' })
    handler.disconnect()
  })

  /**
   * A deliberate policy refusal and a broken service must not share a code.
   * Reported as BACKEND_ERROR, the adapter's route block-list was
   * indistinguishable from a dead backend — which is exactly how one live
   * diagnosis went the wrong way.
   *
   * Four cases, because the mapping has four ways to be wrong: a real refusal
   * must get its own non-retryable code; an impostor error carrying the refusal
   * name but a code outside the closed set must NOT put that string on the wire;
   * a plain object wearing both the name and a valid code is not an Error and must
   * not be honoured either; and an ordinary failure must still report a retryable
   * BACKEND_ERROR.
   */
  it('separates an adapter refusal from a backend fault on the wire', async () => {
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC'],
      execute: async (input) => {
        if (input.path === '/v1/refused') {
          throw new SyncApiRpcRefusalError('RPC_PATH_FORBIDDEN')
        }
        if (input.path === '/v1/impostor') {
          const impostor = new Error('refusal') as Error & { code: string }
          impostor.name = SYNC_API_RPC_REFUSAL_ERROR_NAME
          impostor.code = 'ARBITRARY_ADAPTER_STRING'
          throw impostor
        }
        if (input.path === '/v1/not-an-error') {
          return Promise.reject({
            name: SYNC_API_RPC_REFUSAL_ERROR_NAME,
            code: 'RPC_PATH_FORBIDDEN',
          } as never)
        }
        throw new Error('the backend did not answer')
      },
    }
    const { handler, socket } = await authenticatedHandler({ apiRpc })

    for (const [index, expected] of [
      ['/v1/refused', { code: 'RPC_PATH_FORBIDDEN', retryable: false }],
      ['/v1/impostor', { code: 'BACKEND_ERROR', retryable: true }],
      ['/v1/not-an-error', { code: 'BACKEND_ERROR', retryable: true }],
      ['/v1/broken', { code: 'BACKEND_ERROR', retryable: true }],
    ].entries()) {
      const [path, payload] = expected as [string, JsonObject]
      const requestId = `rpc-refusal-${index}`
      enqueue(handler, rpcFrame(index + 1, { requestId, path }))
      // Matched by requestId, never `frames.at(-1)`: three of these four answers
      // are the same payload, so a last-frame assertion passes on the PREVIOUS
      // request's frame and stops testing its own case.
      await vi.waitFor(() =>
        expect(
          payloadOf(socket.frames.find((frame) => frame.type === 'ERROR' && frame.requestId === requestId)),
        ).toEqual(payload),
      )
    }
    handler.disconnect()
  })

  it.each([
    ['unsupported method', (payload: JsonObject) => (payload.method = 'OPTIONS')],
    ['absolute path', (payload: JsonObject) => (payload.path = 'https://example.test/v1/users/me')],
    ['short deadline', (payload: JsonObject) => (payload.deadlineMs = 999)],
    ['long deadline', (payload: JsonObject) => (payload.deadlineMs = 120_001)],
    ['fractional credit', (payload: JsonObject) => (payload.initialCreditBytes = 1.5)],
    ['zero credit', (payload: JsonObject) => (payload.initialCreditBytes = 0)],
    ['oversized credit', (payload: JsonObject) => (payload.initialCreditBytes = 4 * 1024 * 1024 + 1)],
    ['invalid stream flag', (payload: JsonObject) => (payload.stream = 'yes')],
    ['invalid headers', (payload: JsonObject) => (payload.headers = { Authorization: 'secret' })],
    ['invalid idempotency key', (payload: JsonObject) => (payload.idempotencyKey = 'bad key')],
    ['GET body', (payload: JsonObject) => (payload.body = { forbidden: true })],
  ])('rejects RPC protocol envelopes with %s', async (_name, mutate) => {
    const active = await authenticatedHandler()
    const frame = rpcFrame(1)
    const payload = frame.payload as JsonObject
    mutate(payload)
    frame.payloadLength = syncPayloadLength(payload)
    enqueue(active.handler, frame)
    await vi.waitFor(() => expect(active.socket.closes.at(-1)?.code).toBe(1008))
    expect(active.socket.frames.at(-1)?.payload).toEqual({ code: 'INVALID_ENVELOPE', retryable: false })
  })

  it('delegates reconnect idempotency to a fleet-shared durable adapter before provider contact', async () => {
    const attempts = new Map<string, Promise<{ status: number; body: unknown }>>()
    const provider = vi.fn(async () => ({ status: 200, body: { response: 'created-once' } }))
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC', 'STREAM_ASSISTANT'],
      execute: vi.fn(async (input) => {
        const key = input.idempotencyKey as string
        let attempt = attempts.get(key)
        if (!attempt) {
          attempt = provider()
          attempts.set(key, attempt)
        }
        return attempt
      }),
    }
    const first = await authenticatedHandler({ apiRpc })
    const second = await authenticatedHandler({ apiRpc })
    const request = {
      method: 'POST' as const,
      path: '/v1/assistant/stream',
      body: { prompt: 'one attempt' },
      idempotencyKey: 'shared-assistant-attempt',
    }

    enqueue(first.handler, rpcFrame(1, { requestId: 'rpc-first-socket', ...request }))
    enqueue(second.handler, rpcFrame(1, { requestId: 'rpc-second-socket', ...request }))
    await vi.waitFor(() => expect(first.socket.frames.at(-1)?.type).toBe('RPC_END'))
    await vi.waitFor(() => expect(second.socket.frames.at(-1)?.type).toBe('RPC_END'))
    expect(apiRpc.execute).toHaveBeenCalledTimes(2)
    expect(provider).toHaveBeenCalledTimes(1)
    first.handler.disconnect()
    second.handler.disconnect()
  })

  it('consumes a ticket atomically and rejects replay on another replica', async () => {
    const tickets = new InMemorySyncAuthTicketStore()
    const issued = await tickets.issue({ userUuid: 'user-1', sessionUuid: 'session-1', deviceId: 'device-1' })
    const build = (socket: FakeSocket, ownerId: string) =>
      new SyncCommandHandler({
        socket,
        ownerId,
        tickets,
        leases: new InMemorySyncCommandLeaseRegistry(),
        socketBudget: new InMemorySyncSocketBudget(),
        authorization: allowAuthorization(),
        backend: committingBackend(),
        isEnabled: () => true,
      })
    const firstSocket = new FakeSocket()
    const secondSocket = new FakeSocket()
    const first = build(firstSocket, 'replica-1')
    const second = build(secondSocket, 'replica-2')

    enqueue(first, authFrame(issued.ticket))
    await vi.waitFor(() => expect(firstSocket.frames.at(-1)?.type).toBe('AUTHENTICATED'))
    enqueue(second, authFrame(issued.ticket))
    await vi.waitFor(() => expect(secondSocket.closes).toHaveLength(1))
    expect(secondSocket.frames.at(-1)?.payload).toEqual({ code: 'AUTH_REJECTED', retryable: false })
    first.disconnect()
  })

  it('rejects an expired ticket', async () => {
    let now = 1_000
    const tickets = new InMemorySyncAuthTicketStore(() => now)
    const issued = await tickets.issue({ userUuid: 'user-1', sessionUuid: 'session-1', deviceId: 'device-1' }, 1_000)
    now += 1_001
    const socket = new FakeSocket()
    const handler = new SyncCommandHandler({
      socket,
      ownerId: 'owner',
      tickets,
      leases: new InMemorySyncCommandLeaseRegistry(),
      socketBudget: new InMemorySyncSocketBudget(),
      authorization: allowAuthorization(),
      backend: committingBackend(),
      isEnabled: () => true,
    })
    enqueue(handler, authFrame(issued.ticket))
    await vi.waitFor(() => expect(socket.closes.at(-1)?.code).toBe(1008))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'AUTH_REJECTED', retryable: false })
  })

  it('fails closed when live authorization becomes stale before a command', async () => {
    const backend = committingBackend()
    const authorization: SyncLiveAuthorizationAdapter = {
      ready: () => true,
      authorize: vi.fn<SyncLiveAuthorizationAdapter['authorize']>(async () => ({
        authorized: false,
        code: 'SESSION_REVOKED',
      })),
    }
    const { handler, socket } = await authenticatedHandler({ authorization, backend })
    enqueue(handler, commandFrame('revoked-command', 1))

    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'NOT_AUTHORIZED', retryable: false })
    expect(backend.execute).not.toHaveBeenCalled()
    handler.disconnect()
  })

  it('repeats full authorization immediately before execute and honors a just-revoked policy', async () => {
    const backend = committingBackend()
    const authorization: SyncLiveAuthorizationAdapter = {
      ready: () => true,
      authorize: vi
        .fn<SyncLiveAuthorizationAdapter['authorize']>()
        .mockResolvedValueOnce({ authorized: true })
        .mockResolvedValueOnce({ authorized: false, code: 'SESSION_REVOKED' }),
    }
    const { handler, socket } = await authenticatedHandler({ authorization, backend })
    enqueue(handler, commandFrame('revoked-after-accept', 1))

    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(socket.frames.map((frame) => frame.type)).toEqual(['AUTHENTICATED', 'ACCEPTED', 'ERROR'])
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'NOT_AUTHORIZED', retryable: false })
    expect(authorization.authorize).toHaveBeenCalledTimes(2)
    expect(backend.execute).not.toHaveBeenCalled()
    await handler.stop()
  })

  it.each([
    ['READ_ONLY', 'READ_ONLY'],
    ['CONTENT_LIMIT', 'CONTENT_LIMIT'],
    ['SHARED_VAULT_FORBIDDEN', 'NOT_AUTHORIZED'],
  ] as const)('maps %s authorization without leaking policy detail', async (authorizationCode, publicCode) => {
    const authorization: SyncLiveAuthorizationAdapter = {
      ready: () => true,
      authorize: vi.fn(async () => ({ authorized: false, code: authorizationCode })),
    }
    const { handler, socket } = await authenticatedHandler({ authorization })
    enqueue(handler, commandFrame(`denied-${authorizationCode}`, 1))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: publicCode, retryable: false })
    handler.disconnect()
  })

  it('enforces exact client order and resumes server sequence', async () => {
    const metrics: SyncCommandMetrics = { increment: vi.fn() }
    const { handler, socket } = await authenticatedHandler({ resumeSequence: 7, metrics })
    expect(socket.frames[0].sequence).toBe(8)
    enqueue(handler, pingFrame(2))
    await vi.waitFor(() => expect(socket.closes.at(-1)?.code).toBe(1008))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'OUT_OF_ORDER', retryable: false })
    expect(metrics.increment).toHaveBeenCalledWith('protocol', 'OUT_OF_ORDER')
    expect(vi.mocked(metrics.increment).mock.calls.filter(([event]) => event === 'protocol')).toHaveLength(1)
  })

  it('returns reconnect STATUS using the same digest and next server sequence', async () => {
    const body = { api: '20200115', items: [] }
    const digest = digestSyncCommandBody(body)
    const { handler, socket } = await authenticatedHandler({ resumeSequence: 40 })
    enqueue(handler, statusFrame('command-1', 1, digest))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('STATUS'))
    expect(socket.frames.at(-1)).toMatchObject({
      sequence: 42,
      digest,
      payload: { status: 'COMMITTED', result: { saved: true } },
    })
    handler.disconnect()
  })

  it('authorizes STATUS live and rejects a backend digest conflict', async () => {
    const digest = 'a'.repeat(64)
    const deniedAuthorization: SyncLiveAuthorizationAdapter = {
      ready: () => true,
      authorize: vi.fn<SyncLiveAuthorizationAdapter['authorize']>(async () => ({
        authorized: false,
        code: 'SESSION_REVOKED',
      })),
    }
    const denied = await authenticatedHandler({ authorization: deniedAuthorization })
    enqueue(denied.handler, statusFrame('status-denied', 1, digest))
    await vi.waitFor(() => expect(denied.socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(denied.socket.frames.at(-1)?.payload).toEqual({ code: 'NOT_AUTHORIZED', retryable: false })

    const conflictingBackend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn(async (input) => ({ digest: input.digest })),
      status: vi.fn<SyncCommandBackendAdapter['status']>(async () => ({ status: 'COMMITTED', digest: 'b'.repeat(64) })),
    }
    const conflicting = await authenticatedHandler({ backend: conflictingBackend })
    enqueue(conflicting.handler, statusFrame('status-conflict', 1, digest))
    await vi.waitFor(() => expect(conflicting.socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(conflicting.socket.frames.at(-1)?.payload).toEqual({ code: 'COMMAND_ID_CONFLICT', retryable: false })
    denied.handler.disconnect()
    conflicting.handler.disconnect()
  })

  it('returns backend errors for failed STATUS without closing the authenticated socket', async () => {
    const backend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn(async (input) => ({ digest: input.digest })),
      status: vi.fn(async () => Promise.reject(new Error('status unavailable'))),
    }
    const { handler, socket } = await authenticatedHandler({ backend })
    enqueue(handler, statusFrame('status-error', 1, 'a'.repeat(64)))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toEqual({ code: 'BACKEND_ERROR', retryable: true }))
    expect(socket.closes).toHaveLength(0)
    handler.disconnect()
  })

  it('allows only one in-flight command per user/device across handlers', async () => {
    const tickets = new InMemorySyncAuthTicketStore()
    const leases = new InMemorySyncCommandLeaseRegistry()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const backend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn(async (input) => {
        await gate
        return { digest: input.digest }
      }),
      status: vi.fn<SyncCommandBackendAdapter['status']>(async (input) => ({
        status: 'UNKNOWN',
        digest: input.digest,
      })),
    }
    const first = await authenticatedHandler({ tickets, leases, backend })
    const second = await authenticatedHandler({ tickets, leases, backend })
    enqueue(first.handler, commandFrame('command-A', 1))
    await vi.waitFor(() => expect(first.socket.frames.at(-1)?.type).toBe('ACCEPTED'))
    enqueue(second.handler, commandFrame('command-B', 1))
    await vi.waitFor(() => expect(second.socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(second.socket.frames.at(-1)?.payload).toEqual({ code: 'BUSY', retryable: true })
    release()
    await vi.waitFor(() => expect(first.socket.frames.at(-1)?.type).toBe('COMMITTED'))
    first.handler.disconnect()
    second.handler.disconnect()
  })

  it('renews an active distributed lease and releases it after commit', async () => {
    const leases = new InMemorySyncCommandLeaseRegistry()
    const renew = vi.spyOn(leases, 'renew')
    const releaseLease = vi.fn<() => void>()
    const backend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn<SyncCommandBackendAdapter['execute']>(
        async (input) =>
          new Promise((resolve) => {
            releaseLease.mockImplementation(() => resolve({ digest: input.digest }))
          }),
      ),
      status: vi.fn<SyncCommandBackendAdapter['status']>(async (input) => ({
        status: 'UNKNOWN',
        digest: input.digest,
      })),
    }
    const active = await authenticatedHandler({ leases, backend, leaseRenewIntervalMs: 5 })
    enqueue(active.handler, commandFrame('renewed-command', 1))
    await vi.waitFor(() => expect(active.socket.frames.at(-1)?.type).toBe('ACCEPTED'))
    await vi.waitFor(() => expect(renew).toHaveBeenCalled())
    releaseLease()
    await vi.waitFor(() => expect(active.socket.frames.at(-1)?.type).toBe('COMMITTED'))
    await expect(
      leases.acquire({
        userUuid: 'user-1',
        deviceId: 'device-1',
        commandId: 'next-command',
        digest: 'a'.repeat(64),
        ownerId: 'next-owner',
      }),
    ).resolves.toEqual({ acquired: true })
    await active.handler.stop()
  })

  it('aborts durable execution and returns retryable LEASE_LOST when renewal loses ownership', async () => {
    const backing = new InMemorySyncCommandLeaseRegistry()
    const leases: SyncCommandLeaseRegistry = {
      distribution: 'shared',
      ready: () => true,
      // InMemorySyncCommandLeaseRegistry declares acquire/release as (input) only,
      // so the signal cannot be forwarded. It was being dropped on the floor before
      // too — the impl has no second parameter — so this is the same call, typed.
      acquire: (input) => backing.acquire(input),
      renew: vi.fn(async () => false),
      release: (input) => backing.release(input),
    }
    const backend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn<SyncCommandBackendAdapter['execute']>(
        async (_input, signal) =>
          new Promise((_resolve, reject) =>
            signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }),
          ),
      ),
      status: vi.fn<SyncCommandBackendAdapter['status']>(async (input) => ({
        status: 'UNKNOWN',
        digest: input.digest,
      })),
    }
    const active = await authenticatedHandler({ leases, backend, leaseRenewIntervalMs: 5 })
    enqueue(active.handler, commandFrame('lost-command', 1))
    await vi.waitFor(() =>
      expect(active.socket.frames.at(-1)?.payload).toEqual({ code: 'LEASE_LOST', retryable: true }),
    )
    expect(leases.renew).toHaveBeenCalled()
    await active.handler.stop()
  })

  it('times out an unresponsive backend, returns a retryable error, and releases the lease', async () => {
    const backend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn<SyncCommandBackendAdapter['execute']>(() => new Promise(() => undefined)),
      status: vi.fn<SyncCommandBackendAdapter['status']>(async (input) => ({
        status: 'UNKNOWN',
        digest: input.digest,
      })),
    }
    const leases = new InMemorySyncCommandLeaseRegistry()
    const { handler, socket } = await authenticatedHandler({ backend, leases, backendTimeoutMs: 5 })
    enqueue(handler, commandFrame('slow-command', 1))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toEqual({ code: 'BACKEND_TIMEOUT', retryable: true }))
    await expect(
      leases.acquire({
        userUuid: 'user-1',
        deviceId: 'device-1',
        commandId: 'next-command',
        digest: 'a'.repeat(64),
        ownerId: 'new-owner',
      }),
    ).resolves.toEqual({ acquired: true })
    handler.disconnect()
  })

  it('reports unavailable authorization as retryable BACKEND_ERROR without executing, then permits authoritative status recovery', async () => {
    const authorization = allowAuthorization()
    authorization.authorize = vi
      .fn()
      .mockRejectedValueOnce(new Error('temporary session authority failure'))
      .mockResolvedValue({ authorized: true })
    const backend = committingBackend()
    backend.status = vi.fn(async (input) => ({ status: 'UNKNOWN' as const, digest: input.digest }))
    const { handler, socket } = await authenticatedHandler({ authorization, backend })
    enqueue(handler, commandFrame('authority-unavailable', 1))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toEqual({ code: 'BACKEND_ERROR', retryable: true }))
    expect(backend.execute).not.toHaveBeenCalled()
    expect(socket.frames.some((frame) => frame.type === 'ACCEPTED')).toBe(false)
    enqueue(handler, statusFrame('authority-unavailable', 2, 'a'.repeat(64)))
    await vi.waitFor(() => expect(payloadOf(socket.frames.at(-1)).status).toBe('UNKNOWN'))
    handler.disconnect()
  })

  it('shares the post-ACCEPTED budget and resolves an execution that commits after its timed-out reply through STATUS', async () => {
    let committed = false
    const authorization = allowAuthorization()
    const backend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn(async (input) => {
        await new Promise((resolve) => setTimeout(resolve, 12_000))
        committed = true
        return { digest: input.digest, payload: { saved: true } }
      }),
      status: vi.fn(async (input) => ({
        status: committed ? ('COMMITTED' as const) : ('ACCEPTED' as const),
        digest: input.digest,
        ...(committed ? { payload: { saved: true } } : {}),
      })),
    }
    const { handler, socket } = await authenticatedHandler({ authorization, backend })
    vi.useFakeTimers()
    try {
      let checks = 0
      authorization.authorize = vi.fn(async () => {
        checks += 1
        if (checks <= 2) {
          await new Promise((resolve) => setTimeout(resolve, checks === 1 ? 14_000 : 12_000))
        }
        return { authorized: true as const }
      })
      enqueue(handler, commandFrame('shared-budget', 1))
      await vi.advanceTimersByTimeAsync(14_000)
      expect(socket.frames.at(-1)?.type).toBe('ACCEPTED')
      await vi.advanceTimersByTimeAsync(12_000)
      expect(backend.execute).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(3_000)
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'BACKEND_TIMEOUT', retryable: true })
      expect(committed).toBe(false)
      const signal = vi.mocked(backend.execute).mock.calls[0]?.[1]
      expect(signal).toBeDefined()
      expect(signal?.aborted).toBe(true)
      enqueue(handler, statusFrame('shared-budget', 2, 'a'.repeat(64)))
      await vi.advanceTimersByTimeAsync(0)
      expect(payloadOf(socket.frames.at(-1)).status).toBe('ACCEPTED')
      await vi.advanceTimersByTimeAsync(9_000)
      expect(committed).toBe(true)
      expect(socket.frames.filter((frame) => frame.type === 'COMMITTED')).toHaveLength(0)
      enqueue(handler, statusFrame('shared-budget', 3, 'a'.repeat(64)))
      await vi.advanceTimersByTimeAsync(0)
      expect(payloadOf(socket.frames.at(-1)).status).toBe('COMMITTED')
    } finally {
      handler.disconnect()
      vi.useRealTimers()
    }
  })

  it('shares the STATUS authorization and backend reply budget', async () => {
    const authorization = allowAuthorization()
    const backend = committingBackend()
    const { handler, socket } = await authenticatedHandler({ authorization, backend })
    vi.useFakeTimers()
    try {
      authorization.authorize = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 12_000))
        return { authorized: true as const }
      })
      backend.status = vi.fn(async (input) => {
        await new Promise((resolve) => setTimeout(resolve, 12_000))
        return { status: 'UNKNOWN' as const, digest: input.digest }
      })
      enqueue(handler, statusFrame('status-budget', 1, 'a'.repeat(64)))
      await vi.advanceTimersByTimeAsync(12_000)
      expect(backend.status).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(3_000)
      expect(socket.frames.at(-1)?.payload).toEqual({ code: 'BACKEND_TIMEOUT', retryable: true })
      await vi.advanceTimersByTimeAsync(9_000)
      expect(socket.frames.filter((frame) => frame.type === 'STATUS')).toHaveLength(0)
    } finally {
      handler.disconnect()
      vi.useRealTimers()
    }
  })

  it.each(['before-authorization', 'before-execution'] as const)(
    'does not start work after the reply budget expires %s',
    async (phase) => {
      const authorization = allowAuthorization()
      const backend = committingBackend()
      const leases = new InMemorySyncCommandLeaseRegistry()
      const { handler, socket } = await authenticatedHandler({ authorization, backend, leases })
      vi.useFakeTimers()
      try {
        if (phase === 'before-authorization') {
          const acquire = leases.acquire.bind(leases)
          vi.spyOn(leases, 'acquire').mockImplementation(async (...args) => {
            const result = await acquire(...args)
            vi.setSystemTime(Date.now() + 15_000)
            return result
          })
        } else {
          let checks = 0
          authorization.authorize = vi.fn(async () => {
            checks += 1
            if (checks === 2) {
              vi.setSystemTime(Date.now() + 15_000)
            }
            return { authorized: true as const }
          })
        }
        enqueue(handler, commandFrame('expired-budget', 1))
        await vi.advanceTimersByTimeAsync(0)
        expect(socket.frames.at(-1)?.payload).toEqual({ code: 'BACKEND_TIMEOUT', retryable: true })
        expect(backend.execute).not.toHaveBeenCalled()
        if (phase === 'before-authorization') {
          expect(authorization.authorize).not.toHaveBeenCalled()
        }
        await expect(
          leases.acquire({
            userUuid: 'user-1',
            deviceId: 'device-1',
            commandId: 'next-command',
            digest: 'a'.repeat(64),
            ownerId: 'new-owner',
          }),
        ).resolves.toEqual({ acquired: true })
      } finally {
        handler.disconnect()
        vi.useRealTimers()
      }
    },
  )

  it('detects a committed digest conflict and supports a committed response without result data', async () => {
    const conflictingBackend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn(async () => ({ digest: 'b'.repeat(64) })),
      status: vi.fn<SyncCommandBackendAdapter['status']>(async (input) => ({
        status: 'UNKNOWN',
        digest: input.digest,
      })),
    }
    const conflict = await authenticatedHandler({ backend: conflictingBackend })
    enqueue(conflict.handler, commandFrame('command-conflict', 1))
    await vi.waitFor(() => expect(conflict.socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(conflict.socket.frames.at(-1)?.payload).toEqual({ code: 'COMMAND_ID_CONFLICT', retryable: false })

    const noResultBackend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn(async (input) => ({ digest: input.digest })),
      status: vi.fn<SyncCommandBackendAdapter['status']>(async (input) => ({
        status: 'UNKNOWN',
        digest: input.digest,
      })),
    }
    const noResult = await authenticatedHandler({ backend: noResultBackend })
    enqueue(noResult.handler, commandFrame('command-no-result', 1))
    await vi.waitFor(() => expect(noResult.socket.frames.at(-1)?.type).toBe('COMMITTED'))
    expect(noResult.socket.frames.at(-1)?.payload).toEqual({ status: 'COMMITTED' })
    conflict.handler.disconnect()
    noResult.handler.disconnect()
  })

  it('closes a slow consumer without retaining more egress', async () => {
    // The threshold is chosen here rather than read from production, so this
    // keeps asserting the GUARD (a full buffer closes 1013 and retains nothing)
    // independently of what the shipped number happens to be. The shipped
    // number has its own test below.
    const { handler, socket } = await authenticatedHandler({ maxBufferedBytes: MAX_SYNC_BUFFERED_BYTES })
    const frameCount = socket.frames.length
    socket.bufferedAmount = MAX_SYNC_BUFFERED_BYTES
    enqueue(handler, pingFrame(1))
    await vi.waitFor(() => expect(socket.closes.at(-1)?.code).toBe(1013))
    expect(socket.frames).toHaveLength(frameCount)
  })

  /**
   * The SHIPPED threshold, and why it is not `MAX_SYNC_BUFFERED_BYTES`.
   *
   * 256 KiB is smaller than one FILES_V1 download frame (a 256 KiB chunk plus
   * its header and prefix), so with the old figure the slow-consumer guard
   * fired on a transfer that was working: measured live, a socket download
   * delivered zero bytes for every file at or above 262,144 bytes, and once the
   * binary frames did flow the `FILES_COMPLETE` that ends the transfer was
   * itself refused and escalated to a 1013 close.
   *
   * So the default must clear the buffering the download protocol authorises —
   * the largest grantable credit plus a frame — and must still be finite.
   */
  it('defaults the slow-consumer threshold to what a file download is allowed to buffer', async () => {
    expect(MAX_SYNC_EGRESS_BUFFERED_BYTES).toBe(MAX_FILE_TRANSFER_CREDIT_BYTES + MAX_FILE_BINARY_FRAME_BYTES)
    expect(MAX_SYNC_EGRESS_BUFFERED_BYTES).toBeGreaterThan(MAX_SYNC_BUFFERED_BYTES)
    expect(MAX_SYNC_EGRESS_BUFFERED_BYTES).toBeGreaterThan(MAX_FILE_BINARY_FRAME_BYTES)

    // A handler with NO override tolerates everything below the constant and
    // closes 1013 at it, so the constant is the live threshold and not decoration.
    const tolerated = await authenticatedHandler()
    const toleratedFrames = tolerated.socket.frames.length
    tolerated.socket.bufferedAmount = MAX_SYNC_EGRESS_BUFFERED_BYTES - 1024
    enqueue(tolerated.handler, pingFrame(1))
    await vi.waitFor(() => expect(tolerated.socket.frames.at(-1)?.type).toBe('PONG'))
    expect(tolerated.socket.frames.length).toBe(toleratedFrames + 1)
    expect(tolerated.socket.closes).toHaveLength(0)
    await tolerated.handler.stop()

    const refused = await authenticatedHandler()
    const refusedFrames = refused.socket.frames.length
    refused.socket.bufferedAmount = MAX_SYNC_EGRESS_BUFFERED_BYTES
    enqueue(refused.handler, pingFrame(1))
    await vi.waitFor(() => expect(refused.socket.closes.at(-1)?.code).toBe(1013))
    expect(refused.socket.frames).toHaveLength(refusedFrames)
    await refused.handler.stop()
  })

  // -------------------------------------------------------------------------
  // Contract C5. A committed result larger than one frame used to be answered
  // with ERROR RESULT_TOO_LARGE, which the client read as an unrecoverable
  // dispatched command (RECOVERY_REQUIRED until sign-out) and re-dialled into
  // the same error. The command IS committed and journaled; only the result
  // does not fit. The answer is a payload-less COMMITTED STATUS carrying the
  // same ids and digest plus `code: 'RESULT_TOO_LARGE'`, so the client fetches
  // the journaled result over HTTP. The socket stays open and healthy.
  // -------------------------------------------------------------------------
  const oversizedResult = { huge: 'x'.repeat(MAX_SYNC_FRAME_BYTES + 100 * 1024) }
  const streamingResult = { unicode: 'a😀"\\é'.repeat(160_000) }
  const resultBackend = (payload: JsonObject): SyncCommandBackendAdapter => ({
    ready: () => true,
    execute: async ({ digest }) => ({ digest, payload }),
    status: async ({ digest }) => ({ status: 'COMMITTED', digest, payload }),
  })

  it('sends a larger direct committed frame only after the client configures result extensions', async () => {
    const { handler, socket } = await authenticatedHandler({ backend: resultBackend(oversizedResult) })
    try {
      expect(socket.frames[0].payload).toMatchObject({ syncResultChunks: true })
      enqueue(handler, syncResultControl(1))
      enqueue(handler, commandFrame('larger-direct-result', 2))
      await handler.drain()
      const reply = socket.frames.at(-1)!
      expect(reply).toMatchObject({ type: 'COMMITTED', payload: { status: 'COMMITTED', result: oversizedResult } })
      expect(reply.payloadLength).toBe(syncPayloadLength(reply.payload as JsonObject))
      const bytes = Buffer.byteLength(JSON.stringify(reply), 'utf8')
      expect(bytes).toBeGreaterThan(MAX_SYNC_FRAME_BYTES)
      expect(bytes).toBeLessThanOrEqual(MAX_SYNC_COMMITTED_FRAME_BYTES)
    } finally {
      await handler.stop()
    }
  })

  for (const phase of ['command', 'status']) {
    it(`streams the committed ${phase} result with one credit per chunk and verifies its byte digest`, async () => {
      const { handler, socket } = await authenticatedHandler({ backend: resultBackend(streamingResult) })
      try {
        const command = commandFrame('streamed-result', 2)
        const request = phase === 'command' ? command : statusFrame('streamed-result', 2, command.digest as string)
        const expected = Buffer.from(JSON.stringify(streamingResult), 'utf8')
        enqueue(handler, syncResultControl(1))
        enqueue(handler, request)
        await handler.drain()
        expect(socket.frames.find((frame) => frame.type === 'SYNC_RESULT_START')).toMatchObject({
          requestId: request.requestId,
          commandId: request.commandId,
          digest: request.digest,
          payload: { byteLength: expected.byteLength },
        })

        // A ping and an incorrect credit cannot advance the result stream.
        enqueue(handler, pingFrame(3))
        enqueue(handler, syncResultControl(4, request, 1))
        await handler.drain()
        expect(socket.frames.at(-1)?.type).toBe('PONG')
        const parts: Buffer[] = []
        const chunkCount = Math.ceil(expected.byteLength / SYNC_RESULT_CHUNK_BYTES)
        for (let index = 0; index < chunkCount; index += 1) {
          const chunks = socket.frames.filter((frame) => frame.type === 'SYNC_RESULT_CHUNK')
          expect(chunks).toHaveLength(index + 1)
          const chunk = chunks[index]
          expect(chunk).toMatchObject({
            requestId: request.requestId,
            commandId: request.commandId,
            digest: request.digest,
          })
          const payload = chunk.payload as { index: number; bytes: string }
          expect(payload.index).toBe(index)
          parts.push(Buffer.from(payload.bytes, 'base64'))
          expect(parts.at(-1)?.byteLength).toBeLessThanOrEqual(SYNC_RESULT_CHUNK_BYTES)
          enqueue(handler, syncResultControl(5 + index, request, index))
          await handler.drain()
        }
        expect(Buffer.concat(parts)).toEqual(expected)
        expect(socket.frames.at(-1)).toMatchObject({
          type: 'SYNC_RESULT_END',
          requestId: request.requestId,
          commandId: request.commandId,
          digest: request.digest,
          payload: { byteLength: expected.byteLength, sha256: sha256Hex(expected) },
        })
        expect(socket.closes).toEqual([])
      } finally {
        await handler.stop()
      }
    })
  }

  it('switches a stalled partial result to the committed HTTP fallback and drops stale credits', async () => {
    const { handler, socket } = await authenticatedHandler({ backend: resultBackend(streamingResult) })
    vi.useFakeTimers()
    try {
      const frame = commandFrame('stalled-result', 2)
      enqueue(handler, syncResultControl(1))
      enqueue(handler, frame)
      await handler.drain()
      expect(socket.frames.at(-1)?.type).toBe('SYNC_RESULT_CHUNK')
      await vi.advanceTimersByTimeAsync(10_000)
      expect(socket.frames.at(-1)).toMatchObject({
        type: 'STATUS',
        requestId: frame.requestId,
        commandId: frame.commandId,
        digest: frame.digest,
        payload: { status: 'COMMITTED', code: 'RESULT_TOO_LARGE' },
      })
      const frames = socket.frames.length
      enqueue(handler, syncResultControl(3, frame, 0))
      await handler.drain()
      expect(socket.frames).toHaveLength(frames)
      expect(socket.closes).toEqual([])
    } finally {
      await handler.stop()
      vi.useRealTimers()
    }
  })

  it('pauses streamed chunks when the shared egress buffer is full and resumes when it drains', async () => {
    const bufferLimit = MAX_SYNC_COMMITTED_FRAME_BYTES
    const { handler, socket } = await authenticatedHandler({
      backend: resultBackend(streamingResult),
      maxBufferedBytes: bufferLimit,
    })
    vi.useFakeTimers()
    try {
      socket.bufferedAmount = bufferLimit - 1024
      enqueue(handler, syncResultControl(1))
      enqueue(handler, commandFrame('buffered-result', 2))
      await handler.drain()
      expect(socket.frames.at(-1)?.type).toBe('SYNC_RESULT_START')
      await vi.advanceTimersByTimeAsync(100)
      expect(socket.frames.at(-1)?.type).toBe('SYNC_RESULT_START')
      expect(socket.closes).toEqual([])

      socket.bufferedAmount = 0
      await vi.advanceTimersByTimeAsync(25)
      expect(socket.frames.at(-1)?.type).toBe('SYNC_RESULT_CHUNK')
    } finally {
      await handler.stop()
      vi.useRealTimers()
    }
  })

  it('falls back without streaming when the serialized result exceeds the allocation cap', async () => {
    const result = { huge: '\u0000'.repeat(Math.ceil(MAX_SYNC_RESULT_BYTES / 6)) }
    const { handler, socket } = await authenticatedHandler({ backend: resultBackend(result) })
    try {
      enqueue(handler, syncResultControl(1))
      enqueue(handler, commandFrame('too-large-to-stream', 2))
      await handler.drain()
      expect(socket.frames.at(-1)).toMatchObject({
        type: 'STATUS',
        payload: { status: 'COMMITTED', code: 'RESULT_TOO_LARGE' },
      })
      expect(socket.frames.some((frame) => frame.type === 'SYNC_RESULT_START')).toBe(false)
    } finally {
      await handler.stop()
    }
  })

  it('answers an oversized COMMITTED result on the COMMAND leg with a payload-less COMMITTED status', async () => {
    const metrics: SyncCommandMetrics = { increment: vi.fn() }
    const backend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn(async (input) => ({ digest: input.digest, payload: oversizedResult })),
      status: vi.fn<SyncCommandBackendAdapter['status']>(async (input) => ({
        status: 'UNKNOWN',
        digest: input.digest,
      })),
    }
    const { handler, socket } = await authenticatedHandler({ backend, metrics })
    const frame = commandFrame('large-result', 1)
    enqueue(handler, frame)
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('STATUS'))
    expect(socket.frames.at(-1)).toMatchObject({
      type: 'STATUS',
      requestId: 'request-large-result',
      commandId: 'large-result',
      digest: frame.digest,
      payload: { status: 'COMMITTED', code: 'RESULT_TOO_LARGE' },
    })
    expect(socket.frames.at(-1)?.payload).not.toHaveProperty('result')
    expect(socket.frames.map((frame) => frame.type)).toEqual(['AUTHENTICATED', 'ACCEPTED', 'STATUS'])
    expect(socket.frames.some((frame) => frame.type === 'ERROR')).toBe(false)
    expect(
      socket.frames.every((frame) => Buffer.byteLength(JSON.stringify(frame), 'utf8') <= MAX_SYNC_FRAME_BYTES),
    ).toBe(true)
    expect(metrics.increment).toHaveBeenCalledWith('egress', 'RESULT_TOO_LARGE_STATUS')
    expect(metrics.increment).not.toHaveBeenCalledWith('egress', 'RESULT_TOO_LARGE')
    expect(socket.closes).toHaveLength(0)

    // The socket is still healthy: a follow-up command on the same socket commits.
    ;(backend.execute as ReturnType<typeof vi.fn>).mockImplementationOnce(async (input: { digest: string }) => ({
      digest: input.digest,
      payload: { small: true },
    }))
    enqueue(handler, commandFrame('small-result', 2))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('COMMITTED'))
    expect(socket.frames.at(-1)?.payload).toEqual({ status: 'COMMITTED', result: { small: true } })
    await handler.stop()
  })

  it('answers an oversized COMMITTED result on the STATUS leg with a payload-less COMMITTED status', async () => {
    const metrics: SyncCommandMetrics = { increment: vi.fn() }
    const body = { api: '20200115', items: [] }
    const digest = digestSyncCommandBody(body)
    const backend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn(async (input) => ({ digest: input.digest })),
      status: vi.fn<SyncCommandBackendAdapter['status']>(async (input) => ({
        status: 'COMMITTED',
        digest: input.digest,
        payload: oversizedResult,
      })),
    }
    const { handler, socket } = await authenticatedHandler({ backend, metrics, resumeSequence: 40 })
    enqueue(handler, statusFrame('large-status', 1, digest))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('STATUS'))
    expect(socket.frames.at(-1)).toMatchObject({
      type: 'STATUS',
      requestId: 'status-large-status',
      commandId: 'large-status',
      sequence: 42,
      digest,
      payload: { status: 'COMMITTED', code: 'RESULT_TOO_LARGE' },
    })
    expect(socket.frames.at(-1)?.payload).not.toHaveProperty('result')
    expect(socket.frames.some((frame) => frame.type === 'ERROR')).toBe(false)
    expect(metrics.increment).toHaveBeenCalledWith('egress', 'RESULT_TOO_LARGE_STATUS')
    expect(socket.closes).toHaveLength(0)
    await handler.stop()
  })

  it('still refuses other oversized egress with the retryable RESULT_TOO_LARGE error', async () => {
    // Only a COMMITTED result has a journaled HTTP fallback; an oversized
    // non-committed answer (here: an ACCEPTED status) keeps the old signal.
    const metrics: SyncCommandMetrics = { increment: vi.fn() }
    const backend: SyncCommandBackendAdapter = {
      ready: () => true,
      execute: vi.fn(async (input) => ({ digest: input.digest })),
      status: vi.fn<SyncCommandBackendAdapter['status']>(async (input) => ({
        status: 'ACCEPTED',
        digest: input.digest,
        payload: oversizedResult,
      })),
    }
    const { handler, socket } = await authenticatedHandler({ backend, metrics })
    enqueue(handler, statusFrame('large-accepted', 1, 'a'.repeat(64)))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toEqual({ code: 'RESULT_TOO_LARGE', retryable: true }))
    expect(socket.frames.some((frame) => frame.type === 'STATUS')).toBe(false)
    expect(
      socket.frames.every((frame) => Buffer.byteLength(JSON.stringify(frame), 'utf8') <= MAX_SYNC_FRAME_BYTES),
    ).toBe(true)
    expect(metrics.increment).toHaveBeenCalledWith('egress', 'RESULT_TOO_LARGE')
    await handler.stop()
  })

  it('uses exact predicted bufferedAmount accounting at the boundary', async () => {
    // Boundary arithmetic, against a threshold this test chooses. See the
    // slow-consumer test above for why the shipped default is larger.
    const { handler, socket } = await authenticatedHandler({ maxBufferedBytes: MAX_SYNC_BUFFERED_BYTES })
    const firstPong = JSON.stringify(
      createSyncServerFrame({
        type: 'PONG',
        requestId: 'ping-request',
        commandId: 'ping-command',
        sequence: 2,
        payload: {},
      }),
    )
    socket.bufferedAmount = MAX_SYNC_BUFFERED_BYTES - Buffer.byteLength(firstPong, 'utf8')
    enqueue(handler, pingFrame(1))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('PONG'))

    const frameCount = socket.frames.length
    const secondPong = JSON.stringify(
      createSyncServerFrame({
        type: 'PONG',
        requestId: 'ping-request',
        commandId: 'ping-command',
        sequence: 3,
        payload: {},
      }),
    )
    socket.bufferedAmount = MAX_SYNC_BUFFERED_BYTES - Buffer.byteLength(secondPong, 'utf8') + 1
    enqueue(handler, pingFrame(2))
    await vi.waitFor(() => expect(socket.closes.at(-1)?.code).toBe(1013))
    expect(socket.frames).toHaveLength(frameCount)
  })

  it('enforces the authenticated per-user socket budget and fully releases it on stop', async () => {
    const budget = new InMemorySyncSocketBudget(1)
    const first = await authenticatedHandler({ socketBudget: budget, ownerId: 'socket-owner-1' })

    const tickets = new InMemorySyncAuthTicketStore()
    const issued = await tickets.issue({ userUuid: 'user-1', sessionUuid: 'session-2', deviceId: 'device-2' })
    const secondSocket = new FakeSocket()
    const second = new SyncCommandHandler({
      socket: secondSocket,
      ownerId: 'socket-owner-2',
      tickets,
      leases: new InMemorySyncCommandLeaseRegistry(),
      socketBudget: budget,
      authorization: allowAuthorization(),
      backend: committingBackend(),
      isEnabled: () => true,
    })
    enqueue(second, authFrame(issued.ticket, 'device-2'))
    await vi.waitFor(() =>
      expect(secondSocket.frames.at(-1)?.payload).toEqual({ code: 'SOCKET_LIMIT', retryable: true }),
    )

    await first.handler.stop()
    const third = await authenticatedHandler({ socketBudget: budget, ownerId: 'socket-owner-3' })
    expect(third.socket.frames.at(-1)?.type).toBe('AUTHENTICATED')
    await Promise.all([second.stop(), third.handler.stop()])
  })

  it('fails closed when the fleet socket reservation cannot be renewed', async () => {
    const release = vi.fn(async () => undefined)
    const budget: SyncSocketBudget = {
      distribution: 'shared',
      ready: () => true,
      acquire: vi.fn(async () => true),
      renew: vi.fn(async () => false),
      release,
    }
    const active = await authenticatedHandler({
      socketBudget: budget,
      ownerId: 'expiring-socket',
      socketBudgetRenewIntervalMs: 200,
    })
    await vi.waitFor(() =>
      expect(active.socket.frames.at(-1)?.payload).toEqual({ code: 'SOCKET_BUDGET_LOST', retryable: true }),
    )
    expect(active.socket.closes.at(-1)?.code).toBe(1013)
    await active.handler.stop()
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('closes safely when a bounded resume sequence exhausts the server sequence space', async () => {
    const { handler, socket } = await authenticatedHandler({ resumeSequence: MAX_SYNC_RESUME_SEQUENCE })
    expect(socket.frames.at(-1)?.sequence).toBe(MAX_SYNC_RESUME_SEQUENCE + 1)
    const frameCount = socket.frames.length
    enqueue(handler, pingFrame(1))
    await vi.waitFor(() => expect(socket.closes.at(-1)?.code).toBe(1008))
    expect(socket.frames).toHaveLength(frameCount)
  })

  // -------------------------------------------------------------------------
  // R6. One Redis operation timeout or ready-flap used to close the WHOLE sync
  // socket: an `acquire` that threw escaped handleCommand into the queue's
  // catch (SYNC_DISABLED, 1013), and a per-frame readiness check closed an
  // authenticated socket 1012 the moment any store left `ready` -- taking the
  // invite, collaboration, RPC and files lanes with it. Store trouble is now one
  // command's problem, and a socket-budget renewal gets one retry.
  // -------------------------------------------------------------------------
  it('answers BUSY and keeps the socket open when the lease store cannot be reached for one command', async () => {
    const metrics: SyncCommandMetrics = { increment: vi.fn() }
    const backing = new InMemorySyncCommandLeaseRegistry()
    const leases: SyncCommandLeaseRegistry = {
      distribution: 'shared',
      ready: () => true,
      acquire: vi
        .fn<SyncCommandLeaseRegistry['acquire']>()
        .mockRejectedValueOnce(new Error('Sync Redis operation timed out.'))
        .mockImplementation((input) => backing.acquire(input)),
      renew: (input) => backing.renew(input),
      release: (input) => backing.release(input),
    }
    const backend = committingBackend()
    const { handler, socket } = await authenticatedHandler({ leases, backend, metrics })

    enqueue(handler, commandFrame('lease-store-timeout', 1))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'BUSY', retryable: true })
    expect(socket.closes).toHaveLength(0)
    expect(metrics.increment).toHaveBeenCalledWith('lease', 'acquire_error')
    expect(metrics.increment).not.toHaveBeenCalledWith('backend', 'transport_unavailable')
    expect(backend.execute).not.toHaveBeenCalled()

    // The same socket carries the retry once the store answers again.
    enqueue(handler, commandFrame('lease-store-timeout', 2))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('COMMITTED'))
    expect(socket.closes).toHaveLength(0)
    await handler.stop()
  })

  it('refuses COMMAND and STATUS individually while a store or the session plane is unready, and keeps the other lanes', async () => {
    const metrics: SyncCommandMetrics = { increment: vi.fn() }
    let leasesReady = true
    let sessionReady = true
    const backing = new InMemorySyncCommandLeaseRegistry()
    const leases: SyncCommandLeaseRegistry = {
      distribution: 'shared',
      ready: () => leasesReady,
      acquire: (input) => backing.acquire(input),
      renew: (input) => backing.renew(input),
      release: (input) => backing.release(input),
    }
    const authorization: SyncLiveAuthorizationAdapter = {
      ready: () => true,
      sessionAuthorizationReady: () => sessionReady,
      authorize: vi.fn<SyncLiveAuthorizationAdapter['authorize']>(async () => ({ authorized: true })),
    }
    const backend = committingBackend()
    const { handler, socket } = await authenticatedHandler({ leases, authorization, backend, metrics })

    leasesReady = false
    enqueue(handler, commandFrame('no-lease-store', 1))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'OPERATION_UNAVAILABLE', retryable: true })
    expect(metrics.increment).toHaveBeenCalledWith('command', 'unavailable')
    expect(backend.execute).not.toHaveBeenCalled()
    // Not closed: a PING on the same socket is still answered.
    enqueue(handler, pingFrame(2))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('PONG'))
    expect(socket.closes).toHaveLength(0)

    leasesReady = true
    sessionReady = false
    enqueue(handler, statusFrame('no-session-plane', 3, 'a'.repeat(64)))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('ERROR'))
    expect(socket.frames.at(-1)?.payload).toEqual({ code: 'OPERATION_UNAVAILABLE', retryable: true })
    expect(metrics.increment).toHaveBeenCalledWith('status', 'unavailable')
    expect(backend.status).not.toHaveBeenCalled()
    expect(authorization.authorize).not.toHaveBeenCalled()
    expect(socket.closes).toHaveLength(0)

    // Both back: the socket that was never closed commits normally.
    sessionReady = true
    enqueue(handler, commandFrame('stores-back', 4))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('COMMITTED'))
    expect(socket.closes).toHaveLength(0)
    await handler.stop()
  })

  it('retries a socket-budget renewal once when its outcome is unknown, and closes only when the retry fails too', async () => {
    const survivingMetrics: SyncCommandMetrics = { increment: vi.fn() }
    const survivingRenew = vi
      .fn<SyncSocketBudget['renew']>()
      .mockRejectedValueOnce(new Error('Sync Redis socket budget renewal outcome is unknown.'))
      .mockResolvedValue(true)
    const surviving = await authenticatedHandler({
      socketBudget: {
        distribution: 'shared',
        ready: () => true,
        acquire: vi.fn(async () => true),
        renew: survivingRenew,
        release: vi.fn(async () => undefined),
      },
      ownerId: 'flapping-socket',
      socketBudgetRenewIntervalMs: 20,
      socketBudgetRenewRetryDelayMs: 20,
      metrics: survivingMetrics,
    })
    await vi.waitFor(() => expect(survivingRenew.mock.calls.length).toBeGreaterThanOrEqual(3))
    expect(surviving.socket.closes).toHaveLength(0)
    expect(surviving.socket.frames.some((frame) => frame.type === 'ERROR')).toBe(false)
    expect(survivingMetrics.increment).toHaveBeenCalledWith('socket_budget', 'renew_retry')
    expect(survivingMetrics.increment).not.toHaveBeenCalledWith('socket_budget', 'error')
    await surviving.handler.stop()

    const lostMetrics: SyncCommandMetrics = { increment: vi.fn() }
    const lostRenew = vi.fn<SyncSocketBudget['renew']>(async () => {
      throw new Error('Sync Redis socket budget is not ready.')
    })
    const lost = await authenticatedHandler({
      socketBudget: {
        distribution: 'shared',
        ready: () => true,
        acquire: vi.fn(async () => true),
        renew: lostRenew,
        release: vi.fn(async () => undefined),
      },
      ownerId: 'still-flapping-socket',
      // The first renewal lands after the AUTHENTICATED frame has been observed.
      socketBudgetRenewIntervalMs: 200,
      socketBudgetRenewRetryDelayMs: 30,
      metrics: lostMetrics,
    })
    await vi.waitFor(() =>
      expect(lost.socket.frames.at(-1)?.payload).toEqual({ code: 'SOCKET_BUDGET_LOST', retryable: true }),
    )
    expect(lost.socket.closes.at(-1)?.code).toBe(1013)
    // Exactly the original attempt plus its one retry; not a third.
    expect(lostRenew).toHaveBeenCalledTimes(2)
    expect(lostMetrics.increment).toHaveBeenCalledWith('socket_budget', 'renew_retry')
    expect(lostMetrics.increment).toHaveBeenCalledWith('socket_budget', 'error')
    await lost.handler.stop()
  })

  // -------------------------------------------------------------------------
  // R36. A lease outlives a SIGKILLed gateway by up to its TTL, so the device's
  // first command on its next socket is refused BUSY. Nothing logged that.
  // -------------------------------------------------------------------------
  it('names a BUSY lease on the first command of a fresh socket and logs it through the throttled refusal logger', async () => {
    const metrics: SyncCommandMetrics = { increment: vi.fn() }
    const logRefusal = vi.fn()
    const leases: SyncCommandLeaseRegistry = {
      distribution: 'shared',
      ready: () => true,
      acquire: vi.fn(async () => ({ acquired: false as const, reason: 'BUSY' as const })),
      renew: vi.fn(async () => false),
      release: vi.fn(async () => undefined),
    }
    const { handler, socket } = await authenticatedHandler({ leases, metrics, logRefusal })

    enqueue(handler, commandFrame('after-crash', 1))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toEqual({ code: 'BUSY', retryable: true }))
    expect(metrics.increment).toHaveBeenCalledWith('lease', 'busy')
    expect(metrics.increment).toHaveBeenCalledWith('lease', 'busy-after-close')
    expect(logRefusal).toHaveBeenCalledTimes(1)
    expect(logRefusal).toHaveBeenCalledWith(
      expect.stringMatching(/lease outlived its socket/i),
      'lease:busy-after-close',
      {
        code: 'BUSY',
      },
    )

    // A later BUSY on the same socket is ordinary contention, not the crash signature.
    enqueue(handler, commandFrame('after-crash', 2))
    await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'ERROR')).toHaveLength(2))
    expect(
      (metrics.increment as ReturnType<typeof vi.fn>).mock.calls.filter(([, code]) => code === 'busy'),
    ).toHaveLength(2)
    expect(
      (metrics.increment as ReturnType<typeof vi.fn>).mock.calls.filter(([, code]) => code === 'busy-after-close'),
    ).toHaveLength(1)
    expect(logRefusal).toHaveBeenCalledTimes(1)
    expect(socket.closes).toHaveLength(0)
    handler.disconnect()
  })

  // -------------------------------------------------------------------------
  // R8. The pre-execute authorization already validated the session; the
  // backend used to validate it a third time. The handler hands the SECOND
  // authorization's evidence (never the first, which is older) to execute, and
  // the STATUS authorization's evidence to status.
  // -------------------------------------------------------------------------
  it('hands the pre-execute authorization session to execute and the STATUS session to status', async () => {
    const first = { validated: 'first' }
    const second = { validated: 'second' }
    const forStatus = { validated: 'status' }
    const authorization: SyncLiveAuthorizationAdapter = {
      ready: () => true,
      authorize: vi
        .fn<SyncLiveAuthorizationAdapter['authorize']>()
        .mockResolvedValueOnce({ authorized: true, session: first })
        .mockResolvedValueOnce({ authorized: true, session: second })
        .mockResolvedValueOnce({ authorized: true, session: forStatus }),
    }
    const backend = committingBackend()
    const { handler, socket } = await authenticatedHandler({ authorization, backend })

    const frame = commandFrame('with-session', 1)
    enqueue(handler, frame)
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('COMMITTED'))
    expect(backend.execute).toHaveBeenCalledTimes(1)
    expect(backend.execute).toHaveBeenCalledWith(
      expect.objectContaining({ commandId: 'with-session' }),
      expect.any(AbortSignal),
      second,
    )
    expect((backend.execute as ReturnType<typeof vi.fn>).mock.calls[0][2]).not.toBe(first)

    enqueue(handler, statusFrame('with-session', 2, frame.digest as string))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('STATUS'))
    expect(backend.status).toHaveBeenCalledWith(
      expect.objectContaining({ commandId: 'with-session' }),
      expect.any(AbortSignal),
      forStatus,
    )
    handler.disconnect()
  })

  // -------------------------------------------------------------------------
  // Contract C6. SESSION_STALE (bearer rotated: re-ticket once and retry) and
  // LIVE_SYNC_DISABLED (per-user switch off: permanent) are PUBLIC codes with
  // their own retryability; SHADOW_BANNED is still never revealed.
  // -------------------------------------------------------------------------
  it.each([
    ['SESSION_STALE', 'SESSION_STALE', true],
    ['LIVE_SYNC_DISABLED', 'LIVE_SYNC_DISABLED', false],
    ['SHADOW_BANNED', 'NOT_AUTHORIZED', false],
    ['SESSION_REVOKED', 'NOT_AUTHORIZED', false],
  ] as const)(
    'reports %s as %s with retryable=%s on COMMAND and STATUS',
    async (authorizationCode, publicCode, retryable) => {
      const authorization: SyncLiveAuthorizationAdapter = {
        ready: () => true,
        authorize: vi.fn(async () => ({ authorized: false as const, code: authorizationCode })),
      }
      const backend = committingBackend()
      const { handler, socket } = await authenticatedHandler({ authorization, backend })
      enqueue(handler, commandFrame(`denied-${authorizationCode}`, 1))
      await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('ERROR'))
      expect(socket.frames.at(-1)?.payload).toEqual({ code: publicCode, retryable })
      enqueue(handler, statusFrame(`denied-${authorizationCode}`, 2, 'a'.repeat(64)))
      await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'ERROR')).toHaveLength(2))
      expect(socket.frames.at(-1)?.payload).toEqual({ code: publicCode, retryable })
      expect(backend.execute).not.toHaveBeenCalled()
      expect(backend.status).not.toHaveBeenCalled()
      expect(socket.closes).toHaveLength(0)
      handler.disconnect()
    },
  )

  // -------------------------------------------------------------------------
  // Contract C4. The discovery adapter reports the HMAC INITIAL epoch; once a
  // room's epoch has rotated (last editor left, key/membership change) that
  // epoch is refused forever and the room is unjoinable. The handler asks a
  // resolver for the room's CURRENT epoch and binds the one-use challenge to
  // it, so the client echoes an epoch the room will accept.
  // -------------------------------------------------------------------------
  const INITIAL_ROOM_EPOCH = 'initial_room_epoch_0001'
  const ROTATED_ROOM_EPOCH = 'rotated_room_epoch_0002'

  /** Discovery reports the initial epoch; a grant echoes whatever epoch the request expects (as the real service does). */
  function echoingCollaborationAdapter() {
    const authorizeCollaboration = vi.fn(
      async ({ request }: Parameters<SyncCollaborationAuthorizationAdapter['authorizeCollaboration']>[0]) =>
        request.epochDiscovery === true
          ? {
              authorized: true as const,
              epochDiscovery: true as const,
              room: request.noteUuid,
              serverUpdatedAtTimestamp: 123,
              collaborationProtocolVersion: 3 as const,
              roomEpoch: INITIAL_ROOM_EPOCH,
              collaborationSecurityEpoch: collaborationEpochs.securityEpoch,
            }
          : {
              authorized: true as const,
              capability: 'collaboration-capability',
              room: request.noteUuid,
              expiresIn: 300,
              serverUpdatedAtTimestamp: 123,
              collaborationProtocolVersion: 3 as const,
              roomEpoch: request.expectedRoomEpoch as string,
              collaborationSecurityEpoch: collaborationEpochs.securityEpoch,
              ...(typeof request.leaseRequestId === 'string' ? { leaseRequestId: request.leaseRequestId } : {}),
              ...(typeof request.bootstrapChallenge === 'string'
                ? { bootstrapChallenge: request.bootstrapChallenge }
                : {}),
            },
    )
    const adapter: SyncCollaborationAuthorizationAdapter = {
      collaborationAuthorizationReady: () => true,
      authorizeCollaboration,
    }
    return { adapter, authorizeCollaboration }
  }

  it(
    'binds the discovery challenge to the resolved current room epoch and refuses the initial one',
    { timeout: CHALLENGE_TEST_TIMEOUT },
    async () => {
      const metrics: SyncCommandMetrics = { increment: vi.fn() }
      const { adapter, authorizeCollaboration } = echoingCollaborationAdapter()
      const collaborationRoomEpochResolver = vi.fn(async () => ROTATED_ROOM_EPOCH)
      const { handler, socket } = await authenticatedHandler({
        collaborationAuthorization: adapter,
        collaborationRoomEpochResolver,
        metrics,
      })

      enqueue(handler, collaborationAuthorizationFrame(1))
      await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('COLLABORATION_AUTHORIZED'))
      const discovery = payloadOf(socket.frames.at(-1))
      expect(discovery).toMatchObject({ epochDiscovery: true, roomEpoch: ROTATED_ROOM_EPOCH })
      expect(collaborationRoomEpochResolver).toHaveBeenCalledWith('note-1', collaborationEpochs.securityEpoch)
      expect(metrics.increment).toHaveBeenCalledWith('collaboration_authorization', 'epoch_resolved')

      // The initial (adapter-reported) epoch is no longer what the challenge is bound to.
      enqueue(
        handler,
        collaborationAuthorizationFrame(2, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: INITIAL_ROOM_EPOCH,
          epochDiscoveryChallenge: discovery.epochDiscoveryChallenge,
          epochDiscoveryRequestId: discovery.epochDiscoveryRequestId,
        }),
      )
      await expectDenials(socket, 1, 'NOT_AUTHORIZED')
      expect(authorizeCollaboration).toHaveBeenCalledTimes(1)

      // A fresh discovery bound to the resolved epoch grants for exactly that epoch.
      enqueue(handler, collaborationAuthorizationFrame(3))
      await vi.waitFor(() =>
        expect(socket.frames.filter((frame) => frame.type === 'COLLABORATION_AUTHORIZED')).toHaveLength(2),
      )
      const second = payloadOf(socket.frames.at(-1))
      enqueue(
        handler,
        collaborationAuthorizationFrame(4, {
          noteUuid: 'note-1',
          collaborationProtocolVersion: 3,
          expectedRoomEpoch: ROTATED_ROOM_EPOCH,
          epochDiscoveryChallenge: second.epochDiscoveryChallenge,
          epochDiscoveryRequestId: second.epochDiscoveryRequestId,
          leaseRequestId: 'lease-1',
        }),
      )
      await expectGrants(socket, 1)
      expect(socket.frames.at(-1)?.payload).toMatchObject({ roomEpoch: ROTATED_ROOM_EPOCH, leaseRequestId: 'lease-1' })
      expect(authorizeCollaboration).toHaveBeenCalledTimes(3)
      handler.disconnect()
    },
  )

  type RoomEpochResolver = NonNullable<SyncCommandHandlerOptions['collaborationRoomEpochResolver']>
  const resolverCases: Array<{ label: string; resolver: RoomEpochResolver; expectedMetric?: string }> = [
    { label: 'answers nothing', resolver: async () => undefined },
    {
      label: 'throws',
      resolver: async () => {
        throw new Error('room state unavailable')
      },
      expectedMetric: 'epoch_resolver_failed',
    },
    {
      label: 'exceeds its budget',
      resolver: () => new Promise<string>(() => undefined),
      expectedMetric: 'epoch_resolver_failed',
    },
    { label: 'answers a malformed epoch', resolver: async () => 'no', expectedMetric: 'epoch_resolver_invalid' },
    { label: 'answers the initial epoch', resolver: async () => INITIAL_ROOM_EPOCH },
  ]

  it.each(resolverCases)('keeps the initial epoch when the resolver $label', async ({ resolver, expectedMetric }) => {
    const metrics: SyncCommandMetrics = { increment: vi.fn() }
    const { adapter } = echoingCollaborationAdapter()
    const { handler, socket } = await authenticatedHandler({
      collaborationAuthorization: adapter,
      collaborationRoomEpochResolver: resolver,
      collaborationRoomEpochResolverTimeoutMs: 20,
      metrics,
    })
    enqueue(handler, collaborationAuthorizationFrame(1))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('COLLABORATION_AUTHORIZED'))
    const discovery = payloadOf(socket.frames.at(-1))
    expect(discovery).toMatchObject({ epochDiscovery: true, roomEpoch: INITIAL_ROOM_EPOCH })
    if (expectedMetric) {
      expect(metrics.increment).toHaveBeenCalledWith('collaboration_authorization', expectedMetric)
    }
    expect(metrics.increment).not.toHaveBeenCalledWith('collaboration_authorization', 'epoch_resolved')

    enqueue(
      handler,
      collaborationAuthorizationFrame(2, {
        noteUuid: 'note-1',
        collaborationProtocolVersion: 3,
        expectedRoomEpoch: INITIAL_ROOM_EPOCH,
        epochDiscoveryChallenge: discovery.epochDiscoveryChallenge,
        epochDiscoveryRequestId: discovery.epochDiscoveryRequestId,
      }),
    )
    await expectGrants(socket, 1)
    expect(socket.closes).toHaveLength(0)
    handler.disconnect()
  })

  // -------------------------------------------------------------------------
  // N6. `rpc backpressure_wait` fired once per stalled 64 KiB chunk. It is now
  // aggregated per RPC and emitted once when the RPC finishes, with the stall
  // count and the longest single wait as optional samples.
  // -------------------------------------------------------------------------
  it('emits one backpressure metric per RPC with the stall count and longest wait', async () => {
    const metrics: SyncCommandMetrics = { increment: vi.fn(), observe: vi.fn() }
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC'],
      execute: vi.fn(async () => ({
        status: 200,
        headers: { 'content-type': 'application/octet-stream' },
        stream: (async function* () {
          yield Buffer.from('12345678')
          yield Buffer.from('abcdefgh')
        })(),
      })),
    }
    const { handler, socket } = await authenticatedHandler({ apiRpc, metrics })
    enqueue(handler, rpcFrame(1, { requestId: 'rpc-stalls', stream: true, initialCreditBytes: 4 }))
    await vi.waitFor(() => expect(socket.frames.map((frame) => frame.type)).toContain('RPC_RESPONSE'))
    expect(metrics.increment).not.toHaveBeenCalledWith('rpc', 'backpressure_wait')

    // Two stalls: the first chunk waits for credit, so does the second.
    enqueue(handler, rpcCreditFrame(2, 'rpc-stalls', 8))
    await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'RPC_CHUNK')).toHaveLength(1))
    enqueue(handler, rpcCreditFrame(3, 'rpc-stalls', 8))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('RPC_END'))

    const backpressure = (metrics.increment as ReturnType<typeof vi.fn>).mock.calls.filter(
      ([event, code]) => event === 'rpc' && code === 'backpressure_wait',
    )
    expect(backpressure).toHaveLength(1)
    expect(metrics.observe).toHaveBeenCalledWith('rpc', 'backpressure_wait_count', 2)
    expect(metrics.observe).toHaveBeenCalledWith('rpc', 'backpressure_wait_max_ms', expect.any(Number))
    const [, , maxWaitMs] = (metrics.observe as ReturnType<typeof vi.fn>).mock.calls.find(
      ([, code]) => code === 'backpressure_wait_max_ms',
    ) as [string, string, number]
    expect(maxWaitMs).toBeGreaterThanOrEqual(0)
    handler.disconnect()
  })

  it('emits no backpressure metric for an RPC that never stalled', async () => {
    const metrics: SyncCommandMetrics = { increment: vi.fn(), observe: vi.fn() }
    const apiRpc: SyncApiRpcAdapter = {
      idempotencyScope: 'shared-durable',
      ready: () => true,
      operations: () => ['API_RPC'],
      execute: vi.fn(async () => ({ status: 200, body: { ok: true } })),
    }
    const { handler, socket } = await authenticatedHandler({ apiRpc, metrics })
    enqueue(handler, rpcFrame(1, { requestId: 'rpc-smooth' }))
    await vi.waitFor(() => expect(socket.frames.at(-1)?.type).toBe('RPC_END'))
    expect(metrics.increment).not.toHaveBeenCalledWith('rpc', 'backpressure_wait')
    expect(metrics.observe).not.toHaveBeenCalled()
    handler.disconnect()
  })
})

/**
 * The ingress queue, with the FILES_V1 binary plane on it.
 *
 * `MAX_SYNC_QUEUED_FRAMES` is 8, but every frame of either plane used to be
 * charged against ONE allowance -- `MAX_SYNC_QUEUED_BYTES`, which is
 * `MAX_SYNC_FRAME_BYTES`, the largest single JSON frame. A full binary frame
 * carries a 262,144-byte chunk, so TWO chunks are 524,288 bytes, byte for byte
 * the WHOLE of that allowance, and any header at all puts the pair over it.
 * There was never a header short enough for two frames to fit: the advertised
 * depth on this plane was really ONE, and the second outstanding frame was not
 * paused but closed -- `failAndClose('BACKPRESSURE', 'File transfer queue is
 * full.', 1013)`.
 *
 * Measured on a single container built from `main`, uploading 4,194,304 bytes
 * over `/sockets/sync`: one frame outstanding completed every run (3.47 MB/s on
 * loopback); two outstanding closed `1013 File transfer queue is full.` after
 * exactly two frames, 3/3 -- including a probe pacing itself exactly the way the
 * shipped browser client's `sendBinaryWithBackpressure` does.
 *
 * These cases drive `enqueueBinary` directly, with no event loop turn between
 * the two calls, because that is the only way to hold two frames in the queue
 * deterministically: the in-process socket harness in `gateway.attach.test.ts`
 * was instrumented and never stacked two frames, even with a 250 ms stall in the
 * storage double.
 */
describe('sync files ingress queue', () => {
  const FULL_CHUNK = new Uint8Array(MAX_FILE_CHUNK_BYTES)
  for (let index = 0; index < FULL_CHUNK.byteLength; index++) {
    FULL_CHUNK[index] = index % 251
  }

  const UPLOAD_OPEN_PAYLOAD = {
    resource: { ownershipType: 'user', remoteIdentifier: 'remote-queue', fileUuid: 'file-queue' },
    decryptedSize: 64 * MAX_FILE_CHUNK_BYTES,
    declaredSize: 64 * MAX_FILE_CHUNK_BYTES,
    mimeType: 'application/octet-stream',
    deadlineMs: 30_000,
  }

  /** A full-size UPLOAD_CHUNK frame for the transfer the double hands out. */
  function uploadFrame(index: number): Uint8Array {
    return new Uint8Array(
      encodeFileBinaryFrame(
        {
          kind: 'UPLOAD_CHUNK',
          requestId: 'files-upload',
          transferId: 'transfer-queue',
          generation: 1,
          index,
          offset: index * MAX_FILE_CHUNK_BYTES,
          declaredSize: 64 * MAX_FILE_CHUNK_BYTES,
          byteLength: FULL_CHUNK.byteLength,
          sha256: sha256Hex(FULL_CHUNK),
          final: false,
        },
        FULL_CHUNK,
      ),
    )
  }

  /**
   * A storage double whose `uploadChunk` does not return until the test says so,
   * so a frame provably stays IN the queue while the next ones are offered.
   */
  function stallingFilesAdapter(): { adapter: SyncFilesAdapter; release: () => void; started: () => number } {
    let releaseAll = (): void => undefined
    const gate = new Promise<void>((resolve) => {
      releaseAll = resolve
    })
    let started = 0
    const adapter: SyncFilesAdapter = {
      ready: () => true,
      metadata: async ({ resources }) => resources.map((resource) => ({ resource, exists: false as const })),
      openUpload: async ({ descriptor }) => ({
        transferId: 'transfer-queue',
        generation: 1,
        resumeId: 'resume-queue',
        nextIndex: 0,
        nextOffset: 0,
        declaredSize: descriptor.declaredSize,
      }),
      uploadChunk: async ({ header }) => {
        started += 1
        await gate
        return {
          duplicate: false,
          nextIndex: header.index + 1,
          nextOffset: header.offset + header.byteLength,
          resumeId: 'resume-queue',
        }
      },
      finishUpload: async () => ({ sha256: sha256Hex(FULL_CHUNK) }),
      openDownload: async () => ({
        transferId: 'transfer-queue-down',
        generation: 1,
        resumeId: 'resume-queue-down',
        declaredSize: FULL_CHUNK.byteLength,
        nextIndex: 0,
        nextOffset: 0,
      }),
      readDownloadChunk: async ({ index, offset }) => ({
        index,
        offset,
        declaredSize: FULL_CHUNK.byteLength,
        bytes: FULL_CHUNK.slice(),
        final: true,
      }),
      cancel: async () => undefined,
    }
    return { adapter, release: () => releaseAll(), started: () => started }
  }

  async function uploadReady(files: SyncFilesAdapter): Promise<{ handler: SyncCommandHandler; socket: FakeSocket }> {
    const { handler, socket } = await authenticatedHandler({ files })
    enqueue(handler, {
      version: 1,
      channel: 'sync',
      type: 'FILES_UPLOAD_OPEN',
      requestId: 'files-upload',
      commandId: 'files-upload',
      sequence: 1,
      payloadLength: syncPayloadLength(UPLOAD_OPEN_PAYLOAD),
      payload: UPLOAD_OPEN_PAYLOAD,
    })
    await vi.waitFor(() => expect(socket.frames.map((frame) => frame.type)).toContain('FILES_ACCEPTED'))
    return { handler, socket }
  }

  it('admits a second whole binary frame while the first is still queued', async () => {
    const { adapter, release, started } = stallingFilesAdapter()
    const { handler, socket } = await uploadReady(adapter)

    const first = uploadFrame(0)
    const second = uploadFrame(1)
    // The exact arithmetic that used to refuse the second frame. The old ceiling
    // was ONE `MAX_SYNC_FRAME_BYTES`, and two chunks are that figure exactly
    // (2 x 262,144 = 524,288), so the pair could not fit under it whatever the
    // header cost -- and now it fits in this plane's own allowance. The old
    // ceiling is named as the per-frame constant it was, not as
    // `MAX_SYNC_QUEUED_BYTES`, because that one has since moved.
    expect(2 * MAX_FILE_CHUNK_BYTES).toBe(MAX_SYNC_FRAME_BYTES)
    expect(first.byteLength + second.byteLength).toBeGreaterThan(MAX_SYNC_FRAME_BYTES)
    expect(first.byteLength + second.byteLength).toBeLessThanOrEqual(MAX_SYNC_QUEUED_BINARY_BYTES)

    // No event loop turn between these two: the first is provably still queued.
    handler.enqueueBinary(first, first.byteLength)
    handler.enqueueBinary(second, second.byteLength)

    expect(socket.closes).toEqual([])
    release()
    await vi.waitFor(() => expect(socket.frames.filter((frame) => frame.type === 'FILES_CHUNK_ACK')).toHaveLength(2))
    expect(started()).toBe(2)
    expect(socket.closes).toEqual([])
    handler.disconnect()
  })

  it('admits the whole advertised depth, then refuses on the FRAME count and names the file plane', async () => {
    const metrics = { increment: vi.fn() }
    const { adapter, release } = stallingFilesAdapter()
    const { handler, socket } = await authenticatedHandler({ files: adapter, metrics })
    enqueue(handler, {
      version: 1,
      channel: 'sync',
      type: 'FILES_UPLOAD_OPEN',
      requestId: 'files-upload',
      commandId: 'files-upload',
      sequence: 1,
      payloadLength: syncPayloadLength(UPLOAD_OPEN_PAYLOAD),
      payload: UPLOAD_OPEN_PAYLOAD,
    })
    await vi.waitFor(() => expect(socket.frames.map((frame) => frame.type)).toContain('FILES_ACCEPTED'))

    // Every one of the frames the queue says it holds, with nothing draining.
    for (let index = 0; index < MAX_SYNC_QUEUED_BINARY_FRAMES; index++) {
      const frame = uploadFrame(index)
      handler.enqueueBinary(frame, frame.byteLength)
    }
    expect(socket.closes).toEqual([])
    expect(metrics.increment).not.toHaveBeenCalledWith('backpressure', 'files_ingress')

    // The limit is still a limit, and the refusal still names THIS plane.
    const overrun = uploadFrame(MAX_SYNC_QUEUED_BINARY_FRAMES)
    handler.enqueueBinary(overrun, overrun.byteLength)
    expect(metrics.increment).toHaveBeenCalledWith('backpressure', 'files_ingress')
    expect(socket.closes).toEqual([{ code: 1013, reason: 'File transfer queue is full.' }])
    release()
    handler.disconnect()
  })

  /**
   * The two planes are counted separately, and this is the direction in which
   * that still decides an outcome.
   *
   * The JSON plane's allowance is now 8 x `MAX_SYNC_FRAME_BYTES` = 4,194,304,
   * which is LARGER than the file plane's 8 x `MAX_FILE_BINARY_FRAME_BYTES` =
   * 2,129,984. So the original direction -- a queued binary frame pushing a
   * command frame over the JSON allowance -- is no longer reachable with legal
   * frames at all (the whole 8-frame depth, in any mix, is at most 4,194,304 and
   * only ever exactly that when every frame is a maximum JSON frame). Asserting
   * it would be asserting something that cannot fail, so this case tests the
   * direction that CAN: a queued command frame must not eat into the file plane's
   * allowance, which is the smaller of the two and therefore the one a shared
   * counter would overrun.
   */
  it('does not charge a queued command frame against the file plane', async () => {
    const { adapter, release } = stallingFilesAdapter()
    const { handler, socket } = await uploadReady(adapter)

    // A PING's payload must be EMPTY (`parseSyncClientFrame`), so its size is
    // DECLARED rather than padded: `enqueue(raw, rawBytes)` is charged its
    // `rawBytes` argument, which is exactly the wire size the gateway passes in
    // (`gateway.ts` -> `rawDataByteLength(data)`), and one maximum frame is the
    // worst case the JSON plane has to admit.
    const ping = JSON.stringify({
      version: 1,
      channel: 'sync',
      type: 'PING',
      requestId: 'ping-during-transfer',
      commandId: 'ping-during-transfer',
      sequence: 2,
      payloadLength: syncPayloadLength({}),
      payload: {},
    })
    const binaryFrameCount = MAX_SYNC_QUEUED_BINARY_FRAMES - 1
    const binaryFrameBytes = uploadFrame(0).byteLength
    // The arithmetic a shared counter would refuse: the binary frames alone fit
    // this plane's allowance, and the command frame's bytes on top of them do not.
    expect(binaryFrameCount * binaryFrameBytes).toBeLessThanOrEqual(MAX_SYNC_QUEUED_BINARY_BYTES)
    expect(MAX_SYNC_FRAME_BYTES + binaryFrameCount * binaryFrameBytes).toBeGreaterThan(MAX_SYNC_QUEUED_BINARY_BYTES)

    // One tick, no microtask in between, so the command frame is provably still
    // charged when the last binary frame is offered.
    handler.enqueue(ping, MAX_SYNC_FRAME_BYTES)
    for (let index = 0; index < binaryFrameCount; index++) {
      const frame = uploadFrame(index)
      handler.enqueueBinary(frame, frame.byteLength)
    }

    // Admission is synchronous, so a shared counter closed the socket above.
    expect(socket.closes).toEqual([])
    release()
    await vi.waitFor(() =>
      expect(socket.frames.filter((frame) => frame.type === 'FILES_CHUNK_ACK')).toHaveLength(binaryFrameCount),
    )
    expect(socket.frames.map((candidate) => candidate.type)).toContain('PONG')
    expect(socket.closes).toEqual([])
    handler.disconnect()
  })
})

/**
 * The ingress queue again, on the JSON COMMAND plane.
 *
 * `MAX_SYNC_QUEUED_BINARY_FRAMES` is 8 here too, and `MAX_SYNC_QUEUED_BYTES` used to be
 * `MAX_SYNC_FRAME_BYTES` -- ONE frame. So the advertised depth was really one on
 * this plane as well, and the arithmetic is the same shape as the binary plane's:
 * a ceiling equal to one frame means one frame of concurrency, and overrunning it
 * closed the socket 1013 rather than pausing it.
 *
 * The window is long. `queuedBytes` is released only once a frame is FULLY
 * processed, and `process` awaits `handleCommand`, which awaits TWO
 * `authorizeCommand` calls, the durable `backend.execute` and the lease release --
 * bounded only by `SYNC_BACKEND_TIMEOUT_MS` (15 s). Measured live on a single
 * container, an ordinary SYNC_ITEMS COMMAND takes 47 ms from write to COMMITTED,
 * and for all of it a 400 KB command holds 409,902 of the old 524,288 bytes, so
 * any further frame above 114,386 bytes was refused -- and refused means
 * `failAndClose`, not a wait, so one more ordinary frame took every lane on the
 * socket down. Both frames are individually legal (each under
 * `MAX_SYNC_FRAME_BYTES`) and together far under the command plane's token bucket
 * (`DEFAULT_SYNC_WEBSOCKET_INGRESS_LIMITS.byteCapacity`, 2 MiB), so nothing else
 * in the stack objected.
 *
 * WHAT IS PROVEN WHERE. The refusal is proven HERE, deterministically. It could
 * NOT be reproduced live on a single container -- the gateway did not read the
 * second frame until the first was released, at gaps of 0, 1, 2, 5, 10 and 20 ms
 * inside that 47 ms window -- because a DirectCall backend over synchronous
 * better-sqlite3 resolves through microtasks alone and never returns libuv to the
 * poll phase, so no socket read is delivered. The binary plane's overlap WAS
 * reproduced live, and the difference is that a file chunk's `fs` write is real
 * I/O. On compose the same await is a real gRPC round trip; that the window is
 * open there is an inference from those measurements, not a measurement of
 * compose.
 *
 * Nothing in the suite ran two lanes concurrently, which is why no existing case
 * saw it. These drive `enqueue` directly, with no event loop turn between the
 * calls, for the same reason the binary cases do: the in-process socket harness in
 * `gateway.attach.test.ts` cannot hold a queue depth above one.
 */
describe('sync command ingress queue', () => {
  it('admits two ordinary command frames whose combined size exceeds one frame', async () => {
    // The relationship: the queue's byte allowance now covers the frame depth it
    // advertises, so the FRAME count is what binds.
    expect(MAX_SYNC_QUEUED_BYTES).toBeGreaterThanOrEqual(2 * MAX_SYNC_FRAME_BYTES)

    const { handler, socket } = await authenticatedHandler()
    const first = commandFrame('command-inflight', 1, {
      api: '20200115',
      items: [],
      padding: 'x'.repeat(400 * 1024),
    })
    const second = commandFrame('command-concurrent', 2, {
      api: '20200115',
      items: [],
      padding: 'x'.repeat(150 * 1024),
    })
    const firstBytes = Buffer.byteLength(rawFrame(first))
    const secondBytes = Buffer.byteLength(rawFrame(second))
    // Each is legal on its own, and the pair is nowhere near the plane's token
    // bucket -- only the queue ever objected.
    expect(firstBytes).toBeLessThanOrEqual(MAX_SYNC_FRAME_BYTES)
    expect(secondBytes).toBeLessThanOrEqual(MAX_SYNC_FRAME_BYTES)
    expect(firstBytes + secondBytes).toBeGreaterThan(MAX_SYNC_FRAME_BYTES)
    expect(firstBytes + secondBytes).toBeLessThan(DEFAULT_SYNC_WEBSOCKET_INGRESS_LIMITS.byteCapacity)

    // No event loop turn between these two: the first is provably still queued,
    // because admission is synchronous and release waits for full processing.
    enqueue(handler, first)
    enqueue(handler, second)

    expect(socket.closes).toEqual([])
    await vi.waitFor(() =>
      expect(socket.frames.filter((frame) => frame.type === 'COMMITTED').map((frame) => frame.commandId)).toEqual([
        'command-inflight',
        'command-concurrent',
      ]),
    )
    expect(socket.closes).toEqual([])
    handler.disconnect()
  })

  it('admits the whole advertised depth, then refuses on the FRAME count and names the command plane', async () => {
    const metrics = { increment: vi.fn() }
    const { handler, socket } = await authenticatedHandler({ metrics })

    // A PING's payload must be EMPTY (`parseSyncClientFrame`), so each frame's
    // size is DECLARED rather than padded: `enqueue(raw, rawBytes)` is charged its
    // `rawBytes` argument, which is exactly the wire size the gateway passes in
    // (`gateway.ts` -> `rawDataByteLength(data)`). Declaring the per-frame maximum
    // is the worst case the queue has to admit.
    const pingAt = (sequence: number): string =>
      JSON.stringify({
        version: 1,
        channel: 'sync',
        type: 'PING',
        requestId: `ping-depth-${sequence}`,
        commandId: `ping-depth-${sequence}`,
        sequence,
        payloadLength: syncPayloadLength({}),
        payload: {},
      })

    for (let index = 0; index < MAX_SYNC_QUEUED_FRAMES; index++) {
      handler.enqueue(pingAt(index + 1), Buffer.byteLength(pingAt(index + 1)))
    }
    expect(socket.closes).toEqual([])
    expect(metrics.increment).not.toHaveBeenCalledWith('backpressure', 'ingress')

    // The limit is still a limit, and the refusal still names THIS plane.
    handler.enqueue(pingAt(MAX_SYNC_QUEUED_FRAMES + 1), Buffer.byteLength(pingAt(MAX_SYNC_QUEUED_FRAMES + 1)))
    expect(metrics.increment).toHaveBeenCalledWith('backpressure', 'ingress')
    expect(socket.closes).toEqual([{ code: 1013, reason: 'Sync command queue is full.' }])
    handler.disconnect()
  })
})

describe('sync failure operational context', () => {
  it.each(['authorization', 'backend-execute', 'backend-status'] as const)(
    'reports %s failures without credentials, payloads or identifiers',
    async (phase) => {
      const logRefusal = vi.fn()
      const secret = 'private-body-credential-fixture'
      const backend: SyncCommandBackendAdapter = {
        ready: () => true,
        execute: vi.fn(async (input) => {
          if (phase === 'backend-execute') {
            throw new Error(secret)
          }
          return { digest: input.digest }
        }),
        status: vi.fn(async () => {
          throw new Error(secret)
        }),
      }
      const authorization: SyncLiveAuthorizationAdapter = {
        ready: () => true,
        authorize: vi.fn(async () => {
          if (phase === 'authorization') {
            throw new Error(secret)
          }
          return { authorized: true as const }
        }),
      }
      const { handler, socket } = await authenticatedHandler({ backend, authorization, logRefusal })
      try {
        const frame = commandFrame('private-command-fixture', 1, { items: [], privateValue: secret })
        enqueue(
          handler,
          phase === 'backend-status' ? statusFrame('private-command-fixture', 1, frame.digest as string) : frame,
        )
        await vi.waitFor(() => expect(socket.frames.at(-1)?.payload).toMatchObject({ code: 'BACKEND_ERROR' }))
        expect(logRefusal).toHaveBeenCalledWith(
          '[ws-sync] operation did not complete',
          expect.stringContaining(phase),
          expect.objectContaining({ phase, outcome: 'error', elapsedMs: expect.any(Number) }),
        )
        const emitted = JSON.stringify(logRefusal.mock.calls)
        for (const value of [secret, 'private-command-fixture', 'user-1', 'session-token']) {
          expect(emitted).not.toContain(value)
        }
      } finally {
        await handler.stop()
      }
    },
  )
})
