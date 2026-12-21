/**
 * @jest-environment jsdom
 *
 * Two people typing in one note, and a third opening it, produced forty conflicted copies of that
 * note in fifteen seconds. Every one was "the server's version": a stored revision that was simply
 * an older state of the document all three were looking at, kept because its text was not the
 * editor's text.
 *
 * This mounts the real SuperEditor (its Lexical children stubbed) with a live shared document
 * registered for the note, and drives the two places that decide the matter:
 *  - a save says which state of the shared document its body is;
 *  - a retrieved revision that the live document provably contains is NOT copied, one that it
 *    does not contain yet is waited for, and one it never comes to contain still is.
 */
import { act, createElement } from 'react'
import * as Y from 'yjs'
import { registerAssistantSuperNoteLiveBridge } from '@/Assistant/assistantSuperNoteLiveBridge'
import { bindRoomTitle } from './Collaboration/CollaborationTitle'
import type { ChangeEditorFunction } from './Plugins/ChangeContentCallback/ChangeContentCallback'
import { createRoot, Root } from 'react-dom/client'
import { FeatureStatus, NoteType, PayloadEmitSource } from '@standardrednotes/snjs'
import type { CollaborationRoomAccessState } from './Collaboration/useCollaborationRoomAccess'
import type { NoteSaveFunctionParams } from '@/Controllers/NoteSyncController'

const nullPlugin = () => null

let mockCollaborationAccess: CollaborationRoomAccessState
let mockEditorOnChange: ((value: string, preview: string, bypassDebounce?: boolean) => void | Promise<void>) | undefined
let mockEditorPreparingRoom: boolean | undefined
let mockChangeEditor: ChangeEditorFunction | undefined
let mockEditorReadonly: boolean | undefined
let mockGatewayConfigured = true
let mockCollaborationKeyAvailable = true
const mockSessionUser = { uuid: 'user-uuid' }

jest.mock('./Collaboration/useCollaborationRoomAccess', () => ({
  useCollaborationRoomAccess: () => mockCollaborationAccess,
}))

jest.mock('./Collaboration/CollaborationKeyDerivation', () => ({
  resolveCollaborationKeySource: () => ({ available: mockCollaborationKeyAvailable }),
  resolveNoteEncryptionIdentity: (_application: unknown, note: { uuid: string }) => ({
    noteUuid: note.uuid,
    userUuid: 'user-uuid',
    sessionUser: mockSessionUser,
    sourceId: 'source-id',
    keySystemIdentifier: null,
    sharedVaultUuid: null,
  }),
  matchesNoteEncryptionIdentity: () => true,
}))

jest.mock('./BlocksEditorComposer', () => ({
  BlocksEditorComposer: ({ children }: { children?: React.ReactNode }) => createElement('div', null, children),
}))
jest.mock('./BlocksEditor', () => ({
  BlocksEditor: ({
    children,
    onChange,
    readonly,
    preparingRoom,
  }: {
    children?: React.ReactNode
    onChange?: typeof mockEditorOnChange
    readonly?: boolean
    preparingRoom?: boolean
  }) => {
    mockEditorPreparingRoom = preparingRoom
    mockEditorOnChange = onChange
    mockEditorReadonly = readonly
    return mockChangeEditor ? children : null
  },
}))
jest.mock('./Plugins/ItemSelectionPlugin/ItemSelectionPlugin', () => ({ ItemSelectionPlugin: nullPlugin }))
jest.mock('./Plugins/EncryptedFilePlugin/FilePlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/ItemBubblePlugin/ItemBubblePlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/NodeObserverPlugin/NodeObserverPlugin', () => ({ NodeObserverPlugin: nullPlugin }))
jest.mock('./Plugins/ChangeContentCallback/ChangeContentCallback', () => ({
  ...jest.requireActual('./Plugins/ChangeContentCallback/ChangeContentCallback'),
  ChangeContentCallbackPlugin: ({
    providerCallback,
  }: {
    providerCallback: (change: ChangeEditorFunction) => () => void
  }) => {
    const React = jest.requireActual('react')
    React.useEffect(() => mockChangeEditor && providerCallback(mockChangeEditor), [providerCallback])
    return null
  },
}))
jest.mock('./Plugins/GetMarkdownPlugin/GetMarkdownPlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/ReadonlyPlugin/ReadonlyPlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/AutoFocusPlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/BlockPickerPlugin/BlockPickerPlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/NoteFromSelectionPlugin', () => ({ NoteFromSelectionPlugin: nullPlugin }))
jest.mock('./SuperNoteMarkdownPreview', () => ({ SuperNoteMarkdownPreview: nullPlugin }))
jest.mock('@/Components/Modal/ModalOverlay', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('@/Hooks/usePreference', () => ({ useLocalPreference: () => [1, jest.fn()] }))

import { CollaborativeDocumentRegistry } from './Collaboration/CollaborativeDocumentRegistry'
import {
  COLLABORATION_REVISION_KEY,
  MAX_STAMP_DELETED_RUNS,
  createCollaborationRevisionStamp,
  fingerprintText,
  revisionStampCoversDocumentState,
  type CollaborationRevisionStamp,
} from './Collaboration/CollaborationRevisionStamp'
import { CollaborationStatusRegistry } from './Collaboration/CollaborationStatusRegistry'
import { CollaborationSaverRegistry } from './Collaboration/CollaborationSaverElection'
import { RETRIEVED_REVISION_MERGE_WAIT_MS, SuperEditor } from './SuperEditor'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }),
})

