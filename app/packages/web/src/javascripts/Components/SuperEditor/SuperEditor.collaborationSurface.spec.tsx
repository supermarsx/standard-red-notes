/** @jest-environment jsdom */
/**
 * Initial room preparation mounts one empty composer, then hydrates it from
 * canonical state. Established recovery and unavailable rooms keep readable
 * editor surfaces; session and lease changes retain their remount fences.
 */
import { act, createElement, ReactNode } from 'react'
import { createRoot, Root } from 'react-dom/client'
import type { CollaborationRoomAccessState } from './Collaboration/useCollaborationRoomAccess'

const nullPlugin = () => null

const mockSessionUser = { uuid: 'user-uuid' }
let mockSourceId = 'source-id'
let mockCollaborationAccess: CollaborationRoomAccessState

jest.mock('./Collaboration/useCollaborationRoomAccess', () => ({
  useCollaborationRoomAccess: () => mockCollaborationAccess,
}))

jest.mock('./Collaboration/CollaborationKeyDerivation', () => ({
  resolveNoteEncryptionIdentity: (_application: unknown, note: { uuid: string }) => ({
    noteUuid: note.uuid,
    userUuid: 'user-uuid',
    sessionUser: mockSessionUser,
    sourceId: mockSourceId,
    keySystemIdentifier: null,
    sharedVaultUuid: null,
  }),
  matchesNoteEncryptionIdentity: () => true,
}))

