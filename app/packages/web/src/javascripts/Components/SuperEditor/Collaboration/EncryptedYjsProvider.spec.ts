/**
 * @jest-environment node
 */
import { webcrypto } from 'node:crypto'
import * as Y from 'yjs'
import { bindRoomTitle, roomTitle } from './CollaborationTitle'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import { Awareness, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness'
import {
  EncryptedYjsProvider,
  MAX_ACTIVE_INBOUND_CRYPTO,
  MAX_INBOUND_CHUNK_DECRYPTS,
  MAX_YJS_TRANSFER_BYTES,
  LOCAL_AWARENESS_MIN_INTERVAL_MS,
  YJS_CHUNK_PLAINTEXT_BYTES,
  YJS_TRANSFER_TIMEOUT_MS,
} from './EncryptedYjsProvider'
import {
  CollaborationCipherError,
  createRoomCipher,
  createCollaborationRoomCipher,
  createCollaborationReplayLedger,
  RoomCipher,
} from './RoomCrypto'
import { COLLABORATION_PRESENCE_HEARTBEAT_INTERVAL_MS, type CollabChannel, type CollabFrame } from './CollabChannel'

const TEST_ROOM_EPOCH = 'room_epoch_0000000000000001'

Object.defineProperty(globalThis, 'crypto', {
  configurable: true,
  value: webcrypto,
})

/** Fast identity-equivalent transport used only to isolate provider behavior. */
const createTestTransportCipher = (): RoomCipher => ({
  encrypt: async (plaintext) => Buffer.from(plaintext).toString('base64'),
  decrypt: async (payload) => new Uint8Array(Buffer.from(payload, 'base64')),
})

const generateTestRoomKey = (): Promise<CryptoKey> =>
  globalThis.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]) as Promise<CryptoKey>

// In-memory hub that mirrors the gateway's room relay semantics: frames go to
// every OTHER member of the room, and a join prompts existing members to re-sync.
class LoopbackHub {
  private readonly handlers = new Map<symbol, (f: CollabFrame) => void>()
  private readonly rooms = new Map<string, Set<symbol>>()

  channel(): CollabChannel {
    const id = Symbol('chan')
    return {
      isConnected: () => true,
      subscribe: (handler) => {
        this.handlers.set(id, handler)
        return () => this.handlers.delete(id)
      },
      send: (frame) => this.relay(id, frame),
      // The loopback authorizer always grants (membership is out of scope here);
      // the gateway-side capability verification is unit-tested separately.
      authorize: () => Promise.resolve('test-capability'),
    }
  }

  private relay(from: symbol, frame: CollabFrame): void {
    if (frame.t === 'room-join') {
      const set = this.rooms.get(frame.room) ?? new Set<symbol>()
      set.add(from)
      this.rooms.set(frame.room, set)
      this.handlers.get(from)?.({ t: 'room-joined', room: frame.room, requestId: frame.requestId })
      // Ask existing members to re-sync (gateway behaviour).
      for (const member of set) {
        if (member !== from) this.handlers.get(member)?.({ t: 'room-sync', room: frame.room })
      }
      return
    }
    if (frame.t === 'room-leave') {
      this.rooms.get(frame.room)?.delete(from)
      return
    }
    const members = this.rooms.get(frame.room)
    if (!members) return
    for (const member of members) {
      if (member !== from) this.handlers.get(member)?.(frame)
    }
  }
}

class ReconnectableLoopbackHub {
  private readonly handlers = new Map<symbol, (f: CollabFrame) => void>()
  private readonly statusHandlers = new Map<symbol, (connected: boolean) => void>()
  private readonly connected = new Map<symbol, boolean>()
  private readonly rooms = new Map<string, Set<symbol>>()

  channel(): { channel: CollabChannel; setConnected(connected: boolean): void } {
    const id = Symbol('reconnectable-channel')
    this.connected.set(id, true)
    return {
      channel: {
        isConnected: () => this.connected.get(id) === true,
        subscribe: (handler) => {
          this.handlers.set(id, handler)
          return () => this.handlers.delete(id)
        },
        subscribeStatus: (handler) => {
          this.statusHandlers.set(id, handler)
          return () => this.statusHandlers.delete(id)
        },
        send: (frame) => {
          if (this.connected.get(id)) {
            this.relay(id, frame)
          }
        },
        authorize: async () => 'fresh-capability',
      },
      setConnected: (connected) => {
        if (this.connected.get(id) === connected) {
          return
        }
        this.connected.set(id, connected)
        if (!connected) {
          for (const members of this.rooms.values()) {
            members.delete(id)
          }
        }
        this.statusHandlers.get(id)?.(connected)
      },
    }
  }

  private relay(from: symbol, frame: CollabFrame): void {
    if (frame.t === 'room-join') {
      const members = this.rooms.get(frame.room) ?? new Set<symbol>()
      members.add(from)
      this.rooms.set(frame.room, members)
      this.handlers.get(from)?.({ t: 'room-joined', room: frame.room, requestId: frame.requestId })
      for (const member of members) {
        if (member !== from) {
          this.handlers.get(member)?.({ t: 'room-sync', room: frame.room })
        }
      }
      return
    }
    if (frame.t === 'room-leave') {
      this.rooms.get(frame.room)?.delete(from)
      return
    }
    for (const member of this.rooms.get(frame.room) ?? []) {
      if (member !== from && this.connected.get(member)) {
        this.handlers.get(member)?.(frame)
      }
    }
  }
}

async function settle(...providers: EncryptedYjsProvider[]): Promise<void> {
  // Updates may cascade (full-state replies, etc.); flush a few rounds.
  for (let i = 0; i < 6; i++) {
    await Promise.all(providers.map((p) => p.flush()))
  }
}

async function flushMicrotasksUntil(predicate: () => boolean, turns = 40): Promise<void> {
  for (let turn = 0; turn < turns && !predicate(); turn += 1) {
    await Promise.resolve()
  }
}

/** A joined, epoch-bound provider whose inbound frames the test drives directly. */
function createPresenceProvider(room: string): {
  provider: EncryptedYjsProvider
  sent: CollabFrame[]
  inbound: { deliver(frame: CollabFrame): void }
  onFatal: jest.Mock
  release: jest.Mock
} {
  const sent: CollabFrame[] = []
  const release = jest.fn()
  const onFatal = jest.fn()
  let handler: ((frame: CollabFrame) => void) | undefined
  const lease = {
    requestId: `${room}-lease`,
    shouldBootstrap: true,
    protocolVersion: 3 as const,
    maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
    roomEpoch: TEST_ROOM_EPOCH,
    release,
  }
  const provider = new EncryptedYjsProvider(
    new Y.Doc(),
    room,
    {
      isConnected: () => true,
      authorize: jest.fn(),
      subscribe: (received) => {
        handler = received
        return () => {
          handler = undefined
        }
      },
      send: (frame) => sent.push(frame),
    },
    createTestTransportCipher(),
    undefined,
    lease.requestId,
    {
      activeLease: lease,
      shouldBootstrap: true,
      expectedRoomEpoch: TEST_ROOM_EPOCH,
      validateAttachment: jest.fn(() => true),
      reactivate: jest.fn(),
      onFatal,
    },
  )
  return { provider, sent, inbound: { deliver: (frame) => handler?.(frame) }, onFatal, release }
}

/** Seed a remote cursor exactly as `applyAwarenessUpdate` would: both `states` and `meta`. */
function seedRemoteAwareness(
  provider: EncryptedYjsProvider,
  clientId: number,
): { getStates(): Map<number, Record<string, unknown>> } {
  const awareness = provider.awareness as unknown as {
    getStates(): Map<number, Record<string, unknown>>
    meta: Map<number, { clock: number; lastUpdated: number }>
  }
  awareness.getStates().set(clientId, { name: 'Alice' })
  awareness.meta.set(clientId, { clock: 1, lastUpdated: Date.now() })
  return awareness
}

function remotePresenceJoin(
  room: string,
  localClientId: number,
  ttlMilliseconds: number,
): Extract<CollabFrame, { t: 'room-presence' }> {
  return {
    t: 'room-presence',
    room,
    roomEpoch: TEST_ROOM_EPOCH,
    protocolVersion: 3,
    action: 'joined',
    presenceId: `${room}-remote-presence`,
    userUuid: 'remote-user',
    clientId: localClientId === 9_001 ? 9_002 : 9_001,
    ttlMilliseconds,
  }
}

/**
 * The provider reads the ambient `document` for visibility; this node-environment spec has
 * none, so install a minimal one for the duration of a test.
 */
function installFakeVisibilityDocument(): {
  document: {
    visibilityState: string
    dispatchVisibilityChange(): void
    listenerCount(): number
  }
  restore(): void
} {
  const listeners = new Set<() => void>()
  const fake = {
    visibilityState: 'visible',
    addEventListener: (type: string, listener: () => void) => {
      if (type === 'visibilitychange') {
        listeners.add(listener)
      }
    },
    removeEventListener: (type: string, listener: () => void) => {
      if (type === 'visibilitychange') {
        listeners.delete(listener)
      }
    },
    dispatchVisibilityChange: () => {
      for (const listener of [...listeners]) {
        listener()
      }
    },
    listenerCount: () => listeners.size,
  }
  const host = globalThis as { document?: unknown }
  const previous = host.document
  host.document = fake
  return {
    document: fake,
    restore: () => {
      if (previous === undefined) {
        delete host.document
      } else {
        host.document = previous
      }
    },
  }
}