const NOTE_UUID = 'note-uuid'
const EPOCH = 'room_epoch_0000000000000001'

type TestNote = {
  userModifiedDate?: Date
  getAppDomainValue?(key: string): unknown
  uuid: string
  text: string
  title: string
  locked: boolean
  preview_plain: string
  preview_html: string
  serverUpdatedAtTimestamp: number
  user_uuid: string
  shared_vault_uuid?: string
  payload: { content: Record<string, unknown>; ejected(): { content: Record<string, unknown> } }
}

/** A revision of the note: its body, its server stamp, and optionally a collaboration stamp. */
function revision(text: string, serverUpdatedAtTimestamp: number, stamp?: CollaborationRevisionStamp): TestNote {
  const content: Record<string, unknown> = {
    noteType: NoteType.Super,
    text,
    title: 'Note',
    // As its author's save left it: the stamp, and the note's modified date of that same save.
    ...(stamp
      ? {
          appData: {
            'org.standardnotes.sn': {
              [COLLABORATION_REVISION_KEY]: stamp,
              client_updated_at: new Date(stamp.at).toISOString(),
            },
          },
        }
      : {}),
  }
  return {
    uuid: NOTE_UUID,
    text,
    title: 'Note',
    locked: false,
    preview_plain: '',
    preview_html: '',
    serverUpdatedAtTimestamp,
    user_uuid: 'user-uuid',
    payload: { content, ejected: () => ({ content }) },
  }
}

const noopDisposer = () => undefined
let currentNote: TestNote
let observeNote: ((note: TestNote, source: PayloadEmitSource) => void) | undefined
let save: jest.Mock
let duplicateItem: jest.Mock
let copies: TestNote[]
let unregisterDocument: (() => void) | undefined
/** What the live shared document holds: client id to number of operations. */
let liveVector: Map<number, number>
/** Which of those operations it has deleted: client id to [clock, length] runs. */
let liveDeleted: Map<number, Array<[number, number]>>
let documentListeners: Set<() => void>

const application = {
  platform: 'web',
  sockets: { hasConfiguredWebSocketUrl: () => mockGatewayConfigured },
  sessions: {
    isSignedIn: () => true,
    getUser: () => mockSessionUser,
    isCurrentSessionReadOnly: () => false,
  },
  items: {
    findItem: (uuid: string) => copies.find((copy) => copy.uuid === uuid) ?? currentNote,
    conflictsOf: () => copies,
    getItems: () => [],
    streamItems: () => noopDisposer,
  },
  mutator: {
    duplicateItem: (...parameters: unknown[]) => duplicateItem(...parameters),
    changeItem: () => Promise.resolve(),
    deleteItem: () => Promise.resolve(),
  },
  vaults: { getItemVault: () => undefined },
  vaultUsers: { isCurrentUserReadonlyVaultMember: () => false },
  isAuthorizedToRenderItem: () => true,
  encryption: { getRootKey: () => ({ masterKey: 'master' }) },
  features: { getFeatureStatus: () => FeatureStatus.Entitled },
  addEventObserver: () => noopDisposer,
  commands: { addWithShortcut: () => noopDisposer },
  actions: { addPayloadRequestHandler: () => noopDisposer },
  keyboardService: {
    addCommandHandler: () => noopDisposer,
    registerExternalKeyboardShortcutHelpItem: () => noopDisposer,
    registerExternalKeyboardShortcutHelpItems: () => noopDisposer,
  },
  itemControllerGroup: { activeItemViewController: undefined, markVisibleChecklistControllerReady: () => undefined },
  notifyWebEvent: () => undefined,
  sync: {
    sync: () => Promise.resolve(),
    persistPayloads: () => Promise.resolve(),
    getFullContentPayload: () => Promise.resolve(undefined),
  },
}

let container: HTMLElement
let root: Root

const liveRoom = (): CollaborationRoomAccessState =>
  ({
    status: 'ready',
    sourceId: 'source-id',
    userUuid: 'user-uuid',
    sessionUser: mockSessionUser,
    roomKey: 'room-key',
    roomEpoch: EPOCH,
    username: 'user',
    initialEditorState: 'existing body',
    providerOwnsCanonicalState: true,
    editorLease: {
      requestId: 'lease-1',
      shouldBootstrap: false,
      roomEpoch: EPOCH,
      validateAttachment: () => true,
      isAttached: () => true,
      release: () => undefined,
    },
  }) as unknown as CollaborationRoomAccessState

