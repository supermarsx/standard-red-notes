/**
 * @jest-environment jsdom
 */
import { webcrypto } from 'node:crypto'
import { act, createElement, startTransition, StrictMode, Suspense } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { ApplicationEvent, ContentType, WebSocketsServiceEvent, VaultUserServiceEvent } from '@standardrednotes/snjs'
import { CollaborativeDocumentRegistry } from './CollaborativeDocumentRegistry'
import { createCollaborationRevisionStamp } from './CollaborationRevisionStamp'
import { prepareCollaborationAccess, resolveCollaborationKeySource } from './CollaborationKeyDerivation'
import { createGatewayCollabChannel } from './GatewayCollabChannel'
import type { CollabFrame } from './CollabChannel'
import {
  ACTIVITY_RETRY_THROTTLE_MS,
  beginEditorLeaseReservation,
  EDITOR_ACTIVATION_SAFETY_MARGIN_MS,
  prepareSynchronizedEditorAccess,
  RATE_LIMITED_RETRY_DELAY_MS,
  ROOM_RECOVERY_INITIAL_DELAY_MS,
  useCollaborationRoomAccess,
} from './useCollaborationRoomAccess'

jest.mock('./CollaborationKeyDerivation', () => ({
  prepareCollaborationAccess: jest.fn(),
  resolveCollaborationKeySource: jest.fn(),
}))

jest.mock('./GatewayCollabChannel', () => ({
  createGatewayCollabChannel: jest.fn(),
}))

const mockedResolve = jest.mocked(resolveCollaborationKeySource)
const mockedPrepare = jest.mocked(prepareCollaborationAccess)
const mockedCreateChannel = jest.mocked(createGatewayCollabChannel)
const protocolVersion = 3 as const
const maxTransferBytes = 4 * 1024 * 1024
const roomEpoch = 'room_epoch_0000000000000001'
const sessionUser = { uuid: 'user-1', email: 'alice@example.test' }

it('waits for a vault move acknowledgement before requesting a capability for its new encryption scope', async () => {
  const dirty = {
    uuid: 'moved-note',
    text: 'Body',
    dirty: true,
    key_system_identifier: 'new-vault-key',
    shared_vault_uuid: 'new-vault',
    serverUpdatedAtTimestamp: 100,
  }
  let current = dirty
  let acknowledge!: () => void
  const pending = new Promise<void>((resolve) => {
    acknowledge = resolve
  })
  mockedResolve.mockReturnValue({
    available: true,
    noteUuid: dirty.uuid,
    sourceId: 'new-vault-source',
    userUuid: sessionUser.uuid,
    sessionUser,
  } as never)
  mockedPrepare.mockResolvedValue({
    available: true,
    noteUuid: dirty.uuid,
    sourceId: 'new-vault-source',
    userUuid: sessionUser.uuid,
    sessionUser,
    serverUpdatedAtTimestamp: 101,
  } as never)
  const application = { sync: { sync: jest.fn(() => pending) }, items: { findItem: () => current } } as never
  const access = prepareSynchronizedEditorAccess(application, dirty as never, { leaseRequestId: 'move-request' })
  expect(mockedPrepare).not.toHaveBeenCalled()
  current = { ...dirty, dirty: false, serverUpdatedAtTimestamp: 101 }
  acknowledge()
  await expect(access).resolves.toMatchObject({ available: true, initialEditorState: 'Body' })
  expect(mockedPrepare).toHaveBeenCalledTimes(1)
})

const createAutoLeaseChannel = (sent: CollabFrame[], bootstrap = true, activationTtlMs?: number) => {
  let inbound: ((frame: CollabFrame) => void) | undefined
  return {
    channel: {
      isConnected: () => true,
      authorize: jest.fn(),
      send: (frame: CollabFrame) => {
        sent.push(frame)
        if (frame.t === 'room-reserve') {
          inbound?.({
            t: 'room-reserved',
            room: frame.room,
            requestId: frame.requestId,
            bootstrap,
            ...(bootstrap ? { bootstrapChallenge: `challenge:${frame.requestId}` } : {}),
            protocolVersion,
            maxTransferBytes,
            roomEpoch: frame.expectedRoomEpoch,
            ...(activationTtlMs === undefined ? {} : { activationTtlMs }),
          })
        } else if (frame.t === 'room-join') {
          inbound?.({
            t: 'room-joined',
            room: frame.room,
            requestId: frame.requestId,
            bootstrap,
            protocolVersion,
            maxTransferBytes,
            roomEpoch: frame.expectedRoomEpoch,
          })
        }
      },
      subscribe: (handler: (frame: CollabFrame) => void) => {
        inbound = handler
        return () => {
          inbound = undefined
        }
      },
    },
    receive: (frame: CollabFrame) => inbound?.(frame),
  }
}

const flushMicrotasks = async (count = 12): Promise<void> => {
  for (let index = 0; index < count; index += 1) {
    await Promise.resolve()
  }
}

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'crypto', {
  configurable: true,
  value: webcrypto,
})