describe('EncryptedYjsProvider convergence', () => {
  it('fails closed and releases the active lease when a ciphertext room epoch mismatches', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    let inbound: ((frame: CollabFrame) => void) | undefined
    const release = jest.fn()
    const onFatal = jest.fn()
    const lease = {
      requestId: 'epoch-bound-lease',
      shouldBootstrap: false,
      protocolVersion: 3 as const,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release,
    }
    const cipher: RoomCipher = {
      encrypt: async (plaintext) => Buffer.from(plaintext).toString('base64'),
      decrypt: async () => {
        throw new CollaborationCipherError('EPOCH_MISMATCH')
      },
    }
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'epoch-bound-room',
      {
        isConnected: () => true,
        authorize: jest.fn(),
        subscribe: (handler) => {
          inbound = handler
          return jest.fn()
        },
        send: jest.fn(),
      },
      cipher,
      undefined,
      lease.requestId,
      {
        activeLease: lease,
        shouldBootstrap: false,
        validateAttachment: jest.fn(() => true),
        reactivate: jest.fn(),
        onFatal,
      },
    )

    try {
      provider.connect()
      await settle(provider)
      inbound?.({ t: 'yjs', room: 'epoch-bound-room', payload: 'opaque-ciphertext' })
      await settle(provider)

      expect(provider.isRoomJoined()).toBe(false)
      expect(provider.getLastSyncFailure()).toBe('encrypted-yjs-fatal')
      expect(release).toHaveBeenCalledTimes(1)
      expect(onFatal).toHaveBeenCalledWith(
        'Live collaboration stopped because the encrypted room epoch changed. Reconnect to continue.',
      )
    } finally {
      provider.destroy()
      consoleError.mockRestore()
    }
  })

  it('attaches to the hook-activated lease and waits for its correlated peer state without replaying room-join', async () => {
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    const remote = new Y.Doc()
    remote.getText('content').insert(0, 'authoritative peer state')
    const remotePayload = Buffer.from(Y.encodeStateAsUpdate(remote)).toString('base64')
    const channel: CollabChannel = {
      isConnected: () => true,
      authorize: jest.fn(),
      subscribe: (handler) => {
        inbound = handler
        return () => {
          inbound = undefined
        }
      },
      send: (frame) => {
        sent.push(frame)
        if (frame.t === 'yjs' && frame.transferId) {
          inbound?.({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId, protocolVersion: 3 })
        } else if (frame.t === 'yjs-retry') {
          inbound?.({
            t: 'yjs',
            room: frame.room,
            payload: remotePayload,
            stateRequestId: frame.requestId,
          })
        }
      },
    }
    const release = jest.fn()
    const lease = {
      requestId: 'already-active-request',
      shouldBootstrap: false,
      protocolVersion: 3 as const,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release,
    }
    const doc = new Y.Doc()
    const provider = new EncryptedYjsProvider(
      doc,
      'active-room',
      channel,
      createTestTransportCipher(),
      undefined,
      lease.requestId,
      {
        activeLease: lease,
        shouldBootstrap: false,
        validateAttachment: jest.fn(() => true),
        reactivate: jest.fn(),
        onFatal: jest.fn(),
      },
    )
    const sync = jest.fn()
    provider.on('sync', sync as never)

    provider.connect()
    await settle(provider)

    expect(sent.some((frame) => frame.t === 'room-reserve' || frame.t === 'room-join')).toBe(false)
    const stateRequest = sent.find(
      (frame): frame is Extract<CollabFrame, { t: 'yjs-retry' }> => frame.t === 'yjs-retry',
    )
    expect(stateRequest?.requestId).toEqual(expect.any(String))
    expect(doc.getText('content').toString()).toBe('authoritative peer state')
    expect(sync).toHaveBeenCalledWith(true)
    provider.destroy()
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('heartbeats only an active epoch-bound lease and dedupes encrypted-awareness presence activity', async () => {
    jest.useFakeTimers()
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    const onPresenceActivity = jest.fn()
    const release = jest.fn()
    const lease = {
      requestId: 'presence-lease',
      shouldBootstrap: true,
      protocolVersion: 3 as const,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release,
    }
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'presence-room',
      {
        isConnected: () => true,
        authorize: jest.fn(),
        subscribe: (handler) => {
          inbound = handler
          return () => {
            inbound = undefined
          }
        },
        send: (frame) => sent.push(frame),
      },
      createTestTransportCipher(),
      undefined,
      lease.requestId,
      {
        activeLease: lease,
        shouldBootstrap: true,
        expectedRoomEpoch: TEST_ROOM_EPOCH,
        validateAttachment: jest.fn(() => true),
        reactivate: jest.fn(),
        onFatal: jest.fn(),
        onPresenceActivity,
      },
    )

    try {
      expect(sent.filter((frame) => frame.t === 'room-presence-heartbeat')).toHaveLength(0)
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())

      const firstHeartbeat = sent.find(
        (frame): frame is Extract<CollabFrame, { t: 'room-presence-heartbeat' }> =>
          frame.t === 'room-presence-heartbeat',
      )
      expect(firstHeartbeat).toEqual({
        t: 'room-presence-heartbeat',
        room: 'presence-room',
        requestId: lease.requestId,
        expectedRoomEpoch: TEST_ROOM_EPOCH,
        protocolVersion: 3,
        clientId: provider.doc.clientID,
      })

      jest.advanceTimersByTime(COLLABORATION_PRESENCE_HEARTBEAT_INTERVAL_MS)
      expect(sent.filter((frame) => frame.t === 'room-presence-heartbeat')).toHaveLength(2)

      const remoteClientId = provider.doc.clientID === 9_001 ? 9_002 : 9_001
      const awareness = provider.awareness as unknown as {
        getStates(): Map<number, Record<string, unknown>>
      }
      awareness.getStates().set(remoteClientId, {
        name: 'Alice',
        awarenessData: { userUuid: 'remote-user' },
      })
      const joined: Extract<CollabFrame, { t: 'room-presence'; action: 'joined' }> = {
        t: 'room-presence',
        room: 'presence-room',
        roomEpoch: TEST_ROOM_EPOCH,
        protocolVersion: 3,
        action: 'joined',
        presenceId: 'remote-presence',
        userUuid: 'remote-user',
        clientId: remoteClientId,
        ttlMilliseconds: 30_000,
      }
      inbound?.(joined)
      inbound?.(joined)
      inbound?.({ ...joined, roomEpoch: 'room_epoch_0000000000000002', presenceId: 'wrong-epoch' })
      expect(onPresenceActivity).toHaveBeenCalledTimes(1)
      expect(onPresenceActivity).toHaveBeenCalledWith({
        action: 'joined',
        presenceId: 'remote-presence',
        userUuid: 'remote-user',
        clientId: remoteClientId,
        label: 'Alice',
      })

      const revoked: Extract<CollabFrame, { t: 'room-presence'; action: 'left' }> = {
        t: 'room-presence',
        room: 'presence-room',
        roomEpoch: TEST_ROOM_EPOCH,
        protocolVersion: 3,
        action: 'left',
        presenceId: 'remote-presence',
        userUuid: 'remote-user',
        clientId: remoteClientId,
        reason: 'revoked',
      }
      inbound?.(revoked)
      inbound?.(revoked)
      expect(onPresenceActivity).toHaveBeenCalledTimes(2)
      expect(onPresenceActivity).toHaveBeenLastCalledWith({
        action: 'left',
        presenceId: 'remote-presence',
        userUuid: 'remote-user',
        clientId: remoteClientId,
        label: 'Alice',
        reason: 'revoked',
      })
      expect(awareness.getStates().has(remoteClientId)).toBe(false)

      const heartbeatsBeforeDisconnect = sent.filter((frame) => frame.t === 'room-presence-heartbeat').length
      provider.disconnect()
      jest.advanceTimersByTime(COLLABORATION_PRESENCE_HEARTBEAT_INTERVAL_MS * 3)
      expect(sent.filter((frame) => frame.t === 'room-presence-heartbeat')).toHaveLength(heartbeatsBeforeDisconnect)
      expect(onPresenceActivity).toHaveBeenCalledTimes(2)
    } finally {
      provider.destroy()
      jest.clearAllTimers()
      jest.useRealTimers()
    }
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('does not reannounce existing peers after a brief local socket disconnect', async () => {
    jest.useFakeTimers()
    const room = 'quiet-reconnect-room'
    let connected = true
    let status: ((connected: boolean) => void) | undefined
    let inbound: ((frame: CollabFrame) => void) | undefined
    const onPresenceActivity = jest.fn()
    const lease = {
      requestId: 'quiet-lease',
      shouldBootstrap: true,
      protocolVersion: 3 as const,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release: jest.fn(),
    }
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      room,
      {
        isConnected: () => connected,
        authorize: jest.fn(),
        subscribe: (handler) => {
          inbound = handler
          return jest.fn()
        },
        subscribeStatus: (handler) => {
          status = handler
          return jest.fn()
        },
        send: jest.fn(),
      },
      createTestTransportCipher(),
      undefined,
      lease.requestId,
      {
        activeLease: lease,
        shouldBootstrap: true,
        expectedRoomEpoch: TEST_ROOM_EPOCH,
        validateAttachment: () => true,
        reactivate: async () => ({ ...lease, requestId: 'quiet-reconnected-lease' }),
        onFatal: jest.fn(),
        onPresenceActivity,
      },
    )
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const remoteClientId = provider.doc.clientID === 9001 ? 9002 : 9001
      const awareness = seedRemoteAwareness(provider, remoteClientId)
      awareness.getStates().set(remoteClientId, { name: 'Alice', awarenessData: { userUuid: 'remote-user' } })
      const joined = remotePresenceJoin(room, provider.doc.clientID, 30_000)
      inbound?.(joined)
      expect(onPresenceActivity).toHaveBeenCalledTimes(1)

      connected = false
      status?.(false)
      expect(awareness.getStates().has(remoteClientId)).toBe(false)
      expect(provider.isRoomJoined()).toBe(false)
      jest.advanceTimersByTime(1_000)
      connected = true
      status?.(true)
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      expect(provider.isRoomJoined()).toBe(true)
      inbound?.({ ...joined, presenceId: 'renewed-peer' })
      expect(onPresenceActivity).toHaveBeenCalledTimes(1)
    } finally {
      provider.destroy()
      jest.clearAllTimers()
      jest.useRealTimers()
    }
  })

  it('beats at a third of the presence TTL the gateway advertised rather than a hardcoded period', async () => {
    // R31: the server owns the presence TTL; a client that assumes its own period is one
    // server-side change away from being evicted for a timeout it could not have avoided.
    jest.useFakeTimers()
    const { provider, sent, inbound } = createPresenceProvider('ttl-derived-room')
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const heartbeats = () => sent.filter((frame) => frame.t === 'room-presence-heartbeat').length

      inbound.deliver(remotePresenceJoin('ttl-derived-room', provider.doc.clientID, 60_000))
      const afterAdoption = heartbeats()

      jest.advanceTimersByTime(COLLABORATION_PRESENCE_HEARTBEAT_INTERVAL_MS)
      expect(heartbeats()).toBe(afterAdoption)
      jest.advanceTimersByTime(20_000 - COLLABORATION_PRESENCE_HEARTBEAT_INTERVAL_MS)
      expect(heartbeats()).toBe(afterAdoption + 1)
    } finally {
      provider.destroy()
      jest.clearAllTimers()
      jest.useRealTimers()
    }
  })

  it('beats immediately when a hidden tab becomes visible again', async () => {
    // R31: a hidden tab's interval is throttled past the presence TTL, so returning to the
    // tab must re-announce presence without waiting for the next (throttled) tick.
    jest.useFakeTimers()
    const { document: fakeDocument, restore } = installFakeVisibilityDocument()
    const { provider, sent } = createPresenceProvider('visibility-room')
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const heartbeats = () => sent.filter((frame) => frame.t === 'room-presence-heartbeat').length
      const afterJoin = heartbeats()

      fakeDocument.visibilityState = 'hidden'
      fakeDocument.dispatchVisibilityChange()
      expect(heartbeats()).toBe(afterJoin)

      fakeDocument.visibilityState = 'visible'
      fakeDocument.dispatchVisibilityChange()
      expect(heartbeats()).toBe(afterJoin + 1)

      provider.disconnect()
      fakeDocument.visibilityState = 'visible'
      fakeDocument.dispatchVisibilityChange()
      expect(heartbeats()).toBe(afterJoin + 1)
      expect(fakeDocument.listenerCount()).toBe(0)
    } finally {
      provider.destroy()
      restore()
      jest.clearAllTimers()
      jest.useRealTimers()
    }
  })

  it('drops remote cursors instead of ending the session on an oversized awareness frame', async () => {
    // R32: awareness carries cursors, not document bytes. Only the yjs transfer budget is fatal.
    const { provider, sent, inbound, onFatal } = createPresenceProvider('oversized-awareness-room')
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const remoteClientId = provider.doc.clientID === 9_101 ? 9_102 : 9_101
      const awareness = seedRemoteAwareness(provider, remoteClientId)

      inbound.deliver({
        t: 'awareness',
        room: 'oversized-awareness-room',
        payload: 'A'.repeat(8 * 1024 * 1024),
      })
      await flushMicrotasksUntil(() => !awareness.getStates().has(remoteClientId))

      expect(provider.isRoomJoined()).toBe(true)
      expect(onFatal).not.toHaveBeenCalled()
      expect(awareness.getStates().has(remoteClientId)).toBe(false)
      expect(sent.some((frame) => frame.t === 'room-leave')).toBe(false)
    } finally {
      provider.destroy()
    }
  })

  it('drops remote cursors instead of ending the session on an undecodable awareness update', async () => {
    const { provider, inbound, onFatal } = createPresenceProvider('malformed-awareness-room')
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const remoteClientId = provider.doc.clientID === 9_201 ? 9_202 : 9_201
      const awareness = seedRemoteAwareness(provider, remoteClientId)

      // The transport cipher is base64, so this decrypts to bytes yjs cannot decode.
      inbound.deliver({
        t: 'awareness',
        room: 'malformed-awareness-room',
        payload: Buffer.from([0xff, 0xff, 0xff, 0xff, 0xff]).toString('base64'),
      })
      await flushMicrotasksUntil(() => !awareness.getStates().has(remoteClientId))

      expect(provider.isRoomJoined()).toBe(true)
      expect(onFatal).not.toHaveBeenCalled()
      expect(awareness.getStates().has(remoteClientId)).toBe(false)
    } finally {
      provider.destroy()
    }
  })

  it('keeps a fresh bootstrap editor non-canonical with bounded work until its exact snapshot is accepted', async () => {
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'deferred-bootstrap-room',
      {
        isConnected: () => true,
        authorize: jest.fn(),
        subscribe: (handler) => {
          inbound = handler
          return jest.fn()
        },
        send: (frame) => sent.push(frame),
      },
      createTestTransportCipher(),
      undefined,
      'deferred-bootstrap-lease',
      {
        activeLease: {
          requestId: 'deferred-bootstrap-lease',
          shouldBootstrap: true,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release: jest.fn(),
        },
        shouldBootstrap: true,
        validateAttachment: jest.fn(() => true),
        reactivate: jest.fn(),
        onFatal: jest.fn(),
        onBootstrapRetry: jest.fn(),
      },
    )
    const readiness = jest.fn()
    provider.onCanonicalReadyChange(readiness)

    provider.connect()
    await flushMicrotasksUntil(() => provider.isRoomJoined())
    provider.doc.getText('content').insert(0, 'canonical initial body')
    await flushMicrotasksUntil(() => sent.some((frame) => frame.t === 'yjs' && frame.transferId !== undefined))
    const awaiting = sent.find(
      (frame): frame is Extract<CollabFrame, { t: 'yjs' }> => frame.t === 'yjs' && frame.transferId !== undefined,
    )
    expect(awaiting).toBeDefined()
    expect(provider.isCanonicalReady()).toBe(false)

    let peakPending = provider.getPendingCount()
    for (let index = 0; index < 256; index += 1) {
      provider.doc.getText('content').insert(provider.doc.getText('content').length, 'x')
      peakPending = Math.max(peakPending, provider.getPendingCount())
    }
    expect(peakPending).toBeLessThanOrEqual(2)
    expect(readiness).not.toHaveBeenCalledWith(true)

    inbound?.({
      t: 'yjs-accepted',
      room: 'deferred-bootstrap-room',
      transferId: awaiting!.transferId!,
      protocolVersion: 3,
    })
    await settle(provider)
    expect(provider.isCanonicalReady()).toBe(true)
    expect(readiness).toHaveBeenCalledWith(true)
    provider.destroy()
  })

  it('retries one failed local frame without later tearing down a recovered single-peer editor', async () => {
    jest.useFakeTimers()
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    let inbound: ((frame: CollabFrame) => void) | undefined
    let failNextYjs = false
    const sent: CollabFrame[] = []
    const send = jest.fn((frame: CollabFrame) => {
      if (frame.t === 'room-join') {
        sent.push(frame)
        inbound?.({ t: 'room-joined', room: frame.room, requestId: frame.requestId })
        return
      }
      if (frame.t === 'yjs' && failNextYjs) {
        failNextYjs = false
        throw new Error('one transient send failure')
      }
      sent.push(frame)
    })
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'single-peer-retry-room',
      {
        isConnected: () => true,
        authorize: async () => 'capability',
        subscribe: (handler) => {
          inbound = handler
          return jest.fn()
        },
        send,
      },
      createTestTransportCipher(),
    )
    try {
      provider.connect()
      await settle(provider)
      sent.length = 0
      failNextYjs = true
      provider.doc.getText('content').insert(0, 'must survive transient send failure')
      await flushMicrotasksUntil(() => provider.getLastSyncFailure() === 'encrypted-yjs-frame-failed')

      await jest.advanceTimersByTimeAsync(250)
      await settle(provider)
      const delivered = sent.find((frame): frame is Extract<CollabFrame, { t: 'yjs' }> => frame.t === 'yjs')
      expect(delivered).toBeDefined()
      const verifier = new Y.Doc()
      Y.applyUpdate(verifier, new Uint8Array(Buffer.from(delivered!.payload, 'base64')))
      expect(verifier.getText('content').toString()).toBe('must survive transient send failure')

      await jest.advanceTimersByTimeAsync(100_000)
      expect(provider.isRoomJoined()).toBe(true)
      expect(provider.getLastSyncFailure()).toBeUndefined()
    } finally {
      provider.destroy()
      consoleError.mockRestore()
      jest.useRealTimers()
    }
  })

  it('continues canonical state establishment when initial awareness encryption fails', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const sent: CollabFrame[] = []
    const cipher: RoomCipher = {
      encrypt: async (plaintext, additionalData) => {
        if (new TextDecoder().decode(additionalData).includes('awareness')) {
          throw new Error('transient presence failure')
        }
        return Buffer.from(plaintext).toString('base64')
      },
      decrypt: async (payload) => new Uint8Array(Buffer.from(payload, 'base64')),
    }
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'awareness-failure-room',
      {
        isConnected: () => true,
        authorize: jest.fn(),
        subscribe: () => jest.fn(),
        send: (frame) => sent.push(frame),
      },
      cipher,
      undefined,
      'awareness-failure-lease',
      {
        activeLease: {
          requestId: 'awareness-failure-lease',
          shouldBootstrap: false,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release: jest.fn(),
        },
        shouldBootstrap: false,
        validateAttachment: jest.fn(() => true),
        reactivate: jest.fn(),
        onFatal: jest.fn(),
        onBootstrapRetry: jest.fn(),
      },
    )
    try {
      provider.connect()
      await flushMicrotasksUntil(() => sent.some((frame) => frame.t === 'yjs-retry'))
      expect(sent.some((frame) => frame.t === 'yjs-retry')).toBe(true)
      expect(provider.isRoomJoined()).toBe(true)
      expect(provider.isCanonicalReady()).toBe(false)
    } finally {
      provider.destroy()
      consoleError.mockRestore()
    }
  })

  it('retries a transient newcomer state-request send instead of remaining read-only forever', async () => {
    jest.useFakeTimers()
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    let stateRequestAttempts = 0
    const onBootstrapRetry = jest.fn()
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'transient-state-request-room',
      {
        isConnected: () => true,
        authorize: jest.fn(),
        subscribe: (handler) => {
          inbound = handler
          return jest.fn()
        },
        send: (frame) => {
          if (frame.t === 'yjs-retry') {
            stateRequestAttempts += 1
            if (stateRequestAttempts === 1) {
              throw new Error('one transient control-send failure')
            }
          }
          sent.push(frame)
          if (frame.t === 'yjs' && frame.transferId) {
            inbound?.({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId, protocolVersion: 3 })
          }
        },
      },
      createTestTransportCipher(),
      undefined,
      'transient-state-request-lease',
      {
        activeLease: {
          requestId: 'transient-state-request-lease',
          shouldBootstrap: false,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release: jest.fn(),
        },
        shouldBootstrap: false,
        validateAttachment: jest.fn(() => true),
        reactivate: jest.fn(),
        onFatal: jest.fn(),
        onBootstrapRetry,
      },
    )
    try {
      provider.connect()
      await flushMicrotasksUntil(() => stateRequestAttempts === 1)
      expect(provider.isCanonicalReady()).toBe(false)

      await jest.advanceTimersByTimeAsync(1_000)
      const request = sent.find((frame): frame is Extract<CollabFrame, { t: 'yjs-retry' }> => frame.t === 'yjs-retry')
      expect(stateRequestAttempts).toBe(2)
      expect(request).toBeDefined()

      const canonical = new Y.Doc()
      canonical.getText('content').insert(0, 'canonical after retry')
      inbound?.({
        t: 'yjs',
        room: 'transient-state-request-room',
        payload: Buffer.from(Y.encodeStateAsUpdate(canonical)).toString('base64'),
        stateRequestId: request!.requestId,
      })
      await settle(provider)
      expect(provider.isCanonicalReady()).toBe(true)
      expect(provider.doc.getText('content').toString()).toBe('canonical after retry')
      expect(onBootstrapRetry).not.toHaveBeenCalled()
    } finally {
      provider.destroy()
      consoleError.mockRestore()
      jest.useRealTimers()
    }
  })

  it('releases and remounts after the elected bootstrap peer disappears before sending state', async () => {
    jest.useFakeTimers()
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const release = jest.fn()
    const onBootstrapRetry = jest.fn()
    const sent: CollabFrame[] = []
    let provider: EncryptedYjsProvider | undefined
    try {
      provider = new EncryptedYjsProvider(
        new Y.Doc(),
        'missing-bootstrap-peer-room',
        {
          isConnected: () => true,
          authorize: jest.fn(),
          subscribe: () => jest.fn(),
          send: (frame) => sent.push(frame),
        },
        createTestTransportCipher(),
        undefined,
        'missing-bootstrap-peer-lease',
        {
          activeLease: {
            requestId: 'missing-bootstrap-peer-lease',
            shouldBootstrap: false,
            protocolVersion: 3,
            maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
            roomEpoch: TEST_ROOM_EPOCH,
            release,
          },
          shouldBootstrap: false,
          validateAttachment: jest.fn(() => true),
          reactivate: jest.fn(),
          onFatal: jest.fn(),
          onBootstrapRetry,
        },
      )

      provider.connect()
      await flushMicrotasksUntil(() => sent.some((frame) => frame.t === 'yjs-retry'))
      expect(sent.filter((frame) => frame.t === 'yjs-retry')).toHaveLength(1)

      for (let attempt = 0; attempt < 8; attempt += 1) {
        await jest.advanceTimersByTimeAsync(10_000)
      }
      await provider.flush()

      expect(sent.filter((frame) => frame.t === 'yjs-retry')).toHaveLength(8)
      expect(release).toHaveBeenCalledTimes(1)
      expect(onBootstrapRetry).toHaveBeenCalledTimes(1)
      expect(provider.isRoomJoined()).toBe(false)
    } finally {
      provider?.destroy()
      consoleError.mockRestore()
      jest.useRealTimers()
    }
  })

  it('fails over immediately when the gateway reports no responder for its state request', async () => {
    jest.useFakeTimers()
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const release = jest.fn()
    const onBootstrapRetry = jest.fn()
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    let provider: EncryptedYjsProvider | undefined
    try {
      provider = new EncryptedYjsProvider(
        new Y.Doc(),
        'no-responder-room',
        {
          isConnected: () => true,
          authorize: jest.fn(),
          subscribe: (handler) => {
            inbound = handler
            return () => {
              inbound = undefined
            }
          },
          send: (frame) => sent.push(frame),
        },
        createTestTransportCipher(),
        undefined,
        'no-responder-lease',
        {
          activeLease: {
            requestId: 'no-responder-lease',
            shouldBootstrap: false,
            protocolVersion: 3,
            maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
            roomEpoch: TEST_ROOM_EPOCH,
            release,
          },
          shouldBootstrap: false,
          validateAttachment: jest.fn(() => true),
          reactivate: jest.fn(),
          onFatal: jest.fn(),
          onBootstrapRetry,
        },
      )

      provider.connect()
      await flushMicrotasksUntil(() => sent.some((frame) => frame.t === 'yjs-retry'))
      const stateRequest = sent.find(
        (frame): frame is Extract<CollabFrame, { t: 'yjs-retry' }> => frame.t === 'yjs-retry',
      )
      expect(stateRequest).toBeDefined()

      // A foreign requestId must not be trusted: nothing happens.
      inbound?.({ t: 'yjs-no-responder', room: 'no-responder-room', requestId: 'someone-elses-request' })
      expect(onBootstrapRetry).not.toHaveBeenCalled()

      inbound?.({ t: 'yjs-no-responder', room: 'no-responder-room', requestId: stateRequest!.requestId })
      await provider.flush()

      expect(onBootstrapRetry).toHaveBeenCalledTimes(1)
      expect(release).toHaveBeenCalledTimes(1)
      expect(provider.isRoomJoined()).toBe(false)
      expect(provider.getLastSyncFailure()).toBe('encrypted-yjs-no-responder')

      // No 8 x 10 s wait: the correlated-state timer is gone.
      await jest.advanceTimersByTimeAsync(90_000)
      expect(sent.filter((frame) => frame.t === 'yjs-retry')).toHaveLength(1)
      expect(onBootstrapRetry).toHaveBeenCalledTimes(1)
    } finally {
      provider?.destroy()
      consoleError.mockRestore()
      jest.useRealTimers()
    }
  })

  it('remounts instead of re-authorizing its stale epoch when the joined lease is denied for an epoch mismatch', async () => {
    const release = jest.fn()
    const onBootstrapRetry = jest.fn()
    const reactivate = jest.fn()
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'rotated-under-lease-room',
      {
        isConnected: () => true,
        authorize: jest.fn(),
        subscribe: (handler) => {
          inbound = handler
          return () => {
            inbound = undefined
          }
        },
        send: (frame) => sent.push(frame),
      },
      createTestTransportCipher(),
      undefined,
      'rotated-under-lease',
      {
        activeLease: {
          requestId: 'rotated-under-lease',
          shouldBootstrap: false,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release,
        },
        shouldBootstrap: false,
        validateAttachment: jest.fn(() => true),
        reactivate,
        onFatal: jest.fn(),
        onBootstrapRetry,
      },
    )
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())

      inbound?.({
        t: 'room-denied',
        room: 'rotated-under-lease-room',
        requestId: 'rotated-under-lease',
        reason: 'epoch-mismatch',
        roomEpoch: 'room_epoch_0000000000000002',
      })
      await provider.flush()

      expect(provider.isRoomJoined()).toBe(false)
      expect(release).toHaveBeenCalledTimes(1)
      expect(onBootstrapRetry).toHaveBeenCalledTimes(1)
      expect(reactivate).not.toHaveBeenCalled()
    } finally {
      provider.destroy()
    }
  })

  it('bounds bootstrap snapshot acceptance retries before releasing for a fresh election', async () => {
    jest.useFakeTimers()
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const release = jest.fn()
    const onBootstrapRetry = jest.fn()
    const sent: CollabFrame[] = []
    let provider: EncryptedYjsProvider | undefined
    try {
      provider = new EncryptedYjsProvider(
        new Y.Doc(),
        'dropped-bootstrap-ack-room',
        {
          isConnected: () => true,
          authorize: jest.fn(),
          subscribe: () => jest.fn(),
          send: (frame) => sent.push(frame),
        },
        createTestTransportCipher(),
        undefined,
        'dropped-bootstrap-ack-lease',
        {
          activeLease: {
            requestId: 'dropped-bootstrap-ack-lease',
            shouldBootstrap: true,
            protocolVersion: 3,
            maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
            roomEpoch: TEST_ROOM_EPOCH,
            release,
          },
          shouldBootstrap: true,
          validateAttachment: jest.fn(() => true),
          reactivate: jest.fn(),
          onFatal: jest.fn(),
          onBootstrapRetry,
        },
      )

      provider.connect()
      await Promise.resolve()
      await Promise.resolve()
      provider.doc.getText('content').insert(0, 'canonical bootstrap body')
      await Promise.resolve()
      await Promise.resolve()

      for (let attempt = 0; attempt < 3; attempt += 1) {
        await jest.advanceTimersByTimeAsync(10_000)
      }
      await provider.flush()

      expect(sent.filter((frame) => frame.t === 'yjs' && frame.transferId !== undefined)).toHaveLength(3)
      expect(release).toHaveBeenCalledTimes(1)
      expect(onBootstrapRetry).toHaveBeenCalledTimes(1)
      expect(provider.isRoomJoined()).toBe(false)
    } finally {
      provider?.destroy()
      consoleError.mockRestore()
      jest.useRealTimers()
    }
  })

  it('re-proves a seeded bootstrap snapshot after its socket disappears before acknowledgement', async () => {
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    let status: ((connected: boolean) => void) | undefined
    let connected = true
    let acceptSnapshots = false
    const channel: CollabChannel = {
      isConnected: () => connected,
      authorize: jest.fn(),
      subscribe: (handler) => {
        inbound = handler
        return () => {
          inbound = undefined
        }
      },
      subscribeStatus: (handler) => {
        status = handler
        return () => {
          status = undefined
        }
      },
      send: (frame) => {
        sent.push(frame)
        if (acceptSnapshots && frame.t === 'yjs' && frame.transferId) {
          inbound?.({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId, protocolVersion: 3 })
        }
      },
    }
    const firstRelease = jest.fn()
    const secondRelease = jest.fn()
    const reactivate = jest.fn().mockResolvedValue({
      requestId: 'reconnected-bootstrap-lease',
      shouldBootstrap: true,
      protocolVersion: 3 as const,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release: secondRelease,
    })
    const doc = new Y.Doc()
    const provider = new EncryptedYjsProvider(
      doc,
      'bootstrap-reconnect-room',
      channel,
      createTestTransportCipher(),
      undefined,
      'initial-bootstrap-lease',
      {
        activeLease: {
          requestId: 'initial-bootstrap-lease',
          shouldBootstrap: true,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release: firstRelease,
        },
        shouldBootstrap: true,
        validateAttachment: jest.fn(() => true),
        reactivate,
        onFatal: jest.fn(),
        onBootstrapRetry: jest.fn(),
      },
    )

    provider.connect()
    await Promise.resolve()
    await Promise.resolve()
    doc.getText('content').insert(0, 'seeded immediately before transport loss')
    await flushMicrotasksUntil(() => sent.some((frame) => frame.t === 'yjs' && frame.transferId !== undefined))
    expect(sent.some((frame) => frame.t === 'yjs' && frame.transferId !== undefined)).toBe(true)

    connected = false
    status?.(false)
    expect(firstRelease).toHaveBeenCalledTimes(1)
    acceptSnapshots = true
    connected = true
    status?.(true)
    await settle(provider)

    expect(reactivate).toHaveBeenCalledTimes(1)
    expect(provider.isRoomJoined()).toBe(true)
    expect((provider as unknown as { stateServingReady: boolean }).stateServingReady).toBe(true)
    const acceptedSnapshot = [...sent]
      .reverse()
      .find((frame): frame is Extract<CollabFrame, { t: 'yjs' }> => frame.t === 'yjs' && frame.transferId !== undefined)
    const recovered = new Y.Doc()
    Y.applyUpdate(recovered, new Uint8Array(Buffer.from(acceptedSnapshot!.payload, 'base64')))
    expect(recovered.getText('content').toString()).toBe('seeded immediately before transport loss')

    provider.destroy()
    expect(secondRelease).toHaveBeenCalledTimes(1)
  })

  it('does not establish on an uncorrelated partial and publishes local loading edits after exact correlation', async () => {
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    const channel: CollabChannel = {
      isConnected: () => true,
      authorize: jest.fn(),
      subscribe: (handler) => {
        inbound = handler
        return jest.fn()
      },
      send: (frame) => {
        sent.push(frame)
        if (frame.t === 'yjs' && frame.transferId) {
          inbound?.({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId, protocolVersion: 3 })
        }
      },
    }
    const lease = {
      requestId: 'loading-request',
      shouldBootstrap: false,
      protocolVersion: 3 as const,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release: jest.fn(),
    }
    const doc = new Y.Doc()
    const provider = new EncryptedYjsProvider(
      doc,
      'loading-room',
      channel,
      createTestTransportCipher(),
      undefined,
      lease.requestId,
      {
        activeLease: lease,
        shouldBootstrap: false,
        validateAttachment: jest.fn(() => true),
        reactivate: jest.fn(),
        onFatal: jest.fn(),
        onBootstrapRetry: jest.fn(),
      },
    )
    const sync = jest.fn()
    provider.on('sync', sync as never)
    provider.connect()
    await flushMicrotasksUntil(() => sent.some((frame) => frame.t === 'yjs-retry'))
    const stateRequest = sent.find(
      (frame): frame is Extract<CollabFrame, { t: 'yjs-retry' }> => frame.t === 'yjs-retry',
    )!

    doc.getText('content').insert(0, 'local-during-load ')
    const partial = new Y.Doc()
    partial.getText('other').insert(0, 'uncorrelated-partial')
    inbound?.({
      t: 'yjs',
      room: 'loading-room',
      payload: Buffer.from(Y.encodeStateAsUpdate(partial)).toString('base64'),
    })
    inbound?.({
      t: 'yjs-retry',
      room: 'loading-room',
      requestId: 'retry-before-ready',
      requesterClientId: 0xffff_ffff,
    })
    await provider.flush()
    expect(sync).not.toHaveBeenCalledWith(true)
    expect(sent.some((frame) => frame.t === 'yjs' && frame.stateRequestId === 'retry-before-ready')).toBe(false)

    const canonical = new Y.Doc()
    canonical.getText('content').insert(0, 'canonical-peer-state')
    inbound?.({
      t: 'yjs',
      room: 'loading-room',
      payload: Buffer.from(Y.encodeStateAsUpdate(canonical)).toString('base64'),
      stateRequestId: stateRequest.requestId,
    })
    await settle(provider)

    expect(sync).toHaveBeenCalledWith(true)
    expect(doc.getText('content').toString()).toContain('local-during-load')
    expect(doc.getText('content').toString()).toContain('canonical-peer-state')
    const claim = sent.find(
      (frame): frame is Extract<CollabFrame, { t: 'yjs-response-claim' }> =>
        frame.t === 'yjs-response-claim' && frame.stateRequestId === 'retry-before-ready',
    )
    expect(claim).toMatchObject({ leaseRequestId: lease.requestId })
    expect(sent.some((frame) => frame.t === 'yjs' && frame.stateRequestId === 'retry-before-ready')).toBe(false)
    inbound?.({
      t: 'yjs-response-granted',
      room: 'loading-room',
      stateRequestId: 'retry-before-ready',
      leaseRequestId: lease.requestId,
      protocolVersion: 3,
    })
    await settle(provider)
    expect(sent.some((frame) => frame.t === 'yjs' && frame.stateRequestId === 'retry-before-ready')).toBe(true)
    const merged = sent.find(
      (frame): frame is Extract<CollabFrame, { t: 'yjs' }> => frame.t === 'yjs' && frame.transferId !== undefined,
    )!
    const verifier = new Y.Doc()
    Y.applyUpdate(verifier, new Uint8Array(Buffer.from(merged.payload, 'base64')))
    expect(verifier.getText('content').toString()).toContain('local-during-load')
    expect(verifier.getText('content').toString()).toContain('canonical-peer-state')
    provider.destroy()
  })

  it('does not subscribe or relay when the final durable attachment guard fails', () => {
    const release = jest.fn()
    const send = jest.fn()
    const subscribe = jest.fn(() => jest.fn())
    const subscribeStatus = jest.fn(() => jest.fn())
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'stale-before-attach-room',
      {
        isConnected: () => true,
        authorize: jest.fn(),
        send,
        subscribe,
        subscribeStatus,
      },
      createTestTransportCipher(),
      undefined,
      'stale-lease',
      {
        activeLease: {
          requestId: 'stale-lease',
          shouldBootstrap: true,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release,
        },
        shouldBootstrap: true,
        validateAttachment: jest.fn(() => false),
        reactivate: jest.fn(),
        onFatal: jest.fn(),
      },
    )

    provider.connect()

    expect(release).toHaveBeenCalledTimes(1)
    expect(subscribe).not.toHaveBeenCalled()
    expect(subscribeStatus).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
    provider.destroy()
  })

  it('releases immediately and performs no crypto when authorization is lost before React cleanup', async () => {
    let inbound: ((frame: CollabFrame) => void) | undefined
    let authorized = true
    const sent: CollabFrame[] = []
    const release = jest.fn()
    const cipher: RoomCipher = {
      encrypt: jest.fn(async (plaintext) => Buffer.from(plaintext).toString('base64')),
      decrypt: jest.fn(async () => {
        const remote = new Y.Doc()
        remote.getText('content').insert(0, 'must never decrypt')
        return Y.encodeStateAsUpdate(remote)
      }),
    }
    const doc = new Y.Doc()
    const provider = new EncryptedYjsProvider(
      doc,
      'authorization-race-room',
      {
        isConnected: () => true,
        authorize: jest.fn(),
        subscribe: (handler) => {
          inbound = handler
          return jest.fn()
        },
        send: (frame) => sent.push(frame),
      },
      cipher,
      undefined,
      'authorization-race-lease',
      {
        activeLease: {
          requestId: 'authorization-race-lease',
          shouldBootstrap: true,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release,
        },
        shouldBootstrap: true,
        validateAttachment: jest.fn(() => authorized),
        reactivate: jest.fn(),
        onFatal: jest.fn(),
        onBootstrapRetry: jest.fn(),
      },
    )
    provider.connect()
    await settle(provider)
    expect(provider.isRoomJoined()).toBe(true)
    expect(release).not.toHaveBeenCalled()
    const encryptionsBeforeLoss = jest.mocked(cipher.encrypt).mock.calls.length

    authorized = false
    inbound?.({ t: 'yjs', room: 'authorization-race-room', payload: 'opaque-ciphertext' })

    expect(release).toHaveBeenCalledTimes(1)
    expect(provider.isRoomJoined()).toBe(false)
    expect(cipher.decrypt).not.toHaveBeenCalled()
    expect(doc.getText('content').toString()).toBe('')
    doc.getText('content').insert(0, 'local after access loss')
    await provider.flush()
    expect(jest.mocked(cipher.encrypt)).toHaveBeenCalledTimes(encryptionsBeforeLoss)
    expect(sent.some((frame) => frame.t === 'yjs' || frame.t === 'yjs-chunk')).toBe(false)
    provider.destroy()
  })

  it.each([false, true])(
    'renews room authorization without dropping editing, transient refusal=%s',
    async (retryOnce) => {
      jest.useFakeTimers()
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
      const sent: CollabFrame[] = []
      let inbound: ((frame: CollabFrame) => void) | undefined
      let status: ((connected: boolean) => void) | undefined
      let connected = true
      const releases: jest.Mock[] = []
      let sequence = 0
      const nextLease = () => {
        const release = jest.fn()
        releases.push(release)
        return {
          requestId: `continuous-lease-${sequence++}`,
          shouldBootstrap: true,
          protocolVersion: 3 as const,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          expiresAt: Date.now() + 299_000,
          release,
        }
      }
      const initial = nextLease()
      let attempts = 0
      const reactivate = jest.fn(async () => {
        if (retryOnce && attempts++ === 0) {
          return { reason: 'Collaboration authorization is temporarily unavailable.' }
        }
        return nextLease()
      })
      const setCanonicalOwnership = jest.fn()
      const doc = new Y.Doc()
      doc.getText('content').insert(0, 'keep typing')
      const clientId = doc.clientID
      const selection = Y.createRelativePositionFromTypeIndex(doc.getText('content'), 4)
      const provider = new EncryptedYjsProvider(
        doc,
        'continuous-room',
        {
          isConnected: () => connected,
          authorize: jest.fn(),
          subscribe: (handler) => {
            inbound = handler
            return () => undefined
          },
          subscribeStatus: (handler) => {
            status = handler
            return () => undefined
          },
          send: (frame) => {
            sent.push(frame)
            if (frame.t === 'yjs' && frame.transferId) {
              inbound?.({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId, protocolVersion: 3 })
            }
          },
        },
        createTestTransportCipher(),
        undefined,
        initial.requestId,
        {
          activeLease: initial,
          shouldBootstrap: true,
          validateAttachment: () => true,
          reactivate,
          onFatal: jest.fn(),
          setCanonicalOwnership,
        },
      )
      try {
        provider.connect()
        await settle(provider)
        const identities = jest.fn()
        provider.onActiveEditorLeaseChange(identities)
        const synced = jest.fn()
        provider.on('sync', synced)
        setCanonicalOwnership.mockClear()
        for (let cycle = 0; cycle < 24; cycle++) {
          const uploads = sent.filter((frame) => frame.t === 'yjs').length
          await jest.advanceTimersByTimeAsync(241_000)
          await settle(provider)
          expect(reactivate).toHaveBeenCalledTimes(cycle + 1 + (retryOnce ? 1 : 0))
          expect(releases[cycle]).toHaveBeenCalledTimes(1)
          expect(provider.isRoomJoined()).toBe(true)
          expect(provider.isCanonicalReady()).toBe(true)
          expect(sent.filter((frame) => frame.t === 'yjs')).toHaveLength(uploads)
          doc.getText('content').insert(doc.getText('content').length, '.')
          await settle(provider)
        }
        expect(identities.mock.calls.every(([identity]) => identity !== undefined)).toBe(true)
        expect(setCanonicalOwnership).not.toHaveBeenCalledWith(false)
        expect(synced).not.toHaveBeenCalledWith(false)
        expect(doc.clientID).toBe(clientId)
        expect(Y.createAbsolutePositionFromRelativePosition(selection, doc)?.index).toBe(4)
        expect(doc.getText('content').toString()).toBe(`keep typing${'.'.repeat(24)}`)
        // An old renewal must never reattach after its socket disappears.
        let finishRenewal!: (lease: typeof initial) => void
        reactivate.mockImplementationOnce(() => new Promise<typeof initial>((resolve) => (finishRenewal = resolve)))
        await jest.advanceTimersByTimeAsync(241_000)
        const abandoned = nextLease()
        connected = false
        status?.(false)
        finishRenewal(abandoned)
        await settle(provider)
        expect(abandoned.release).toHaveBeenCalledTimes(1)
        expect(provider.getActiveEditorLeaseIdentity()).toBeUndefined()
        provider.destroy()
        await jest.advanceTimersByTimeAsync(600_000)
        expect(reactivate).toHaveBeenCalledTimes(25 + (retryOnce ? 1 : 0))
      } finally {
        provider.destroy()
        doc.destroy()
        consoleError.mockRestore()
        jest.useRealTimers()
      }
    },
  )

  it('retains the live Y.Doc and obtains one fresh activated lease after transport reconnect', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    let status: ((connected: boolean) => void) | undefined
    let connected = true
    let failNextAcceptedState = false
    const channel: CollabChannel = {
      isConnected: () => connected,
      authorize: jest.fn(),
      subscribe: (handler) => {
        inbound = handler
        return () => {
          inbound = undefined
        }
      },
      subscribeStatus: (handler) => {
        status = handler
        return () => {
          status = undefined
        }
      },
      send: (frame) => {
        if (frame.t === 'yjs' && frame.transferId && failNextAcceptedState) {
          failNextAcceptedState = false
          throw new Error('transient retained-state send failure')
        }
        sent.push(frame)
        if (frame.t === 'yjs' && frame.transferId) {
          inbound?.({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId, protocolVersion: 3 })
        }
      },
    }
    const firstRelease = jest.fn()
    const secondRelease = jest.fn()
    const firstLease = {
      requestId: 'initial-active-request',
      shouldBootstrap: true,
      protocolVersion: 3 as const,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release: firstRelease,
    }
    const secondLease = {
      requestId: 'fresh-reconnect-request',
      shouldBootstrap: true,
      protocolVersion: 3 as const,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release: secondRelease,
    }
    const reactivate = jest.fn().mockResolvedValue(secondLease)
    const validateAttachment = jest.fn(() => true)
    const leaseChange = jest.fn()
    const setCanonicalOwnership = jest.fn()
    const doc = new Y.Doc()
    doc.getText('content').insert(0, 'before disconnect')
    const provider = new EncryptedYjsProvider(
      doc,
      'reconnect-active-room',
      channel,
      createTestTransportCipher(),
      undefined,
      firstLease.requestId,
      {
        activeLease: firstLease,
        shouldBootstrap: true,
        validateAttachment,
        reactivate,
        onFatal: jest.fn(),
        setCanonicalOwnership,
      },
    )
    expect(provider.getActiveEditorLeaseIdentity()).toBeUndefined()
    const stopLease = provider.onActiveEditorLeaseChange(leaseChange)
    provider.connect()
    await settle(provider)
    expect(provider.getActiveEditorLeaseIdentity()).toEqual({
      leaseId: firstLease.requestId,
      roomEpoch: TEST_ROOM_EPOCH,
    })
    expect(leaseChange).toHaveBeenLastCalledWith({ leaseId: firstLease.requestId, roomEpoch: TEST_ROOM_EPOCH })
    sent.length = 0
    setCanonicalOwnership.mockClear()

    connected = false
    status?.(false)
    expect(provider.getActiveEditorLeaseIdentity()).toBeUndefined()
    expect(leaseChange).toHaveBeenLastCalledWith(undefined)
    expect(setCanonicalOwnership).toHaveBeenLastCalledWith(false)
    doc.getText('content').insert(doc.getText('content').length, ' + offline edit')
    await provider.flush()
    expect(sent).toHaveLength(0)

    connected = true
    failNextAcceptedState = true
    status?.(true)
    await settle(provider)

    expect(reactivate).toHaveBeenCalledTimes(1)
    expect(sent.some((frame) => frame.t === 'room-reserve' || frame.t === 'room-join')).toBe(false)
    const fullState = sent.find((frame): frame is Extract<CollabFrame, { t: 'yjs' }> => frame.t === 'yjs')
    const recovered = new Y.Doc()
    Y.applyUpdate(recovered, new Uint8Array(Buffer.from(fullState!.payload, 'base64')))
    expect(recovered.getText('content').toString()).toBe('before disconnect + offline edit')
    expect(provider.doc).toBe(doc)
    expect(setCanonicalOwnership).toHaveBeenLastCalledWith(true)
    expect(firstRelease).toHaveBeenCalledTimes(1)
    expect(provider.getActiveEditorLeaseIdentity()).toEqual({
      leaseId: secondLease.requestId,
      roomEpoch: TEST_ROOM_EPOCH,
    })
    expect(leaseChange).toHaveBeenLastCalledWith({ leaseId: secondLease.requestId, roomEpoch: TEST_ROOM_EPOCH })
    validateAttachment.mockReturnValue(false)
    expect(provider.getActiveEditorLeaseIdentity()).toBeUndefined()
    validateAttachment.mockReturnValue(true)

    provider.destroy()
    expect(provider.getActiveEditorLeaseIdentity()).toBeUndefined()
    expect(leaseChange).toHaveBeenLastCalledWith(undefined)
    stopLease()
    expect(secondRelease).toHaveBeenCalledTimes(1)
    consoleError.mockRestore()
  })

  it.each([false, true])(
    'lets stranded empty followers yield for server election and cancels a destroyed yield (%s)',
    async (cancelYield) => {
      jest.useFakeTimers()
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
      const listeners = new Set<(frame: CollabFrame) => void>()
      const activeLeases = new Set<string>(['first-initial', 'second-initial'])
      const providers: EncryptedYjsProvider[] = []
      const liveProviders = new Map<string, EncryptedYjsProvider>()
      const bootstrapGrants: string[] = []
      let sequence = 0
      const deliver = (frame: CollabFrame) => [...listeners].forEach((listener) => listener(frame))
      const channel: CollabChannel = {
        isConnected: () => true,
        authorize: jest.fn(),
        subscribe: (listener) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        send: (frame) => {
          if (frame.t === 'yjs-retry' && activeLeases.size === 1) {
            deliver({ t: 'yjs-no-responder', room: frame.room, requestId: frame.requestId })
          } else if (frame.t === 'yjs-response-claim') {
            deliver({ ...frame, t: 'yjs-response-granted', protocolVersion: 3 })
          } else if (frame.t === 'yjs' || frame.t === 'awareness' || frame.t === 'yjs-retry') {
            deliver(frame)
            if (frame.t === 'yjs' && frame.transferId) {
              deliver({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId, protocolVersion: 3 })
            }
          }
        },
      }
      const mount = (name: string, initial = false): EncryptedYjsProvider => {
        const shouldBootstrap = !initial && activeLeases.size === 0
        const requestId = initial ? `${name}-initial` : `${name}-replacement-${++sequence}`
        if (shouldBootstrap) bootstrapGrants.push(name)
        activeLeases.add(requestId)
        const doc = new Y.Doc()
        if (shouldBootstrap) doc.getText('content').insert(0, 'canonical saved note')
        const lease = {
          requestId,
          shouldBootstrap,
          protocolVersion: 3 as const,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release: () => {
            activeLeases.delete(requestId)
          },
        }
        const provider = new EncryptedYjsProvider(
          doc,
          'stranded-followers',
          channel,
          createTestTransportCipher(),
          undefined,
          requestId,
          {
            activeLease: lease,
            shouldBootstrap,
            validateAttachment: () => true,
            reactivate: jest.fn(),
            onFatal: jest.fn(),
            onBootstrapRetry: () => {
              provider.destroy()
              mount(name)
            },
          },
        )
        liveProviders.set(name, provider)
        providers.push(provider)
        provider.connect()
        return provider
      }
      try {
        mount('first', true)
        mount('second', true)
        await settle(...providers)
        expect(bootstrapGrants).toHaveLength(0)
        await jest.advanceTimersByTimeAsync(10_000)
        await settle(...providers)
        expect(activeLeases.size).toBe(1)
        expect(bootstrapGrants).toHaveLength(0)
        if (cancelYield) {
          for (const [name, provider] of liveProviders) {
            if (!provider.isRoomJoined()) {
              provider.destroy()
              liveProviders.delete(name)
            }
          }
        }
        await jest.advanceTimersByTimeAsync(15_000)
        await settle(...providers)
        expect(bootstrapGrants).toHaveLength(1)
        expect(activeLeases.size).toBe(cancelYield ? 1 : 2)
        for (const provider of liveProviders.values()) {
          expect(provider.isCanonicalReady()).toBe(true)
          expect(provider.isRoomJoined()).toBe(true)
          expect(provider.doc.getText('content').toString()).toBe('canonical saved note')
        }
        // A ready seeder sees later follower requests but never gives up its lease.
        await jest.advanceTimersByTimeAsync(90_000)
        expect(bootstrapGrants).toHaveLength(1)
        expect(activeLeases.size).toBe(cancelYield ? 1 : 2)
      } finally {
        providers.forEach((provider) => provider.destroy())
        consoleError.mockRestore()
        jest.useRealTimers()
      }
    },
  )

  it.each([11, YJS_CHUNK_PLAINTEXT_BYTES * 2])(
    'converges two logical editors sharing a socket without re-sending self-echoed frames (%s bytes)',
    async (size) => {
      jest.useFakeTimers()
      const roomKey = await generateTestRoomKey()
      const sharedReplayLedger = createCollaborationReplayLedger()
      const listeners = new Set<(frame: CollabFrame) => void>()
      const sent: CollabFrame[] = []
      const deliver = (frame: CollabFrame) => listeners.forEach((listener) => listener(frame))
      const channel: CollabChannel = {
        isConnected: () => true,
        authorize: jest.fn(),
        subscribe: (listener) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        send: (frame) => {
          sent.push(frame)
          if (frame.t === 'yjs-response-claim') {
            deliver({ ...frame, t: 'yjs-response-granted', protocolVersion: 3 })
          } else if (
            frame.t === 'yjs' ||
            frame.t === 'yjs-chunk' ||
            frame.t === 'awareness' ||
            frame.t === 'yjs-retry'
          ) {
            // The gateway cannot distinguish local subscribers on one socket;
            // all of them receive the relay, including the original sender.
            deliver(frame)
            if (
              (frame.t === 'yjs' && frame.transferId) ||
              (frame.t === 'yjs-chunk' && frame.index === frame.count - 1)
            ) {
              deliver({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId!, protocolVersion: 3 })
            }
          }
        },
      }
      const createProvider = (doc: Y.Doc, bootstrap: boolean) => {
        const lease = {
          requestId: bootstrap ? 'shared-socket-first-lease' : 'shared-socket-second-lease',
          shouldBootstrap: bootstrap,
          protocolVersion: 3 as const,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release: jest.fn(),
        }
        return new EncryptedYjsProvider(
          doc,
          'shared-socket-room',
          channel,
          createCollaborationRoomCipher(roomKey, TEST_ROOM_EPOCH, undefined, sharedReplayLedger),
          undefined,
          lease.requestId,
          {
            activeLease: lease,
            shouldBootstrap: bootstrap,
            validateAttachment: () => true,
            reactivate: jest.fn(),
            onFatal: jest.fn(),
          },
        )
      }
      const firstDoc = new Y.Doc()
      const initialText = 'x'.repeat(size)
      firstDoc.getText('content').insert(0, initialText)
      const first = createProvider(firstDoc, true)
      const second = createProvider(new Y.Doc(), false)
      try {
        first.connect()
        await settle(first)
        second.connect()
        await settle(first, second)
        expect(second.doc.getText('content').toString()).toBe(initialText)
        expect(first.isCanonicalReady()).toBe(true)
        expect(second.isCanonicalReady()).toBe(true)
        expect(sent.filter((frame) => frame.t === 'yjs-response-claim')).toHaveLength(1)
        sent.length = 0
        firstDoc.getText('content').insert(size, ' + first')
        await settle(first, second)
        expect(second.doc.getText('content').toString()).toBe(initialText + ' + first')
        expect(sent.filter((frame) => frame.t === 'yjs')).toHaveLength(1)
        second.doc.getText('content').insert(size + 8, ' + second')
        await settle(first, second)
        expect(firstDoc.getText('content').toString()).toBe(initialText + ' + first + second')
        expect(sent.filter((frame) => frame.t === 'yjs')).toHaveLength(2)
        const awareness = first.awareness as unknown as Awareness
        awareness.setLocalState({ name: 'Alice', color: '#ff0000' })
        await jest.advanceTimersByTimeAsync(LOCAL_AWARENESS_MIN_INTERVAL_MS)
        await settle(first, second)
        expect((second.awareness as unknown as Awareness).getStates().get(firstDoc.clientID)).toMatchObject({
          name: 'Alice',
        })
        const count = sent.length
        await settle(first, second)
        expect(sent).toHaveLength(count)
        expect(first.getLastSyncFailure()).toBeUndefined()
        expect(second.getLastSyncFailure()).toBeUndefined()
      } finally {
        first.destroy()
        second.destroy()
        jest.useRealTimers()
      }
    },
  )

  it.each(['no-responder', 'timeout'] as const)(
    'keeps an accepted retained document editable when reconnect peer merge ends with %s',
    async (outcome) => {
      jest.useFakeTimers()
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
      let inbound: ((frame: CollabFrame) => void) | undefined
      let status: ((connected: boolean) => void) | undefined
      let connected = true
      const sent: CollabFrame[] = []
      const release = jest.fn()
      const onBootstrapRetry = jest.fn()
      const setCanonicalOwnership = jest.fn()
      const lease = {
        requestId: 'retained-peer-merge',
        shouldBootstrap: false,
        protocolVersion: 3 as const,
        maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
        roomEpoch: TEST_ROOM_EPOCH,
        release,
      }
      const doc = new Y.Doc()
      doc.getText('content').insert(0, 'original')
      const clientId = doc.clientID
      const selection = Y.createRelativePositionFromTypeIndex(doc.getText('content'), 3)
      const reactivate = jest.fn().mockResolvedValue(lease)
      const provider = new EncryptedYjsProvider(
        doc,
        'retained-peer-room',
        {
          isConnected: () => connected,
          authorize: jest.fn(),
          subscribe: (handler) => {
            inbound = handler
            return () => undefined
          },
          subscribeStatus: (handler) => {
            status = handler
            return () => undefined
          },
          send: (frame) => {
            sent.push(frame)
            if (frame.t === 'yjs' && frame.transferId) {
              inbound?.({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId, protocolVersion: 3 })
            }
          },
        },
        createTestTransportCipher(),
        undefined,
        'initial-retained-peer',
        {
          activeLease: { ...lease, requestId: 'initial-retained-peer', shouldBootstrap: true, release: jest.fn() },
          shouldBootstrap: true,
          validateAttachment: () => true,
          reactivate,
          onFatal: jest.fn(),
          onBootstrapRetry,
          setCanonicalOwnership,
        },
      )
      try {
        provider.connect()
        await settle(provider)
        expect(provider.isCanonicalReady()).toBe(true)
        status?.(true)
        await settle(provider)
        expect(reactivate).not.toHaveBeenCalled()
        connected = false
        status?.(false)
        status?.(false)
        doc.getText('content').insert(8, ' + offline edit')
        connected = true
        status?.(true)
        status?.(true)
        await settle(provider)
        expect(reactivate).toHaveBeenCalledTimes(1)
        const request = sent.find((frame): frame is Extract<CollabFrame, { t: 'yjs-retry' }> => frame.t === 'yjs-retry')
        expect(request).toBeDefined()
        expect(setCanonicalOwnership).toHaveBeenLastCalledWith(true)
        if (outcome === 'no-responder') {
          inbound?.({ t: 'yjs-no-responder', room: 'retained-peer-room', requestId: request!.requestId })
        }
        await jest.advanceTimersByTimeAsync(90_000)
        await settle(provider)
        expect(onBootstrapRetry).not.toHaveBeenCalled()
        expect(release).not.toHaveBeenCalled()
        expect(provider.isRoomJoined()).toBe(true)
        expect(provider.isCanonicalReady()).toBe(true)
        expect(setCanonicalOwnership).toHaveBeenLastCalledWith(true)
        expect(doc.getText('content').toString()).toBe('original + offline edit')
        expect(provider.doc).toBe(doc)
        expect(doc.clientID).toBe(clientId)
        expect(Y.createAbsolutePositionFromRelativePosition(selection, doc)?.index).toBe(3)
        expect(provider.getLastSyncFailure()).toBeUndefined()
      } finally {
        provider.destroy()
        consoleError.mockRestore()
        jest.useRealTimers()
      }
    },
  )

  it('retains its document across repeated bounded reconnect cycles and resumes on visibility', async () => {
    jest.useFakeTimers()
    const visibility = installFakeVisibilityDocument()
    const random = jest.spyOn(Math, 'random').mockReturnValue(1)
    const release = jest.fn()
    const onBootstrapRetry = jest.fn()
    let receive: ((frame: CollabFrame) => void) | undefined
    let status: ((connected: boolean) => void) | undefined
    let connected = true
    const channel: CollabChannel = {
      isConnected: () => connected,
      authorize: jest.fn(),
      subscribe: (handler) => {
        receive = handler
        return jest.fn()
      },
      subscribeStatus: (handler) => {
        status = handler
        return () => {
          status = undefined
        }
      },
      send: (frame) => {
        if (frame.t === 'yjs' && frame.transferId) {
          receive?.({
            t: 'yjs-accepted',
            room: 'bounded-reconnect-room',
            transferId: frame.transferId,
            protocolVersion: 3,
          })
        }
      },
    }
    const reactivate = jest.fn().mockResolvedValue({ reason: 'temporary lease failure' })
    const doc = new Y.Doc()
    const provider = new EncryptedYjsProvider(
      doc,
      'bounded-reconnect-room',
      channel,
      createTestTransportCipher(),
      undefined,
      'bounded-reconnect-lease',
      {
        activeLease: {
          requestId: 'bounded-reconnect-lease',
          shouldBootstrap: true,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release,
        },
        shouldBootstrap: true,
        validateAttachment: jest.fn(() => true),
        reactivate,
        onFatal: jest.fn(),
        onBootstrapRetry,
      },
    )

    try {
      provider.connect()
      await Promise.resolve()
      connected = false
      status?.(false)
      doc.getText('draft').insert(0, 'retained edits')
      connected = true
      status?.(true)
      await Promise.resolve()

      await jest.advanceTimersByTimeAsync(31_000)
      await provider.flush()

      expect(reactivate).toHaveBeenCalledTimes(6)
      expect(onBootstrapRetry).not.toHaveBeenCalled()
      expect(release).toHaveBeenCalledTimes(1)
      expect(provider.isRoomJoined()).toBe(false)
      expect(doc.getText('draft').toString()).toBe('retained edits')
      // A duplicate open notification must not reset the exhausted retry
      // ladder or turn its cooldown into an immediate authorization loop.
      status?.(true)
      await Promise.resolve()
      expect(reactivate).toHaveBeenCalledTimes(6)
      await jest.advanceTimersByTimeAsync(14_999)
      expect(reactivate).toHaveBeenCalledTimes(6)
      await jest.advanceTimersByTimeAsync(1)
      expect(reactivate).toHaveBeenCalledTimes(7)
      await jest.advanceTimersByTimeAsync(31_000)
      expect(reactivate).toHaveBeenCalledTimes(12)
      expect(onBootstrapRetry).not.toHaveBeenCalled()
      visibility.document.dispatchVisibilityChange()
      await Promise.resolve()
      expect(reactivate).toHaveBeenCalledTimes(13)
      expect(doc.getText('draft').toString()).toBe('retained edits')
      reactivate.mockResolvedValue({
        requestId: 'recovered-lease',
        shouldBootstrap: true,
        protocolVersion: 3,
        maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
        roomEpoch: TEST_ROOM_EPOCH,
        release: jest.fn(),
      })
      await jest.advanceTimersByTimeAsync(1_000)
      await provider.flush()
      expect(reactivate).toHaveBeenCalledTimes(14)
      expect(provider.doc).toBe(doc)
      expect(provider.isRoomJoined()).toBe(true)
      expect(provider.isCanonicalReady()).toBe(true)
      expect(provider.getActiveEditorLeaseIdentity()?.leaseId).toBe('recovered-lease')
      provider.destroy()
      await jest.advanceTimersByTimeAsync(120_000)
      expect(reactivate).toHaveBeenCalledTimes(14)
    } finally {
      provider.destroy()
      random.mockRestore()
      visibility.restore()
      jest.useRealTimers()
    }
  })

  it.each(['granted', 'revoked'] as const)(
    'renews an expired production lease through authoritative access, retaining the document when access is %s',
    async (access) => {
      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined)
      let inbound: ((frame: CollabFrame) => void) | undefined
      const sent: CollabFrame[] = []
      const initialLease = {
        requestId: 'expiring-active-lease',
        shouldBootstrap: true,
        protocolVersion: 3 as const,
        maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
        roomEpoch: TEST_ROOM_EPOCH,
        release: jest.fn(),
      }
      const freshLease = { ...initialLease, requestId: 'fresh-authoritative-lease', release: jest.fn() }
      let finishAuthorization!: (
        result: typeof freshLease | { reason: string; denial: { reason: 'security-revoked' } },
      ) => void
      const reactivate = jest.fn(
        () =>
          new Promise<typeof freshLease | { reason: string; denial: { reason: 'security-revoked' } }>((resolve) => {
            finishAuthorization = resolve
          }),
      )
      const authorize = jest.fn()
      const onFatal = jest.fn()
      const onBootstrapRetry = jest.fn()
      const doc = new Y.Doc()
      doc.getText('draft').insert(0, 'retained draft')
      const provider = new EncryptedYjsProvider(
        doc,
        'expiry-room',
        {
          isConnected: () => true,
          authorize,
          subscribe: (listener) => {
            inbound = listener
            return () => {
              inbound = undefined
            }
          },
          send: (frame) => {
            sent.push(frame)
            if (frame.t === 'yjs' && frame.transferId)
              inbound?.({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId, protocolVersion: 3 })
          },
        },
        createTestTransportCipher(),
        undefined,
        initialLease.requestId,
        {
          activeLease: initialLease,
          shouldBootstrap: true,
          validateAttachment: () => true,
          reactivate,
          onFatal,
          onBootstrapRetry,
        },
      )
      try {
        provider.connect()
        await settle(provider)
        expect(provider.isRoomJoined()).toBe(true)
        sent.length = 0
        inbound?.({
          t: 'room-denied',
          room: 'expiry-room',
          requestId: initialLease.requestId,
          reason: 'capability-expired',
        })
        expect(reactivate).toHaveBeenCalledTimes(1)
        expect(authorize).not.toHaveBeenCalled()
        expect(initialLease.release).toHaveBeenCalledTimes(1)
        expect(provider.isRoomJoined()).toBe(false)
        // A heartbeat racing expiry can produce a second denial for the retired
        // request. It must neither terminally revoke nor invalidate the new attempt.
        inbound?.({
          t: 'room-denied',
          room: 'expiry-room',
          requestId: initialLease.requestId,
          reason: 'capability-expired',
        })
        inbound?.({ t: 'room-denied', room: 'expiry-room', requestId: initialLease.requestId, reason: 'policy' })
        expect(reactivate).toHaveBeenCalledTimes(1)
        expect(onFatal).not.toHaveBeenCalled()
        doc.getText('draft').insert(doc.getText('draft').length, ' + during renewal')
        await provider.flush()
        expect(sent.some((frame) => frame.t === 'yjs')).toBe(false)
        expect(onFatal).not.toHaveBeenCalled()
        finishAuthorization(
          access === 'granted' ? freshLease : { reason: 'Denied', denial: { reason: 'security-revoked' } },
        )
        await settle(provider)
        expect(provider.doc).toBe(doc)
        expect(doc.getText('draft').toString()).toBe('retained draft + during renewal')
        expect(onBootstrapRetry).not.toHaveBeenCalled()
        if (access === 'granted') {
          expect(provider.isRoomJoined()).toBe(true)
          expect(provider.getActiveEditorLeaseIdentity()?.leaseId).toBe(freshLease.requestId)
          expect(onFatal).not.toHaveBeenCalled()
          const state = sent.find((frame): frame is Extract<CollabFrame, { t: 'yjs' }> => frame.t === 'yjs')!
          const recovered = new Y.Doc()
          Y.applyUpdate(recovered, new Uint8Array(Buffer.from(state.payload, 'base64')))
          expect(recovered.getText('draft').toString()).toBe('retained draft + during renewal')
          recovered.destroy()
        } else {
          expect(provider.isRoomJoined()).toBe(false)
          expect(onFatal).toHaveBeenCalledWith(expect.stringContaining('revoked or its encryption key changed'))
          expect(sent.some((frame) => frame.t === 'yjs')).toBe(false)
        }
      } finally {
        provider.destroy()
        error.mockRestore()
      }
    },
  )

  it.each(['policy', 'security-revoked', 'capability-invalid', 'typed-api-denial'] as const)(
    'does not rejoin a typed %s denial on cooldown, visibility or socket readiness',
    async (reason) => {
      jest.useFakeTimers()
      const visibility = installFakeVisibilityDocument()
      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined)
      let status: ((connected: boolean) => void) | undefined
      let inbound: ((frame: CollabFrame) => void) | undefined
      const reactivate = jest
        .fn()
        .mockResolvedValue(
          reason === 'typed-api-denial'
            ? { reason: 'Denied', recovery: 'terminal' }
            : { reason: 'Denied', denial: { reason } },
        )
      const onFatal = jest.fn()
      const onBootstrapRetry = jest.fn()
      const doc = new Y.Doc()
      const provider = new EncryptedYjsProvider(
        doc,
        'terminal-room',
        {
          isConnected: () => true,
          authorize: jest.fn(),
          subscribe: (listener) => {
            inbound = listener
            return jest.fn()
          },
          subscribeStatus: (listener) => {
            status = listener
            return jest.fn()
          },
          send: jest.fn(),
        },
        createTestTransportCipher(),
        undefined,
        'terminal-lease',
        {
          activeLease: {
            requestId: 'terminal-lease',
            shouldBootstrap: true,
            protocolVersion: 3,
            maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
            roomEpoch: TEST_ROOM_EPOCH,
            release: jest.fn(),
          },
          shouldBootstrap: true,
          validateAttachment: () => true,
          reactivate,
          onFatal,
          onBootstrapRetry,
        },
      )
      try {
        provider.connect()
        await provider.flush()
        status?.(false)
        doc.getText('draft').insert(0, 'unsaved retained data')
        status?.(true)
        await provider.flush()
        expect(onFatal).toHaveBeenCalledTimes(1)
        expect(provider.isRoomJoined()).toBe(false)
        expect(provider.getActiveEditorLeaseIdentity()).toBeUndefined()
        status?.(false)
        status?.(true)
        visibility.document.dispatchVisibilityChange()
        await jest.advanceTimersByTimeAsync(300_000)
        expect(reactivate).toHaveBeenCalledTimes(1)
        expect(onBootstrapRetry).not.toHaveBeenCalled()
        expect(doc.getText('draft').toString()).toBe('unsaved retained data')
        // A denied, unjoined provider cannot regain authority from late frames.
        inbound?.({
          t: 'room-denied',
          room: 'terminal-room',
          requestId: 'terminal-lease',
          reason: reason === 'typed-api-denial' ? 'policy' : reason,
        })
        expect(provider.isRoomJoined()).toBe(false)
      } finally {
        provider.destroy()
        visibility.restore()
        error.mockRestore()
        jest.useRealTimers()
      }
    },
  )

  it.each(['failure', 'throw'] as const)(
    'ignores a stale reactivation %s after a newer lease attaches',
    async (kind) => {
      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined)
      let status: ((connected: boolean) => void) | undefined
      let resolveOld!: (value: { reason: string; requiresRemount: true }) => void
      let rejectOld!: (error: Error) => void
      const old = new Promise<{ reason: string; requiresRemount: true }>((resolve, reject) => {
        resolveOld = resolve
        rejectOld = reject
      })
      const lease = {
        requestId: 'fresh-lease',
        shouldBootstrap: true,
        protocolVersion: 3 as const,
        maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
        roomEpoch: TEST_ROOM_EPOCH,
        release: jest.fn(),
      }
      const reactivate = jest.fn().mockReturnValueOnce(old).mockResolvedValue(lease)
      const onBootstrapRetry = jest.fn()
      const onFatal = jest.fn()
      const provider = new EncryptedYjsProvider(
        new Y.Doc(),
        'stale-failure-room',
        {
          isConnected: () => true,
          authorize: jest.fn(),
          subscribe: () => jest.fn(),
          subscribeStatus: (listener) => {
            status = listener
            return jest.fn()
          },
          send: jest.fn(),
        },
        createTestTransportCipher(),
        undefined,
        'first-lease',
        {
          activeLease: { ...lease, requestId: 'first-lease' },
          shouldBootstrap: true,
          validateAttachment: () => true,
          reactivate,
          onBootstrapRetry,
          onFatal,
        },
      )
      try {
        provider.connect()
        await provider.flush()
        status?.(false)
        status?.(true)
        await Promise.resolve()
        status?.(false)
        status?.(true)
        await flushMicrotasksUntil(() => provider.getActiveEditorLeaseIdentity()?.leaseId === 'fresh-lease')
        if (kind === 'failure') {
          resolveOld({ reason: 'stale epoch failure', requiresRemount: true })
        } else {
          rejectOld(new Error('stale error'))
        }
        await provider.flush()
        expect(onBootstrapRetry).not.toHaveBeenCalled()
        expect(onFatal).not.toHaveBeenCalled()
        expect(provider.getLastLeaseFailure()).toBeUndefined()
        expect(provider.getActiveEditorLeaseIdentity()?.leaseId).toBe('fresh-lease')
      } finally {
        provider.destroy()
        error.mockRestore()
      }
    },
  )

  it('names the cause a spent reconnect ladder died on and never mints its own capability', async () => {
    jest.useFakeTimers()
    const random = jest.spyOn(Math, 'random').mockReturnValue(1)
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const release = jest.fn()
    const onBootstrapRetry = jest.fn()
    const onFatal = jest.fn()
    const authorize = jest.fn()
    const sent: CollabFrame[] = []
    let status: ((connected: boolean) => void) | undefined
    let connected = true
    let connectedChecks = 0
    const denialReason = 'This connection has reached its limit of live collaboration rooms.'
    const channel: CollabChannel = {
      isConnected: () => {
        connectedChecks += 1
        return connected
      },
      authorize,
      subscribe: () => jest.fn(),
      subscribeStatus: (handler) => {
        status = handler
        return () => {
          status = undefined
        }
      },
      send: (frame) => {
        sent.push(frame)
      },
    }
    const reactivate = jest.fn().mockResolvedValue({ reason: denialReason })
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'ladder-cause-room',
      channel,
      createTestTransportCipher(),
      undefined,
      'ladder-cause-lease',
      {
        activeLease: {
          requestId: 'ladder-cause-lease',
          shouldBootstrap: true,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release,
        },
        shouldBootstrap: true,
        validateAttachment: jest.fn(() => true),
        reactivate,
        onFatal,
        onBootstrapRetry,
      },
    )

    try {
      provider.connect()
      await Promise.resolve()
      // Precondition: the hook-activated lease really attached, so what follows is
      // a REactivation ladder and not a first join that never got off the ground.
      expect(provider.isRoomJoined()).toBe(true)
      expect(reactivate).not.toHaveBeenCalled()
      expect(provider.getLastLeaseFailure()).toBeUndefined()

      connected = false
      status?.(false)
      connected = true
      status?.(true)
      await Promise.resolve()
      // Precondition: the socket came back and drove exactly one reactivation
      // before any retry timer existed.
      expect(reactivate).toHaveBeenCalledTimes(1)
      const checksAfterReconnect = connectedChecks

      await jest.advanceTimersByTimeAsync(31_000)
      await provider.flush()

      // One reconnect reactivation plus the bounded ladder's five retries.
      expect(reactivate).toHaveBeenCalledTimes(6)
      // Precondition: the ladder really re-examined a socket it believed open at
      // each retry, so these are live attempts and not a drained timer queue.
      expect(connectedChecks).toBeGreaterThan(checksAfterReconnect)
      expect(onBootstrapRetry).not.toHaveBeenCalled()
      expect(onFatal).not.toHaveBeenCalled()
      // The production ladder must never mint a capability itself nor replay a
      // room-join: the hook owns the reserve/activate handshake.
      expect(authorize).not.toHaveBeenCalled()
      expect(sent.filter((frame) => frame.t === 'room-join')).toHaveLength(0)
      // Every attempt states its cause, and the cap names the cause it died on.
      expect(provider.getLastLeaseFailure()).toBe(denialReason)
      const messages = consoleError.mock.calls.map((call) => String(call[0]))
      expect(messages.filter((message) => message.includes('encrypted-yjs-lease-reactivation-failed'))).toHaveLength(6)
      expect(messages).toContain(`[collab] encrypted-yjs-join-retries-exhausted attempts=5 reason=${denialReason}`)
    } finally {
      provider.destroy()
      consoleError.mockRestore()
      random.mockRestore()
      jest.useRealTimers()
    }
  })

  it('names a thrown reactivation and keeps retrying it as a lease failure', async () => {
    jest.useFakeTimers()
    const random = jest.spyOn(Math, 'random').mockReturnValue(1)
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const onBootstrapRetry = jest.fn()
    let status: ((connected: boolean) => void) | undefined
    let connected = true
    const channel: CollabChannel = {
      isConnected: () => connected,
      authorize: jest.fn(),
      subscribe: () => jest.fn(),
      subscribeStatus: (handler) => {
        status = handler
        return () => {
          status = undefined
        }
      },
      send: jest.fn(),
    }
    const reactivate = jest.fn().mockRejectedValue(new Error('reservation subscription exploded'))
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'ladder-throw-room',
      channel,
      createTestTransportCipher(),
      undefined,
      'ladder-throw-lease',
      {
        activeLease: {
          requestId: 'ladder-throw-lease',
          shouldBootstrap: true,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release: jest.fn(),
        },
        shouldBootstrap: true,
        validateAttachment: jest.fn(() => true),
        reactivate,
        onFatal: jest.fn(),
        onBootstrapRetry,
      },
    )

    try {
      provider.connect()
      await Promise.resolve()
      // Precondition: the lease attached, so a thrown REactivation is what follows.
      expect(provider.isRoomJoined()).toBe(true)

      connected = false
      status?.(false)
      connected = true
      status?.(true)
      await Promise.resolve()
      await jest.advanceTimersByTimeAsync(31_000)
      await provider.flush()

      expect(reactivate).toHaveBeenCalledTimes(6)
      expect(onBootstrapRetry).not.toHaveBeenCalled()
      // A throw is a lease failure like any other, and it says so rather than
      // leaking the thrown value.
      expect(provider.getLastLeaseFailure()).toBe('lease-reactivation-threw')
      const messages = consoleError.mock.calls.map((call) => String(call[0]))
      expect(messages).toContain(
        '[collab] encrypted-yjs-join-retries-exhausted attempts=5 reason=lease-reactivation-threw',
      )
      expect(messages.some((message) => message.includes('reservation subscription exploded'))).toBe(false)
    } finally {
      provider.destroy()
      consoleError.mockRestore()
      random.mockRestore()
      jest.useRealTimers()
    }
  })

  it('remounts without spending the retry ladder when reactivation requires a remount', async () => {
    jest.useFakeTimers()
    const random = jest.spyOn(Math, 'random').mockReturnValue(1)
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const onBootstrapRetry = jest.fn()
    let status: ((connected: boolean) => void) | undefined
    let connected = true
    const channel: CollabChannel = {
      isConnected: () => connected,
      authorize: jest.fn(),
      subscribe: () => jest.fn(),
      subscribeStatus: (handler) => {
        status = handler
        return () => {
          status = undefined
        }
      },
      send: jest.fn(),
    }
    const reactivate = jest.fn().mockResolvedValue({
      reason: 'The collaboration room epoch changed while collaboration was reconnecting.',
      requiresRemount: true as const,
    })
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'ladder-remount-room',
      channel,
      createTestTransportCipher(),
      undefined,
      'ladder-remount-lease',
      {
        activeLease: {
          requestId: 'ladder-remount-lease',
          shouldBootstrap: true,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release: jest.fn(),
        },
        shouldBootstrap: true,
        validateAttachment: jest.fn(() => true),
        reactivate,
        onFatal: jest.fn(),
        onBootstrapRetry,
      },
    )

    try {
      provider.connect()
      await Promise.resolve()
      expect(provider.isRoomJoined()).toBe(true)

      connected = false
      status?.(false)
      connected = true
      status?.(true)
      await Promise.resolve()
      await jest.advanceTimersByTimeAsync(31_000)
      await provider.flush()

      // An epoch/security remount is NOT a retryable denial: one reactivation, one
      // remount request, and no ladder at all.
      expect(reactivate).toHaveBeenCalledTimes(1)
      expect(onBootstrapRetry).toHaveBeenCalledTimes(1)
      expect(provider.getLastLeaseFailure()).toBe(
        'The collaboration room epoch changed while collaboration was reconnecting.',
      )
      const messages = consoleError.mock.calls.map((call) => String(call[0]))
      expect(messages.filter((message) => message.includes('encrypted-yjs-join-retries-exhausted'))).toHaveLength(0)
    } finally {
      provider.destroy()
      consoleError.mockRestore()
      random.mockRestore()
      jest.useRealTimers()
    }
  })

  it('survives a StrictMode connect-disconnect-connect replay without destroying awareness or using legacy join', async () => {
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    const channel: CollabChannel = {
      isConnected: () => true,
      authorize: jest.fn(),
      subscribe: (handler) => {
        inbound = handler
        return () => {
          inbound = undefined
        }
      },
      send: (frame) => {
        sent.push(frame)
        if (frame.t === 'yjs' && frame.transferId) {
          inbound?.({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId, protocolVersion: 3 })
        }
      },
    }
    const initialRelease = jest.fn()
    const replayRelease = jest.fn()
    const initialLease = {
      requestId: 'strict-initial-lease',
      shouldBootstrap: true,
      protocolVersion: 3 as const,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release: initialRelease,
    }
    const replayLease = {
      requestId: 'strict-replayed-lease',
      shouldBootstrap: true,
      protocolVersion: 3 as const,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release: replayRelease,
    }
    const reactivate = jest.fn().mockResolvedValue(replayLease)
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'strict-replay-room',
      channel,
      createTestTransportCipher(),
      undefined,
      initialLease.requestId,
      {
        activeLease: initialLease,
        shouldBootstrap: true,
        validateAttachment: jest.fn(() => true),
        reactivate,
        onFatal: jest.fn(),
      },
    )
    const awarenessDestroyed = jest.fn()
    const awareness = provider.awareness as unknown as {
      on(type: 'destroy', callback: () => void): void
      setLocalState(state: Record<string, unknown>): void
      getLocalState(): Record<string, unknown> | null
    }
    awareness.on('destroy', awarenessDestroyed)
    awareness.setLocalState({
      name: 'Alice',
      chartPointer: { client: 1, clock: 0, kind: 'chart', x: 0, y: 1, part: 'frame', width: 0, height: 0, anchor: 0 },
      color: '#ff0000',
      awarenessData: { userUuid: 'user-1' },
    })

    provider.connect()
    await settle(provider)

    expect(awareness.getLocalState()).toMatchObject({
      name: 'Alice',
      color: '#ff0000',
      awarenessData: { userUuid: 'user-1' },
    })
    expect(awareness.getLocalState()).toHaveProperty('chartPointer')
    provider.disconnect()
    expect(initialRelease).toHaveBeenCalledTimes(1)
    expect(awarenessDestroyed).not.toHaveBeenCalled()

    sent.length = 0
    provider.connect()
    await settle(provider)

    expect(reactivate).toHaveBeenCalledTimes(1)
    expect(awareness.getLocalState()).not.toHaveProperty('chartPointer')
    expect(awareness.getLocalState()).toMatchObject({
      name: 'Alice',
      color: '#ff0000',
      awarenessData: { userUuid: 'user-1' },
    })
    expect(provider.isRoomJoined()).toBe(true)
    expect(channel.authorize).not.toHaveBeenCalled()
    expect(sent.some((frame) => frame.t === 'room-reserve' || frame.t === 'room-join')).toBe(false)
    expect(awarenessDestroyed).not.toHaveBeenCalled()

    provider.destroy()
    expect(replayRelease).toHaveBeenCalledTimes(1)
    expect(awarenessDestroyed).toHaveBeenCalledTimes(1)
  })

  it('rejects a reconnect lease from a rotated room epoch before attaching the stale cipher', async () => {
    const sent: CollabFrame[] = []
    let status: ((connected: boolean) => void) | undefined
    const channel: CollabChannel = {
      isConnected: () => true,
      authorize: jest.fn(),
      subscribe: () => jest.fn(),
      subscribeStatus: (handler) => {
        status = handler
        return jest.fn()
      },
      send: (frame) => sent.push(frame),
    }
    const initialRelease = jest.fn()
    const rotatedRelease = jest.fn()
    const initialLease = {
      requestId: 'epoch-initial-lease',
      shouldBootstrap: true,
      protocolVersion: 3 as const,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release: initialRelease,
    }
    const rotatedLease = {
      ...initialLease,
      requestId: 'epoch-rotated-lease',
      roomEpoch: 'room_epoch_0000000000000002',
      release: rotatedRelease,
    }
    const onFatal = jest.fn()
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'epoch-rotation-room',
      channel,
      createTestTransportCipher(),
      undefined,
      initialLease.requestId,
      {
        activeLease: initialLease,
        shouldBootstrap: true,
        expectedRoomEpoch: TEST_ROOM_EPOCH,
        validateAttachment: jest.fn(() => true),
        reactivate: jest.fn().mockResolvedValue(rotatedLease),
        onFatal,
      },
    )

    provider.connect()
    await provider.flush()
    expect(provider.isRoomJoined()).toBe(true)

    status?.(false)
    status?.(true)
    await provider.flush()

    expect(initialRelease).toHaveBeenCalledTimes(1)
    expect(rotatedRelease).toHaveBeenCalledTimes(1)
    expect(provider.isRoomJoined()).toBe(false)
    expect(sent.some((frame) => frame.t === 'room-join')).toBe(false)
    expect(onFatal).toHaveBeenCalledWith('Live collaboration stopped because the gateway protocol is incompatible.')
    provider.destroy()
  })

  it('discards a lease resolved for an obsolete socket generation and attaches the current generation', async () => {
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    let status: ((connected: boolean) => void) | undefined
    let connected = true
    const channel: CollabChannel = {
      isConnected: () => connected,
      authorize: jest.fn(),
      subscribe: (handler) => {
        inbound = handler
        return () => {
          inbound = undefined
        }
      },
      subscribeStatus: (handler) => {
        status = handler
        return () => {
          status = undefined
        }
      },
      send: (frame) => {
        sent.push(frame)
        if (frame.t === 'yjs' && frame.transferId) {
          inbound?.({ t: 'yjs-accepted', room: frame.room, transferId: frame.transferId, protocolVersion: 3 })
        }
      },
    }
    const initialRelease = jest.fn()
    const obsoleteRelease = jest.fn()
    const currentRelease = jest.fn()
    const resolvers: Array<
      (lease: {
        requestId: string
        shouldBootstrap: boolean
        protocolVersion: 3
        maxTransferBytes: number
        roomEpoch: string
        release(): void
      }) => void
    > = []
    const reactivate = jest.fn(
      () =>
        new Promise<{
          requestId: string
          shouldBootstrap: boolean
          protocolVersion: 3
          maxTransferBytes: number
          roomEpoch: string
          release(): void
        }>((resolve) => resolvers.push(resolve)),
    )
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'generation-room',
      channel,
      createTestTransportCipher(),
      undefined,
      'initial-generation-lease',
      {
        activeLease: {
          requestId: 'initial-generation-lease',
          shouldBootstrap: true,
          protocolVersion: 3,
          maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
          roomEpoch: TEST_ROOM_EPOCH,
          release: initialRelease,
        },
        shouldBootstrap: true,
        validateAttachment: jest.fn(() => true),
        reactivate,
        onFatal: jest.fn(),
      },
    )
    provider.connect()
    await settle(provider)

    connected = false
    status?.(false)
    connected = true
    status?.(true)
    await Promise.resolve()
    expect(reactivate).toHaveBeenCalledTimes(1)

    connected = false
    status?.(false)
    connected = true
    status?.(true)
    await Promise.resolve()
    expect(reactivate).toHaveBeenCalledTimes(2)

    resolvers[0]({
      requestId: 'obsolete-generation-lease',
      shouldBootstrap: true,
      protocolVersion: 3,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release: obsoleteRelease,
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(obsoleteRelease).toHaveBeenCalledTimes(1)
    expect(provider.isRoomJoined()).toBe(false)

    resolvers[1]({
      requestId: 'current-generation-lease',
      shouldBootstrap: true,
      protocolVersion: 3,
      maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
      roomEpoch: TEST_ROOM_EPOCH,
      release: currentRelease,
    })
    await settle(provider)

    expect(provider.isRoomJoined()).toBe(true)
    expect(sent.some((frame) => frame.t === 'room-reserve' || frame.t === 'room-join')).toBe(false)
    provider.destroy()
    expect(currentRelease).toHaveBeenCalledTimes(1)
  })

  it('waits for its exact accepted join, then resends edits made while authorization was pending', async () => {
    let resolveAuthorization!: (capability: string) => void
    const authorization = new Promise<string>((resolve) => {
      resolveAuthorization = resolve
    })
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    const channel: CollabChannel = {
      isConnected: () => true,
      authorize: () => authorization,
      subscribe: (handler) => {
        inbound = handler
        return () => {
          inbound = undefined
        }
      },
      send: (frame) => sent.push(frame),
    }
    const doc = new Y.Doc()
    const provider = new EncryptedYjsProvider(doc, 'delayed-room', channel, createTestTransportCipher())
    const sync = jest.fn()
    provider.on('sync', sync as never)
    provider.connect()

    doc.getText('content').insert(0, 'typed before join')
    await provider.flush()
    expect(sent.filter((frame) => frame.t === 'yjs')).toHaveLength(0)
    expect(sync).not.toHaveBeenCalledWith(true)

    resolveAuthorization('exact-note-capability')
    await Promise.resolve()
    await Promise.resolve()
    const join = sent.find((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')
    expect(join?.cap).toBe('exact-note-capability')

    inbound?.({ t: 'room-joined', room: 'delayed-room', requestId: 'wrong-request' })
    await provider.flush()
    expect(provider.isRoomJoined()).toBe(false)
    expect(sent.filter((frame) => frame.t === 'yjs')).toHaveLength(0)

    inbound?.({ t: 'room-joined', room: 'delayed-room', requestId: join?.requestId })
    await provider.flush()
    await Promise.resolve()

    expect(provider.isRoomJoined()).toBe(true)
    expect(sync).toHaveBeenCalledWith(true)
    const stateFrame = sent.find((frame): frame is Extract<CollabFrame, { t: 'yjs' }> => frame.t === 'yjs')
    const recovered = new Y.Doc()
    Y.applyUpdate(recovered, new Uint8Array(Buffer.from(stateFrame!.payload, 'base64')))
    expect(recovered.getText('content').toString()).toBe('typed before join')
    provider.destroy()
  })

  it('stays fail-closed when the exact join request is denied', async () => {
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    const channel: CollabChannel = {
      isConnected: () => true,
      authorize: async () => 'capability',
      subscribe: (handler) => {
        inbound = handler
        return () => undefined
      },
      send: (frame) => sent.push(frame),
    }
    const doc = new Y.Doc()
    const provider = new EncryptedYjsProvider(doc, 'denied-room', channel, createTestTransportCipher())
    provider.connect()
    await Promise.resolve()
    await Promise.resolve()
    const join = sent.find((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')

    inbound?.({ t: 'room-denied', room: 'denied-room', requestId: join?.requestId })
    doc.getText('content').insert(0, 'must remain local')
    await provider.flush()

    expect(provider.isRoomJoined()).toBe(false)
    expect(sent.filter((frame) => frame.t === 'yjs')).toHaveLength(0)
    provider.destroy()
  })

  it('retries a transient capability failure without sending an unauthorized frame', async () => {
    jest.useFakeTimers()
    try {
      const sent: CollabFrame[] = []
      let inbound: ((frame: CollabFrame) => void) | undefined
      const authorize = jest.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce('recovered-capability')
      const channel: CollabChannel = {
        isConnected: () => true,
        authorize,
        subscribe: (handler) => {
          inbound = handler
          return () => undefined
        },
        send: (frame) => sent.push(frame),
      }
      const provider = new EncryptedYjsProvider(
        new Y.Doc(),
        'transient-auth-room',
        channel,
        createTestTransportCipher(),
      )
      provider.connect()
      await Promise.resolve()
      await Promise.resolve()
      expect(sent).toHaveLength(0)

      await jest.advanceTimersByTimeAsync(1_000)
      const join = sent.find((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')
      expect(join).toMatchObject({ cap: 'recovered-capability' })
      expect(authorize).toHaveBeenCalledTimes(2)

      inbound?.({ t: 'room-joined', room: 'transient-auth-room', requestId: join?.requestId })
      await provider.flush()
      expect(provider.isRoomJoined()).toBe(true)
      provider.destroy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('waits out throttling before reauthorizing an accepted room and retains local work', async () => {
    jest.useFakeTimers()
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    const authorize = jest.fn().mockResolvedValue('renewed-capability')
    const doc = new Y.Doc()
    const provider = new EncryptedYjsProvider(
      doc,
      'throttled-room',
      {
        isConnected: () => true,
        authorize,
        subscribe: (handler) => {
          inbound = handler
          return () => undefined
        },
        send: (frame) => sent.push(frame),
      },
      createTestTransportCipher(),
      'initial-capability',
    )
    try {
      provider.connect()
      const join = sent[0] as Extract<CollabFrame, { t: 'room-join' }>
      inbound?.({ t: 'room-joined', room: 'throttled-room', requestId: join.requestId })
      await provider.flush()
      doc.getText('draft').insert(0, 'unsent local draft')
      inbound?.({ t: 'room-denied', room: 'throttled-room', requestId: join.requestId, reason: 'rate-limited' })
      await jest.advanceTimersByTimeAsync(9_999)
      expect(authorize).not.toHaveBeenCalled()
      expect(doc.getText('draft').toString()).toBe('unsent local draft')
      await jest.advanceTimersByTimeAsync(1)
      expect(authorize).toHaveBeenCalledTimes(1)
    } finally {
      provider.destroy()
      doc.destroy()
      jest.useRealTimers()
    }
  })

  it.each(['reservation-expired', 'capability-expired'] as const)(
    'reauthorizes after an accepted membership expires with %s',
    async (reason) => {
      const sent: CollabFrame[] = []
      let inbound: ((frame: CollabFrame) => void) | undefined
      const authorize = jest.fn().mockResolvedValue('renewed-capability')
      const channel: CollabChannel = {
        isConnected: () => true,
        authorize,
        subscribe: (handler) => {
          inbound = handler
          return () => undefined
        },
        send: (frame) => sent.push(frame),
      }
      const doc = new Y.Doc()
      const provider = new EncryptedYjsProvider(
        doc,
        'expiring-room',
        channel,
        createTestTransportCipher(),
        'initial-capability',
      )
      provider.connect()
      const firstJoin = sent[0] as Extract<CollabFrame, { t: 'room-join' }>
      inbound?.({ t: 'room-joined', room: 'expiring-room', requestId: firstJoin.requestId })
      await provider.flush()

      inbound?.({
        t: 'room-denied',
        room: 'expiring-room',
        requestId: firstJoin.requestId,
        reason,
      })
      await Promise.resolve()
      await Promise.resolve()
      const joins = sent.filter((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')

      expect(authorize).toHaveBeenCalledWith('expiring-room')
      expect(joins).toHaveLength(2)
      expect(joins[1]).toMatchObject({
        cap: 'renewed-capability',
        requestId: firstJoin.requestId,
      })
      expect(provider.isRoomJoined()).toBe(false)

      doc.getText('content').insert(0, 'edited during renewal')
      await provider.flush()
      expect(sent.filter((frame) => frame.t === 'yjs')).toHaveLength(1)
      inbound?.({ t: 'room-joined', room: 'expiring-room', requestId: firstJoin.requestId })
      await provider.flush()
      expect(provider.isRoomJoined()).toBe(true)
      expect(sent.filter((frame) => frame.t === 'yjs')).toHaveLength(2)
      provider.destroy()
    },
  )

  it('fails closed without sticking or rejecting when a room-join send throws', async () => {
    const authorize = jest.fn().mockResolvedValue('renewed-capability')
    const channel: CollabChannel = {
      isConnected: () => true,
      authorize,
      subscribe: () => jest.fn(),
      send: (frame) => {
        if (frame.t === 'room-join') {
          throw new Error('socket closed')
        }
      },
    }
    const provider = new EncryptedYjsProvider(
      new Y.Doc(),
      'throwing-join-room',
      channel,
      createTestTransportCipher(),
      'initial-capability',
    )
    const retry = provider as unknown as { joinWithCapability(): Promise<void> }

    expect(() => provider.connect()).not.toThrow()
    await Promise.resolve()
    await expect(retry.joinWithCapability()).resolves.toBeUndefined()
    await expect(retry.joinWithCapability()).resolves.toBeUndefined()

    expect(authorize).toHaveBeenCalledTimes(2)
    expect(provider.isRoomJoined()).toBe(false)
    provider.destroy()
  })

  it('completes local teardown when offline leave and unsubscribe both throw', async () => {
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    const unsubscribe = jest.fn(() => {
      throw new Error('unsubscribe failed')
    })
    const channel: CollabChannel = {
      isConnected: () => true,
      authorize: async () => 'capability',
      subscribe: (handler) => {
        inbound = handler
        return unsubscribe
      },
      send: (frame) => {
        sent.push(frame)
        if (frame.t === 'room-leave') {
          throw new Error('socket closed')
        }
      },
    }
    const doc = new Y.Doc()
    const provider = new EncryptedYjsProvider(
      doc,
      'offline-leave-room',
      channel,
      createTestTransportCipher(),
      'initial-capability',
    )
    provider.connect()
    const join = sent[0] as Extract<CollabFrame, { t: 'room-join' }>
    inbound?.({ t: 'room-joined', room: 'offline-leave-room', requestId: join.requestId })
    await provider.flush()

    expect(provider.isRoomJoined()).toBe(true)
    expect(() => provider.disconnect()).not.toThrow()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    expect(provider.isRoomJoined()).toBe(false)

    const sentAfterDisconnect = sent.length
    doc.getText('content').insert(0, 'local only')
    await provider.flush()
    expect(sent).toHaveLength(sentAfterDisconnect)
    provider.destroy()
  })

  it('relays a title-only change to the saver and hands it off to a late joiner', async () => {
    const hub = new LoopbackHub()
    const room = 'title-handoff'
    const connect = () => {
      const doc = new Y.Doc()
      const provider = new EncryptedYjsProvider(doc, room, hub.channel(), createTestTransportCipher())
      const app = {} as import('@/Application/WebApplication').WebApplication
      const checkpoint = jest.fn()
      const binding = bindRoomTitle(
        app,
        room,
        () => 'lease',
        doc,
        () => true,
        () => true,
        checkpoint,
      )
      provider.connect()
      return {
        provider,
        checkpoint,
        title: roomTitle(app, room)!,
        dispose() {
          binding.dispose()
          provider.destroy()
        },
      }
    }
    const a = connect()
    const b = connect()
    await settle(a.provider, b.provider)
    a.title.write('Renamed by a peer')
    await settle(a.provider, b.provider)
    expect(b.title.read()).toBe('Renamed by a peer')
    expect(b.checkpoint).toHaveBeenCalled()
    a.dispose()
    const c = connect()
    await settle(b.provider, c.provider)
    expect(c.title.read()).toBe('Renamed by a peer')
    b.dispose()
    c.dispose()
  })

  it('converges two docs editing the same room (test transport cipher)', async () => {
    const hub = new LoopbackHub()
    const room = 'note-1'
    const docA = new Y.Doc()
    const docB = new Y.Doc()
    const a = new EncryptedYjsProvider(docA, room, hub.channel(), createTestTransportCipher())
    const b = new EncryptedYjsProvider(docB, room, hub.channel(), createTestTransportCipher())
    a.connect()
    b.connect()
    await settle(a, b)

    docA.getText('content').insert(0, 'Hello ')
    docB.getText('content').insert(0, 'World')
    await settle(a, b)

    expect(docA.getText('content').toString()).toBe(docB.getText('content').toString())
    expect(docA.getText('content').toString().length).toBe('Hello World'.length)
    a.destroy()
    b.destroy()
  })

  it('a late joiner receives prior state via the room-sync handshake', async () => {
    const hub = new LoopbackHub()
    const room = 'note-2'
    const docA = new Y.Doc()
    const a = new EncryptedYjsProvider(docA, room, hub.channel(), createTestTransportCipher())
    a.connect()
    docA.getText('content').insert(0, 'existing content')
    await settle(a)

    const docB = new Y.Doc()
    const b = new EncryptedYjsProvider(docB, room, hub.channel(), createTestTransportCipher())
    b.connect()
    await settle(a, b)

    expect(docB.getText('content').toString()).toBe('existing content')
    a.destroy()
    b.destroy()
  })

  it('preserves both Y.Docs while offline and converges concurrent edits after reconnect', async () => {
    const hub = new ReconnectableLoopbackHub()
    const transportA = hub.channel()
    const transportB = hub.channel()
    const docA = new Y.Doc()
    const docB = new Y.Doc()
    const a = new EncryptedYjsProvider(docA, 'reconnect-room', transportA.channel, createTestTransportCipher())
    const b = new EncryptedYjsProvider(docB, 'reconnect-room', transportB.channel, createTestTransportCipher())
    a.connect()
    b.connect()
    await settle(a, b)

    docA.getText('content').insert(0, 'base')
    await settle(a, b)
    expect(docB.getText('content').toString()).toBe('base')

    transportA.setConnected(false)
    transportB.setConnected(false)
    expect(a.isRoomJoined()).toBe(false)
    expect(b.isRoomJoined()).toBe(false)
    docA.getText('content').insert(docA.getText('content').length, '-offline-a')
    docB.getText('content').insert(0, 'offline-b-')
    await settle(a, b)
    expect(docA.getText('content').toString()).not.toBe(docB.getText('content').toString())

    transportA.setConnected(true)
    transportB.setConnected(true)
    await settle(a, b)

    expect(a.isRoomJoined()).toBe(true)
    expect(b.isRoomJoined()).toBe(true)
    expect(docA.getText('content').toString()).toBe(docB.getText('content').toString())
    expect(docA.getText('content').toString()).toContain('offline-a')
    expect(docA.getText('content').toString()).toContain('offline-b')
    a.destroy()
    b.destroy()
  })

  it('does not echo a remote update back to the sender', async () => {
    const hub = new LoopbackHub()
    const room = 'note-3'
    const docA = new Y.Doc()
    const docB = new Y.Doc()
    const a = new EncryptedYjsProvider(docA, room, hub.channel(), createTestTransportCipher())
    const b = new EncryptedYjsProvider(docB, room, hub.channel(), createTestTransportCipher())
    a.connect()
    b.connect()
    await settle(a, b)

    let aUpdatesFromApply = 0
    docA.on('update', (_u, origin) => {
      if (origin === a) aUpdatesFromApply++
    })
    docB.getText('content').insert(0, 'typed on B')
    await settle(a, b)

    expect(docA.getText('content').toString()).toBe('typed on B')
    // A applied exactly the remote update(s); it must not re-broadcast them.
    expect(aUpdatesFromApply).toBeGreaterThan(0)
    a.destroy()
    b.destroy()
  })
})

type ManualProviderHarness = {
  doc: Y.Doc
  provider: EncryptedYjsProvider
  sent: CollabFrame[]
  receive(frame: CollabFrame): void
}

async function joinedManualProvider(
  room: string,
  cipher: RoomCipher = createTestTransportCipher(),
  doc = new Y.Doc(),
): Promise<ManualProviderHarness> {
  const sent: CollabFrame[] = []
  let receive: ((frame: CollabFrame) => void) | undefined
  const channel: CollabChannel = {
    isConnected: () => true,
    authorize: async () => 'fresh-capability',
    subscribe: (handler) => {
      receive = handler
      return () => {
        receive = undefined
      }
    },
    send: (frame) => sent.push(frame),
  }
  const provider = new EncryptedYjsProvider(doc, room, channel, cipher, 'initial-capability')
  provider.connect()
  const join = sent.find((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')
  receive?.({ t: 'room-joined', room, requestId: join?.requestId })
  await provider.flush()
  sent.length = 0
  return {
    doc,
    provider,
    sent,
    receive: (frame) => receive?.(frame),
  }
}

describe('EncryptedYjsProvider retry responder election', () => {
  const setSharedReadiness = (harnesses: ManualProviderHarness[], readyIds: Set<number>) => {
    const clientIds = harnesses.map(({ doc }) => doc.clientID)
    for (const { provider } of harnesses) {
      const awareness = provider as unknown as {
        yAwareness: { getStates(): Map<number, { awarenessData: { srnStateReady: boolean } }> }
      }
      const states = awareness.yAwareness.getStates()
      states.clear()
      for (const clientId of clientIds) {
        states.set(clientId, { awarenessData: { srnStateReady: readyIds.has(clientId) } })
      }
    }
  }

  it('elects exactly one established responder across 32 peers for one unique retry', async () => {
    const peers = await Promise.all(Array.from({ length: 32 }, () => joinedManualProvider('election-room')))
    for (const [index, peer] of peers.entries()) {
      peer.doc.getText('content').insert(0, `peer-${index}`)
      await peer.provider.flush()
      peer.sent.length = 0
    }
    setSharedReadiness(peers, new Set(peers.map(({ doc }) => doc.clientID)))
    const retry: CollabFrame = {
      t: 'yjs-retry',
      room: 'election-room',
      requestId: 'unique-retry-1',
      requesterClientId: 0xffff_ffff,
    }

    for (const peer of peers) {
      peer.receive(retry)
    }
    await Promise.all(peers.map(({ provider }) => provider.flush()))

    const responses = peers.flatMap(({ sent }) =>
      sent.filter(
        (frame) => (frame.t === 'yjs' || frame.t === 'yjs-chunk') && frame.stateRequestId === 'unique-retry-1',
      ),
    )
    expect(responses).toHaveLength(1)
    for (const peer of peers) {
      peer.provider.destroy()
    }
  })

  it('filters loading awareness peers so the sole established peer answers', async () => {
    const peers = await Promise.all(Array.from({ length: 12 }, () => joinedManualProvider('loading-election-room')))
    const established = peers[7]
    established.doc.getText('content').insert(0, 'canonical established state')
    await established.provider.flush()
    for (const peer of peers) {
      peer.sent.length = 0
    }
    setSharedReadiness(peers, new Set([established.doc.clientID]))
    for (const peer of peers) {
      if (peer !== established) {
        ;(peer.provider as unknown as { stateServingReady: boolean }).stateServingReady = false
      }
    }
    const retry: CollabFrame = {
      t: 'yjs-retry',
      room: 'loading-election-room',
      requestId: 'loading-retry',
      requesterClientId: 0xffff_ffff,
    }

    for (const peer of peers) {
      peer.receive(retry)
    }
    await Promise.all(peers.map(({ provider }) => provider.flush()))

    expect(
      established.sent.filter(
        (frame) => (frame.t === 'yjs' || frame.t === 'yjs-chunk') && frame.stateRequestId === 'loading-retry',
      ),
    ).toHaveLength(1)
    expect(
      peers
        .filter((peer) => peer !== established)
        .flatMap(({ sent }) => sent)
        .filter((frame) => frame.t === 'yjs' || frame.t === 'yjs-chunk'),
    ).toHaveLength(0)
    for (const peer of peers) {
      peer.provider.destroy()
    }
  })
})

type ProductionClaimHarness = ManualProviderHarness & {
  leaseRequestId: string
  release: jest.Mock
}

async function readyProductionClaimProvider(room: string, index: number): Promise<ProductionClaimHarness> {
  const sent: CollabFrame[] = []
  let receive: ((frame: CollabFrame) => void) | undefined
  const leaseRequestId = `production-lease-${index}`
  const release = jest.fn()
  const channel: CollabChannel = {
    isConnected: () => true,
    authorize: jest.fn(),
    subscribe: (handler) => {
      receive = handler
      return () => {
        receive = undefined
      }
    },
    send: (frame) => {
      sent.push(frame)
      if (frame.t === 'yjs' && frame.transferId) {
        receive?.({ t: 'yjs-accepted', room, transferId: frame.transferId, protocolVersion: 3 })
      }
    },
  }
  const doc = new Y.Doc()
  doc.getText('content').insert(0, `established peer ${index}`)
  const provider = new EncryptedYjsProvider(
    doc,
    room,
    channel,
    createTestTransportCipher(),
    undefined,
    leaseRequestId,
    {
      activeLease: {
        requestId: leaseRequestId,
        shouldBootstrap: true,
        protocolVersion: 3,
        maxTransferBytes: MAX_YJS_TRANSFER_BYTES,
        roomEpoch: TEST_ROOM_EPOCH,
        release,
      },
      shouldBootstrap: true,
      validateAttachment: jest.fn(() => true),
      reactivate: jest.fn(),
      onFatal: jest.fn(),
      onBootstrapRetry: jest.fn(),
    },
  )
  provider.connect()
  await settle(provider)
  sent.length = 0
  return {
    doc,
    provider,
    sent,
    receive: (frame) => receive?.(frame),
    leaseRequestId,
    release,
  }
}

describe('EncryptedYjsProvider gateway-coordinated response claims', () => {
  it.each(['all-self', 'cyclic'] as const)(
    'submits bounded claims for %s awareness and emits state only for the exact global grant',
    async (awarenessView) => {
      const room = `production-claim-${awarenessView}`
      const peers = await Promise.all(
        Array.from({ length: 16 }, (_, index) => readyProductionClaimProvider(room, index)),
      )
      try {
        for (const [index, peer] of peers.entries()) {
          const states = (
            peer.provider as unknown as {
              yAwareness: { getStates(): Map<number, { awarenessData: { srnStateReady: boolean } }> }
            }
          ).yAwareness.getStates()
          states.clear()
          const visibleClientId =
            awarenessView === 'all-self' ? peer.doc.clientID : peers[(index + 1) % peers.length].doc.clientID
          states.set(visibleClientId, { awarenessData: { srnStateReady: true } })
        }
        const stateRequestId = `state-request-${awarenessView}`
        const retry: CollabFrame = {
          t: 'yjs-retry',
          room,
          requestId: stateRequestId,
          requesterClientId: 0xffff_ffff,
        }
        for (const peer of peers) {
          peer.receive(retry)
        }
        await Promise.all(peers.map(({ provider }) => provider.flush()))

        expect(peers.flatMap(({ sent }) => sent).filter((frame) => frame.t === 'yjs-response-claim')).toHaveLength(
          peers.length,
        )
        expect(
          peers
            .flatMap(({ sent }) => sent)
            .filter(
              (frame) => (frame.t === 'yjs' || frame.t === 'yjs-chunk') && frame.stateRequestId === stateRequestId,
            ),
        ).toHaveLength(0)

        const winner = peers[5]
        peers[0].receive({
          t: 'yjs-response-granted',
          room,
          stateRequestId,
          leaseRequestId: winner.leaseRequestId,
          protocolVersion: 3,
        })
        await peers[0].provider.flush()
        expect(
          peers[0].sent.filter(
            (frame) => (frame.t === 'yjs' || frame.t === 'yjs-chunk') && frame.stateRequestId === stateRequestId,
          ),
        ).toHaveLength(0)
        winner.receive({
          t: 'yjs-response-granted',
          room,
          stateRequestId,
          leaseRequestId: winner.leaseRequestId,
          protocolVersion: 3,
        })
        await Promise.all(peers.map(({ provider }) => provider.flush()))

        const responses = peers.flatMap(({ sent }) =>
          sent.filter(
            (frame) => (frame.t === 'yjs' || frame.t === 'yjs-chunk') && frame.stateRequestId === stateRequestId,
          ),
        )
        expect(responses).toHaveLength(1)
        expect(
          winner.sent.filter(
            (frame) => (frame.t === 'yjs' || frame.t === 'yjs-chunk') && frame.stateRequestId === stateRequestId,
          ),
        ).toHaveLength(1)
      } finally {
        for (const peer of peers) {
          peer.provider.destroy()
        }
      }
    },
  )
})

describe('EncryptedYjsProvider bounded chunk transfers', () => {
  it('rejects an over-budget authenticated update before any live document observer can see it', async () => {
    const room = 'remote-preflight-budget-room'
    const doc = new Y.Doc()
    const original = 'a'.repeat(MAX_YJS_TRANSFER_BYTES - 96 * 1024)
    doc.getText('content').insert(0, original)
    const harness = await joinedManualProvider(room, createTestTransportCipher(), doc)
    const remote = new Y.Doc()
    remote.getText('content').insert(0, 'b'.repeat(128 * 1024))
    const remoteUpdate = Y.encodeStateAsUpdate(remote)
    let liveRemoteUpdates = 0
    doc.on('update', (_update, origin) => {
      if (origin === harness.provider) {
        liveRemoteUpdates += 1
      }
    })

    try {
      harness.receive({
        t: 'yjs',
        room,
        payload: Buffer.from(remoteUpdate).toString('base64'),
      })
      await harness.provider.flush()

      expect(liveRemoteUpdates).toBe(0)
      expect(doc.getText('content').toString()).toBe(original)
      expect(harness.provider.getLastSyncFailure()).toBe('encrypted-yjs-fatal')
      expect(harness.provider.isRoomJoined()).toBe(false)
    } finally {
      harness.provider.destroy()
      remote.destroy()
    }
  })

  it('fails closed when valid cumulative key and tombstone churn makes the encoded Y.Doc exceed the transfer budget', async () => {
    const harness = await joinedManualProvider('cumulative-state-budget-room')
    const churn = harness.doc.getMap<string>('deleted-keys')
    try {
      for (let batch = 0; batch < 80 && harness.provider.isRoomJoined(); batch += 1) {
        harness.doc.transact(() => {
          for (let index = 0; index < 5_000; index += 1) {
            const key = `${batch}:${index}`
            churn.set(key, 'valid-value')
            churn.delete(key)
          }
        })
        await harness.provider.flush()
      }

      expect(churn.size).toBe(0)
      expect(Y.encodeStateAsUpdate(harness.doc).byteLength).toBeGreaterThan(MAX_YJS_TRANSFER_BYTES)
      expect(harness.provider.getLastSyncFailure()).toBe('encrypted-yjs-fatal')
      expect(harness.provider.isRoomJoined()).toBe(false)
    } finally {
      harness.provider.destroy()
    }
  })

  it('converges a state larger than 512 KiB even when encrypted chunks arrive out of order', async () => {
    const sender = await joinedManualProvider('large-room')
    const receiver = await joinedManualProvider('large-room')
    const body = Array.from({ length: 700_000 }, (_, index) => String.fromCharCode(33 + (index % 80))).join('')

    sender.doc.getText('content').insert(0, body)
    await sender.provider.flush()
    const chunks = sender.sent.filter(
      (frame): frame is Extract<CollabFrame, { t: 'yjs-chunk' }> => frame.t === 'yjs-chunk',
    )
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every((frame) => frame.payload.length < 512 * 1024)).toBe(true)

    for (const frame of [...chunks].reverse()) {
      receiver.receive(frame)
    }
    await receiver.provider.flush()

    expect(receiver.doc.getText('content').toString()).toBe(body)
    expect(receiver.provider.getInboundTransferStats()).toEqual({ transfers: 0, reservedBytes: 0, reservedChunks: 0 })
    sender.provider.destroy()
    receiver.provider.destroy()
  })

  it('rejects duplicate and inconsistent transfer metadata and requests a bounded retry', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const sender = await joinedManualProvider('invalid-room')
      const receiver = await joinedManualProvider('invalid-room')
      sender.doc.getText('content').insert(0, 'x'.repeat(YJS_CHUNK_PLAINTEXT_BYTES + 1))
      await sender.provider.flush()
      const chunks = sender.sent.filter(
        (frame): frame is Extract<CollabFrame, { t: 'yjs-chunk' }> => frame.t === 'yjs-chunk',
      )

      receiver.receive(chunks[0])
      receiver.receive(chunks[0])
      await receiver.provider.flush()
      expect(receiver.provider.getLastSyncFailure()).toBe('encrypted-yjs-chunk-duplicate')
      expect(receiver.sent.filter((frame) => frame.t === 'yjs-retry')).toHaveLength(1)
      expect(receiver.provider.getInboundTransferStats()).toEqual({ transfers: 0, reservedBytes: 0, reservedChunks: 0 })

      receiver.receive({ ...chunks[1], count: chunks[1].count + 1 } as CollabFrame)
      await receiver.provider.flush()
      expect(receiver.provider.getLastSyncFailure()).toBe('encrypted-yjs-chunk-metadata-invalid')
      expect(receiver.provider.getInboundTransferStats()).toEqual({ transfers: 0, reservedBytes: 0, reservedChunks: 0 })
      sender.provider.destroy()
      receiver.provider.destroy()
    } finally {
      consoleError.mockRestore()
    }
  })

  it('expires a missing-chunk transfer, surfaces failure, and asks a peer for fresh full state', async () => {
    jest.useFakeTimers()
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const sender = await joinedManualProvider('timeout-room')
      const receiver = await joinedManualProvider('timeout-room')
      sender.doc.getText('content').insert(0, 'm'.repeat(YJS_CHUNK_PLAINTEXT_BYTES + 1))
      await sender.provider.flush()
      const first = sender.sent.find(
        (frame): frame is Extract<CollabFrame, { t: 'yjs-chunk' }> => frame.t === 'yjs-chunk',
      )!
      receiver.receive(first)
      await receiver.provider.flush()
      expect(receiver.provider.getInboundTransferStats().transfers).toBe(1)

      await jest.advanceTimersByTimeAsync(YJS_TRANSFER_TIMEOUT_MS)
      expect(receiver.provider.getLastSyncFailure()).toBe('encrypted-yjs-transfer-timeout')
      expect(receiver.sent.some((frame) => frame.t === 'yjs-retry')).toBe(true)
      expect(receiver.provider.getInboundTransferStats()).toEqual({ transfers: 0, reservedBytes: 0, reservedChunks: 0 })
      sender.provider.destroy()
      receiver.provider.destroy()
    } finally {
      consoleError.mockRestore()
      jest.useRealTimers()
    }
  })

  it('recovers a timed-out transfer by retrying a fresh full-state transfer', async () => {
    jest.useFakeTimers()
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    let sender: ManualProviderHarness | undefined
    let receiver: ManualProviderHarness | undefined
    try {
      sender = await joinedManualProvider('retry-room')
      receiver = await joinedManualProvider('retry-room')
      const body = 'retry-safe-state-'.repeat(20_000)
      sender.doc.getText('content').insert(0, body)
      await sender.provider.flush()
      const originalChunks = sender.sent.filter(
        (frame): frame is Extract<CollabFrame, { t: 'yjs-chunk' }> => frame.t === 'yjs-chunk',
      )
      expect(originalChunks.length).toBeGreaterThan(1)

      receiver.receive(originalChunks[0])
      await receiver.provider.flush()
      await jest.advanceTimersByTimeAsync(YJS_TRANSFER_TIMEOUT_MS)
      const retry = receiver.sent.find(
        (frame): frame is Extract<CollabFrame, { t: 'yjs-retry' }> => frame.t === 'yjs-retry',
      )
      expect(retry).toBeDefined()

      const sentBeforeRetry = sender.sent.length
      sender.receive(retry!)
      await sender.provider.flush()
      const replacementChunks = sender.sent
        .slice(sentBeforeRetry)
        .filter((frame): frame is Extract<CollabFrame, { t: 'yjs-chunk' }> => frame.t === 'yjs-chunk')
      expect(replacementChunks.length).toBeGreaterThan(1)
      expect(replacementChunks[0].transferId).not.toBe(originalChunks[0].transferId)

      for (const frame of [...replacementChunks].reverse()) {
        receiver.receive(frame)
      }
      await receiver.provider.flush()

      expect(receiver.doc.getText('content').toString()).toBe(body)
      expect(receiver.provider.getLastSyncFailure()).toBeUndefined()
      expect(receiver.provider.getInboundTransferStats()).toEqual({ transfers: 0, reservedBytes: 0, reservedChunks: 0 })
    } finally {
      sender?.provider.destroy()
      receiver?.provider.destroy()
      consoleError.mockRestore()
      jest.useRealTimers()
    }
  })

  it('rejects a chunk whose authenticated plaintext length contradicts its metadata', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const sender = await joinedManualProvider('wrong-size-room')
      const receiver = await joinedManualProvider('wrong-size-room')
      sender.doc.getText('content').insert(0, 'z'.repeat(YJS_CHUNK_PLAINTEXT_BYTES + 1))
      await sender.provider.flush()
      const first = sender.sent.find(
        (frame): frame is Extract<CollabFrame, { t: 'yjs-chunk' }> => frame.t === 'yjs-chunk',
      )!

      receiver.receive({ ...first, payload: Buffer.from([1]).toString('base64') })
      await receiver.provider.flush()

      expect(receiver.provider.getLastSyncFailure()).toBe('encrypted-yjs-chunk-size-invalid')
      expect(receiver.sent.filter((frame) => frame.t === 'yjs-retry')).toHaveLength(1)
      expect(receiver.provider.getInboundTransferStats()).toEqual({ transfers: 0, reservedBytes: 0, reservedChunks: 0 })
      sender.provider.destroy()
      receiver.provider.destroy()
    } finally {
      consoleError.mockRestore()
    }
  })

  it.each([
    ['index', (frame: Extract<CollabFrame, { t: 'yjs-chunk' }>) => ({ ...frame, index: 1 })],
    [
      'transfer id',
      (frame: Extract<CollabFrame, { t: 'yjs-chunk' }>) => ({ ...frame, transferId: `${frame.transferId}-tampered` }),
    ],
  ])('rejects relay-tampered %s metadata through AES-GCM authentication', async (_field, tamper) => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    let sender: ManualProviderHarness | undefined
    let receiver: ManualProviderHarness | undefined
    try {
      const roomKey = await generateTestRoomKey()
      sender = await joinedManualProvider('authenticated-metadata-room', createRoomCipher(roomKey))
      receiver = await joinedManualProvider('authenticated-metadata-room', createRoomCipher(roomKey))
      sender.doc.getText('content').insert(0, 'a'.repeat(YJS_CHUNK_PLAINTEXT_BYTES * 2))
      await sender.provider.flush()
      const first = sender.sent.find(
        (frame): frame is Extract<CollabFrame, { t: 'yjs-chunk' }> => frame.t === 'yjs-chunk' && frame.index === 0,
      )!

      receiver.receive(tamper(first))
      await receiver.provider.flush()

      expect(receiver.provider.getLastSyncFailure()).toBe('encrypted-yjs-chunk-decryption-failed')
      expect(receiver.sent.filter((frame) => frame.t === 'yjs-retry')).toHaveLength(1)
      expect(receiver.provider.getInboundTransferStats()).toEqual({ transfers: 0, reservedBytes: 0, reservedChunks: 0 })
    } finally {
      sender?.provider.destroy()
      receiver?.provider.destroy()
      consoleError.mockRestore()
    }
  })

  it('binds direct yjs ciphertext to protocol, room, frame type, and correlation metadata', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    let sender: ManualProviderHarness | undefined
    let receiver: ManualProviderHarness | undefined
    let wrongRoomReceiver: ManualProviderHarness | undefined
    try {
      const roomKey = await generateTestRoomKey()
      sender = await joinedManualProvider('direct-aad-room', createRoomCipher(roomKey))
      receiver = await joinedManualProvider('direct-aad-room', createRoomCipher(roomKey))
      wrongRoomReceiver = await joinedManualProvider('other-direct-aad-room', createRoomCipher(roomKey))
      sender.doc.getText('content').insert(0, 'authenticated direct update')
      await sender.provider.flush()
      const frame = sender.sent.find(
        (candidate): candidate is Extract<CollabFrame, { t: 'yjs' }> => candidate.t === 'yjs',
      )
      expect(frame).toBeDefined()

      receiver.receive({ ...frame!, stateRequestId: 'relay-added-correlation' })
      receiver.receive({ t: 'awareness', room: frame!.room, payload: frame!.payload })
      wrongRoomReceiver.receive({ ...frame!, room: 'other-direct-aad-room' })
      await Promise.all([receiver.provider.flush(), wrongRoomReceiver.provider.flush()])
      expect(receiver.doc.getText('content').toString()).toBe('')
      expect(wrongRoomReceiver.doc.getText('content').toString()).toBe('')

      receiver.receive(frame!)
      await receiver.provider.flush()
      expect(receiver.doc.getText('content').toString()).toBe('authenticated direct update')
    } finally {
      sender?.provider.destroy()
      receiver?.provider.destroy()
      wrongRoomReceiver?.provider.destroy()
      consoleError.mockRestore()
    }
  })

  it('bounds concurrent transfer reservations by aggregate bytes and chunk count', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const receiver = await joinedManualProvider('bounded-room')
      const payload = Buffer.alloc(YJS_CHUNK_PLAINTEXT_BYTES, 1).toString('base64')
      const count = MAX_YJS_TRANSFER_BYTES / YJS_CHUNK_PLAINTEXT_BYTES
      for (let transfer = 0; transfer < 8; transfer += 1) {
        receiver.receive({
          t: 'yjs-chunk',
          room: 'bounded-room',
          transferId: `bounded-transfer-${transfer}`,
          index: 0,
          count,
          totalBytes: MAX_YJS_TRANSFER_BYTES,
          payload,
        })
      }
      await receiver.provider.flush()

      const stats = receiver.provider.getInboundTransferStats()
      expect(stats.transfers).toBeLessThanOrEqual(2)
      expect(stats.reservedBytes).toBeLessThanOrEqual(8 * 1024 * 1024)
      expect(stats.reservedChunks).toBeLessThanOrEqual(64)
      receiver.provider.disconnect()
      expect(receiver.provider.getInboundTransferStats()).toEqual({ transfers: 0, reservedBytes: 0, reservedChunks: 0 })
      receiver.provider.destroy()
    } finally {
      consoleError.mockRestore()
    }
  })

  it('caps shared unresolved crypto work while duplicate chunk churn is queued', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const decryptResolvers: Array<() => void> = []
    const decryptedChunk = new Uint8Array(YJS_CHUNK_PLAINTEXT_BYTES)
    const stalledCipher: RoomCipher = {
      encrypt: async (plaintext) => Buffer.from(plaintext).toString('base64'),
      decrypt: () =>
        new Promise<Uint8Array>((resolve) => {
          decryptResolvers.push(() => resolve(decryptedChunk))
        }),
    }
    let receiver: ManualProviderHarness | undefined
    try {
      receiver = await joinedManualProvider('decrypt-cap-room', stalledCipher)
      const frame = (index: number): Extract<CollabFrame, { t: 'yjs-chunk' }> => ({
        t: 'yjs-chunk',
        room: 'decrypt-cap-room',
        transferId: 'shared-stalled-transfer',
        index,
        count: MAX_YJS_TRANSFER_BYTES / YJS_CHUNK_PLAINTEXT_BYTES,
        totalBytes: MAX_YJS_TRANSFER_BYTES,
        payload: 'opaque-ciphertext',
      })

      for (let index = 0; index < MAX_ACTIVE_INBOUND_CRYPTO; index += 1) {
        receiver.receive(frame(index))
      }
      for (let index = 0; index < MAX_INBOUND_CHUNK_DECRYPTS; index += 1) {
        receiver.receive(frame(index % MAX_ACTIVE_INBOUND_CRYPTO))
      }
      await Promise.resolve()

      expect(decryptResolvers).toHaveLength(MAX_ACTIVE_INBOUND_CRYPTO)
      expect(receiver.provider.getInboundChunkDecryptCount()).toBe(MAX_ACTIVE_INBOUND_CRYPTO)
      expect(receiver.provider.getInboundCryptoStats()).toMatchObject({
        active: MAX_ACTIVE_INBOUND_CRYPTO,
        queued: MAX_INBOUND_CHUNK_DECRYPTS - MAX_ACTIVE_INBOUND_CRYPTO,
      })
      expect(receiver.provider.getInboundTransferStats()).toEqual({
        transfers: 1,
        reservedBytes: MAX_YJS_TRANSFER_BYTES,
        reservedChunks: MAX_YJS_TRANSFER_BYTES / YJS_CHUNK_PLAINTEXT_BYTES,
      })

      receiver.provider.disconnect()
      expect(receiver.provider.getInboundChunkDecryptCount()).toBe(MAX_ACTIVE_INBOUND_CRYPTO)
      expect(receiver.provider.getInboundCryptoStats().queued).toBe(0)
      for (const resolve of decryptResolvers) {
        resolve()
      }
      await receiver.provider.flush()

      expect(receiver.provider.getInboundChunkDecryptCount()).toBe(0)
      expect(receiver.provider.getPendingCount()).toBe(0)
    } finally {
      for (const resolve of decryptResolvers) {
        resolve()
      }
      await receiver?.provider.flush()
      receiver?.provider.destroy()
      consoleError.mockRestore()
    }
  })
})

async function drain(provider: EncryptedYjsProvider): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await provider.flush()
    await new Promise((r) => setTimeout(r, 0)) // let .finally() cleanups run
  }
}