const renderEditor = async (): Promise<void> => {
  // Lexical/provider children are stubbed in this suite. Model their established
  // authoritative saver contract so explicit editor changes use the real save path.
  if (mockCollaborationAccess.status === 'ready') {
    CollaborationSaverRegistry.set(NOTE_UUID, {
      active: true,
      isSaver: true,
      paused: false,
      leaseId: 'lease-1',
      saverLeaseId: 'lease-1',
      saveRequest: 0,
      saveFence: { room: NOTE_UUID, token: 'a'.repeat(64) },
    })
  }
  const controller = {
    item: currentNote,
    isTemplateNote: false,
    editorHasPendingChanges: () => false,
    flushEditorSerialize: () => undefined,
    registerEditorDurabilityFlush: () => noopDisposer,
    registerEditorFlush: () => noopDisposer,
    addNoteInnerValueChangeObserver: (observer: typeof observeNote) => {
      observeNote = observer
      return noopDisposer
    },
    saveAndAwaitLocalPropagation: (...parameters: unknown[]) => save(...parameters),
    flushAndAwaitPendingSaveStrict: () => Promise.resolve(),
  }
  await act(async () => {
    root.render(
      createElement(SuperEditor, {
        application: application as never,
        controller: controller as never,
        linkingController: { reconcileEditorReferenceChanges: () => Promise.resolve() } as never,
        filesController: {} as never,
        spellcheck: true,
      }),
    )
  })
  // Initial saver serialization is covered by election tests. Each scenario here
  // starts after that bootstrap and inspects its own subsequent body mutation.
  save.mockClear()
}

/** Register the live shared document the collaboration plugin would have registered. */
const registerLiveDocument = (
  options: { epoch?: string; ready?: boolean | (() => boolean); retained?: boolean } = {},
): void => {
  const ready = typeof options.ready === 'function' ? options.ready : () => options.ready !== false
  unregisterDocument?.()
  unregisterDocument = CollaborativeDocumentRegistry.set(NOTE_UUID, {
    epoch: options.epoch ?? EPOCH,
    state: () => (ready() ? { stateVector: liveVector, deleted: liveDeleted } : undefined),
    retainedState: () => (options.retained ? { stateVector: liveVector, deleted: liveDeleted } : undefined),
    subscribe: (listener) => {
      documentListeners.add(listener)
      return () => documentListeners.delete(listener)
    },
  })
}

/**
 * What the editor does when its content changes. The handler is async, so it is awaited inside
 * the act: an act whose callback returns a promise that nobody awaits never closes, and every
 * later render in the file silently does nothing.
 */
const typeIntoEditor = async (text: string): Promise<void> => {
  await act(async () => {
    await mockEditorOnChange?.(text, 'preview')
  })
}

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

/** The server's revision arrives through sync, as the item store delivers it to the editor. */
const retrieve = async (incoming: TestNote): Promise<void> => {
  currentNote = incoming
  act(() => observeNote?.(incoming, PayloadEmitSource.RemoteRetrieved))
  await settle()
}