jest.mock('./BlocksEditorComposer', () => ({
  BlocksEditorComposer: ({ children, collaborating }: { children?: ReactNode; collaborating?: boolean }) =>
    createElement(
      'div',
      { 'data-testid': 'blocks-editor-composer', 'data-collaborating': String(collaborating) },
      children,
    ),
}))
jest.mock('./BlocksEditor', () => ({
  BlocksEditor: ({
    readonly,
    preparingRoom,
    retainToolbar,
  }: {
    readonly?: boolean
    preparingRoom?: boolean
    retainToolbar?: boolean
  }) =>
    createElement(
      'div',
      { 'data-testid': 'editor-shell', 'data-retain-toolbar': String(retainToolbar) },
      preparingRoom
        ? createElement('div', { role: 'status' }, 'Loading encrypted note…')
        : createElement('div', { 'data-testid': 'blocks-editor', 'data-readonly': String(readonly) }),
    ),
}))
jest.mock('./Plugins/ItemSelectionPlugin/ItemSelectionPlugin', () => ({ ItemSelectionPlugin: nullPlugin }))
jest.mock('./Plugins/EncryptedFilePlugin/FilePlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/ItemBubblePlugin/ItemBubblePlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/NodeObserverPlugin/NodeObserverPlugin', () => ({ NodeObserverPlugin: nullPlugin }))
jest.mock('./Plugins/ChangeContentCallback/ChangeContentCallback', () => ({
  ChangeContentCallbackPlugin: nullPlugin,
  registerLatestChangeEditorFunction: () => undefined,
}))
jest.mock('./Plugins/GetMarkdownPlugin/GetMarkdownPlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/ReadonlyPlugin/ReadonlyPlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/AutoFocusPlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/BlockPickerPlugin/BlockPickerPlugin', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('./Plugins/NoteFromSelectionPlugin', () => ({ NoteFromSelectionPlugin: nullPlugin }))
jest.mock('./SuperNoteMarkdownPreview', () => ({ SuperNoteMarkdownPreview: nullPlugin }))
jest.mock('@/Components/Modal/ModalOverlay', () => ({ __esModule: true, default: nullPlugin }))
jest.mock('@/Hooks/usePreference', () => ({ useLocalPreference: () => [1, jest.fn()] }))

import { CollaborationStatusRegistry } from './Collaboration/CollaborationStatusRegistry'
import { SuperEditor } from './SuperEditor'
import { CollaborationSaverRegistry } from './Collaboration/CollaborationSaverElection'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// jsdom has no matchMedia; the editor's responsive font-size hook needs one.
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

const note = {
  uuid: NOTE_UUID,
  text: 'existing body',
  title: 'Note',
  locked: false,
  preview_plain: '',
  preview_html: '',
  serverUpdatedAtTimestamp: 1,
  user_uuid: 'user-uuid',
  payload: { content: {} },
}

const noopDisposer = () => undefined

const application = {
  platform: 'web',
  sockets: { hasConfiguredWebSocketUrl: () => true },
  sessions: {
    isSignedIn: () => true,
    getUser: () => mockSessionUser,
    isCurrentSessionReadOnly: () => false,
  },
  items: { findItem: () => note, streamItems: () => noopDisposer },
  vaults: { getItemVault: () => undefined },
  vaultUsers: { isCurrentUserReadonlyVaultMember: () => false },
  isAuthorizedToRenderItem: () => true,
  encryption: { getRootKey: () => ({ masterKey: 'master' }) },
  features: { getFeatureStatus: () => 'Entitled' },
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
  sync: { sync: () => Promise.resolve() },
}

const controller = {
  item: note,
  isTemplateNote: false,
  editorHasPendingChanges: () => false,
  flushEditorSerialize: () => undefined,
  registerEditorDurabilityFlush: () => noopDisposer,
  registerEditorFlush: () => noopDisposer,
  addNoteInnerValueChangeObserver: () => noopDisposer,
  saveAndAwaitLocalPropagation: () => Promise.resolve(),
  flushAndAwaitPendingSaveStrict: () => Promise.resolve(),
}

let container: HTMLElement
let root: Root

const renderEditor = async (): Promise<void> => {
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
}

beforeEach(() => {
  mockCollaborationAccess = { status: 'preparing' }
  mockSourceId = 'source-id'
  CollaborationStatusRegistry.clearRoom(NOTE_UUID)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  CollaborationSaverRegistry.clear(NOTE_UUID, 'lease')
  container.remove()
  CollaborationStatusRegistry.clearRoom(NOTE_UUID)
})

const composer = (): Element | null => container.querySelector('[data-testid="blocks-editor-composer"]')

describe('the editing surface survives every collaboration state', () => {
  /**
   * Exhaustive over `CollaborationRoomAccessState`. `ready` appears twice on
   * purpose: an authorized room that has not produced a lease and initial state
   * is a DIFFERENT render path from a fully live one, and it is the path a
   * half-working gateway parks on.
   */
  const states: Array<[string, CollaborationRoomAccessState]> = [
    ['preparing', { status: 'preparing' }],
    ['disabled', { status: 'disabled', reason: 'Live collaboration is offline.' } as CollaborationRoomAccessState],
    ['ready but still settling (no lease)', { status: 'ready' } as CollaborationRoomAccessState],
    [
      'ready with a lease',
      {
        status: 'ready',
        sourceId: 'source-id',
        userUuid: 'user-uuid',
        sessionUser: mockSessionUser,
        roomKey: 'room-key',
        roomEpoch: 'epoch',
        username: 'user',
        initialEditorState: 'body',
        editorLease: { requestId: 'lease-1', shouldBootstrap: false },
      } as unknown as CollaborationRoomAccessState,
    ],
  ]

  it.each(states)('renders the editor while collaboration is %s', async (_name, state) => {
    mockCollaborationAccess = state

    await renderEditor()

    expect(composer()).not.toBeNull()
    expect(Boolean(container.querySelector('[data-testid="blocks-editor"]'))).toBe(state.status !== 'preparing')
  })

  it('keeps the editor for a "preparing" that NEVER settles', async () => {
    mockCollaborationAccess = { status: 'preparing' }

    await renderEditor()

    // Re-render repeatedly without the status ever resolving — the deployment
    // where the gateway answers 503 SYNC_DISABLED and preparation never
    // completes. The editing surface must survive indefinitely.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await renderEditor()
      expect(composer()).not.toBeNull()
    }

    expect(container.textContent).not.toContain('Preparing encrypted collaboration')
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Loading encrypted note…')
  })

  it('never renders the removed "Preparing encrypted collaboration" takeover', async () => {
    mockCollaborationAccess = { status: 'preparing' }

    await renderEditor()

    expect(container.textContent).not.toContain('Preparing encrypted collaboration')
    expect(composer()).not.toBeNull()
  })

  it('keeps the editor mounted across the whole preparing -> disabled transition', async () => {
    await renderEditor()
    expect(composer()).not.toBeNull()

    mockCollaborationAccess = {
      status: 'disabled',
      reason: 'Live collaboration is offline and will retry when the encrypted gateway reconnects.',
    } as CollaborationRoomAccessState
    await renderEditor()

    expect(composer()).not.toBeNull()
    expect(container.textContent).not.toContain('Preparing encrypted collaboration')
  })
})

describe('collaboration state is published for the title-bar chip instead', () => {
  it('publishes preparing while the room is being derived', async () => {
    await renderEditor()

    expect(CollaborationStatusRegistry.getState(NOTE_UUID)).toEqual({
      status: { kind: 'preparing' },
      hasBeenActive: false,
    })
  })

  it('publishes the unavailable reason so the chip can explain the failure', async () => {
    mockCollaborationAccess = {
      status: 'disabled',
      reason: 'Sign in to use live collaboration.',
    } as CollaborationRoomAccessState

    await renderEditor()

    expect(CollaborationStatusRegistry.getState(NOTE_UUID)).toEqual({
      status: { kind: 'unavailable', reason: 'Sign in to use live collaboration.' },
      hasBeenActive: false,
    })
  })

  it('deregisters the room when the editor unmounts', async () => {
    await renderEditor()
    expect(CollaborationStatusRegistry.getState(NOTE_UUID)).toBeDefined()

    await act(async () => {
      root.unmount()
    })
    root = createRoot(container)

    expect(CollaborationStatusRegistry.getState(NOTE_UUID)).toBeUndefined()
  })
})