describe('EncryptedYjsProvider — no memory leak', () => {
  it('the in-flight work set is BOUNDED — it does not grow with update volume', async () => {
    const hub = new LoopbackHub()

    const measure = async (updates: number): Promise<number> => {
      const doc = new Y.Doc()
      const provider = new EncryptedYjsProvider(doc, `leak-${updates}`, hub.channel(), createTestTransportCipher())
      provider.connect()
      await drain(provider)
      for (let i = 0; i < updates; i++) {
        doc.getText('content').insert(0, 'x') // awareness/doc churn
      }
      await drain(provider)
      const count = provider.getPendingCount()
      provider.destroy()
      return count
    }

    // The leak (a growing array) would leave ~updates entries retained. The fix
    // (self-cleaning Set) leaves the SAME small residual regardless of volume.
    const small = await measure(50)
    const large = await measure(5000)
    expect(large).toBe(small)
    expect(large).toBeLessThan(5)
  })

  it('every awareness heartbeat interval created is cleared on terminal destroy (no timer leak)', () => {
    const hub = new LoopbackHub()
    const setSpy = jest.spyOn(globalThis, 'setInterval')
    const clearSpy = jest.spyOn(globalThis, 'clearInterval')
    try {
      const setBefore = setSpy.mock.calls.length
      const clearBefore = clearSpy.mock.calls.length

      for (let i = 0; i < 200; i++) {
        const p = new EncryptedYjsProvider(new Y.Doc(), `cycle-${i}`, hub.channel(), createTestTransportCipher())
        p.connect()
        p.destroy()
      }

      const created = setSpy.mock.calls.length - setBefore
      const cleared = clearSpy.mock.calls.length - clearBefore
      expect(created).toBeGreaterThan(0) // the awareness heartbeat
      expect(cleared).toBe(created) // every one torn down — none leaked
    } finally {
      setSpy.mockRestore()
      clearSpy.mockRestore()
    }
  })
})