beforeEach(() => {
  jest.useFakeTimers()
  mockCollaborationAccess = liveRoom()
  mockEditorOnChange = undefined
  mockEditorReadonly = undefined
  mockEditorPreparingRoom = undefined
  mockGatewayConfigured = true
  mockCollaborationKeyAvailable = true
  observeNote = undefined
  save = jest.fn(() => Promise.resolve())
  duplicateItem = jest.fn(() =>
    Promise.resolve({ uuid: 'copy', duplicate_of: NOTE_UUID, conflictOf: NOTE_UUID, payload: { content: {} } }),
  )
  currentNote = revision('existing body', 1)
  copies = []
  liveVector = new Map([
    [1, 10],
    [2, 7],
  ])
  liveDeleted = new Map()
  documentListeners = new Set()
  CollaborationStatusRegistry.clearRoom(NOTE_UUID)
  CollaborationSaverRegistry.clear(NOTE_UUID, 'lease-1')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

describe('shared note preparation protects the editor before the provider mounts', () => {
  it('keeps an eligible shared note read-only through preparation and retries', async () => {
    currentNote.shared_vault_uuid = 'shared-vault'
    mockCollaborationAccess = { status: 'preparing' }
    await renderEditor()
    expect(mockEditorPreparingRoom).toBe(true)
    expect(mockEditorReadonly).toBe(true)
    expect(CollaborationStatusRegistry.getState(NOTE_UUID)?.status).toEqual({ kind: 'preparing', readonly: true })
    await typeIntoEditor('an early callback cannot replace the canonical body')
    expect(save).not.toHaveBeenCalled()

    mockCollaborationAccess = { status: 'disabled', reason: 'Relay unavailable', retriesExhausted: true }
    await renderEditor()
    expect(mockEditorReadonly).toBe(true)
    expect(CollaborationStatusRegistry.getState(NOTE_UUID)?.status).toMatchObject({ readonly: true })
    await typeIntoEditor('retrying cannot fall back to an ordinary write')
    expect(save).not.toHaveBeenCalled()

    mockCollaborationAccess = liveRoom()
    await renderEditor()
    expect(mockEditorReadonly).toBe(false)
    await typeIntoEditor('the authoritative editor can now save')
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('waits for canonical startup on eligible private notes, then allows ordinary editing if collaboration is unavailable', async () => {
    mockCollaborationAccess = { status: 'preparing' }
    await renderEditor()
    expect(mockEditorPreparingRoom).toBe(true)
    expect(mockEditorReadonly).toBe(true)
    mockCollaborationAccess = { status: 'disabled', reason: 'Relay unavailable' }
    await renderEditor()
    expect(mockEditorPreparingRoom).toBe(false)
    expect(mockEditorReadonly).toBe(false)
    await typeIntoEditor('ordinary authoring')
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0].bypassDebouncer).toBe(false)
  })

  it('keeps shared notes editable on deployments without a gateway', async () => {
    currentNote.shared_vault_uuid = 'shared-vault'
    mockGatewayConfigured = false
    mockCollaborationAccess = { status: 'disabled', reason: 'No gateway configured' }
    await renderEditor()
    expect(mockEditorReadonly).toBe(false)
    await typeIntoEditor('ordinary encrypted persistence')
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('rejects a queued ordinary mutation once the shared joining guard becomes active', async () => {
    currentNote.shared_vault_uuid = 'shared-vault'
    mockGatewayConfigured = false
    mockCollaborationAccess = { status: 'preparing' }
    await renderEditor()
    const oldChange = mockEditorOnChange
    await typeIntoEditor('queued before joining')
    const canSave = save.mock.calls[0][0].canSave as () => boolean
    expect(canSave()).toBe(true)
    mockGatewayConfigured = true
    await renderEditor()
    expect(canSave()).toBe(false)
    await act(async () => oldChange?.('late unmount serialization', '', true))
    expect(save).not.toHaveBeenCalled()
  })
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  unregisterDocument?.()
  unregisterDocument = undefined
  CollaborationStatusRegistry.clearRoom(NOTE_UUID)
  CollaborationSaverRegistry.clear(NOTE_UUID, 'lease-1')
  jest.useRealTimers()
})

describe('a save from a collaborative editor says which state of the shared document it is', () => {
  /** Resolve the captured stamp when the queued save is ready to persist it. */
  const stampWrittenBy = (call: unknown[]): CollaborationRevisionStamp | undefined => {
    const parameters = call[0] as NoteSaveFunctionParams
    expect(parameters.collaborationRevision).toEqual(expect.any(Function))
    return parameters.collaborationRevision?.()
  }

  it('stamps the body with the room epoch and the document state it was serialized from', async () => {
    registerLiveDocument()
    await renderEditor()
    // Precondition: the editor is mounted and would save a change at all.
    expect(mockEditorOnChange).toEqual(expect.any(Function))

    await typeIntoEditor('the body as typed')

    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0]).toMatchObject({
      text: 'the body as typed',
      isUserModified: true,
      bypassDebouncer: true,
    })
    expect(stampWrittenBy(save.mock.calls[0])).toEqual({
      v: 1,
      epoch: EPOCH,
      sv: [
        [1, 10],
        [2, 7],
      ],
      ds: [],
      text: fingerprintText('the body as typed'),
      at: Date.now(),
    })
  })

  it('stamps what the document has deleted as well as what it holds', async () => {
    liveDeleted = new Map([
      [
        1,
        [
          [2, 3],
          [8, 1],
        ],
      ],
    ])
    registerLiveDocument()
    await renderEditor()

    await typeIntoEditor('a body with two things removed')

    expect(stampWrittenBy(save.mock.calls[0])).toMatchObject({ ds: [[1, [2, 3, 3, 1]]] })
  })

  it('removes the stamp when the document has more deleted runs than a stamp may carry', async () => {
    liveVector = new Map([[1, (MAX_STAMP_DELETED_RUNS + 1) * 2]])
    liveDeleted = new Map([
      [1, Array.from({ length: MAX_STAMP_DELETED_RUNS + 1 }, (_, index) => [index * 2, 1] as [number, number])],
    ])
    registerLiveDocument()
    await renderEditor()

    await typeIntoEditor('a body from a very long session')

    // No proof is better than half of one: the revision will be copied as it always was.
    expect(stampWrittenBy(save.mock.calls[0])).toBeUndefined()
  })

  it('removes the stamp when no live document stands behind the body', async () => {
    await renderEditor()

    await typeIntoEditor('typed with no shared document')

    // Not "writes nothing": an earlier stamp left beside this body would vouch for it.
    expect(stampWrittenBy(save.mock.calls[0])).toBeUndefined()
  })

  it('removes the stamp while the document has not established its state', async () => {
    registerLiveDocument({ ready: false })
    await renderEditor()

    await typeIntoEditor('typed before a peer copy arrived')

    expect(stampWrittenBy(save.mock.calls[0])).toBeUndefined()
  })

  it('stamps the captured serialized snapshot without acknowledging intervening unsaved edits', async () => {
    registerLiveDocument()
    await renderEditor()

    await typeIntoEditor('the body as typed')
    // The later mutation must retain a copied vector even if the source map is
    // changed in place by local/peer operations after this body was serialized.
    liveVector.set(1, 11)
    liveVector.set(2, 9)

    const stamped = stampWrittenBy(save.mock.calls[0]) as CollaborationRevisionStamp
    expect(stamped).toMatchObject({
      sv: [
        [1, 10],
        [2, 7],
      ],
      text: fingerprintText('the body as typed'),
    })
    expect(revisionStampCoversDocumentState(stamped, { stateVector: liveVector, deleted: liveDeleted })).toBe(false)
  })

  it('removes the stamp when the document was replaced between the serialization and the save', async () => {
    registerLiveDocument()
    await renderEditor()

    await typeIntoEditor('typed into the first document')
    // A remount: another document now stands for the room, and it was not built from this body.
    registerLiveDocument()

    expect(stampWrittenBy(save.mock.calls[0])).toBeUndefined()
  })

  it('removes the stamp when the body was serialized before the document established its state', async () => {
    let established = false
    registerLiveDocument({ ready: () => established })
    await renderEditor()

    await typeIntoEditor('what the editor held before a peer copy arrived')
    established = true

    // The document is established by the time of the save, but this body was not made from it.
    expect(stampWrittenBy(save.mock.calls[0])).toBeUndefined()
  })

  it('retains the captured proof when the same established document loses current readiness before mutation', async () => {
    let established = true
    registerLiveDocument({ ready: () => established })
    await renderEditor()

    await typeIntoEditor('typed just before the room was lost')
    established = false

    expect(stampWrittenBy(save.mock.calls[0])).toMatchObject({
      epoch: EPOCH,
      sv: [
        [1, 10],
        [2, 7],
      ],
    })
  })
})

describe('a retrieved revision of a note that is open in a live shared document', () => {
  const body = (text: string, version?: number) =>
    JSON.stringify({
      root: { type: 'root', version, children: [{ type: 'paragraph', children: [{ type: 'text', text }] }] },
    })

  function stored(note: TestNote) {
    const snapshot = {
      uuid: note.uuid,
      content: note.payload.content,
      created_at: new Date(0),
      updated_at: new Date(0),
    }
    return { ...note, payloadRepresentation: () => snapshot }
  }

  function conflict(text: string) {
    const copy = stored({ ...revision(text, 2), uuid: 'copy' })
    copy.payload.content.conflict_of = NOTE_UUID
    return { ...copy, duplicate_of: NOTE_UUID, conflictOf: NOTE_UUID }
  }

  it('reuses an existing conflict on retry while still trying to restore the live branch', async () => {
    registerLiveDocument()
    await renderEditor()
    await typeIntoEditor(body('local'))
    copies.push(conflict(body('incoming', 1)))
    const restore = jest.spyOn(application.mutator, 'changeItem')
    try {
      await retrieve(revision(body('incoming'), 2))
      expect(duplicateItem).not.toHaveBeenCalled()
      expect(restore).toHaveBeenCalled()
    } finally {
      restore.mockRestore()
    }
  })

  it.each(['trashed', 'edited', 'other vault', 'renamed'])('does not reuse a %s conflict', async (reason) => {
    registerLiveDocument()
    await renderEditor()
    await typeIntoEditor(body('local'))
    const copy = conflict(body(reason === 'edited' ? 'edited' : 'incoming'))
    if (reason === 'trashed') {
      Object.assign(copy, { trashed: true })
    }
    if (reason === 'other vault') {
      copy.shared_vault_uuid = 'other'
    }
    if (reason === 'renamed') {
      copy.payload.content.title = 'other'
    }
    copies.push(copy)
    await retrieve(revision(body('incoming'), 2))
    expect(duplicateItem).toHaveBeenCalledTimes(1)
  })

  it.each([
    { protected: true },
    { spellcheck: false },
    { appData: { 'org.standardnotes.sn': { pinned: true } } },
    { appData: { 'other.app': { important: 'value' } } },
    { references: [{ uuid: 'reference' }] },
  ])('preserves metadata differences in an otherwise matching branch %#', async (metadata) => {
    registerLiveDocument()
    await renderEditor()
    await typeIntoEditor(body('local'))
    copies.push(conflict(body('incoming')))
    const incoming = revision(body('incoming'), 2)
    Object.assign(incoming.payload.content, metadata)
    await retrieve(incoming)
    expect(duplicateItem).toHaveBeenCalledTimes(1)
    expect(duplicateItem.mock.calls[0][2]).toMatchObject(metadata)
  })

  it.each(['primary', 'incoming', 'neither', 'different metadata'])(
    'after failed restores only rescues content missing from both notes (%s)',
    async (match) => {
      registerLiveDocument()
      await renderEditor()
      await typeIntoEditor(body('local'))
      const incoming = stored(revision(body('incoming'), 2))
      const copy = conflict(body('incoming'))
      const persist = jest.spyOn(application.sync, 'persistPayloads')
      duplicateItem.mockImplementationOnce(async () => {
        copies.push(copy)
        if (match === 'primary') {
          currentNote = stored(revision(body('local', 1), 2))
        }
        if (match === 'different metadata') {
          currentNote = stored(revision(body('new primary'), 3))
          currentNote.payload.content.spellcheck = false
        }
        if (match === 'incoming' || match === 'different metadata') {
          await mockEditorOnChange?.(body('incoming', 1), 'preview')
        }
        return copy
      })
      try {
        await retrieve(incoming)
        const needsCopy = match === 'neither' || match === 'different metadata'
        expect(duplicateItem).toHaveBeenCalledTimes(needsCopy ? 2 : 1)
        if (!needsCopy) {
          expect(persist).toHaveBeenCalled()
        }
      } finally {
        persist.mockRestore()
      }
    },
  )

  it.each([
    'MCP',
    'assistant',
    'assistant body',
    'assistant rename',
    'assistant room',
    'assistant stale',
    'assistant divergent',
  ])('checks the fenced saver and writer clock for %s', async (scenario) => {
    registerLiveDocument()
    const doc = new Y.Doc()
    const binding = bindRoomTitle(
      application as never,
      NOTE_UUID,
      () => 'lease-1',
      doc,
      () => true,
      () => true,
      jest.fn(),
    )
    let liveText = 'existing body'
    const unregister = registerAssistantSuperNoteLiveBridge(NOTE_UUID, {
      matchesBody: (text) => text === liveText,
      read: jest.fn(),
      preparePatch: jest.fn(),
    })
    const replace = jest.fn((text: string, done?: () => void) => {
      liveText = text
      done?.()
      void mockEditorOnChange?.(text, 'preview', true)
    })
    mockChangeEditor = replace
    try {
      await renderEditor()
      const writerTime = new Date(Date.now() - 3_600_000)
      const entry = {
        id: 'mcp-operation',
        tool: 'notes.update',
        changeTitle: 'Edit note',
        createdAt: writerTime.toISOString(),
      }
      const receipt = {
        id: 'remote-operation',
        at: writerTime.getTime(),
        body: scenario !== 'assistant rename',
        title: scenario !== 'assistant body',
        roomEdit: scenario === 'assistant room',
      }
      const text = receipt.body ? 'edited' : 'existing body'
      const field = scenario === 'MCP' ? 'mcpChanges:v1' : 'assistantReceipt:v1'
      const incoming = {
        ...revision(text, scenario === 'assistant stale' ? 1 : 2),
        title: receipt.title ? 'Renamed' : 'Note',
        userModifiedDate: writerTime,
        getAppDomainValue: (key: string) => {
          if (receipt.roomEdit && key === 'mcpChanges:v1') {
            return [entry]
          }
          return key === field ? (scenario === 'MCP' ? [entry] : receipt) : undefined
        },
      }
      if (scenario === 'assistant divergent') {
        liveText = 'local typing'
        await typeIntoEditor(liveText)
      }
      await retrieve(incoming)
      if (receipt.roomEdit || scenario === 'assistant stale' || scenario === 'assistant divergent') {
        expect(replace).not.toHaveBeenCalled()
        expect(doc.getMap('sn-note-title').has('value')).toBe(false)
        if (scenario === 'assistant divergent') {
          expect(duplicateItem).toHaveBeenCalled()
        }
        return
      }
      await retrieve(incoming)
      expect(replace).toHaveBeenCalledTimes(receipt.body ? 1 : 0)
      expect(doc.getMap('sn-note-title').get('value')).toBe(receipt.title ? 'Renamed' : undefined)
      if (receipt.body) {
        expect(save).toHaveBeenCalledWith(expect.objectContaining({ text }))
      }
      if (scenario === 'assistant') {
        const undo = { ...receipt, id: 'undo' }
        await retrieve({
          ...revision('existing body', 3),
          userModifiedDate: writerTime,
          getAppDomainValue: (key: string) => (key === field ? undo : undefined),
        })
        expect(replace).toHaveBeenCalledTimes(2)
        expect(liveText).toBe('existing body')
        expect(doc.getMap('sn-note-title').get('value')).toBe('Note')
      }
      expect(duplicateItem).not.toHaveBeenCalled()
    } finally {
      mockChangeEditor = undefined
      binding.dispose()
      doc.destroy()
      unregister()
    }
  })

  const stampAt = (
    vector: Array<[number, number]>,
    text: string,
    epoch = EPOCH,
    deleted: Array<[number, Array<[number, number]>]> = [],
  ): CollaborationRevisionStamp =>
    createCollaborationRevisionStamp(
      epoch,
      { stateVector: new Map(vector), deleted: new Map(deleted) },
      text,
      Date.now(),
    ) as CollaborationRevisionStamp

  it('is NOT kept as a conflicted copy when the live document already contains it', async () => {
    registerLiveDocument()
    await renderEditor()
    await typeIntoEditor('what the editor shows now')

    // Somebody's save from a second ago: an older state of this same document.
    const older = 'what everybody saw a second ago'
    await retrieve(
      revision(
        older,
        2,
        stampAt(
          [
            [1, 8],
            [2, 7],
          ],
          older,
        ),
      ),
    )
    act(() => {
      jest.advanceTimersByTime(RETRIEVED_REVISION_MERGE_WAIT_MS * 2)
    })
    await settle()

    expect(duplicateItem).not.toHaveBeenCalled()
  })

  it('does not copy an already merged revision while the established document is reconnecting', async () => {
    let ready = true
    registerLiveDocument({ ready: () => ready, retained: true })
    await renderEditor()
    await typeIntoEditor('the latest merged body')
    ready = false
    const older = 'an earlier saved body'
    await retrieve(
      revision(
        older,
        2,
        stampAt(
          [
            [1, 8],
            [2, 7],
          ],
          older,
        ),
      ),
    )
    act(() => {
      jest.advanceTimersByTime(RETRIEVED_REVISION_MERGE_WAIT_MS * 2)
    })
    await settle()
    expect(duplicateItem).not.toHaveBeenCalled()
    expect(documentListeners.size).toBe(0)
  })

  it('waits for the relay when the revision holds operations the room has not received, then makes no copy', async () => {
    registerLiveDocument()
    await renderEditor()
    await typeIntoEditor('what the editor shows now')

    // Its author was offline: the stored revision arrives before the operations behind it.
    const offline = 'written while offline'
    await retrieve(
      revision(
        offline,
        2,
        stampAt(
          [
            [1, 12],
            [2, 7],
          ],
          offline,
        ),
      ),
    )
    act(() => {
      jest.advanceTimersByTime(RETRIEVED_REVISION_MERGE_WAIT_MS - 1_000)
    })
    await settle()
    // Still undecided: neither copied nor dismissed.
    expect(duplicateItem).not.toHaveBeenCalled()
    expect(documentListeners.size).toBeGreaterThan(0)

    // The author rejoins and the relay delivers the difference.
    liveVector = new Map([
      [1, 12],
      [2, 7],
    ])
    act(() => documentListeners.forEach((listener) => listener()))
    await settle()
    act(() => {
      jest.advanceTimersByTime(RETRIEVED_REVISION_MERGE_WAIT_MS * 2)
    })
    await settle()

    expect(duplicateItem).not.toHaveBeenCalled()
  })

  it('skips the conflict when the live body catches up during the relay wait despite distinct Yjs histories', async () => {
    registerLiveDocument()
    await renderEditor()
    await typeIntoEditor('old body')
    const incoming = body('same content')
    await retrieve(
      revision(
        incoming,
        2,
        stampAt(
          [
            [1, 12],
            [2, 7],
          ],
          incoming,
        ),
      ),
    )
    await typeIntoEditor(body('same content', 1))
    act(() => {
      jest.advanceTimersByTime(RETRIEVED_REVISION_MERGE_WAIT_MS)
    })
    await settle()
    expect(duplicateItem).not.toHaveBeenCalled()
  })

  it('IS kept as a conflicted copy when the operations never arrive', async () => {
    registerLiveDocument()
    await renderEditor()
    await typeIntoEditor('what the editor shows now')

    const lost = 'written by someone who is gone'
    const incoming = revision(
      lost,
      2,
      stampAt(
        [
          [1, 12],
          [2, 7],
        ],
        lost,
      ),
    )
    await retrieve(incoming)
    act(() => {
      jest.advanceTimersByTime(RETRIEVED_REVISION_MERGE_WAIT_MS - 1)
    })
    await settle()
    expect(duplicateItem).not.toHaveBeenCalled()

    act(() => {
      jest.advanceTimersByTime(1)
    })
    await settle()

    expect(duplicateItem).toHaveBeenCalledTimes(1)
    expect(duplicateItem.mock.calls[0][1]).toBe(true)
    expect(duplicateItem.mock.calls[0][2]).toMatchObject({ text: lost })
  })

  /**
   * TODAY'S OUTCOME for the person who was out of the room and ONLY deleted. Their revision holds
   * no operation the live document lacks -- a deletion is not one -- so the state vector alone
   * would call it an older state of the document, make no copy, and let the next save put the
   * deleted text back with nothing to show for it. The delete set says otherwise: the revision
   * is kept as a conflicted copy, exactly as it was before stamps existed.
   *
   * This is the test for the slice that stores the shared document in the note to flip: with
   * the document's state at hand the deletion can be APPLIED, and no copy is needed.
   */
  it('IS kept as a conflicted copy when its author only deleted while away and the deletion never arrives', async () => {
    registerLiveDocument()
    await renderEditor()
    await typeIntoEditor('Keep this. Remove this.')

    const withoutTheSentence = 'Keep this.'
    const incoming = revision(
      withoutTheSentence,
      2,
      // The very same vector the live document has; three of client 1's operations deleted.
      stampAt(
        [
          [1, 10],
          [2, 7],
        ],
        withoutTheSentence,
        EPOCH,
        [[1, [[4, 3]]]],
      ),
    )
    await retrieve(incoming)
    act(() => {
      jest.advanceTimersByTime(RETRIEVED_REVISION_MERGE_WAIT_MS - 1)
    })
    await settle()
    // Not judged covered on sight, although nothing in its vector is ahead of the document.
    expect(duplicateItem).not.toHaveBeenCalled()

    act(() => {
      jest.advanceTimersByTime(1)
    })
    await settle()

    expect(duplicateItem).toHaveBeenCalledTimes(1)
    expect(duplicateItem.mock.calls[0][2]).toMatchObject({ text: withoutTheSentence })
  })

  it('makes no copy of a deletion-only revision once the deletion has reached the live document', async () => {
    registerLiveDocument()
    await renderEditor()
    await typeIntoEditor('Keep this. Remove this.')

    const withoutTheSentence = 'Keep this.'
    await retrieve(
      revision(
        withoutTheSentence,
        2,
        stampAt(
          [
            [1, 10],
            [2, 7],
          ],
          withoutTheSentence,
          EPOCH,
          [[1, [[4, 3]]]],
        ),
      ),
    )
    act(() => {
      jest.advanceTimersByTime(1_000)
    })
    await settle()
    expect(duplicateItem).not.toHaveBeenCalled()

    // Its author rejoins and the relay delivers the deletion (and one they made since).
    liveDeleted = new Map([[1, [[4, 5]]]])
    act(() => documentListeners.forEach((listener) => listener()))
    await settle()
    act(() => {
      jest.advanceTimersByTime(RETRIEVED_REVISION_MERGE_WAIT_MS * 2)
    })
    await settle()

    expect(duplicateItem).not.toHaveBeenCalled()
  })

  it('is kept as a conflicted copy at once when something wrote the note after the save that stamped it', async () => {
    registerLiveDocument()
    await renderEditor()
    await typeIntoEditor('what the editor shows now')

    // An older build restores this revision from history: the old body comes back WITH the stamp
    // it was saved with, and only the note's modified date says that this is a new decision.
    const restored = 'what the note said on Tuesday'
    const incoming = revision(
      restored,
      2,
      stampAt(
        [
          [1, 8],
          [2, 7],
        ],
        restored,
      ),
    )
    const domain = (incoming.payload.content.appData as Record<string, Record<string, unknown>>)['org.standardnotes.sn']
    domain.client_updated_at = new Date(Date.now() + 60_000).toISOString()
    await retrieve(incoming)

    // The live document covers every operation in it, and that is exactly why it must not be
    // absorbed: a restore is a decision to go back, not an older state arriving late.
    expect(duplicateItem).toHaveBeenCalledTimes(1)
    expect(duplicateItem.mock.calls[0][2]).toMatchObject({ text: restored })
  })

  it.each([
    ['carries no stamp', (text: string) => revision(text, 2)],
    [
      'belongs to a document from before the room was rebuilt',
      (text: string) => revision(text, 2, stampAt([[1, 8]], text, 'room_epoch_0000000000000002')),
    ],
    [
      'has a body that was rewritten after it was stamped',
      (text: string) => revision(text, 2, stampAt([[1, 8]], 'the body the stamp was written with')),
    ],
  ])('is kept as a conflicted copy at once when it %s', async (_name, build) => {
    registerLiveDocument()
    await renderEditor()
    await typeIntoEditor('what the editor shows now')

    await retrieve(build('a body nothing proves the document contains'))

    expect(duplicateItem).toHaveBeenCalledTimes(1)
  })
})