it('retains the initial composer across preparation and first lease, but fences replacement leases', async () => {
  await renderEditor()
  const initialComposer = composer()
  expect(initialComposer?.getAttribute('data-collaborating')).toBe('true')
  expect(container.querySelector('[data-testid="blocks-editor"]')).toBeNull()
  const shell = container.querySelector('[data-testid="editor-shell"]')
  expect(shell?.getAttribute('data-retain-toolbar')).toBe('true')
  const ready = {
    status: 'ready',
    sourceId: 'source-id',
    userUuid: 'user-uuid',
    sessionUser: mockSessionUser,
    roomKey: 'room-key',
    roomEpoch: 'epoch',
    username: 'user',
    initialEditorState: 'body',
    editorLease: { requestId: 'initial-lease', shouldBootstrap: false },
  } as unknown as CollaborationRoomAccessState
  mockCollaborationAccess = ready
  await renderEditor()
  expect(composer()).toBe(initialComposer)
  expect(container.querySelector('[data-testid="editor-shell"]')).toBe(shell)
  expect(composer()?.getAttribute('data-collaborating')).toBe('true')
  expect(container.querySelector('[data-testid="blocks-editor"]')).not.toBeNull()
  mockCollaborationAccess = {
    ...ready,
    editorLease: { requestId: 'replacement-lease', shouldBootstrap: false },
  } as unknown as CollaborationRoomAccessState
  await renderEditor()
  expect(composer()).not.toBe(initialComposer)
  const replacementComposer = composer()
  mockSourceId = 'changed-key-source'
  await renderEditor()
  expect(composer()).not.toBe(replacementComposer)
})

it('loads the stored body if initial room preparation is unavailable', async () => {
  await renderEditor()
  const initialComposer = composer()
  mockCollaborationAccess = {
    status: 'disabled',
    reason: 'Live collaboration is offline.',
  } as CollaborationRoomAccessState
  await renderEditor()
  expect(composer()).not.toBe(initialComposer)
  expect(container.querySelector('[data-testid="blocks-editor"]')).not.toBeNull()
  expect(container.querySelector('[role="status"]')).toBeNull()
  const offlineComposer = composer()
  mockCollaborationAccess = { status: 'preparing' }
  await renderEditor()
  expect(composer()).not.toBe(offlineComposer)
  expect(composer()?.getAttribute('data-collaborating')).toBe('true')
  expect(container.querySelector('[data-testid="blocks-editor"]')).toBeNull()
})

it('retains the editable composer through an authorized saver handoff, but locks when the allowance ends', async () => {
  mockCollaborationAccess = {
    status: 'ready',
    sourceId: 'source-id',
    userUuid: 'user-uuid',
    sessionUser: mockSessionUser,
    roomKey: 'room-key',
    roomEpoch: 'epoch',
    username: 'user',
    initialEditorState: 'body',
    providerOwnsCanonicalState: true,
    editorLease: { requestId: 'lease', shouldBootstrap: false },
  } as unknown as CollaborationRoomAccessState
  CollaborationSaverRegistry.set(NOTE_UUID, {
    active: true,
    leaseId: 'lease',
    isSaver: true,
    paused: false,
    localEditReady: true,
    saveRequest: 0,
  })
  await renderEditor()
  const initial = composer()
  const editor = () => container.querySelector('[data-testid="blocks-editor"]')
  expect(editor()?.getAttribute('data-readonly')).toBe('false')
  await act(async () => {
    CollaborationSaverRegistry.set(NOTE_UUID, {
      active: true,
      leaseId: 'lease',
      isSaver: false,
      paused: true,
      localEditReady: true,
      saveRequest: 0,
    })
  })
  expect(composer()).toBe(initial)
  expect(editor()?.getAttribute('data-readonly')).toBe('false')
  expect(CollaborationStatusRegistry.getState(NOTE_UUID)?.status.kind).toBe('active')
  await act(async () => {
    CollaborationSaverRegistry.set(NOTE_UUID, {
      active: true,
      leaseId: 'lease',
      isSaver: false,
      paused: true,
      localEditReady: false,
      saveRequest: 0,
    })
  })
  expect(composer()).toBe(initial)
  expect(editor()?.getAttribute('data-readonly')).toBe('true')
  expect(CollaborationStatusRegistry.getState(NOTE_UUID)?.status.kind).toBe('unavailable')
})