const hasSubtle = !!(globalThis as { crypto?: Crypto }).crypto?.subtle
const maybe = hasSubtle ? describe : describe.skip

maybe('RoomCrypto (AES-GCM, requires WebCrypto)', () => {
  it('round-trips an encrypted yjs update', async () => {
    const key = await generateTestRoomKey()
    const cipher = createRoomCipher(key)
    const plaintext = Y.encodeStateAsUpdate(
      ((): Y.Doc => {
        const d = new Y.Doc()
        d.getText('content').insert(0, 'secret note body')
        return d
      })(),
    )
    const payload = await cipher.encrypt(plaintext)
    expect(typeof payload).toBe('string')
    const back = await cipher.decrypt(payload)
    expect(Array.from(back)).toEqual(Array.from(plaintext))
  })

  it('two collaborators with the room key can decrypt while an outsider cannot', async () => {
    const sharedKey = await generateTestRoomKey()
    const cipher1 = createRoomCipher(sharedKey)
    const cipher2 = createRoomCipher(sharedKey)
    const outsiderCipher = createRoomCipher(await generateTestRoomKey())

    const msg = new TextEncoder().encode('hello')
    const payload = await cipher1.encrypt(msg)
    expect(Array.from(await cipher2.decrypt(payload))).toEqual(Array.from(msg))
    await expect(outsiderCipher.decrypt(payload)).rejects.toBeDefined()
  })

  it('authenticates optional protocol metadata as AES-GCM additional data', async () => {
    const cipher = createRoomCipher(await generateTestRoomKey())
    const plaintext = new TextEncoder().encode('bound chunk')
    const metadata = new TextEncoder().encode('room|transfer|0|2|131073')
    const payload = await cipher.encrypt(plaintext, metadata)

    await expect(cipher.decrypt(payload, metadata)).resolves.toEqual(plaintext)
    await expect(cipher.decrypt(payload, new TextEncoder().encode('room|transfer|1|2|131073'))).rejects.toBeDefined()
    await expect(cipher.decrypt(payload)).rejects.toBeDefined()
  })
})