describe('useCollaborationRoomAccess security transitions', () => {
  let container: HTMLElement
  let root: Root
  let socketObserver: ((event: WebSocketsServiceEvent) => Promise<void>) | undefined
  let itemObserver: (() => void) | undefined
  let latestAccess: ReturnType<typeof useCollaborationRoomAccess> | undefined

  beforeEach(() => {
    socketObserver = undefined
    itemObserver = undefined
    latestAccess = undefined
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    mockedResolve.mockImplementation(
      (_application, note) =>
        ({
          available: true,
          noteUuid: note.uuid,
          sourceId: 'root-same-uuid:version-1',
          userUuid: 'user-1',
          sessionUser,
        }) as never,
    )
    mockedPrepare.mockImplementation(async (_application, note) => ({
      available: true,
      noteUuid: note.uuid,
      sourceId: 'root-same-uuid:version-1',
      roomKey: {} as CryptoKey,
      capability: 'capability-1',
      roomEpoch,
      serverUpdatedAtTimestamp: 100,
      userUuid: 'user-1',
      sessionUser,
      username: 'Alice',
    }))
  })

  it.each([false, true])(
    'automatically recovers a transient preparation failure without reopening the socket, hidden=%s',
    async (hidden) => {
      jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] })
      const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue(hidden ? 'hidden' : 'visible')
      try {
        const sent: CollabFrame[] = []
        mockedCreateChannel.mockReturnValue(createAutoLeaseChannel(sent).channel)
        const note = { uuid: 'timer-note', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 } as never
        const application = {
          items: { streamItems: () => jest.fn(), findItem: () => note },
          sync: { sync: jest.fn().mockResolvedValue(undefined) },
          vaultLocks: { addEventObserver: () => jest.fn() },
          sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
          addEventObserver: () => jest.fn(),
        } as never
        mockedPrepare.mockResolvedValueOnce({
          available: false,
          reason: 'Temporarily unavailable',
          recovery: 'transient',
        })
        const View = () => {
          latestAccess = useCollaborationRoomAccess(application, note, true)
          return null
        }
        await act(async () => {
          root.render(createElement(View))
          await flushMicrotasks(30)
        })
        expect(latestAccess).toMatchObject({ status: 'disabled' })
        expect(latestAccess).not.toHaveProperty('retriesExhausted')
        await act(async () => {
          jest.advanceTimersByTime(ROOM_RECOVERY_INITIAL_DELAY_MS)
          await flushMicrotasks(30)
        })
        if (hidden) {
          expect(mockedPrepare).toHaveBeenCalledTimes(1)
          visibility.mockReturnValue('visible')
          await act(async () => {
            jest.advanceTimersByTime(ROOM_RECOVERY_INITIAL_DELAY_MS)
            await flushMicrotasks(30)
          })
        }
        expect(latestAccess).toMatchObject({ status: 'ready' })
        const prepared = mockedPrepare.mock.calls.length
        await act(async () => {
          jest.advanceTimersByTime(120_000)
          await flushMicrotasks(30)
        })
        expect(mockedPrepare).toHaveBeenCalledTimes(prepared)
      } finally {
        visibility.mockRestore()
        jest.useRealTimers()
      }
    },
  )

  it.each([
    'stream',
    'completed sync',
    'rotated',
    'same epoch',
    'replayed capability',
    'replayed activation',
    'retained document',
    'changed revision',
    'denied',
    'existing',
    'twice',
    'activation',
  ])(
    'waits for the first vault receipt and requires a fresh grant after a security-revoked reservation (%s)',
    async (scenario) => {
      const template = {
        uuid: 'created-in-vault',
        key_system_identifier: 'vault-key',
        shared_vault_uuid: scenario === 'completed sync' ? 'shared' : undefined,
        text: '',
        dirty: false,
        neverSynced: true,
        serverUpdatedAtTimestamp: 0,
      }
      const saved = { ...template, text: 'confirmed', neverSynced: false, serverUpdatedAtTimestamp: 100 }
      let live: typeof template | undefined = scenario === 'existing' ? saved : undefined
      let notifyNote!: () => void
      let notifyApp!: (event: ApplicationEvent) => Promise<void>
      const sync = jest.fn()
      const application = {
        items: {
          findItem: () => live,
          streamItems: (types: string[], callback: () => void) => {
            if (types.includes(ContentType.TYPES.Note)) {
              notifyNote = callback
            }
            return jest.fn()
          },
        },
        sync: { sync },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
        addEventObserver: (callback: typeof notifyApp) => {
          notifyApp = callback
          return jest.fn()
        },
      } as never
      const sent: CollabFrame[] = []
      const { channel, receive } = createAutoLeaseChannel(sent)
      const send = channel.send
      let revoked = false
      channel.send = (frame) => {
        if (
          (scenario === 'activation' && frame.t === 'room-join') ||
          (frame.t === 'room-reserve' &&
            !['stream', 'completed sync', 'activation'].includes(scenario) &&
            (!revoked || scenario === 'twice'))
        ) {
          sent.push(frame)
          revoked = true
          receive({ t: 'room-denied', room: frame.room, requestId: frame.requestId, reason: 'security-revoked' })
          return
        }
        send(frame)
      }
      mockedCreateChannel.mockReturnValue(channel)
      const grant = mockedPrepare.getMockImplementation()!
      const newEpoch = 'room_epoch_0000000000000002'
      mockedPrepare.mockImplementation(async (...args) => {
        if (revoked && scenario === 'denied') {
          return { available: false, reason: 'Revoked', recovery: 'terminal' }
        }
        const result = await grant(...args)
        if (!revoked || !result.available) {
          return result
        }
        if (scenario === 'changed revision') {
          live = { ...saved, serverUpdatedAtTimestamp: 101 }
        }
        const replay =
          scenario === 'replayed capability' || (scenario === 'replayed activation' && args[2]?.bootstrapChallenge)
        return {
          ...result,
          capability: replay ? result.capability : 'fresh',
          roomEpoch: scenario === 'same epoch' ? roomEpoch : newEpoch,
        }
      })
      const View = () => {
        // The lifetime prop can stay a template while the item store advances.
        latestAccess = useCollaborationRoomAccess(
          application,
          (scenario === 'existing' ? saved : template) as never,
          true,
        )
        return null
      }
      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(40)
      })
      if (scenario !== 'existing') {
        expect(latestAccess).toMatchObject({ status: 'disabled', recovery: 'transient' })
        live = { ...template, dirty: true }
        await act(async () => {
          notifyNote()
          await notifyApp(ApplicationEvent.CompletedFullSync)
          await flushMicrotasks()
        })
        expect(mockedPrepare).not.toHaveBeenCalled()
        expect(sent).toEqual([])
        live = saved
        const retainedState = jest.fn()
        const unregister =
          scenario === 'retained document'
            ? CollaborativeDocumentRegistry.set(saved.uuid, {
                epoch: roomEpoch,
                retainedState,
                state: jest.fn(),
                subscribe: jest.fn(),
              })
            : undefined
        try {
          await act(async () => {
            if (scenario === 'completed sync') {
              await notifyApp(ApplicationEvent.CompletedFullSync)
            } else {
              notifyNote()
            }
            await flushMicrotasks(60)
          })
          expect(retainedState).not.toHaveBeenCalled()
        } finally {
          unregister?.()
        }
      }
      expect(mockedPrepare.mock.calls[0][1]).toBe(saved)
      expect(sync).not.toHaveBeenCalled()
      const reserves = sent.filter((frame) => frame.t === 'room-reserve')
      expect(reserves).toHaveLength(['rotated', 'twice', 'replayed activation'].includes(scenario) ? 2 : 1)
      if (scenario === 'rotated') {
        expect(reserves[1].requestId).not.toBe(reserves[0].requestId)
        expect(reserves[1]).toMatchObject({ expectedRoomEpoch: newEpoch, cap: 'fresh' })
      }
      if (['stream', 'completed sync', 'rotated'].includes(scenario)) {
        expect(latestAccess).toMatchObject({ status: 'ready', initialEditorState: 'confirmed' })
        expect(sent.filter((frame) => frame.t === 'room-join')).toHaveLength(1)
      } else {
        expect(latestAccess).toMatchObject({ status: 'disabled', recovery: 'terminal', retriesExhausted: true })
        const count = mockedPrepare.mock.calls.length
        await act(async () => {
          notifyNote()
          await notifyApp(ApplicationEvent.CompletedFullSync)
          window.dispatchEvent(new Event('focus'))
          await flushMicrotasks()
        })
        expect(mockedPrepare).toHaveBeenCalledTimes(count)
        const singleAttempt = scenario === 'existing' || scenario === 'retained document'
        expect(count).toBe(singleAttempt ? 1 : scenario === 'replayed activation' ? 3 : 2)
        expect(sent.filter((frame) => frame.t === 'room-join')).toHaveLength(scenario === 'activation' ? 1 : 0)
      }
    },
  )

  it('keeps a typed permission denial stopped across timers and completed syncs', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] })
    try {
      let applicationObserver: ((event: ApplicationEvent) => Promise<void>) | undefined
      const note = { uuid: 'denied-note', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 } as never
      const application = {
        items: { streamItems: () => jest.fn(), findItem: () => note },
        sync: { sync: jest.fn().mockResolvedValue(undefined) },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
        addEventObserver: (observer: (event: ApplicationEvent) => Promise<void>) => {
          applicationObserver = observer
          return jest.fn()
        },
      } as never
      const success = mockedPrepare.getMockImplementation()!
      mockedPrepare.mockResolvedValue({ available: false, reason: 'Permission denied', recovery: 'terminal' })
      const View = () => {
        latestAccess = useCollaborationRoomAccess(application, note, true)
        return null
      }
      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(30)
      })
      expect(latestAccess).toMatchObject({ status: 'disabled', retriesExhausted: true })
      await act(async () => {
        jest.advanceTimersByTime(120_000)
        await applicationObserver?.(ApplicationEvent.CompletedFullSync)
        window.dispatchEvent(new Event('focus'))
        await flushMicrotasks(30)
      })
      expect(mockedPrepare).toHaveBeenCalledTimes(1)
      mockedPrepare.mockImplementation(success)
      mockedCreateChannel.mockReturnValue(createAutoLeaseChannel([]).channel)
      await act(async () => {
        await applicationObserver?.(ApplicationEvent.UserRolesChanged)
        await flushMicrotasks(30)
      })
      expect(latestAccess).toMatchObject({ status: 'ready' })
    } finally {
      jest.useRealTimers()
    }
  })

  it('keeps a mounted provider fatal failure terminal without automatically reserving or remounting another room', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] })
    try {
      const sent: CollabFrame[] = []
      let applicationObserver: ((event: ApplicationEvent) => Promise<void>) | undefined
      mockedCreateChannel.mockReturnValue(createAutoLeaseChannel(sent).channel)
      const note = { uuid: 'fatal-note', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 } as never
      const application = {
        items: { streamItems: () => jest.fn(), findItem: () => note },
        sync: { sync: jest.fn().mockResolvedValue(undefined) },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
        addEventObserver: (observer: (event: ApplicationEvent) => Promise<void>) => {
          applicationObserver = observer
          return jest.fn()
        },
      } as never
      const View = () => {
        latestAccess = useCollaborationRoomAccess(application, note, true)
        return null
      }
      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(30)
      })
      if (latestAccess?.status !== 'ready' || !latestAccess.editorLease) {
        throw new Error('ready fixture missing')
      }
      const lease = latestAccess.editorLease
      expect(lease.validateAttachment()).toBe(true)
      const reserves = sent.filter((frame) => frame.t === 'room-reserve').length
      await act(async () => {
        lease.setProviderCanonicalOwnership?.(true)
        lease.fail('The document exceeded the supported collaboration size.')
        await flushMicrotasks(30)
      })
      expect(latestAccess).toMatchObject({ status: 'disabled', recovery: 'terminal', retriesExhausted: true })
      await act(async () => {
        jest.advanceTimersByTime(120_000)
        await applicationObserver?.(ApplicationEvent.CompletedFullSync)
        await flushMicrotasks(30)
      })
      expect(sent.filter((frame) => frame.t === 'room-reserve')).toHaveLength(reserves)
      expect(sent.filter((frame) => frame.t === 'room-leave')).toHaveLength(1)
    } finally {
      jest.useRealTimers()
    }
  })

  it('backs persistent transient failures off to one bounded retry per thirty seconds', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] })
    const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    try {
      const note = { uuid: 'backoff-note', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 } as never
      const application = {
        items: { streamItems: () => jest.fn(), findItem: () => note },
        sync: { sync: jest.fn().mockResolvedValue(undefined) },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
        addEventObserver: () => jest.fn(),
      } as never
      mockedPrepare.mockResolvedValue({ available: false, reason: 'Temporary relay failure', recovery: 'transient' })
      const View = () => {
        latestAccess = useCollaborationRoomAccess(application, note, true)
        return null
      }
      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(30)
      })
      let expected = 1
      for (const delay of [2_000, 4_000, 8_000, 16_000, 30_000, 30_000]) {
        await act(async () => {
          jest.advanceTimersByTime(delay - 1)
          await flushMicrotasks(30)
        })
        expect(mockedPrepare).toHaveBeenCalledTimes(expected)
        await act(async () => {
          jest.advanceTimersByTime(1)
          await flushMicrotasks(30)
        })
        expect(mockedPrepare).toHaveBeenCalledTimes(++expected)
      }
      expect(latestAccess).not.toHaveProperty('retriesExhausted')
    } finally {
      visibility.mockRestore()
      jest.useRealTimers()
    }
  })

  it('cancels the old note retry when switching identity or unmounting', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] })
    const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    try {
      let note = { uuid: 'old-note', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 }
      mockedCreateChannel.mockReturnValue(createAutoLeaseChannel([]).channel)
      const application = {
        items: { streamItems: () => jest.fn(), findItem: () => note },
        sync: { sync: jest.fn().mockResolvedValue(undefined) },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
        addEventObserver: () => jest.fn(),
      } as never
      mockedPrepare.mockResolvedValueOnce({
        available: false,
        reason: 'Temporary relay failure',
        recovery: 'transient',
      })
      const View = () => {
        latestAccess = useCollaborationRoomAccess(application, note as never, true)
        return null
      }
      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(30)
      })
      note = { ...note, uuid: 'new-note' }
      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(30)
      })
      expect(latestAccess).toMatchObject({ status: 'ready', noteUuid: 'new-note' })
      const prepared = mockedPrepare.mock.calls.length
      await act(async () => {
        root.render(null)
        jest.advanceTimersByTime(120_000)
        await flushMicrotasks(30)
      })
      expect(mockedPrepare).toHaveBeenCalledTimes(prepared)
    } finally {
      visibility.mockRestore()
      jest.useRealTimers()
    }
  })

  it('defers distributed reservation so StrictMode abandons its first setup before bootstrap election', async () => {
    const sent: CollabFrame[] = []
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    const note = { uuid: 'note-1', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 } as never
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => note },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(StrictMode, null, createElement(View)))
      await flushMicrotasks(40)
    })

    expect(latestAccess?.status).toBe('ready')
    expect(sent.filter((frame) => frame.t === 'room-reserve')).toHaveLength(1)
    expect(sent.filter((frame) => frame.t === 'room-join')).toHaveLength(1)
    expect(sent.filter((frame) => frame.t === 'room-leave')).toHaveLength(0)
  })

  it.each([
    'account',
    'vault',
    'advanced clean base',
    'acknowledged base',
    'foreign acknowledged body',
    'stale grant',
    'foreign body',
    'unobserved base',
    'different document',
    'changed scope',
    'lost coverage during activation',
  ])(
    'renews a retained provider only for its covered pending edit on the authenticated durable revision: %s',
    async (scenario) => {
      const sent: CollabFrame[] = []
      let beforeJoinAck: (() => void) | undefined
      mockedCreateChannel.mockImplementation(() => {
        const { channel } = createAutoLeaseChannel(sent)
        return {
          ...channel,
          send: (frame) => {
            if (frame.t === 'room-join') {
              beforeJoinAck?.()
            }
            channel.send(frame)
          },
        }
      })
      const state = { stateVector: new Map([[11, 2]]), deleted: new Map() }
      const document = {
        epoch: roomEpoch,
        state: () => undefined,
        retainedState: () => state,
        subscribe: () => () => undefined,
      }
      const uuid = 'retained-dirty-room'
      const unregister = CollaborativeDocumentRegistry.set(uuid, document)
      const stamped = (text: string, client = 11) => {
        const stamp = createCollaborationRevisionStamp(
          roomEpoch,
          { ...state, stateVector: new Map([[client, 2]]) },
          text,
          1000,
        )!
        return {
          text,
          appData: {
            'org.standardnotes.sn': { collaborationRevision: stamp, client_updated_at: new Date(1000).toISOString() },
          },
        }
      }
      let note = {
        uuid,
        text: 'Canonical',
        dirty: false,
        serverUpdatedAtTimestamp: 100,
        content: stamped('Canonical'),
        shared_vault_uuid: scenario === 'vault' ? 'vault' : undefined,
        key_system_identifier: scenario === 'vault' ? 'scope' : undefined,
      }
      let grantedRevision = 100
      let currentScope = 'root-same-uuid:version-1'
      const resolve = mockedResolve.getMockImplementation()!
      mockedResolve.mockImplementation((...args) => ({ ...resolve(...args), sourceId: currentScope }))
      const prepare = mockedPrepare.getMockImplementation()!
      mockedPrepare.mockImplementation(async (...args) => ({
        ...(await prepare(...args)),
        serverUpdatedAtTimestamp: grantedRevision,
        sourceId: currentScope,
      }))
      let onNoteChanged = () => undefined as void
      let acknowledgeSave: ((payload: unknown, revision: number) => void) | undefined
      const sync = jest.fn().mockResolvedValue(undefined)
      const application = {
        items: {
          findItem: () => note,
          streamItems: (types: string[], observe: () => void) => {
            if (types.includes(ContentType.TYPES.Note)) {
              onNoteChanged = observe
            }
            return () => undefined
          },
        },
        sync: {
          sync,
          subscribeSavedPayloads: (_uuid: string, listener: typeof acknowledgeSave) => {
            acknowledgeSave = listener
            return () => {
              acknowledgeSave = undefined
            }
          },
        },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
        addEventObserver: () => jest.fn(),
      } as never
      const View = () => {
        latestAccess = useCollaborationRoomAccess(application, note as never, true)
        return null
      }
      let unregisterReplacement: (() => void) | undefined
      try {
        await act(async () => {
          root.render(createElement(View))
          await flushMicrotasks(30)
        })
        const lease = latestAccess?.status === 'ready' ? latestAccess.editorLease : undefined
        expect(lease?.validateAttachment()).toBe(true)
        await act(async () => lease!.setProviderCanonicalOwnership?.(true, document))
        if (scenario === 'advanced clean base') {
          grantedRevision = 101
          note = {
            ...note,
            text: 'New durable body',
            content: stamped('New durable body'),
            serverUpdatedAtTimestamp: grantedRevision,
          }
          await act(async () => onNoteChanged())
        }
        await act(async () => lease!.setProviderCanonicalOwnership?.(false))
        note = {
          ...note,
          dirty: true,
          text: 'Pending edit',
          content: stamped('Pending edit', scenario === 'foreign body' ? 55 : 11),
        }
        if (scenario === 'acknowledged base' || scenario === 'foreign acknowledged body') {
          grantedRevision = 103
          note = { ...note, serverUpdatedAtTimestamp: grantedRevision }
          const submitted = {
            uuid,
            content_type: ContentType.TYPES.Note,
            content: stamped('Earlier submitted edit', scenario === 'acknowledged base' ? 11 : 55),
          }
          acknowledgeSave!(submitted, grantedRevision)
        }
        if (scenario === 'stale grant' || scenario === 'unobserved base') {
          grantedRevision = 102
        }
        if (scenario === 'unobserved base') {
          note = { ...note, serverUpdatedAtTimestamp: grantedRevision }
        }
        if (scenario === 'different document') {
          unregisterReplacement = CollaborativeDocumentRegistry.set(uuid, { ...document })
        }
        if (scenario === 'changed scope') {
          currentScope = 'changed-scope'
        }
        if (scenario === 'lost coverage during activation') {
          beforeJoinAck = () => {
            note = { ...note, content: stamped('Pending edit', 55) }
          }
        }
        const result = await lease!.reactivate()
        const accepted = ['account', 'vault', 'advanced clean base', 'acknowledged base'].includes(scenario)
        if (accepted) {
          expect(result).toMatchObject({ roomEpoch, shouldBootstrap: true })
          expect(sync).not.toHaveBeenCalled()
          expect(mockedPrepare.mock.calls.at(-1)?.[2]).toMatchObject({
            bootstrapChallenge: expect.any(String),
            expectedRoomEpoch: roomEpoch,
          })
        } else {
          expect(result).toHaveProperty('reason')
        }
        expect(sent.filter((frame) => frame.t === 'room-join')).toHaveLength(accepted || beforeJoinAck ? 2 : 1)
        if (beforeJoinAck) {
          const requestId = sent.filter((frame) => frame.t === 'room-join').at(-1)?.requestId
          expect(sent).toContainEqual(expect.objectContaining({ t: 'room-leave', requestId }))
        }
        expect(note).toMatchObject({ dirty: true, text: 'Pending edit' })
      } finally {
        unregisterReplacement?.()
        unregister()
      }
    },
  )

  it('remounts before reserving or joining when reconnect authorization rotates the room epoch', async () => {
    const sent: CollabFrame[] = []
    let authorizedEpoch = roomEpoch
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    mockedPrepare.mockImplementation(async (_application, note) => ({
      available: true,
      noteUuid: note.uuid,
      sourceId: 'root-same-uuid:version-1',
      roomKey: {} as CryptoKey,
      capability: `capability:${authorizedEpoch}`,
      roomEpoch: authorizedEpoch,
      serverUpdatedAtTimestamp: 100,
      userUuid: 'user-1',
      sessionUser,
      username: 'Alice',
    }))
    const note = { uuid: 'note-1', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 } as never
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => note },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks(30)
    })
    const lease = latestAccess?.status === 'ready' ? latestAccess.editorLease : undefined
    expect(lease).toBeDefined()
    expect(sent.filter((frame) => frame.t === 'room-reserve')).toHaveLength(1)
    expect(sent.filter((frame) => frame.t === 'room-join')).toHaveLength(1)

    authorizedEpoch = 'room_epoch_0000000000000002'
    let result: unknown
    let reservesAtOldLeaseReturn = 0
    let joinsAtOldLeaseReturn = 0
    await act(async () => {
      result = await lease!.reactivate()
      reservesAtOldLeaseReturn = sent.filter((frame) => frame.t === 'room-reserve').length
      joinsAtOldLeaseReturn = sent.filter((frame) => frame.t === 'room-join').length
      await flushMicrotasks()
    })

    expect(result).toEqual({
      reason: 'The collaboration room epoch changed while collaboration was reconnecting.',
      requiresRemount: true,
    })
    expect(reservesAtOldLeaseReturn).toBe(1)
    expect(joinsAtOldLeaseReturn).toBe(1)
    expect(latestAccess).toMatchObject({ status: 'ready', roomEpoch })
    expect(latestAccess?.status === 'ready' && latestAccess.editorLease).toBe(lease)
    await act(async () => {
      lease!.retryBootstrap()
      await flushMicrotasks(30)
    })
    const remountedReserves = sent.filter(
      (frame): frame is Extract<CollabFrame, { t: 'room-reserve' }> => frame.t === 'room-reserve',
    )
    const remountedJoins = sent.filter(
      (frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join',
    )
    expect(remountedReserves.at(-1)).toMatchObject({
      expectedRoomEpoch: authorizedEpoch,
      cap: `capability:${authorizedEpoch}`,
    })
    expect(remountedJoins.at(-1)).toMatchObject({ expectedRoomEpoch: authorizedEpoch })
    expect(latestAccess).toMatchObject({ status: 'ready', roomEpoch: authorizedEpoch })
  })

  it('retains the mounted snapshot when an older reconnect reports an epoch mismatch after a newer lease activates', async () => {
    const sent: CollabFrame[] = []
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    const note = { uuid: 'late-reconnect', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 } as never
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => note },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      return createElement('div', null, latestAccess.status)
    }
    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks(30)
    })
    const lease = latestAccess?.status === 'ready' ? latestAccess.editorLease : undefined
    expect(lease).toBeDefined()
    expect(lease!.validateAttachment()).toBe(true)
    let finishOld!: (result: Awaited<ReturnType<typeof prepareCollaborationAccess>>) => void
    mockedPrepare.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve
        }),
    )
    const oldReconnect = lease!.reactivate()
    await act(async () => {
      const fresh = await lease!.reactivate()
      expect(fresh).not.toHaveProperty('reason')
      lease!.setProviderCanonicalOwnership?.(true)
      await flushMicrotasks()
    })
    expect(lease!.isAttached()).toBe(true)
    const leavesBefore = sent.filter((frame) => frame.t === 'room-leave').length
    await act(async () => {
      finishOld({ available: false, reason: 'Retired room epoch', authorizationFailure: 'epoch-mismatch' })
      expect(await oldReconnect).toMatchObject({ reason: 'Retired room epoch', requiresRemount: true })
      await flushMicrotasks(30)
    })
    expect(latestAccess?.status === 'ready' && latestAccess.editorLease).toBe(lease)
    expect(lease!.isAttached()).toBe(true)
    expect(lease!.validateAttachment()).toBe(true)
    expect(sent.filter((frame) => frame.t === 'room-leave')).toHaveLength(leavesBefore)
    expect(sent.filter((frame) => frame.t === 'room-reserve')).toHaveLength(2)
  })

  it('keeps committed preparation and observer readiness isolated from an abandoned note render', async () => {
    const committed = {
      uuid: 'committed-note',
      text: 'committed body',
      dirty: false,
      serverUpdatedAtTimestamp: 100,
    }
    const abandoned = {
      uuid: 'abandoned-note',
      text: 'uncommitted body',
      dirty: false,
      serverUpdatedAtTimestamp: 100,
    }
    mockedResolve.mockImplementation(
      (_application, candidate) =>
        ({
          available: true,
          noteUuid: candidate.uuid,
          sourceId: `source:${candidate.uuid}`,
          userUuid: 'user-1',
          sessionUser,
        }) as never,
    )
    let finishPreparation!: () => void
    mockedPrepare.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishPreparation = () =>
            resolve({
              available: true,
              noteUuid: committed.uuid,
              sourceId: `source:${committed.uuid}`,
              roomKey: {} as CryptoKey,
              capability: 'committed-capability',
              roomEpoch,
              serverUpdatedAtTimestamp: 100,
              userUuid: 'user-1',
              sessionUser,
              username: 'Alice',
            })
        }),
    )
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => committed },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: {
        addEventObserver: (observer: (event: WebSocketsServiceEvent) => Promise<void>) => {
          socketObserver = observer
          return jest.fn()
        },
        isWebSocketConnectionOpen: () => true,
      },
      addEventObserver: () => jest.fn(),
    } as never
    const never = new Promise<void>(() => undefined)
    let abandonedRenderCount = 0
    const View = ({ activeNote, suspend }: { activeNote: typeof committed; suspend: boolean }) => {
      const access = useCollaborationRoomAccess(application, activeNote as never)
      if (suspend) {
        abandonedRenderCount += 1
        throw never
      }
      latestAccess = access
      return createElement('div', null, `${activeNote.uuid}:${access.status}`)
    }
    const tree = (activeNote: typeof committed, suspend = false) =>
      createElement(
        Suspense,
        { fallback: createElement('div', null, 'fallback') },
        createElement(View, { activeNote, suspend }),
      )

    await act(async () => {
      root.render(tree(committed))
      await flushMicrotasks()
    })
    expect(mockedPrepare).toHaveBeenCalledTimes(1)
    expect(mockedPrepare.mock.calls[0][1]).toBe(committed)

    await act(async () => {
      startTransition(() => root.render(tree(abandoned, true)))
      await flushMicrotasks()
    })
    expect(abandonedRenderCount).toBeGreaterThan(0)
    expect(container.textContent).toBe('committed-note:preparing')

    await act(async () => {
      finishPreparation()
      await flushMicrotasks()
    })
    expect(latestAccess?.status).toBe('ready')
    expect(mockedPrepare).toHaveBeenCalledTimes(1)

    await act(async () => {
      root.render(tree(committed))
      await flushMicrotasks()
      startTransition(() => root.render(tree(abandoned, true)))
      await flushMicrotasks()
    })
    expect(abandonedRenderCount).toBeGreaterThan(1)
    await act(async () => {
      await socketObserver?.(WebSocketsServiceEvent.WebSocketDidOpen)
      await flushMicrotasks()
    })
    expect(container.textContent).toBe('committed-note:ready')
    expect(mockedPrepare).toHaveBeenCalledTimes(1)
  })

  it('releases the live lease and disables collaboration when protected access expires', async () => {
    const sent: CollabFrame[] = []
    let applicationObserver: ((event: ApplicationEvent) => Promise<void>) | undefined
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    const note = {
      uuid: 'protected-note',
      text: 'canonical',
      dirty: false,
      protected: true,
      serverUpdatedAtTimestamp: 100,
    } as never
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => note },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
      addEventObserver: (observer: (event: ApplicationEvent) => Promise<void>) => {
        applicationObserver = observer
        return jest.fn()
      },
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks(30)
    })
    expect(latestAccess?.status).toBe('ready')

    mockedResolve.mockReturnValue({
      available: false,
      reason: 'Unlock protected note access to use live collaboration.',
    })
    await act(async () => {
      const expiration = applicationObserver?.(ApplicationEvent.UnprotectedSessionExpired)
      expect(sent.filter((frame) => frame.t === 'room-leave')).toHaveLength(1)
      await expiration
      await flushMicrotasks(10)
    })

    expect(latestAccess).toEqual({
      status: 'disabled',
      reason: 'Unlock protected note access to use live collaboration.',
    })
    expect(sent.filter((frame) => frame.t === 'room-leave')).toHaveLength(1)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    jest.clearAllMocks()
  })

  it('re-prepares on key rotation but preserves a ready Y.Doc across socket loss', async () => {
    const application = {
      items: {
        findItem: () => undefined,
        streamItems: (_types: unknown, observer: () => void) => {
          itemObserver = observer
          return jest.fn()
        },
      },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: {
        addEventObserver: (observer: (event: WebSocketsServiceEvent) => Promise<void>) => {
          socketObserver = observer
          return jest.fn()
        },
      },
      addEventObserver: () => jest.fn(),
    } as never
    const note = { uuid: 'note-1' } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await Promise.resolve()
    })
    expect(container.textContent).toBe('ready')

    mockedResolve.mockReturnValue({
      available: true,
      noteUuid: 'note-1',
      sourceId: 'root-same-uuid:version-2',
      userUuid: 'user-1',
      sessionUser,
    } as never)
    mockedPrepare.mockResolvedValue({
      available: true,
      noteUuid: 'note-1',
      sourceId: 'root-same-uuid:version-2',
      roomKey: {} as CryptoKey,
      capability: 'capability-2',
      roomEpoch,
      serverUpdatedAtTimestamp: 100,
      userUuid: 'user-1',
      sessionUser,
      username: 'Alice',
    })
    await act(async () => {
      itemObserver?.()
      await Promise.resolve()
    })
    expect(container.textContent).toBe('ready')
    expect(mockedPrepare).toHaveBeenCalledTimes(2)

    mockedResolve.mockReturnValue({
      available: false,
      reason: 'Live collaboration is unavailable while the gateway is offline.',
    })
    await act(async () => {
      await socketObserver?.(WebSocketsServiceEvent.WebSocketDidClose)
    })
    expect(container.textContent).toBe('ready')
    expect(latestAccess).toMatchObject({ status: 'ready', capability: 'capability-2' })
    expect(mockedPrepare).toHaveBeenCalledTimes(2)
  })

  it('opens in an offline-safe state and prepares automatically when the socket connects', async () => {
    let connected = false
    const application = {
      items: {
        findItem: () => undefined,
        streamItems: () => jest.fn(),
      },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: {
        isWebSocketConnectionOpen: () => connected,
        addEventObserver: (observer: (event: WebSocketsServiceEvent) => Promise<void>) => {
          socketObserver = observer
          return jest.fn()
        },
      },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, { uuid: 'note-1' } as never)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await Promise.resolve()
    })
    expect(latestAccess).toEqual({
      status: 'disabled',
      reason: 'Live collaboration is offline and will retry when the encrypted gateway reconnects.',
    })
    expect(mockedPrepare).not.toHaveBeenCalled()

    connected = true
    await act(async () => {
      await socketObserver?.(WebSocketsServiceEvent.WebSocketDidOpen)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(latestAccess).toMatchObject({ status: 'ready', capability: 'capability-1' })
    expect(mockedPrepare).toHaveBeenCalledTimes(1)
  })

  it('reserves an explicit editor lease and trusts only its request-bound bootstrap election', async () => {
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    mockedCreateChannel.mockReturnValue({
      isConnected: () => true,
      authorize: jest.fn(),
      send: (frame) => sent.push(frame),
      subscribe: (handler) => {
        inbound = handler
        return () => {
          inbound = undefined
        }
      },
    })
    const note = { uuid: 'note-1', dirty: false, serverUpdatedAtTimestamp: 100, text: 'persisted' } as never
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => note },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await Promise.resolve()
      await Promise.resolve()
    })
    const reserve = sent.find(
      (frame): frame is Extract<CollabFrame, { t: 'room-reserve' }> => frame.t === 'room-reserve',
    )
    expect(reserve).toMatchObject({
      room: 'note-1',
      cap: 'capability-1',
      role: 'editor',
      requestId: expect.any(String),
      protocolVersion,
    })

    await act(async () => {
      inbound?.({
        t: 'room-reserved',
        room: 'note-1',
        requestId: 'spoofed',
        bootstrap: true,
        bootstrapChallenge: 'spoofed-challenge',
        protocolVersion,
        maxTransferBytes,
        roomEpoch,
      })
      await Promise.resolve()
    })
    expect(container.textContent).toBe('preparing')

    await act(async () => {
      inbound?.({
        t: 'room-reserved',
        room: 'note-1',
        requestId: reserve!.requestId,
        bootstrap: true,
        bootstrapChallenge: 'bootstrap-challenge',
        protocolVersion,
        maxTransferBytes,
        roomEpoch,
      })
      await flushMicrotasks()
    })
    const join = sent.find((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')
    expect(join).toMatchObject({ requestId: reserve!.requestId, protocolVersion })
    await act(async () => {
      inbound?.({
        t: 'room-joined',
        room: 'note-1',
        requestId: join!.requestId,
        bootstrap: true,
        protocolVersion,
        maxTransferBytes,
        roomEpoch,
      })
      await flushMicrotasks()
    })
    expect(container.textContent).toBe('ready')
    expect(latestAccess).toMatchObject({
      status: 'ready',
      editorLease: {
        requestId: reserve!.requestId,
        shouldBootstrap: true,
      },
    })
    const editorLease = latestAccess?.status === 'ready' ? latestAccess.editorLease : undefined
    expect(editorLease?.validateAttachment()).toBe(true)
    expect(editorLease?.isAttached()).toBe(false)
    expect(latestAccess).toMatchObject({ status: 'ready', providerOwnsCanonicalState: false })
    act(() => {
      editorLease?.setProviderCanonicalOwnership?.(true)
    })
    expect(editorLease?.isAttached()).toBe(true)
    // The React mirror the status chip reads (D11): live only while the provider owns canonical state.
    expect(latestAccess).toMatchObject({ status: 'ready', providerOwnsCanonicalState: true })
    act(() => {
      editorLease?.setProviderCanonicalOwnership?.(false)
    })
    expect(editorLease?.isAttached()).toBe(false)
    expect(latestAccess).toMatchObject({ status: 'ready', providerOwnsCanonicalState: false })
  })

  it('rejects activation when the gateway changes the negotiated room epoch', async () => {
    const sent: CollabFrame[] = []
    let inbound: ((frame: CollabFrame) => void) | undefined
    mockedCreateChannel.mockReturnValue({
      isConnected: () => true,
      authorize: jest.fn(),
      send: (frame) => sent.push(frame),
      subscribe: (handler) => {
        inbound = handler
        return jest.fn()
      },
    })
    const transaction = beginEditorLeaseReservation(
      {} as never,
      'epoch-note',
      'reservation-capability',
      roomEpoch,
      10_000,
      'epoch-request',
    )
    inbound?.({
      t: 'room-reserved',
      room: 'epoch-note',
      requestId: 'epoch-request',
      bootstrap: false,
      protocolVersion,
      maxTransferBytes,
      roomEpoch,
    })
    await expect(transaction.promise).resolves.toMatchObject({ roomEpoch })

    const activation = transaction.activate('activation-capability')
    inbound?.({
      t: 'room-joined',
      room: 'epoch-note',
      requestId: 'epoch-request',
      bootstrap: false,
      protocolVersion,
      maxTransferBytes,
      roomEpoch: 'room_epoch_0000000000000002',
    })

    await expect(activation).resolves.toEqual({
      reason: 'The collaboration gateway activation did not match its reservation.',
    })
    expect(sent).toContainEqual({ t: 'room-leave', room: 'epoch-note', requestId: 'epoch-request' })
  })

  it('opens a server-confirmed current note without waiting for an unrelated account sync', async () => {
    const sent: CollabFrame[] = []
    const expiresAt = Date.now() + 299_000
    const prepare = mockedPrepare.getMockImplementation()!
    mockedPrepare.mockImplementation(async (...args) => ({
      ...(await prepare(...args)),
      capabilityExpiresAt: expiresAt,
    }))
    mockedCreateChannel.mockReturnValue(createAutoLeaseChannel(sent).channel)
    const note = { uuid: 'current-note', text: 'canonical body', dirty: false, serverUpdatedAtTimestamp: 100 }
    const sync = jest.fn(() => new Promise<void>(() => undefined))
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => note },
      sync: { sync },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note as never, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks(30)
    })

    expect(latestAccess).toMatchObject({ status: 'ready', initialEditorState: 'canonical body' })
    expect(latestAccess).toMatchObject({ editorLease: { expiresAt } })
    expect(sync).not.toHaveBeenCalled()
    // Both the fresh request-bound grant and the elected bootstrap challenge remain required.
    expect(mockedPrepare).toHaveBeenCalledTimes(2)
    expect(mockedPrepare.mock.calls[0][2]).toMatchObject({ leaseRequestId: expect.any(String) })
    expect(mockedPrepare.mock.calls[1][2]).toMatchObject({ bootstrapChallenge: expect.any(String) })
    expect(sent.filter((frame) => frame.t === 'room-join')).toHaveLength(1)
  })

  it('still syncs a dirty note whose server revision matches a fresh grant', async () => {
    const dirty = { uuid: 'dirty-note', text: 'unsaved local edit', dirty: true, serverUpdatedAtTimestamp: 100 }
    let live = dirty
    let finishSync!: () => void
    const sync = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finishSync = () => {
            live = { ...dirty, dirty: false, text: 'durable body' }
            resolve()
          }
        }),
    )
    const preparation = prepareSynchronizedEditorAccess(
      { sync: { sync }, items: { findItem: () => live } } as never,
      dirty as never,
      { leaseRequestId: 'dirty-request' },
    )
    await flushMicrotasks()
    expect(sync).toHaveBeenCalledTimes(1)
    finishSync()
    await expect(preparation).resolves.toMatchObject({ available: true, initialEditorState: 'durable body' })
  })

  it('does not treat a potentially cached unbound grant as a fresh revision check', async () => {
    const note = { uuid: 'cached-grant-note', text: 'current locally', dirty: false, serverUpdatedAtTimestamp: 100 }
    const sync = jest.fn().mockResolvedValue(undefined)
    await expect(
      prepareSynchronizedEditorAccess({ sync: { sync }, items: { findItem: () => note } } as never, note as never),
    ).resolves.toMatchObject({ available: true })
    expect(sync).toHaveBeenCalledTimes(1)
  })

  it.each(['revision', 'dirty', 'lite', 'removed', 'session', 'key'])(
    'rechecks live %s state after fresh authorization instead of trusting the opening snapshot',
    async (change) => {
      const note = {
        uuid: 'changed-during-authorization',
        text: 'opening body',
        dirty: false,
        serverUpdatedAtTimestamp: 100,
        payload: { content: {} },
      }
      const live = {
        ...note,
        text: 'changed body',
        dirty: change === 'dirty',
        serverUpdatedAtTimestamp: change === 'revision' ? 101 : 100,
        payload: { content: change === 'lite' ? { __lazyLite: true } : {} },
      }
      const replacementSession = { ...sessionUser }
      mockedResolve.mockImplementation(
        () =>
          ({
            available: true,
            noteUuid: note.uuid,
            sourceId: change === 'key' ? 'rotated-key' : 'root-same-uuid:version-1',
            userUuid: 'user-1',
            sessionUser: change === 'session' ? replacementSession : sessionUser,
          }) as never,
      )
      const sync = jest.fn().mockResolvedValue(undefined)

      await expect(
        prepareSynchronizedEditorAccess(
          { sync: { sync }, items: { findItem: () => (change === 'removed' ? undefined : live) } } as never,
          note as never,
          { leaseRequestId: 'changed-request' },
        ),
      ).resolves.toMatchObject({ available: false })
      expect(sync).toHaveBeenCalled()
      expect(mockedCreateChannel).not.toHaveBeenCalled()
    },
  )

  it('syncs a stale first device before bootstrap so newer persisted text is the only seed', async () => {
    const stale = {
      uuid: 'note-stale',
      text: 'older local text',
      dirty: false,
      serverUpdatedAtTimestamp: 100,
    }
    let live = stale
    const newer = {
      ...stale,
      text: 'newer text already persisted by device B',
      serverUpdatedAtTimestamp: 200,
    }
    mockedResolve.mockReturnValue({
      available: true,
      noteUuid: 'note-stale',
      sourceId: 'stable-key-source',
      userUuid: 'user-1',
      sessionUser,
    } as never)
    mockedPrepare.mockResolvedValue({
      available: true,
      noteUuid: 'note-stale',
      sourceId: 'stable-key-source',
      roomKey: {} as CryptoKey,
      capability: 'canonical-capability',
      roomEpoch,
      serverUpdatedAtTimestamp: 200,
      userUuid: 'user-1',
      sessionUser,
      username: 'Alice',
    })
    const sync = jest.fn().mockImplementation(async () => {
      // No room/bootstrap operation has happened; ordinary encrypted sync wins.
      live = newer
    })
    const application = {
      sync: { sync },
      items: { findItem: () => live },
    } as never

    const result = await prepareSynchronizedEditorAccess(application, stale as never, {
      leaseRequestId: 'stale-request',
    })

    expect(sync).toHaveBeenCalledWith(
      expect.objectContaining({
        awaitAll: true,
        sourceDescription: expect.stringContaining('canonical encrypted note revision'),
      }),
    )
    expect(result).toMatchObject({
      available: true,
      serverUpdatedAtTimestamp: 200,
      initialEditorState: 'newer text already persisted by device B',
    })
    expect(live.text).toBe('newer text already persisted by device B')
  })

  it('fails closed before authorization or sync when the elected note body is still lite', async () => {
    const sync = jest.fn()
    const lite = {
      uuid: 'lite-bootstrap-note',
      text: '',
      dirty: false,
      serverUpdatedAtTimestamp: 100,
      payload: { content: { __lazyLite: true } },
    }

    await expect(
      prepareSynchronizedEditorAccess(
        {
          sync: { sync },
          items: { findItem: jest.fn(() => lite) },
        } as never,
        lite as never,
      ),
    ).resolves.toEqual({
      available: false,
      reason: 'Live collaboration is waiting for the full encrypted note body to load.',
    })
    expect(mockedPrepare).not.toHaveBeenCalled()
    expect(sync).not.toHaveBeenCalled()
    expect(mockedCreateChannel).not.toHaveBeenCalled()
  })

  it('rejects a synchronized access result after a same-UUID session swaps during full sync', async () => {
    const firstSession = sessionUser
    const secondSession = { uuid: sessionUser.uuid, email: sessionUser.email }
    let activeSession = firstSession
    const note = { uuid: 'session-race-note', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 99 }
    mockedResolve.mockImplementation(
      () =>
        ({
          available: true,
          noteUuid: 'session-race-note',
          sourceId: 'same-root-and-note',
          userUuid: 'user-1',
          sessionUser: activeSession,
        }) as never,
    )
    mockedPrepare.mockResolvedValue({
      available: true,
      noteUuid: 'session-race-note',
      sourceId: 'same-root-and-note',
      roomKey: {} as CryptoKey,
      capability: 'first-session-capability',
      roomEpoch,
      serverUpdatedAtTimestamp: 100,
      userUuid: 'user-1',
      sessionUser: firstSession,
      username: 'Alice',
    })
    let finishSync!: () => void
    const sync = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finishSync = resolve
        }),
    )

    const preparation = prepareSynchronizedEditorAccess(
      { sync: { sync }, items: { findItem: () => note } } as never,
      note as never,
      { leaseRequestId: 'session-race-request' },
    )
    await flushMicrotasks(2)
    expect(sync).toHaveBeenCalledTimes(1)
    activeSession = secondSession
    finishSync()

    await expect(preparation).resolves.toMatchObject({
      available: false,
      reason: 'The note encryption key changed while collaboration was synchronizing.',
    })
  })

  it('releases and re-elects when the durable revision advances after activation acknowledgement', async () => {
    const sent: CollabFrame[] = []
    const initial = { uuid: 'post-ack-race', text: 'revision 100', dirty: false, serverUpdatedAtTimestamp: 100 }
    let live = initial
    // The advance lands while the gateway is acknowledging the join, which is the only
    // window the post-activation check still covers now that it is synchronous (R30).
    let joinsSent = 0
    mockedCreateChannel.mockImplementation(() => {
      const base = createAutoLeaseChannel(sent).channel
      return {
        ...base,
        send: (frame: CollabFrame) => {
          joinsSent += frame.t === 'room-join' ? 1 : 0
          if (frame.t === 'room-join' && joinsSent === 1) {
            live = { ...initial, text: 'revision 200 from another device', serverUpdatedAtTimestamp: 200 }
          }
          base.send(frame)
        },
      }
    })
    mockedResolve.mockReturnValue({
      available: true,
      noteUuid: 'post-ack-race',
      sourceId: 'stable-post-ack-source',
      userUuid: 'user-1',
      sessionUser,
    } as never)
    mockedPrepare.mockImplementation(async () => {
      const call = mockedPrepare.mock.calls.length
      const revision = call >= 3 ? 200 : 100
      return {
        available: true,
        noteUuid: 'post-ack-race',
        sourceId: 'stable-post-ack-source',
        roomKey: {} as CryptoKey,
        capability: `capability-${call}`,
        roomEpoch,
        serverUpdatedAtTimestamp: revision,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      }
    })
    const sync = jest.fn().mockResolvedValue(undefined)
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => live },
      sync: { sync },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, initial as never, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks(30)
    })

    const reserves = sent.filter(
      (frame): frame is Extract<CollabFrame, { t: 'room-reserve' }> => frame.t === 'room-reserve',
    )
    expect(reserves).toHaveLength(2)
    expect(sent).toContainEqual({ t: 'room-leave', room: initial.uuid, requestId: reserves[0].requestId })
    expect(latestAccess).toMatchObject({
      status: 'ready',
      initialEditorState: 'revision 200 from another device',
      editorLease: { requestId: reserves[1].requestId },
    })
    expect(mockedPrepare.mock.calls[1][2]).toMatchObject({
      leaseRequestId: reserves[0].requestId,
      bootstrapChallenge: `challenge:${reserves[0].requestId}`,
    })
    // R30: the abandoned reservation authorizes exactly twice — the barrier and the
    // challenge-bound activation. The next call already belongs to the re-election.
    expect(mockedPrepare).toHaveBeenCalledTimes(4)
    expect(mockedPrepare.mock.calls[2][2]).toMatchObject({ leaseRequestId: reserves[1].requestId })
    expect(mockedPrepare.mock.calls[3][2]).toMatchObject({
      leaseRequestId: reserves[1].requestId,
      bootstrapChallenge: `challenge:${reserves[1].requestId}`,
    })
  })

  it('activates inside the advertised window when the freshness barrier needed three slow syncs', async () => {
    // Contract C3 + R30. The gateway holds a reservation for activationTtlMs; a device whose
    // encrypted sync is slower than that window must still activate, which is only true while
    // the awaited multi-sync barrier runs BEFORE the reservation exists.
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] })
    try {
      const activationTtlMs = 15_000
      const syncDurationMs = 20_000
      const sent: CollabFrame[] = []
      let reserveSentAt: number | undefined
      let joinSentAt: number | undefined
      mockedCreateChannel.mockImplementation(() => {
        const base = createAutoLeaseChannel(sent, true, activationTtlMs).channel
        return {
          ...base,
          send: (frame: CollabFrame) => {
            if (frame.t === 'room-reserve') {
              reserveSentAt = Date.now()
            }
            if (frame.t === 'room-join') {
              joinSentAt = Date.now()
            }
            base.send(frame)
          },
        }
      })
      const settled = {
        uuid: 'note-slow-sync',
        text: 'canonical revision 100',
        dirty: false,
        serverUpdatedAtTimestamp: 100,
      }
      let live = { ...settled, text: 'revision 97', serverUpdatedAtTimestamp: 97 }
      mockedPrepare.mockImplementation(async (_application, note) => ({
        available: true,
        noteUuid: note.uuid,
        sourceId: 'root-same-uuid:version-1',
        roomKey: {} as CryptoKey,
        capability: `capability-${mockedPrepare.mock.calls.length}`,
        roomEpoch,
        serverUpdatedAtTimestamp: 100,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      }))
      const sync = jest.fn(
        () =>
          new Promise<void>((resolve) => {
            setTimeout(() => {
              // Only the third awaited sync brings the item up to the authorized revision.
              live =
                sync.mock.calls.length >= 3
                  ? settled
                  : { ...live, serverUpdatedAtTimestamp: live.serverUpdatedAtTimestamp + 1 }
              resolve()
            }, syncDurationMs)
          }),
      )
      const application = {
        items: { streamItems: () => jest.fn(), findItem: () => live },
        sync: { sync },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
        addEventObserver: () => jest.fn(),
      } as never
      const View = () => {
        latestAccess = useCollaborationRoomAccess(application, settled as never, true)
        return createElement('div', null, latestAccess.status)
      }

      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(30)
      })
      // Each awaited sync is a separate act scope: React only drains its act queue when the
      // callback settles, so advancing fake time inside one scope would outrun the barrier.
      for (let step = 0; step < 5; step += 1) {
        await act(async () => {
          jest.advanceTimersByTime(syncDurationMs)
          await flushMicrotasks(30)
        })
      }

      expect(sync).toHaveBeenCalledTimes(3)
      expect(reservesOf(sent)).toHaveLength(1)
      expect(sent.filter((frame) => frame.t === 'room-join')).toHaveLength(1)
      expect(joinSentAt! - reserveSentAt!).toBeLessThanOrEqual(activationTtlMs - EDITOR_ACTIVATION_SAFETY_MARGIN_MS)
      // The single reservation was never handed back: the slow work all happened before it.
      expect(sent.filter((frame) => frame.t === 'room-leave')).toHaveLength(0)
      expect(latestAccess).toMatchObject({ status: 'ready', initialEditorState: 'canonical revision 100' })
    } finally {
      jest.useRealTimers()
    }
  })

  it('gives the reservation back instead of joining once its advertised window has closed', async () => {
    // The other half of C3: work that does outlast the window must not be followed by a
    // room-join the gateway has already pruned; the reservation is released and re-elected.
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] })
    try {
      const activationTtlMs = 15_000
      const sent: CollabFrame[] = []
      mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent, true, activationTtlMs).channel)
      const note = { uuid: 'note-slow-authorize', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 }
      mockedPrepare.mockImplementation(async (_application, target, context) => {
        if (context?.bootstrapChallenge !== undefined) {
          // The challenge-bound authorization under the reservation answers too late.
          await new Promise<void>((resolve) => {
            setTimeout(resolve, activationTtlMs + 5_000)
          })
        }
        return {
          available: true,
          noteUuid: target.uuid,
          sourceId: 'root-same-uuid:version-1',
          roomKey: {} as CryptoKey,
          capability: 'capability-1',
          roomEpoch,
          serverUpdatedAtTimestamp: 100,
          userUuid: 'user-1',
          sessionUser,
          username: 'Alice',
        }
      })
      const application = {
        items: { streamItems: () => jest.fn(), findItem: () => note },
        sync: { sync: jest.fn().mockResolvedValue(undefined) },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
        addEventObserver: () => jest.fn(),
      } as never
      const View = () => {
        latestAccess = useCollaborationRoomAccess(application, note as never, true)
        return createElement('div', null, latestAccess.status)
      }

      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(30)
      })
      for (let step = 0; step < 3; step += 1) {
        await act(async () => {
          jest.advanceTimersByTime(activationTtlMs + 5_000)
          await flushMicrotasks(30)
        })
      }

      expect(reservesOf(sent)).toHaveLength(3)
      expect(sent.filter((frame) => frame.t === 'room-join')).toHaveLength(0)
      expect(sent.filter((frame) => frame.t === 'room-leave')).toHaveLength(3)
      expect(latestAccess).toMatchObject({
        status: 'disabled',
        reason:
          'Live collaboration could not establish a stable current revision. Sync and retry. Live collaboration will retry automatically.',
      })
    } finally {
      jest.useRealTimers()
    }
  })

  it('reauthorizes after an awaited full-sync revision race before allowing bootstrap', async () => {
    const initial = { uuid: 'note-race', text: 'initial', dirty: false, serverUpdatedAtTimestamp: 100 }
    let live = initial
    mockedResolve.mockReturnValue({
      available: true,
      noteUuid: 'note-race',
      sourceId: 'stable-key-source',
      userUuid: 'user-1',
      sessionUser,
    } as never)
    mockedPrepare
      .mockResolvedValueOnce({
        available: true,
        noteUuid: 'note-race',
        sourceId: 'stable-key-source',
        roomKey: {} as CryptoKey,
        capability: 'capability-at-200',
        roomEpoch,
        serverUpdatedAtTimestamp: 200,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      })
      .mockResolvedValueOnce({
        available: true,
        noteUuid: 'note-race',
        sourceId: 'stable-key-source',
        roomKey: {} as CryptoKey,
        capability: 'capability-at-201',
        roomEpoch,
        serverUpdatedAtTimestamp: 201,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      })
    const sync = jest.fn().mockImplementation(async () => {
      live = { ...initial, text: 'latest concurrent body', serverUpdatedAtTimestamp: 201 }
    })

    const result = await prepareSynchronizedEditorAccess(
      { sync: { sync }, items: { findItem: () => live } } as never,
      initial as never,
    )

    expect(mockedPrepare).toHaveBeenCalledTimes(2)
    expect(sync).toHaveBeenCalledTimes(2)
    expect(result).toMatchObject({
      available: true,
      capability: 'capability-at-201',
      initialEditorState: 'latest concurrent body',
    })
  })

  it('does not restart preparation for the CompletedFullSync emitted by its own freshness sync', async () => {
    const sent: CollabFrame[] = []
    let applicationObserver: ((event: ApplicationEvent) => Promise<void>) | undefined
    mockedCreateChannel.mockReturnValue(createAutoLeaseChannel(sent).channel)
    const note = { uuid: 'note-self-sync', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 }
    let live = { ...note, text: 'stale', serverUpdatedAtTimestamp: 99 }
    const sync = jest.fn(async () => {
      live = note
      await applicationObserver?.(ApplicationEvent.CompletedFullSync)
    })
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => live },
      sync: { sync },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: (observer: (event: ApplicationEvent) => Promise<void>) => {
        applicationObserver = observer
        return jest.fn()
      },
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note as never, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks()
    })

    // One awaited barrier (authorize + sync) before the reservation, then one
    // challenge-bound authorization under it and no further sync at all (R30).
    expect(mockedPrepare).toHaveBeenCalledTimes(2)
    expect(sync).toHaveBeenCalledTimes(1)
    const joins = sent.filter((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')
    expect(joins).toHaveLength(1)
    expect(latestAccess?.status).toBe('ready')
  })

  it('retries a failed stale preparation on a later full sync without remounting a ready lease', async () => {
    const sent: CollabFrame[] = []
    let applicationObserver: ((event: ApplicationEvent) => Promise<void>) | undefined
    mockedCreateChannel.mockReturnValue(createAutoLeaseChannel(sent).channel)
    const stale = { uuid: 'note-later-sync', text: 'stale', dirty: false, serverUpdatedAtTimestamp: 100 }
    let live = stale
    mockedPrepare.mockResolvedValue({
      available: true,
      noteUuid: 'note-later-sync',
      sourceId: 'root-same-uuid:version-1',
      roomKey: {} as CryptoKey,
      capability: 'capability-at-200',
      roomEpoch,
      serverUpdatedAtTimestamp: 200,
      userUuid: 'user-1',
      sessionUser,
      username: 'Alice',
    })
    const sync = jest.fn().mockResolvedValue(undefined)
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => live },
      sync: { sync },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: (observer: (event: ApplicationEvent) => Promise<void>) => {
        applicationObserver = observer
        return jest.fn()
      },
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, stale as never, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks()
    })
    expect(latestAccess).toMatchObject({ status: 'disabled' })
    expect(mockedPrepare).toHaveBeenCalledTimes(3)
    expect(sync).toHaveBeenCalledTimes(3)

    live = { ...stale, text: 'canonical after later sync', serverUpdatedAtTimestamp: 200 }
    await act(async () => {
      await applicationObserver?.(ApplicationEvent.CompletedFullSync)
      await flushMicrotasks()
    })
    const join = sent.find((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')
    expect(join).toBeDefined()
    // Three exhausted barrier attempts, then a fresh matching grant and activation authorization.
    expect(mockedPrepare).toHaveBeenCalledTimes(5)
    expect(sync).toHaveBeenCalledTimes(3)
    expect(latestAccess).toMatchObject({ status: 'ready', initialEditorState: 'canonical after later sync' })

    const sentAtReady = [...sent]
    await act(async () => {
      await applicationObserver?.(ApplicationEvent.CompletedFullSync)
      await Promise.resolve()
    })
    expect(mockedPrepare).toHaveBeenCalledTimes(5)
    expect(sync).toHaveBeenCalledTimes(3)
    expect(sent).toEqual(sentAtReady)
    expect(latestAccess?.status).toBe('ready')
  })

  it('ignores a pre-send callback and safely accepts a synchronous send acknowledgement', async () => {
    const requestId = '00000000-0000-4000-8000-000000000001'
    const randomUuid = jest.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue(requestId)
    const unsubscribe = jest.fn()
    let inbound: ((frame: CollabFrame) => void) | undefined
    mockedCreateChannel.mockReturnValue({
      isConnected: () => true,
      authorize: jest.fn(),
      send: (frame) => {
        if (frame.t === 'room-reserve') {
          inbound?.({
            t: 'room-reserved',
            room: frame.room,
            requestId: frame.requestId,
            bootstrap: true,
            bootstrapChallenge: 'challenge-1',
            protocolVersion,
            maxTransferBytes,
            roomEpoch,
          })
        } else if (frame.t === 'room-join') {
          inbound?.({
            t: 'room-joined',
            room: frame.room,
            requestId: frame.requestId,
            bootstrap: true,
            protocolVersion,
            maxTransferBytes,
            roomEpoch,
          })
        }
      },
      subscribe: (handler) => {
        inbound = handler
        handler({
          t: 'room-reserved',
          room: 'note-1',
          requestId,
          bootstrap: false,
          protocolVersion,
          maxTransferBytes,
          roomEpoch,
        })
        return unsubscribe
      },
    })

    try {
      const reservation = beginEditorLeaseReservation({} as never, 'note-1', 'capability-1', roomEpoch)
      await expect(reservation.promise).resolves.toEqual({
        requestId,
        shouldBootstrap: true,
        bootstrapChallenge: 'challenge-1',
        protocolVersion,
        maxTransferBytes,
        roomEpoch,
      })
      await expect(reservation.activate('activation-capability')).resolves.toMatchObject({
        requestId,
        shouldBootstrap: true,
        protocolVersion,
        maxTransferBytes,
        roomEpoch,
      })
      expect(unsubscribe).toHaveBeenCalledTimes(1)
    } finally {
      randomUuid.mockRestore()
    }
  })

  it('fails closed and disposes its subscription when the join transport throws', async () => {
    const unsubscribe = jest.fn()
    const send = jest.fn((_frame: CollabFrame) => {
      throw new Error('socket closed')
    })
    mockedCreateChannel.mockReturnValue({
      isConnected: () => false,
      authorize: jest.fn(),
      send,
      subscribe: () => unsubscribe,
    })

    const reservation = beginEditorLeaseReservation({} as never, 'note-1', 'capability-1', roomEpoch)
    await expect(reservation.promise).resolves.toEqual({
      reason: 'The encrypted collaboration room could not reserve an editor lease.',
    })
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[1][0]).toMatchObject({
      t: 'room-leave',
      room: 'note-1',
    })
  })

  it('still resolves and sends its request-bound leave when timeout cleanup throws', async () => {
    const sent: CollabFrame[] = []
    mockedCreateChannel.mockReturnValue({
      isConnected: () => true,
      authorize: jest.fn(),
      send: (frame) => sent.push(frame),
      subscribe: () => () => {
        throw new Error('unsubscribe failed')
      },
    })

    const reservation = beginEditorLeaseReservation({} as never, 'note-1', 'capability-1', roomEpoch, 1)
    const reserve = sent.find(
      (frame): frame is Extract<CollabFrame, { t: 'room-reserve' }> => frame.t === 'room-reserve',
    )
    await expect(reservation.promise).resolves.toEqual({
      reason: 'The encrypted collaboration room did not acknowledge the editor reservation.',
    })
    expect(sent).toContainEqual({
      t: 'room-leave',
      room: 'note-1',
      requestId: reserve!.requestId,
    })
  })

  it.each(['sync barrier', 'activation authorization'])(
    'cancels an abandoned bootstrap while waiting for %s',
    async (pendingPhase) => {
      const sent: CollabFrame[] = []
      mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
      const note = {
        uuid: 'note-1',
        dirty: false,
        serverUpdatedAtTimestamp: pendingPhase === 'sync barrier' ? 99 : 100,
        text: 'persisted',
      } as never
      let resume!: () => void
      const pending = new Promise<void>((resolve) => {
        resume = resolve
      })
      const prepare = mockedPrepare.getMockImplementation()!
      if (pendingPhase === 'activation authorization') {
        mockedPrepare.mockImplementation(async (...args) => {
          if (args[2]?.bootstrapChallenge) {
            await pending
          }
          return prepare(...args)
        })
      }
      const application = {
        items: { streamItems: () => jest.fn(), findItem: () => note },
        sync: {
          sync: jest.fn().mockImplementation(() => (pendingPhase === 'sync barrier' ? pending : Promise.resolve())),
        },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn() },
        addEventObserver: () => jest.fn(),
      } as never
      const View = () => {
        latestAccess = useCollaborationRoomAccess(application, note, true)
        return null
      }
      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(30)
      })
      const reservation = sent.find((frame) => frame.t === 'room-reserve')
      expect(Boolean(reservation)).toBe(pendingPhase === 'activation authorization')
      await act(async () => {
        root.render(null)
        await flushMicrotasks()
      })
      if (reservation?.t === 'room-reserve') {
        expect(sent).toContainEqual({ t: 'room-leave', room: 'note-1', requestId: reservation.requestId })
      }
      await act(async () => {
        resume()
        await flushMicrotasks(30)
      })
      expect(sent.filter((frame) => frame.t === 'room-join')).toHaveLength(0)
      expect(sent.filter((frame) => frame.t === 'room-reserve')).toHaveLength(reservation ? 1 : 0)
    },
  )

  it('falls back to disabled when editor reservation subscription setup throws', async () => {
    mockedCreateChannel.mockReturnValue({
      isConnected: () => true,
      authorize: jest.fn(),
      send: jest.fn(),
      subscribe: () => {
        throw new Error('subscription setup failed')
      },
    })
    const note = { uuid: 'note-1', dirty: false, serverUpdatedAtTimestamp: 100, text: 'persisted' } as never
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => note },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(latestAccess).toEqual({
      status: 'disabled',
      reason: 'Live collaboration could not establish a secure room. Live collaboration will retry automatically.',
      recovery: 'transient',
    })
  })

  it('invalidates synchronously on a same-vault note switch and releases the previous editor lease', async () => {
    const sent: CollabFrame[] = []
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    mockedResolve.mockImplementation((_application, note) => {
      return {
        available: true,
        noteUuid: note.uuid,
        sourceId: `same-vault:root-version:${note.uuid}`,
        userUuid: 'user-1',
        sessionUser,
      } as never
    })
    mockedPrepare.mockImplementation(async (_application, note) => {
      return {
        available: true,
        noteUuid: note.uuid,
        sourceId: `same-vault:root-version:${note.uuid}`,
        roomKey: {} as CryptoKey,
        capability: `capability:${note.uuid}`,
        roomEpoch,
        serverUpdatedAtTimestamp: 100,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      }
    })
    const noteOne = {
      uuid: 'note-1',
      dirty: false,
      serverUpdatedAtTimestamp: 100,
      text: 'note one',
    } as never
    const noteTwo = {
      uuid: 'note-2',
      dirty: false,
      serverUpdatedAtTimestamp: 100,
      text: 'note two',
    } as never
    const notes = new Map([
      ['note-1', noteOne],
      ['note-2', noteTwo],
    ])
    const application = {
      items: { streamItems: () => jest.fn(), findItem: (uuid: string) => notes.get(uuid) },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: () => jest.fn(),
    } as never
    const renders: Array<{ noteUuid: string; status: string; capability?: string }> = []
    const View = ({ note }: { note: { uuid: string } }) => {
      latestAccess = useCollaborationRoomAccess(application, note as never, true)
      renders.push({
        noteUuid: note.uuid,
        status: latestAccess.status,
        ...(latestAccess.status === 'ready' ? { capability: latestAccess.capability } : {}),
      })
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View, { note: noteOne }))
      await flushMicrotasks()
    })
    const firstJoin = sent.find(
      (frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join' && frame.room === 'note-1',
    )
    expect(firstJoin).toBeDefined()
    expect(latestAccess).toMatchObject({ status: 'ready', capability: 'capability:note-1' })

    const firstSwitchedRender = renders.length
    await act(async () => {
      root.render(createElement(View, { note: noteTwo }))
      await flushMicrotasks()
    })

    expect(renders[firstSwitchedRender]).toEqual({ noteUuid: 'note-2', status: 'preparing' })
    expect(
      renders
        .slice(firstSwitchedRender)
        .some((render) => render.noteUuid === 'note-2' && render.capability === 'capability:note-1'),
    ).toBe(false)
    expect(latestAccess).toMatchObject({ status: 'ready', capability: 'capability:note-2' })
    expect(sent).toContainEqual({
      t: 'room-leave',
      room: 'note-1',
      requestId: firstJoin!.requestId,
    })
  })

  it('keeps a ready lease when immutable note content is replaced without changing collaboration identity', async () => {
    const sent: CollabFrame[] = []
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    mockedResolve.mockReturnValue({
      available: true,
      noteUuid: 'note-1',
      sourceId: 'same-vault:note-1:root-version',
      userUuid: 'user-1',
      sessionUser,
    } as never)
    mockedPrepare.mockResolvedValue({
      available: true,
      noteUuid: 'note-1',
      sourceId: 'same-vault:note-1:root-version',
      roomKey: {} as CryptoKey,
      capability: 'capability:note-1',
      roomEpoch,
      serverUpdatedAtTimestamp: 100,
      userUuid: 'user-1',
      sessionUser,
      username: 'Alice',
    })
    let liveNote = {
      uuid: 'note-1',
      text: 'before',
      dirty: false,
      serverUpdatedAtTimestamp: 100,
    }
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => liveNote },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: () => jest.fn(),
    } as never
    const View = ({ note }: { note: { uuid: string; text: string } }) => {
      liveNote = { ...note, dirty: false, serverUpdatedAtTimestamp: 100 }
      latestAccess = useCollaborationRoomAccess(application, liveNote as never, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View, { note: { uuid: 'note-1', text: 'before' } }))
      await flushMicrotasks()
    })
    const join = sent.find((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')
    expect(join).toBeDefined()
    expect(latestAccess).toMatchObject({ status: 'ready', capability: 'capability:note-1' })

    const sentBeforeReplacement = [...sent]
    await act(async () => {
      root.render(createElement(View, { note: { uuid: 'note-1', text: 'after' } }))
      await flushMicrotasks()
    })

    expect(latestAccess).toMatchObject({
      status: 'ready',
      capability: 'capability:note-1',
      editorLease: { requestId: join!.requestId },
    })
    expect(sent).toEqual(sentBeforeReplacement)
    expect(mockedPrepare).toHaveBeenCalledTimes(2)
  })

  it('releases and re-prepares when the canonical note advances between the final barrier and provider attach', async () => {
    const sent: CollabFrame[] = []
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    let liveNote = { uuid: 'note-1', text: 'revision 100', dirty: false, serverUpdatedAtTimestamp: 100 }
    mockedPrepare.mockImplementation(async () => ({
      available: true,
      noteUuid: liveNote.uuid,
      sourceId: 'root-same-uuid:version-1',
      roomKey: {} as CryptoKey,
      capability: `capability-${liveNote.serverUpdatedAtTimestamp}`,
      roomEpoch,
      serverUpdatedAtTimestamp: liveNote.serverUpdatedAtTimestamp,
      userUuid: 'user-1',
      sessionUser,
      username: 'Alice',
    }))
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => liveNote },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, liveNote as never, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks()
    })
    const firstLease = latestAccess?.status === 'ready' ? latestAccess.editorLease : undefined
    expect(firstLease).toBeDefined()

    liveNote = { uuid: 'note-1', text: 'revision 101', dirty: false, serverUpdatedAtTimestamp: 101 }
    await act(async () => {
      expect(firstLease?.validateAttachment()).toBe(false)
      await flushMicrotasks()
    })

    expect(sent).toContainEqual({
      t: 'room-leave',
      room: 'note-1',
      requestId: firstLease!.requestId,
    })
    expect(latestAccess).toMatchObject({
      status: 'ready',
      initialEditorState: 'revision 101',
      capability: 'capability-101',
    })
    expect(latestAccess?.status === 'ready' ? latestAccess.editorLease?.requestId : undefined).not.toBe(
      firstLease?.requestId,
    )
  })

  it('re-elects bootstrap from the latest exact canonical body after provider recovery is exhausted', async () => {
    const sent: CollabFrame[] = []
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    let liveNote = { uuid: 'note-1', text: 'revision 100 body', dirty: false, serverUpdatedAtTimestamp: 100 }
    mockedPrepare.mockImplementation(async () => ({
      available: true,
      noteUuid: liveNote.uuid,
      sourceId: 'root-same-uuid:version-1',
      roomKey: {} as CryptoKey,
      capability: `capability-${liveNote.serverUpdatedAtTimestamp}`,
      roomEpoch,
      serverUpdatedAtTimestamp: liveNote.serverUpdatedAtTimestamp,
      userUuid: 'user-1',
      sessionUser,
      username: 'Alice',
    }))
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => liveNote },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, liveNote as never, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks(30)
    })
    const firstLease = latestAccess?.status === 'ready' ? latestAccess.editorLease : undefined
    expect(firstLease).toBeDefined()
    expect(latestAccess).toMatchObject({ status: 'ready', initialEditorState: 'revision 100 body' })

    liveNote = { uuid: 'note-1', text: 'revision 101 exact body', dirty: false, serverUpdatedAtTimestamp: 101 }
    await act(async () => {
      firstLease?.retryBootstrap()
      await flushMicrotasks(30)
    })

    expect(sent).toContainEqual({ t: 'room-leave', room: 'note-1', requestId: firstLease!.requestId })
    expect(latestAccess).toMatchObject({
      status: 'ready',
      initialEditorState: 'revision 101 exact body',
      capability: 'capability-101',
    })
    expect(latestAccess?.status === 'ready' ? latestAccess.editorLease?.requestId : undefined).not.toBe(
      firstLease?.requestId,
    )
  })

  it('keeps one attached lease across sustained durable revisions while the key source stays valid', async () => {
    const sent: CollabFrame[] = []
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    let liveNote = { uuid: 'note-1', text: 'revision 100', dirty: false, serverUpdatedAtTimestamp: 100 }
    mockedPrepare.mockImplementation(async () => ({
      available: true,
      noteUuid: liveNote.uuid,
      sourceId: 'root-same-uuid:version-1',
      roomKey: {} as CryptoKey,
      capability: `capability-${liveNote.serverUpdatedAtTimestamp}`,
      roomEpoch,
      serverUpdatedAtTimestamp: liveNote.serverUpdatedAtTimestamp,
      userUuid: 'user-1',
      sessionUser,
      username: 'Alice',
    }))
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => liveNote },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, liveNote as never, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks()
    })
    const firstLease = latestAccess?.status === 'ready' ? latestAccess.editorLease : undefined
    expect(firstLease?.validateAttachment()).toBe(true)
    const joinsAfterAttach = sent.filter((frame) => frame.t === 'room-join').length

    liveNote = { uuid: 'note-1', text: 'revision 101', dirty: false, serverUpdatedAtTimestamp: 101 }
    expect(firstLease?.validateAttachment()).toBe(true)
    liveNote = { uuid: 'note-1', text: 'revision 102', dirty: false, serverUpdatedAtTimestamp: 102 }
    expect(firstLease?.validateAttachment()).toBe(true)

    expect(latestAccess?.status === 'ready' ? latestAccess.editorLease?.requestId : undefined).toBe(
      firstLease?.requestId,
    )
    expect(sent.filter((frame) => frame.t === 'room-join')).toHaveLength(joinsAfterAttach)
    expect(sent.filter((frame) => frame.t === 'room-leave')).toHaveLength(0)
  })

  it('retains the attached lease across equivalent vault metadata and same-note sync acknowledgements', async () => {
    let membershipChanged: ((event: VaultUserServiceEvent) => Promise<void>) | undefined
    const observers: Array<() => void> = []
    const sent: CollabFrame[] = []
    const activeSourceId = 'vault-1:note-1:root-version-1'
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    mockedResolve.mockImplementation(() => {
      return {
        available: true,
        noteUuid: 'note-1',
        sourceId: activeSourceId,
        userUuid: 'user-1',
        sessionUser,
      } as never
    })
    mockedPrepare.mockImplementation(async () => {
      return {
        available: true,
        noteUuid: 'note-1',
        sourceId: activeSourceId,
        roomKey: {} as CryptoKey,
        capability: `capability:${activeSourceId}`,
        roomEpoch,
        serverUpdatedAtTimestamp: 100,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      }
    })
    const note = { uuid: 'note-1', dirty: false, serverUpdatedAtTimestamp: 100, text: 'persisted' } as never
    const application = {
      items: {
        streamItems: (_types: unknown, observer: () => void) => {
          observers.push(observer)
          return jest.fn()
        },
        findItem: () => note,
      },
      vaultUsers: {
        addEventObserver: (observer: typeof membershipChanged) => {
          membershipChanged = observer
          return jest.fn()
        },
      },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: () => jest.fn(),
    } as never
    const renders: Array<{ status: string; capability?: string }> = []
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      renders.push({
        status: latestAccess.status,
        ...(latestAccess.status === 'ready' ? { capability: latestAccess.capability } : {}),
      })
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks()
    })
    const firstJoin = sent.find((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')
    expect(firstJoin).toBeDefined()
    expect(latestAccess).toMatchObject({
      status: 'ready',
      capability: 'capability:vault-1:note-1:root-version-1',
    })

    if (latestAccess?.status !== 'ready') {
      throw new Error('Lease did not prepare')
    }
    const lease = latestAccess.editorLease!
    expect(lease.validateAttachment()).toBe(true)
    await act(async () => {
      lease.setProviderCanonicalOwnership?.(true)
      await flushMicrotasks()
    })
    const prepares = mockedPrepare.mock.calls.length
    const firstAcknowledgementRender = renders.length
    await act(async () => {
      for (const observer of observers) {
        observer()
      }
      await flushMicrotasks()
    })
    expect(latestAccess?.status).toBe('ready')
    expect(renders.slice(firstAcknowledgementRender).every((render) => render.status === 'ready')).toBe(true)
    if (latestAccess?.status === 'ready') {
      expect(latestAccess.editorLease).toBe(lease)
    }
    expect(lease.isAttached()).toBe(true)
    expect(mockedPrepare).toHaveBeenCalledTimes(prepares)
    expect(sent.filter((frame) => frame.t === 'room-leave')).toHaveLength(0)
    // An explicit permission/membership event must still revoke the old lease.
    await act(async () => {
      await membershipChanged?.(VaultUserServiceEvent.UsersChanged)
      await flushMicrotasks()
    })
    expect(sent).toContainEqual({ t: 'room-leave', room: 'note-1', requestId: lease.requestId })
    expect(lease.isAttached()).toBe(false)
    // Losing key/access while the source is being checked also fails closed.
    mockedResolve.mockReturnValue({ available: false, reason: 'Key unavailable' } as never)
    await act(async () => {
      for (const observer of observers) {
        observer()
      }
      await flushMicrotasks()
    })
    expect(latestAccess).toMatchObject({ status: 'disabled', reason: 'Key unavailable' })
  })

  it('invalidates synchronously and releases the old lease when the vault or root-key identity changes', async () => {
    const sent: CollabFrame[] = []
    let activeSourceId = 'vault-1:note-1:root-version-1'
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    mockedResolve.mockImplementation(() => {
      return {
        available: true,
        noteUuid: 'note-1',
        sourceId: activeSourceId,
        userUuid: 'user-1',
        sessionUser,
      } as never
    })
    mockedPrepare.mockImplementation(async () => {
      return {
        available: true,
        noteUuid: 'note-1',
        sourceId: activeSourceId,
        roomKey: {} as CryptoKey,
        capability: `capability:${activeSourceId}`,
        roomEpoch,
        serverUpdatedAtTimestamp: 100,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      }
    })
    const note = { uuid: 'note-1', dirty: false, serverUpdatedAtTimestamp: 100, text: 'persisted' } as never
    const application = {
      items: {
        streamItems: (_types: unknown, observer: () => void) => {
          itemObserver = observer
          return jest.fn()
        },
        findItem: () => note,
      },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: () => jest.fn(),
    } as never
    const renders: Array<{ status: string; capability?: string }> = []
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      renders.push({
        status: latestAccess.status,
        ...(latestAccess.status === 'ready' ? { capability: latestAccess.capability } : {}),
      })
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks()
    })
    const firstJoin = sent.find((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')
    expect(firstJoin).toBeDefined()
    expect(latestAccess).toMatchObject({
      status: 'ready',
      capability: 'capability:vault-1:note-1:root-version-1',
    })

    const firstChangedIdentityRender = renders.length
    activeSourceId = 'vault-2:note-1:root-version-2'
    await act(async () => {
      itemObserver?.()
      await flushMicrotasks()
    })

    expect(renders[firstChangedIdentityRender]).toEqual({ status: 'preparing' })
    expect(
      renders
        .slice(firstChangedIdentityRender)
        .some((render) => render.capability === 'capability:vault-1:note-1:root-version-1'),
    ).toBe(false)
    expect(sent).toContainEqual({
      t: 'room-leave',
      room: 'note-1',
      requestId: firstJoin!.requestId,
    })
  })

  it('releases an attached lease when the current item enters trash even if the mounted note prop is stale', async () => {
    const sent: CollabFrame[] = []
    const activeSourceId = 'vault-1:note-1:root-version-1'
    mockedCreateChannel.mockImplementation(() => createAutoLeaseChannel(sent).channel)
    mockedResolve.mockImplementation(() => {
      if (currentNote?.trashed) {
        return { available: false, reason: 'Live collaboration is disabled for notes in Trash.' } as never
      }
      return {
        available: true,
        noteUuid: 'note-1',
        sourceId: activeSourceId,
        userUuid: 'user-1',
        sessionUser,
      } as never
    })
    mockedPrepare.mockImplementation(async () => {
      return {
        available: true,
        noteUuid: 'note-1',
        sourceId: activeSourceId,
        roomKey: {} as CryptoKey,
        capability: `capability:${activeSourceId}`,
        roomEpoch,
        serverUpdatedAtTimestamp: 100,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      }
    })
    const note = { uuid: 'note-1', dirty: false, serverUpdatedAtTimestamp: 100, text: 'persisted' } as never
    let currentNote = note as unknown as { trashed?: boolean }
    const application = {
      items: {
        streamItems: (_types: unknown, observer: () => void) => {
          itemObserver = observer
          return jest.fn()
        },
        findItem: () => currentNote,
      },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn() },
      addEventObserver: () => jest.fn(),
    } as never
    const renders: Array<{ status: string; capability?: string }> = []
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      renders.push({
        status: latestAccess.status,
        ...(latestAccess.status === 'ready' ? { capability: latestAccess.capability } : {}),
      })
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks()
    })
    const firstJoin = sent.find((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')
    expect(firstJoin).toBeDefined()
    expect(latestAccess).toMatchObject({
      status: 'ready',
      capability: 'capability:vault-1:note-1:root-version-1',
    })

    const firstChangedIdentityRender = renders.length
    currentNote = { ...(note as object), trashed: true }
    await act(async () => {
      itemObserver?.()
      await flushMicrotasks()
    })

    expect(renders[firstChangedIdentityRender]).toEqual({ status: 'disabled' })
    expect(
      renders
        .slice(firstChangedIdentityRender)
        .some((render) => render.capability === 'capability:vault-1:note-1:root-version-1'),
    ).toBe(false)
    expect(sent).toContainEqual({
      t: 'room-leave',
      room: 'note-1',
      requestId: firstJoin!.requestId,
    })
  })

  it('orders a request-bound leave when unmounted before a delayed join acknowledgement', async () => {
    const sent: CollabFrame[] = []
    mockedCreateChannel.mockReturnValue({
      isConnected: () => true,
      authorize: jest.fn(),
      send: (frame) => sent.push(frame),
      subscribe: () => jest.fn(),
    })
    const reservation = beginEditorLeaseReservation({} as never, 'note-1', 'capability-1', roomEpoch)
    const reserve = sent.find(
      (frame): frame is Extract<CollabFrame, { t: 'room-reserve' }> => frame.t === 'room-reserve',
    )
    expect(reserve).toBeDefined()

    reservation.cancel()
    await expect(reservation.promise).resolves.toEqual({
      reason: 'The editor lease was cancelled.',
    })

    expect(sent).toContainEqual({
      t: 'room-leave',
      room: 'note-1',
      requestId: reserve!.requestId,
    })
  })

  it('releases a transmitted editor lease when its acknowledgement times out', async () => {
    const sent: CollabFrame[] = []
    mockedCreateChannel.mockReturnValue({
      isConnected: () => true,
      authorize: jest.fn(),
      send: (frame) => sent.push(frame),
      subscribe: () => jest.fn(),
    })
    const reservation = beginEditorLeaseReservation({} as never, 'note-1', 'capability-1', roomEpoch, 1)
    const result = await reservation.promise
    const reserve = sent.find(
      (frame): frame is Extract<CollabFrame, { t: 'room-reserve' }> => frame.t === 'room-reserve',
    )

    expect(result).toEqual({
      reason: 'The encrypted collaboration room did not acknowledge the editor reservation.',
    })
    expect(sent).toContainEqual({
      t: 'room-leave',
      room: 'note-1',
      requestId: reserve!.requestId,
    })
  })

  /**
   * A channel whose gateway knows the room's CURRENT epoch: a reserve presenting
   * any other epoch is denied `epoch-mismatch` (contract C1) and reports it.
   */
  const createEpochAwareChannel = (sent: CollabFrame[], serverEpoch: () => string) => {
    let inbound: ((frame: CollabFrame) => void) | undefined
    const denials: string[] = []
    return {
      denials,
      channel: {
        isConnected: () => true,
        authorize: jest.fn(),
        send: (frame: CollabFrame) => {
          sent.push(frame)
          if (frame.t === 'room-reserve') {
            if (frame.expectedRoomEpoch !== serverEpoch()) {
              denials.push(frame.expectedRoomEpoch)
              inbound?.({
                t: 'room-denied',
                room: frame.room,
                requestId: frame.requestId,
                reason: 'epoch-mismatch',
                roomEpoch: serverEpoch(),
              })
              return
            }
            inbound?.({
              t: 'room-reserved',
              room: frame.room,
              requestId: frame.requestId,
              bootstrap: true,
              bootstrapChallenge: `challenge:${frame.requestId}`,
              protocolVersion,
              maxTransferBytes,
              roomEpoch: frame.expectedRoomEpoch,
            })
          } else if (frame.t === 'room-join') {
            inbound?.({
              t: 'room-joined',
              room: frame.room,
              requestId: frame.requestId,
              bootstrap: true,
              protocolVersion,
              maxTransferBytes,
              roomEpoch: frame.expectedRoomEpoch,
            })
          }
        },
        subscribe: (handler: (frame: CollabFrame) => void) => {
          inbound = handler
          return () => {
            inbound = undefined
          }
        },
      },
    }
  }

  const reservesOf = (sent: CollabFrame[]) =>
    sent.filter((frame): frame is Extract<CollabFrame, { t: 'room-reserve' }> => frame.t === 'room-reserve')

  it('re-enters a rotated room after an epoch-mismatch denial once discovery reports the current epoch', async () => {
    const sent: CollabFrame[] = []
    const rotatedEpoch = 'room_epoch_0000000000000002'
    const { channel, denials } = createEpochAwareChannel(sent, () => rotatedEpoch)
    mockedCreateChannel.mockImplementation(() => channel as never)
    // The first (unpinned) discovery still reports the initial HMAC epoch; every
    // later discovery reports the rotated room (contract C4).
    let discoveries = 0
    mockedPrepare.mockImplementation(async (_application, note, context) => {
      discoveries += 1
      const epoch = context?.expectedRoomEpoch ?? (discoveries === 1 ? roomEpoch : rotatedEpoch)
      return {
        available: true,
        noteUuid: note.uuid,
        sourceId: 'root-same-uuid:version-1',
        roomKey: {} as CryptoKey,
        capability: `capability:${epoch}`,
        roomEpoch: epoch,
        serverUpdatedAtTimestamp: 100,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      }
    })
    const note = { uuid: 'note-rotated', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 } as never
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => note },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks(40)
    })

    expect(denials).toEqual([roomEpoch])
    expect(reservesOf(sent).map((frame) => frame.expectedRoomEpoch)).toEqual([roomEpoch, rotatedEpoch])
    expect(latestAccess).toMatchObject({ status: 'ready', roomEpoch: rotatedEpoch })
    const joins = sent.filter((frame): frame is Extract<CollabFrame, { t: 'room-join' }> => frame.t === 'room-join')
    expect(joins.map((frame) => frame.expectedRoomEpoch)).toEqual([rotatedEpoch])
  })

  it('remounts into the rotated room when a reconnect reserve is denied for its old epoch', async () => {
    const sent: CollabFrame[] = []
    let serverEpoch = roomEpoch
    const { channel, denials } = createEpochAwareChannel(sent, () => serverEpoch)
    mockedCreateChannel.mockImplementation(() => channel as never)
    mockedPrepare.mockImplementation(async (_application, note, context) => {
      const epoch = context?.expectedRoomEpoch ?? serverEpoch
      return {
        available: true,
        noteUuid: note.uuid,
        sourceId: 'root-same-uuid:version-1',
        roomKey: {} as CryptoKey,
        capability: `capability:${epoch}`,
        roomEpoch: epoch,
        serverUpdatedAtTimestamp: 100,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      }
    })
    const note = { uuid: 'note-blip', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 } as never
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => note },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks(30)
    })
    const lease = latestAccess?.status === 'ready' ? latestAccess.editorLease : undefined
    expect(lease).toBeDefined()
    expect(denials).toEqual([])

    // The lone editor's socket blipped: the gateway released its last lease and
    // rotated the room. The provider's reconnect reserve presents the old epoch.
    const rotatedEpoch = 'room_epoch_0000000000000002'
    serverEpoch = rotatedEpoch
    let result: unknown
    await act(async () => {
      result = await lease!.reactivate()
      await flushMicrotasks(30)
    })

    expect(result).toMatchObject({
      reason: 'The collaboration room epoch changed while collaboration was reconnecting.',
      requiresRemount: true,
      denial: { reason: 'epoch-mismatch', roomEpoch: rotatedEpoch },
    })
    expect(denials).toEqual([roomEpoch])
    expect(latestAccess).toMatchObject({ status: 'ready', roomEpoch })
    expect(latestAccess?.status === 'ready' && latestAccess.editorLease).toBe(lease)
    await act(async () => {
      lease!.retryBootstrap()
      await flushMicrotasks(30)
    })
    expect(reservesOf(sent).at(-1)).toMatchObject({ expectedRoomEpoch: rotatedEpoch })
    expect(latestAccess).toMatchObject({ status: 'ready', roomEpoch: rotatedEpoch })
  })

  it('tells the user why the gateway denied the room, and reads a reason-less denial as policy', async () => {
    const run = async (denied: Partial<Extract<CollabFrame, { t: 'room-denied' }>>): Promise<string | undefined> => {
      const sent: CollabFrame[] = []
      const { channel, receive } = createAutoLeaseChannel(sent)
      channel.send = (frame: CollabFrame) => {
        sent.push(frame)
        if (frame.t === 'room-reserve') {
          receive({ t: 'room-denied', room: frame.room, requestId: frame.requestId, ...denied })
        }
      }
      mockedCreateChannel.mockImplementation(() => channel as never)
      const note = {
        uuid: `note-${JSON.stringify(denied)}`,
        text: 'x',
        dirty: false,
        serverUpdatedAtTimestamp: 100,
      } as never
      const application = {
        items: { streamItems: () => jest.fn(), findItem: () => note },
        sync: { sync: jest.fn().mockResolvedValue(undefined) },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
        addEventObserver: () => jest.fn(),
      } as never
      let access: ReturnType<typeof useCollaborationRoomAccess> | undefined
      const View = () => {
        access = useCollaborationRoomAccess(application, note, true)
        return createElement('div', null, access.status)
      }
      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(30)
      })
      await act(async () => {
        root.unmount()
      })
      root = createRoot(container)
      return access?.status === 'disabled' ? access.reason : undefined
    }

    expect(await run({ reason: 'room-full' })).toBe(
      'This note already has the maximum number of live collaborators. Live collaboration will retry.',
    )
    expect(await run({ reason: 'relay-unhealthy' })).toBe(
      'The collaboration gateway relay is unavailable right now. Live collaboration will retry.',
    )
    expect(await run({})).toBe('The server did not authorize an editor lease for this note.')
    expect(await run({ reason: 'not-a-real-reason' as never })).toBe(
      'The server did not authorize an editor lease for this note.',
    )
  })

  it('waits out the gateway control window after a rate-limited denial instead of spending the sync retry budget', async () => {
    // The hook defers its first preparation through queueMicrotask; keep that real.
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] })
    const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    try {
      const sent: CollabFrame[] = []
      let applicationObserver: ((event: ApplicationEvent) => Promise<void>) | undefined
      let rateLimited = true
      const { channel, receive } = createAutoLeaseChannel(sent)
      const autoSend = channel.send
      channel.send = (frame: CollabFrame) => {
        if (frame.t === 'room-reserve' && rateLimited) {
          sent.push(frame)
          receive({ t: 'room-denied', room: frame.room, requestId: frame.requestId, reason: 'rate-limited' })
          return
        }
        autoSend(frame)
      }
      mockedCreateChannel.mockImplementation(() => channel as never)
      const note = {
        uuid: 'note-rate-limited',
        text: 'canonical',
        dirty: false,
        serverUpdatedAtTimestamp: 100,
      } as never
      const application = {
        items: { streamItems: () => jest.fn(), findItem: () => note },
        sync: { sync: jest.fn().mockResolvedValue(undefined) },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
        addEventObserver: (observer: (event: ApplicationEvent) => Promise<void>) => {
          applicationObserver = observer
          return jest.fn()
        },
      } as never
      const View = () => {
        latestAccess = useCollaborationRoomAccess(application, note, true)
        return createElement('div', null, latestAccess.status)
      }

      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(30)
      })
      expect(latestAccess).toMatchObject({
        status: 'disabled',
        reason: 'The collaboration gateway is rate-limiting this connection. Live collaboration will retry shortly.',
      })
      expect(reservesOf(sent)).toHaveLength(1)

      // Syncs completing inside the closed window must not burn the budget.
      for (let index = 0; index < 4; index += 1) {
        await act(async () => {
          await applicationObserver?.(ApplicationEvent.CompletedFullSync)
          await flushMicrotasks(30)
        })
      }
      expect(reservesOf(sent)).toHaveLength(1)

      visibility.mockReturnValue('hidden')
      await act(async () => {
        jest.advanceTimersByTime(RATE_LIMITED_RETRY_DELAY_MS)
        await flushMicrotasks(30)
      })
      expect(reservesOf(sent)).toHaveLength(1)
      visibility.mockReturnValue('visible')
      rateLimited = false
      await act(async () => {
        jest.advanceTimersByTime(RATE_LIMITED_RETRY_DELAY_MS)
        await flushMicrotasks(30)
      })
      expect(reservesOf(sent)).toHaveLength(2)
      expect(latestAccess).toMatchObject({ status: 'ready' })
    } finally {
      visibility.mockRestore()
      jest.useRealTimers()
    }
  })

  it('re-arms a stood-down room when the tab becomes visible and when the note revision advances', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    try {
      const sent: CollabFrame[] = []
      let applicationObserver: ((event: ApplicationEvent) => Promise<void>) | undefined
      mockedCreateChannel.mockReturnValue(createAutoLeaseChannel(sent).channel)
      const stale = { uuid: 'note-stand-down', text: 'stale', dirty: false, serverUpdatedAtTimestamp: 100 }
      let live = stale
      // Authorization keeps naming a revision the live note never reaches, so
      // every preparation fails the freshness barrier.
      mockedPrepare.mockResolvedValue({
        available: true,
        noteUuid: 'note-stand-down',
        sourceId: 'root-same-uuid:version-1',
        roomKey: {} as CryptoKey,
        capability: 'capability-at-900',
        roomEpoch,
        serverUpdatedAtTimestamp: 900,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      })
      const application = {
        items: { streamItems: () => jest.fn(), findItem: () => live },
        sync: { sync: jest.fn().mockResolvedValue(undefined) },
        vaultLocks: { addEventObserver: () => jest.fn() },
        sockets: { addEventObserver: () => jest.fn() },
        addEventObserver: (observer: (event: ApplicationEvent) => Promise<void>) => {
          applicationObserver = observer
          return jest.fn()
        },
      } as never
      const View = () => {
        latestAccess = useCollaborationRoomAccess(application, stale as never, true)
        return createElement('div', null, latestAccess.status)
      }
      const completeSync = async (): Promise<void> => {
        await act(async () => {
          await applicationObserver?.(ApplicationEvent.CompletedFullSync)
          await flushMicrotasks(30)
        })
      }

      await act(async () => {
        root.render(createElement(View))
        await flushMicrotasks(30)
      })
      expect(latestAccess).toMatchObject({ status: 'disabled' })
      expect(latestAccess).not.toHaveProperty('retriesExhausted')
      expect(mockedPrepare).toHaveBeenCalledTimes(3)

      await completeSync()
      await completeSync()
      await completeSync()
      expect(mockedPrepare).toHaveBeenCalledTimes(12)
      expect(latestAccess).toMatchObject({ status: 'disabled' })
      expect(latestAccess).not.toHaveProperty('retriesExhausted')

      // Budget spent: a sync that changed nothing does not retry.
      await completeSync()
      expect(mockedPrepare).toHaveBeenCalledTimes(12)

      // The user comes back to the tab: one refill, one immediate retry.
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
        await flushMicrotasks(30)
      })
      expect(mockedPrepare).toHaveBeenCalledTimes(15)
      expect(latestAccess).toMatchObject({ status: 'disabled' })
      expect(latestAccess).not.toHaveProperty('retriesExhausted')

      // Spend the refilled budget again, then prove a durable revision advance
      // (the user edited the note) re-arms it, once the activity throttle allows.
      await completeSync()
      await completeSync()
      await completeSync()
      expect(mockedPrepare).toHaveBeenCalledTimes(24)
      expect(latestAccess).toMatchObject({ status: 'disabled' })
      expect(latestAccess).not.toHaveProperty('retriesExhausted')

      live = { ...stale, serverUpdatedAtTimestamp: 101 }
      await completeSync()
      // Throttled: the visibility refill happened just now.
      expect(mockedPrepare).toHaveBeenCalledTimes(24)

      now.mockReturnValue(1_000_000 + ACTIVITY_RETRY_THROTTLE_MS)
      await completeSync()
      expect(mockedPrepare).toHaveBeenCalledTimes(27)
    } finally {
      now.mockRestore()
      visibility.mockRestore()
    }
  })

  it('adopts the epoch named by an epoch-mismatch denial when REST discovery keeps answering the initial epoch', async () => {
    const sent: CollabFrame[] = []
    const rotatedEpoch = 'room_epoch_0000000000000002'
    const { channel, denials } = createEpochAwareChannel(sent, () => rotatedEpoch)
    mockedCreateChannel.mockImplementation(() => channel as never)
    // The HTTP fallback lane: REST discovery has no Redis view of the room and
    // always answers the initial HMAC epoch, but its grant leg signs whatever
    // epoch the client pins. Only the pin can re-enter a rotated room here.
    const pinnedEpochs: (string | undefined)[] = []
    mockedPrepare.mockImplementation(async (_application, note, context) => {
      pinnedEpochs.push(context?.expectedRoomEpoch)
      const epoch = context?.expectedRoomEpoch ?? roomEpoch
      return {
        available: true,
        noteUuid: note.uuid,
        sourceId: 'root-same-uuid:version-1',
        roomKey: {} as CryptoKey,
        capability: `capability:${epoch}`,
        roomEpoch: epoch,
        serverUpdatedAtTimestamp: 100,
        userUuid: 'user-1',
        sessionUser,
        username: 'Alice',
      }
    })
    const note = { uuid: 'note-rest-lane', text: 'canonical', dirty: false, serverUpdatedAtTimestamp: 100 } as never
    const application = {
      items: { streamItems: () => jest.fn(), findItem: () => note },
      sync: { sync: jest.fn().mockResolvedValue(undefined) },
      vaultLocks: { addEventObserver: () => jest.fn() },
      sockets: { addEventObserver: () => jest.fn(), isWebSocketConnectionOpen: () => true },
      addEventObserver: () => jest.fn(),
    } as never
    const View = () => {
      latestAccess = useCollaborationRoomAccess(application, note, true)
      return createElement('div', null, latestAccess.status)
    }

    await act(async () => {
      root.render(createElement(View))
      await flushMicrotasks(40)
    })

    expect(denials).toEqual([roomEpoch])
    expect(pinnedEpochs[0]).toBeUndefined()
    expect(pinnedEpochs).toContain(rotatedEpoch)
    expect(reservesOf(sent).map((frame) => frame.expectedRoomEpoch)).toEqual([roomEpoch, rotatedEpoch])
    expect(latestAccess).toMatchObject({ status: 'ready', roomEpoch: rotatedEpoch })
  })
})