/** The Yjs client ids an awareness frame carries, read straight off the (base64) test transport. */
function awarenessClientIds(frame: CollabFrame): number[] {
  if (frame.t !== 'awareness') {
    return []
  }
  const decoder = decoding.createDecoder(new Uint8Array(Buffer.from(frame.payload, 'base64')))
  const ids: number[] = []
  const count = decoding.readVarUint(decoder)
  for (let index = 0; index < count; index += 1) {
    ids.push(decoding.readVarUint(decoder))
    decoding.readVarUint(decoder)
    decoding.readVarString(decoder)
  }
  return ids
}

/** An awareness frame exactly as a real peer's y-protocols Awareness would encode it. */
function awarenessFrameFrom(room: string, clientId: number, state: Record<string, unknown> | null): CollabFrame {
  const peerDocument = new Y.Doc()
  peerDocument.clientID = clientId
  const peer = new Awareness(peerDocument)
  peer.setLocalState(state)
  const payload = Buffer.from(encodeAwarenessUpdate(peer, [clientId])).toString('base64')
  peer.destroy()
  peerDocument.destroy()
  return { t: 'awareness', room, payload }
}

/** A hand-built awareness frame, for entries no honest Awareness instance would produce. */
function rawAwarenessFrame(
  room: string,
  entries: Array<{ clientId: number; clock: number; state: Record<string, unknown> | null }>,
): CollabFrame {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, entries.length)
  for (const entry of entries) {
    encoding.writeVarUint(encoder, entry.clientId)
    encoding.writeVarUint(encoder, entry.clock)
    encoding.writeVarString(encoder, JSON.stringify(entry.state))
  }
  return { t: 'awareness', room, payload: Buffer.from(encoding.toUint8Array(encoder)).toString('base64') }
}

const PEER_STATE = {
  name: 'Bob',
  color: '#2563eb',
  focusing: true,
  anchorPos: null,
  focusPos: null,
  awarenessData: { userUuid: 'remote-user' },
}

describe('EncryptedYjsProvider presence between people who are both here', () => {
  const localAwareness = (provider: EncryptedYjsProvider) =>
    provider.awareness as unknown as {
      getStates(): Map<number, Record<string, unknown>>
      getLocalState(): Record<string, unknown> | null
      setLocalState(state: Record<string, unknown> | null): void
    }

  it('sends AI activity separately from legacy human awareness and ignores broken optional decoration', async () => {
    const room = 'assistant-awareness-room'
    const sender = createPresenceProvider(room)
    const receiver = createPresenceProvider(room)
    const ai = [{ runId: 'run-one', status: 'editing' }]
    try {
      localAwareness(sender.provider).setLocalState({
        ...PEER_STATE,
        awarenessData: { userUuid: 'remote-user', assistantActivity: ai },
      })
      sender.provider.connect()
      receiver.provider.connect()
      await flushMicrotasksUntil(() => sender.provider.isRoomJoined() && receiver.provider.isRoomJoined())
      await sender.provider.flush()
      const frame = sender.sent.find(
        (entry): entry is Extract<CollabFrame, { t: 'awareness' }> =>
          entry.t === 'awareness' && !!entry.assistantPayload,
      )
      expect(frame).toBeDefined()
      const humanBytes = new Uint8Array(Buffer.from(frame!.payload, 'base64'))
      const decoder = decoding.createDecoder(humanBytes)
      decoding.readVarUint(decoder)
      decoding.readVarUint(decoder)
      decoding.readVarUint(decoder)
      const wireMetadata = JSON.parse(decoding.readVarString(decoder)).awarenessData
      expect(wireMetadata).toMatchObject({ userUuid: 'remote-user' })
      expect(wireMetadata).not.toHaveProperty('assistantActivity')
      receiver.inbound.deliver(frame!)
      await receiver.provider.flush()
      expect(
        localAwareness(receiver.provider).getStates().get(sender.provider.doc.clientID)?.awarenessData,
      ).toMatchObject({
        userUuid: 'remote-user',
        assistantActivity: ai,
      })
      receiver.inbound.deliver({
        ...rawAwarenessFrame(room, [{ clientId: sender.provider.doc.clientID, clock: 999, state: PEER_STATE }]),
        assistantPayload: 'broken',
      } as CollabFrame)
      await receiver.provider.flush()
      expect(localAwareness(receiver.provider).getStates().get(sender.provider.doc.clientID)?.name).toBe('Bob')
      expect(receiver.onFatal).not.toHaveBeenCalled()
    } finally {
      sender.provider.destroy()
      receiver.provider.destroy()
    }
  })

  it('accepts bounded device identities without accepting arbitrary awareness metadata', async () => {
    const room = 'device-identity-awareness-room'
    const { provider, inbound, onFatal } = createPresenceProvider(room)
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const remote = provider.doc.clientID === 7111 ? 7112 : 7111
      inbound.deliver(
        awarenessFrameFrom(room, remote, {
          ...PEER_STATE,
          awarenessData: { userUuid: 'remote-user', deviceId: 'profile-1' },
        }),
      )
      await provider.flush()
      expect(localAwareness(provider).getStates().get(remote)?.awarenessData).toEqual({
        userUuid: 'remote-user',
        deviceId: 'profile-1',
      })
      inbound.deliver(
        rawAwarenessFrame(room, [
          {
            clientId: remote,
            clock: 100,
            state: { ...PEER_STATE, awarenessData: { userUuid: 'remote-user', deviceId: 'x'.repeat(129) } },
          },
        ]),
      )
      await provider.flush()
      expect(localAwareness(provider).getStates().has(remote)).toBe(false)
      expect(provider.isRoomJoined()).toBe(true)
      expect(onFatal).not.toHaveBeenCalled()
    } finally {
      provider.destroy()
      errors.mockRestore()
    }
  })

  it('relays bounded saver capabilities and rejects malformed election advertisements', async () => {
    const room = 'saver-capability-awareness-room'
    const { provider, inbound, sent } = createPresenceProvider(room)
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const saver = { userUuid: 'remote-user', leaseId: 'remote-lease', canSaveOverSocket: true, canonicalReady: true }
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const remote = provider.doc.clientID === 7_111 ? 7_112 : 7_111
      inbound.deliver(awarenessFrameFrom(room, remote, { ...PEER_STATE, saver }))
      await provider.flush()
      expect(localAwareness(provider).getStates().get(remote)?.saver).toEqual(saver)
      localAwareness(provider).setLocalState({ ...PEER_STATE, saver })
      await provider.flush()
      expect(
        sent
          .filter((frame) => frame.t === 'awareness')
          .some((frame) =>
            Buffer.from((frame as { payload: string }).payload, 'base64')
              .toString('utf8')
              .includes('"leaseId":"remote-lease"'),
          ),
      ).toBe(true)
      inbound.deliver(
        rawAwarenessFrame(room, [
          { clientId: remote, clock: 10, state: { ...PEER_STATE, saver: { ...saver, canSaveOverSocket: 'yes' } } },
        ]),
      )
      await provider.flush()
      expect(localAwareness(provider).getStates().has(remote)).toBe(false)
      expect(errors.mock.calls.flat().join(' ')).toContain('invalid-remote-awareness')
      localAwareness(provider).setLocalState({ ...PEER_STATE, saver: null })
      await new Promise((resolve) => setTimeout(resolve, LOCAL_AWARENESS_MIN_INTERVAL_MS + 1))
      await provider.flush()
      expect(
        sent
          .filter((frame) => frame.t === 'awareness')
          .some((frame) =>
            Buffer.from((frame as { payload: string }).payload, 'base64')
              .toString('utf8')
              .includes('"saver":null'),
          ),
      ).toBe(true)
    } finally {
      provider.destroy()
      errors.mockRestore()
    }
  })

  it('never announces that a PEER left: dropping a peer locally sends nothing that names it', async () => {
    const room = 'own-awareness-only-room'
    const { provider, sent, inbound } = createPresenceProvider(room)
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const local = provider.doc.clientID
      const remote = local === 7_001 ? 7_002 : 7_001
      localAwareness(provider).setLocalState({ ...PEER_STATE, name: 'Alice', awarenessData: { userUuid: 'me' } })
      await provider.flush()

      inbound.deliver(awarenessFrameFrom(room, remote, PEER_STATE))
      await provider.flush()
      // Precondition: the peer's caret really is held, so its removal below is a real one.
      expect(localAwareness(provider).getStates().has(remote)).toBe(true)

      const joined = { ...remotePresenceJoin(room, local, 30_000), clientId: remote }
      inbound.deliver(joined)
      await provider.flush()
      const before = sent.length
      // The gateway says the peer's presence ended; this client drops that peer's caret.
      inbound.deliver({
        t: 'room-presence',
        room,
        roomEpoch: TEST_ROOM_EPOCH,
        protocolVersion: 3,
        action: 'left',
        presenceId: joined.presenceId,
        userUuid: joined.userUuid,
        clientId: remote,
        reason: 'heartbeat-timeout',
      })
      await provider.flush()

      expect(localAwareness(provider).getStates().has(remote)).toBe(false)
      const announced = sent.slice(before).flatMap(awarenessClientIds)
      // Telling the room "client <remote> is gone" is telling <remote> that it left itself.
      expect(announced).not.toContain(remote)
      expect(sent.flatMap(awarenessClientIds).every((clientId) => clientId === local)).toBe(true)

      // One change set that names BOTH this client and a peer: only this client's half is sent.
      inbound.deliver(awarenessFrameFrom(room, remote, PEER_STATE))
      await provider.flush()
      expect(localAwareness(provider).getStates().has(remote)).toBe(true)
      const beforeMixed = sent.length
      removeAwarenessStates(provider.awareness as unknown as Awareness, [remote, local], 'mixed-change-set')
      await provider.flush()
      const mixed = sent.slice(beforeMixed).flatMap(awarenessClientIds)
      expect(mixed).toEqual([local])
    } finally {
      provider.destroy()
    }
  })

  it('drops only the entry of a frame that names this client, and keeps every caret it holds', async () => {
    const room = 'frame-names-me-room'
    const { provider, inbound, onFatal } = createPresenceProvider(room)
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const local = provider.doc.clientID
      const bob = local === 7_101 ? 7_103 : 7_101
      const carol = local === 7_102 ? 7_104 : 7_102
      localAwareness(provider).setLocalState({ ...PEER_STATE, name: 'Alice', awarenessData: { userUuid: 'me' } })
      inbound.deliver(awarenessFrameFrom(room, bob, PEER_STATE))
      await provider.flush()
      expect(localAwareness(provider).getStates().has(bob)).toBe(true)

      // What a peer running the previous build sends when its own view of this client expires:
      // "client <local> is gone" -- here alongside an honest entry for a third person.
      inbound.deliver(
        rawAwarenessFrame(room, [
          { clientId: local, clock: 99, state: null },
          { clientId: carol, clock: 1, state: { ...PEER_STATE, name: 'Carol' } },
        ]),
      )
      await provider.flush()

      const states = localAwareness(provider).getStates()
      expect(states.has(bob)).toBe(true)
      expect(states.get(carol)).toMatchObject({ name: 'Carol' })
      expect(localAwareness(provider).getLocalState()).toMatchObject({ name: 'Alice' })

      // Nor may a peer REWRITE this client's own state: y-protocols guards a removal of the
      // local state, but would store any other state a frame supplied for the local client id.
      inbound.deliver(
        rawAwarenessFrame(room, [
          { clientId: local, clock: 1_000, state: { ...PEER_STATE, name: 'Mallory' } },
          { clientId: carol, clock: 2, state: { ...PEER_STATE, name: 'Carol again' } },
        ]),
      )
      await provider.flush()
      expect(localAwareness(provider).getLocalState()).toMatchObject({ name: 'Alice' })
      expect(localAwareness(provider).getStates().get(local)).toMatchObject({ name: 'Alice' })
      expect(localAwareness(provider).getStates().get(carol)).toMatchObject({ name: 'Carol again' })

      // A frame that names nobody else changes nothing and is not an error.
      inbound.deliver(rawAwarenessFrame(room, [{ clientId: local, clock: 100, state: null }]))
      await provider.flush()
      expect(localAwareness(provider).getStates().has(bob)).toBe(true)
      expect(localAwareness(provider).getStates().has(carol)).toBe(true)
      expect(localAwareness(provider).getLocalState()).toMatchObject({ name: 'Alice' })
      expect(errors.mock.calls.flat().join(' ')).not.toContain('invalid-remote-awareness')
      expect(onFatal).not.toHaveBeenCalled()
    } finally {
      errors.mockRestore()
      provider.destroy()
    }
  })

  it('still rejects a frame that is malformed in any other way', async () => {
    const room = 'still-invalid-room'
    const { provider, inbound } = createPresenceProvider(room)
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const local = provider.doc.clientID
      const bob = local === 7_201 ? 7_202 : 7_201
      inbound.deliver(awarenessFrameFrom(room, bob, PEER_STATE))
      await provider.flush()

      // The same client twice in one frame is not something to repair.
      inbound.deliver(
        rawAwarenessFrame(room, [
          { clientId: bob, clock: 5, state: PEER_STATE },
          { clientId: bob, clock: 6, state: PEER_STATE },
        ]),
      )
      await provider.flush()

      expect(localAwareness(provider).getStates().has(bob)).toBe(false)
      expect(errors.mock.calls.flat().join(' ')).toContain('invalid-remote-awareness')
    } finally {
      errors.mockRestore()
      provider.destroy()
    }
  })

  it('tells someone who has just arrived that it is here, once, and not on every renewal', async () => {
    const room = 'greet-newcomer-room'
    const { provider, sent, inbound } = createPresenceProvider(room)
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const local = provider.doc.clientID
      localAwareness(provider).setLocalState({ ...PEER_STATE, name: 'Alice', awarenessData: { userUuid: 'me' } })
      await provider.flush()
      const countAwareness = () => sent.filter((frame) => frame.t === 'awareness').length
      const before = countAwareness()

      const joined = remotePresenceJoin(room, local, 30_000)
      inbound.deliver(joined)
      await provider.flush()
      // Awareness is otherwise sent on change and renewed every 15 s; without this the
      // newcomer reads "no one else is editing" although this client is in the note.
      expect(countAwareness()).toBe(before + 1)
      expect(awarenessClientIds(sent.filter((frame) => frame.t === 'awareness').at(-1)!)).toEqual([local])

      // The gateway re-announces a live presence on every heartbeat; that is a renewal.
      inbound.deliver(joined)
      inbound.deliver(joined)
      await provider.flush()
      expect(countAwareness()).toBe(before + 1)

      // The gateway also echoes this client's own join; that is nobody arriving.
      inbound.deliver({ ...joined, presenceId: 'replacement-lease-presence' })
      inbound.deliver({
        t: 'room-presence',
        room,
        roomEpoch: joined.roomEpoch,
        protocolVersion: 3,
        action: 'left',
        presenceId: joined.presenceId,
        clientId: joined.clientId,
        userUuid: joined.userUuid,
        reason: 'clean-leave',
      })
      await provider.flush()
      expect(countAwareness()).toBe(before + 1)
      inbound.deliver({ ...joined, presenceId: 'own-presence', clientId: local })
      await provider.flush()
      expect(countAwareness()).toBe(before + 1)
    } finally {
      provider.destroy()
    }
  })

  it('reports who authored an edit that has just been applied, and nothing for a state transfer', async () => {
    const room = 'peer-edit-room'
    const { provider, inbound } = createPresenceProvider(room)
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const local = provider.doc.clientID
      const author = local === 7_301 ? 7_302 : 7_301
      const edits: number[] = []
      const stop = provider.onPeerEdit((clientId) => edits.push(clientId))
      const editBy = (clientId: number, text: string): string => {
        const peerDocument = new Y.Doc()
        peerDocument.clientID = clientId
        peerDocument.getText('typing-probe').insert(0, text)
        return Buffer.from(Y.encodeStateAsUpdate(peerDocument)).toString('base64')
      }

      // Each step waits for the update to be APPLIED (the text holds it), so "no report" below
      // is about an update that arrived, not one that was never processed.
      const applied = () => provider.doc.getText('typing-probe').toString()

      inbound.deliver({ t: 'yjs', room, payload: editBy(author, 'h') })
      await flushMicrotasksUntil(() => applied().includes('h'))
      expect(applied()).toBe('h')
      expect(edits).toEqual([author])

      // A whole-document transfer is history arriving, not somebody typing.
      inbound.deliver({ t: 'yjs', room, payload: editBy(author + 10, 'S'), stateRequestId: 'state-request-1' })
      inbound.deliver({ t: 'yjs', room, payload: editBy(author + 20, 'T'), transferId: 'transfer-1' })
      await flushMicrotasksUntil(() => applied().includes('S') && applied().includes('T'))
      expect(applied()).toHaveLength(3)
      expect(edits).toEqual([author])

      stop()
      inbound.deliver({ t: 'yjs', room, payload: editBy(author + 30, 'L') })
      await flushMicrotasksUntil(() => applied().includes('L'))
      expect(applied()).toHaveLength(4)
      expect(edits).toEqual([author])
    } finally {
      provider.destroy()
    }
  })
})

describe('Encrypted selection region metadata', () => {
  const frame = { client: 0, clock: 0, kind: 'chart', x: 0, y: 10000, part: 'frame', width: 0, height: 0, anchor: 0 }
  const resize = { ...frame, part: 'resize', width: 1, height: 32768, anchor: 2 }

  it('accepts chart and Mermaid pointers and clears the remote pointer when omitted', async () => {
    const room = 'chart-awareness'
    const { provider, inbound } = createPresenceProvider(room)
    const awareness = provider.awareness as unknown as Awareness
    const remote = provider.doc.clientID === 9988 ? 9989 : 9988
    const svg = {
      ...frame,
      client: Number.MAX_SAFE_INTEGER,
      clock: Number.MAX_SAFE_INTEGER,
      kind: 'mermaid',
      part: 'svg',
      x: 10000,
      y: 0,
      anchor: 1,
    }
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      let clock = 0
      for (const chartPointer of [
        frame,
        svg,
        resize,
        { kind: 'mermaid', part: 'source', client: 1, clock: 0, anchor: 30000, focus: 1, length: 32000 },
        undefined,
      ]) {
        const state = chartPointer ? { ...PEER_STATE, chartPointer } : PEER_STATE
        inbound.deliver(rawAwarenessFrame(room, [{ clientId: remote, clock: ++clock, state }]))
        await provider.flush()
        expect(awareness.getStates().get(remote)).toMatchObject(state)
        if (!chartPointer) {
          expect(awareness.getStates().get(remote)).not.toHaveProperty('chartPointer')
        }
      }
    } finally {
      provider.destroy()
    }
  })

  it('requires an exact data-only chart pointer with bounded integers and resize-only dimensions', () => {
    const { provider } = createPresenceProvider('invalid-chart-awareness')
    const getter = jest.fn(() => 0)
    const reject = (chartPointer: unknown) =>
      expect(() => normalize(provider, { ...PEER_STATE, chartPointer })).toThrow('invalid-awareness-chart-pointer')
    try {
      for (const invalid of [
        null,
        undefined,
        { ...frame, kind: 'svg' },
        { ...frame, part: 'chart' },
        { kind: 'mermaid', part: 'source', client: 1, clock: 0, anchor: 3, focus: 1, length: 2 },
        { kind: 'mermaid', part: 'source', client: 1, clock: 0, anchor: 0, focus: 1, length: 2, text: 'secret' },
        { ...frame, width: 1 },
        { ...frame, part: 'svg', height: 1 },
        { ...frame, data: 'private' },
        { ...frame, [Symbol('extra')]: true },
        Object.defineProperty({ ...frame }, 'extra', { value: true }),
        Object.defineProperty({ ...frame }, 'x', { get: getter }),
        Object.assign(Object.create({ extra: true }), frame),
      ]) {
        reject(invalid)
      }
      for (const key of Object.keys(frame)) {
        const missing: Record<string, unknown> = { ...frame }
        delete missing[key]
        reject(missing)
      }
      for (const [key, max] of Object.entries({
        client: Number.MAX_SAFE_INTEGER,
        clock: Number.MAX_SAFE_INTEGER,
        x: 10000,
        y: 10000,
        width: 32768,
        height: 32768,
        anchor: 2,
      })) {
        for (const value of [-1, 1.5, max + 1, NaN, Infinity, '1', null]) {
          reject({ ...resize, [key]: value })
        }
      }
      reject({ ...resize, width: 0 })
      reject({ ...resize, height: 0 })
      const state = Object.defineProperty({ ...PEER_STATE }, 'chartPointer', { enumerable: true, get: getter })
      expect(() => normalize(provider, state)).toThrow('invalid-awareness-chart-pointer')
      expect(getter).not.toHaveBeenCalled()
    } finally {
      provider.destroy()
    }
  })

  it('accepts a bounded sheet cursor, rejects embedded cell data and clears on departure', async () => {
    const room = 'sheet-awareness'
    const { provider, inbound } = createPresenceProvider(room)
    const cursor = { id: 'dt-3', first: { row: 0, col: 0 }, last: { row: 2, col: 3 }, editing: true }
    const awareness = provider.awareness as unknown as Awareness
    try {
      for (const invalid of [
        null,
        { ...cursor, id: 'x'.repeat(129) },
        { ...cursor, editing: 'yes' },
        { ...cursor, formula: '=PRIVATE()' },
        { ...cursor, first: { row: 0, col: 0, value: 'private' } },
        { ...cursor, last: { row: 1048576, col: 1 } },
        { ...cursor, last: { row: 1, col: 16384 } },
        { ...cursor, first: { row: 3, col: 0 } },
        { ...cursor, first: { row: 0.1, col: 0 } },
      ]) {
        expect(() => normalize(provider, { ...PEER_STATE, sheetSelection: invalid })).toThrow('invalid-awareness-sheet')
      }
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const remote = provider.doc.clientID === 9988 ? 9989 : 9988
      inbound.deliver(awarenessFrameFrom(room, remote, { ...PEER_STATE, sheetSelection: cursor }))
      await provider.flush()
      expect(awareness.getStates().get(remote)?.sheetSelection).toEqual(cursor)
      inbound.deliver(rawAwarenessFrame(room, [{ clientId: remote, clock: 100, state: PEER_STATE }]))
      await provider.flush()
      expect(awareness.getStates().get(remote)?.sheetSelection).toBeUndefined()
    } finally {
      provider.destroy()
    }
  })
  const normalize = (provider: EncryptedYjsProvider, value: unknown) =>
    (
      provider as unknown as { normalizeAwarenessState(state: unknown): Record<string, unknown> }
    ).normalizeAwarenessState(value)
  const valid = { kind: 'nodes', positions: [{ type: { client: 1, clock: 0 }, assoc: 0 }] }

  it.each(['nodes', 'table'])(
    'round-trips real Yjs identities for %s without transmitting document content',
    async (kind) => {
      const room = 'selection-regions-' + kind
      const { provider, inbound, sent } = createPresenceProvider(room)
      const remoteDoc = new Y.Doc()
      try {
        const root = remoteDoc.getXmlFragment('root')
        const node = new Y.XmlElement('check-item')
        node.insert(0, [new Y.XmlText('private task text must not enter awareness')])
        root.insert(0, [node])
        const regions = {
          kind,
          positions: [
            Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(node, 0)),
            Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(root, 1, -1)),
          ],
        }
        provider.connect()
        await flushMicrotasksUntil(() => provider.isRoomJoined())
        const remote = provider.doc.clientID === 9988 ? 9989 : 9988
        inbound.deliver(awarenessFrameFrom(room, remote, { ...PEER_STATE, selectionRegions: regions }))
        await provider.flush()
        const state = (provider.awareness as unknown as Awareness).getStates().get(remote)!
        expect(state.selectionRegions).toEqual(JSON.parse(JSON.stringify(regions)))
        const positions = state.selectionRegions.positions
        expect(
          Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(positions[0]), remoteDoc)?.type,
        ).toBe(node)
        expect(
          Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(positions[1]), remoteDoc)?.type,
        ).toBe(root)
        expect(JSON.stringify(state)).not.toContain('private task text')
        ;(provider.awareness as unknown as Awareness).setLocalState({ ...PEER_STATE, selectionRegions: regions })
        await provider.flush()
        expect(
          sent.some(
            (frame) =>
              frame.t === 'awareness' && Buffer.from(frame.payload, 'base64').includes(Buffer.from('selectionRegions')),
          ),
        ).toBe(true)
        inbound.deliver(rawAwarenessFrame(room, [{ clientId: remote, clock: 100, state: PEER_STATE }]))
        await provider.flush()
        expect((provider.awareness as unknown as Awareness).getStates().get(remote)?.selectionRegions).toBeUndefined()
        expect((provider.awareness as unknown as Awareness).getStates().get(remote)?.name).toBe('Bob')
      } finally {
        provider.destroy()
        remoteDoc.destroy()
      }
    },
  )

  it('accepts the bounded maximum and rejects empty, oversized, malformed, or content-bearing regions', () => {
    const { provider } = createPresenceProvider('selection-schema')
    try {
      expect(
        normalize(provider, {
          ...PEER_STATE,
          selectionRegions: { ...valid, positions: Array.from({ length: 128 }, () => valid.positions[0]) },
        }).selectionRegions,
      ).toBeDefined()
      const invalid = [
        null,
        undefined,
        {},
        { ...valid, kind: 'range' },
        { ...valid, positions: [] },
        { ...valid, positions: Array(129).fill(valid.positions[0]) },
        { ...valid, text: 'private' },
        { ...valid, positions: [{ type: { client: 1, clock: 0 }, assoc: 0, html: '<b>private</b>' }] },
        { ...valid, positions: [{ type: { client: 1, clock: 0 }, assoc: 0, key: 'local-lexical-key' }] },
        { ...valid, positions: [{ type: { client: 1, clock: 0 }, assoc: 0, x: 10, y: 20 }] },
        { ...valid, positions: [{}] },
        { ...valid, positions: [{ assoc: 0 }] },
        { ...valid, positions: [{ type: null, assoc: 0 }] },
        { ...valid, positions: [{ tname: '', assoc: 0 }] },
        { ...valid, positions: [{ tname: 'x'.repeat(129), assoc: 0 }] },
        { ...valid, positions: [{ tname: 'root', type: { client: 1, clock: 0 }, assoc: 0 }] },
        { ...valid, positions: [{ type: { client: 1, clock: 0 }, item: null, assoc: 0 }] },
        { ...valid, positions: [{ type: { client: 1, clock: 0, extra: 'secret' }, assoc: 0 }] },
        { ...valid, positions: [{ type: { client: -1, clock: 0 }, assoc: 0 }] },
        { ...valid, positions: [{ type: { client: 1, clock: Number.MAX_SAFE_INTEGER + 1 }, assoc: 0 }] },
        { ...valid, positions: [{ type: { client: 1, clock: 0.5 }, assoc: 0 }] },
        { ...valid, positions: [{ type: { client: 1, clock: 0 }, assoc: NaN }] },
        { ...valid, positions: [{ type: { client: 1, clock: 0 }, assoc: Infinity }] },
        { ...valid, positions: [{ type: { client: 1, clock: 0 }, assoc: 0.5 }] },
        { ...valid, positions: [null] },
        { ...valid, positions: new Array(1) },
        Object.create({ kind: 'nodes', positions: valid.positions }),
      ]
      for (const regions of invalid) {
        expect(() => normalize(provider, { ...PEER_STATE, selectionRegions: regions })).toThrow(
          'invalid-awareness-selection-regions',
        )
      }
      const accessor = Object.defineProperty({}, 'assoc', {
        get() {
          throw new Error('must not read accessor')
        },
        enumerable: true,
      })
      expect(() =>
        normalize(provider, { ...PEER_STATE, selectionRegions: { ...valid, positions: [accessor] } }),
      ).toThrow('invalid-awareness-selection-regions')
      const unsafeID = JSON.parse('{"client":1,"clock":0,"__proto__":{}}')
      expect(() =>
        normalize(provider, {
          ...PEER_STATE,
          selectionRegions: { ...valid, positions: [{ type: unsafeID, assoc: 0 }] },
        }),
      ).toThrow('invalid-awareness-selection-regions')
    } finally {
      provider.destroy()
    }
  })

  it('rejects invalid encrypted metadata without ending the editor lease or retaining a misleading remote region', async () => {
    const room = 'invalid-selection-regions'
    const { provider, inbound, onFatal } = createPresenceProvider(room)
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      provider.connect()
      await flushMicrotasksUntil(() => provider.isRoomJoined())
      const remote = provider.doc.clientID === 9090 ? 9091 : 9090
      inbound.deliver(awarenessFrameFrom(room, remote, { ...PEER_STATE, selectionRegions: valid }))
      await provider.flush()
      expect((provider.awareness as unknown as Awareness).getStates().has(remote)).toBe(true)
      inbound.deliver(
        rawAwarenessFrame(room, [
          { clientId: remote, clock: 100, state: { ...PEER_STATE, selectionRegions: { ...valid, text: 'private' } } },
        ]),
      )
      await provider.flush()
      expect((provider.awareness as unknown as Awareness).getStates().has(remote)).toBe(false)
      expect(provider.isRoomJoined()).toBe(true)
      expect(onFatal).not.toHaveBeenCalled()
    } finally {
      provider.destroy()
      errors.mockRestore()
    }
  })
})
