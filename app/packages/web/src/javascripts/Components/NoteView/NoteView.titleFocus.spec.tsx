/**
 * @jest-environment jsdom
 *
 * Standard Red Notes (t112): `focusTitle()` must focus THIS note's title input.
 *
 * The tiled editor mounts one NoteView per open note — NoteGroupView keeps every open
 * tab mounted and merely hides the inactive ones — and all of them render
 * `ElementIds.NoteTitleEditor`. While `focusTitle()` was
 * `document.getElementById(ElementIds.NoteTitleEditor)?.focus()` it therefore focused
 * whichever note was FIRST in the document: opening a new note (template notes autofocus
 * their title) or revealing a protected one yanked focus into another tab's title field,
 * and `onTitleFocus` selects that field's text, so the next keystroke replaced a title
 * belonging to a note the user was not looking at.
 *
 * This is why the test mounts TWO views. A single-mount test cannot see the bug at all:
 * with one input in the document `getElementById` and a ref are indistinguishable, which
 * is how the bug survived two previous fixes.
 */

// @ts-expect-error CSS is not defined in jsdom env; NoteView's import graph reads it.
global.CSS = {}

import { ReactElement, ReactNode, act, isValidElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { Translation } from 'react-i18next'
import { NoteType, PayloadEmitSource, SNNote } from '@standardrednotes/snjs'
import { WebApplication } from '@/Application/WebApplication'
import { ElementIds } from '@/Constants/ElementIDs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { NoteViewController } from './Controller/NoteViewController'
import NoteView from './NoteView'
import * as Y from 'yjs'
import { bindRoomTitle, roomTitle } from '../SuperEditor/Collaboration/CollaborationTitle'
import { CollaborationSaverRegistry } from '../SuperEditor/Collaboration/CollaborationSaverElection'
import { CollaborationStatusRegistry } from '../SuperEditor/Collaboration/CollaborationStatusRegistry'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const buildNote = (uuid: string, title: string) =>
  ({
    uuid,
    title,
    text: '',
    protected: false,
    locked: false,
    pinned: false,
    noteType: NoteType.Super,
    editorIdentifier: undefined,
    userModifiedDate: new Date(),
    getAppDomainValue: jest.fn(),
  }) as unknown as SNNote

/** One open note: its own controller, its own NoteView, exactly as a tile has. */
const createViewFor = (uuid: string, title: string) => {
  const controller = {
    item: buildNote(uuid, title),
    dealloced: false,
    isTemplateNote: false,
    syncStatus: undefined,
  } as unknown as NoteViewController

  const application = {
    notesController: { showProtectedWarning: false },
    linkingController: {},
    filesController: {},
    paneController: {},
    vaults: { getItemVault: jest.fn().mockReturnValue(undefined) },
    vaultUsers: { isCurrentUserReadonlyVaultMember: jest.fn().mockReturnValue(false) },
    items: { isTemplateItem: jest.fn().mockReturnValue(false) },
    isAuthorizedToRenderItem: jest.fn().mockReturnValue(true),
    // The constructor reads the note-covers preference (t111); without this the whole
    // instance fails to build and every test here dies for an unrelated reason.
    getPreference: jest.fn((_key: unknown, defaultValue: unknown) => defaultValue),
  } as unknown as WebApplication

  return new NoteView({ controller, application })
}

/** Every element in a rendered tree, depth-first. */
const walk = (node: ReactNode): ReactElement[] => {
  if (Array.isArray(node)) {
    return node.flatMap(walk)
  }
  if (!isValidElement(node)) {
    return []
  }
  const element = node as ReactElement<{ children?: ReactNode }>
  return [element, ...walk(element.props?.children)]
}

const titleInputTranslationOf = (view: NoteView): ReactElement => {
  const found = walk(view.render() as ReactNode).find(
    (element) => element.type === Translation && (element.props as { ns?: string }).ns === 'tooltips',
  )
  if (!found) {
    throw new Error('NoteView rendered no title input')
  }
  return found
}

const titleRefOf = (view: NoteView) =>
  (view as unknown as { titleInputRef: { current: HTMLInputElement | null } }).titleInputRef

const roots: Root[] = []

/**
 * Attach one view's OWN title input to the document in tile order, the way React does
 * when the whole NoteView mounts: the element — and therefore the ref it carries — comes
 * straight out of that instance's `render()`, and React itself populates the ref.
 *
 * Only this subtree is mounted rather than the entire NoteView, whose mount drags in the
 * whole editor stack, every preference read and the Super editor. The wiring under test
 * is identical either way, and `populates each view's own ref from its own render` below
 * asserts that React really did attach the ref instead of the test faking it.
 */
const mountTitleInput = (view: NoteView): HTMLInputElement => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  roots.push(root)

  act(() => {
    root.render(titleInputTranslationOf(view))
  })

  const input = container.querySelector<HTMLInputElement>(`#${ElementIds.NoteTitleEditor}`)
  if (!input) {
    throw new Error('The title input did not reach the document')
  }
  return input
}

beforeAll(() => {
  initializeI18n()
  return changeLanguage('en-US')
})

beforeEach(() => {
  window.matchMedia = jest.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
})

afterEach(() => {
  CollaborationSaverRegistry.clear('note-1', 'local-lease')
  CollaborationStatusRegistry.clearRoom('note-1')
  act(() => {
    while (roots.length > 0) {
      roots.pop()?.unmount()
    }
  })
  document.body.innerHTML = ''
})

describe('collaboration title saves', () => {
  it('translates the read-only explanation when the language changes and preserves the note title', async () => {
    const view = createViewFor('note-1', 'Close')
    Object.assign(view.state, { editorTitle: 'Close', headerCompact: true })
    const title = mountTitleInput(view)
    expect(title.title).toBe('Close')

    const peerView = createViewFor('note-2', 'Close')
    Object.assign(peerView.state, { editorTitle: 'Close', headerCompact: true, collaborationTitleReadonly: true })
    const peerTitle = mountTitleInput(peerView)
    expect(peerTitle.title).toBe('Preparing encrypted collaboration. Editing starts when a socket saver is ready.')
    expect(peerTitle.disabled).toBe(true)

    try {
      await act(() => changeLanguage('ja'))
      expect(peerTitle.title).toBe(
        '暗号化された共同編集を準備しています。接続を通じて保存できる端末が準備できたら編集できます。',
      )
      expect(title.title).toBe('Close')
      expect(peerTitle.value).toBe('Close')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('leaves an unchanged retrieved title and focused input untouched during body acknowledgements', () => {
    const view = createViewFor('note-1', 'Existing title')
    Object.assign(view.state, { editorTitle: 'Existing title' })
    Object.assign(view.application.notesController, {
      getSpellcheckStateForNote: () => view.state.spellcheck,
      getEditorWidthForNote: () => view.state.editorLineWidth,
    })
    const input = mountTitleInput(view)
    input.focus()
    input.setSelectionRange(2, 5)
    const setState = jest.spyOn(view, 'setState')
    const reloadEditor = jest.spyOn(view, 'reloadEditorComponent')
    view.onNoteInnerChange(buildNote('note-1', 'Existing title'), PayloadEmitSource.RemoteRetrieved)
    view.onNoteInnerChange(buildNote('note-1', 'Existing title'), PayloadEmitSource.RemoteRetrieved)
    expect(setState).not.toHaveBeenCalled()
    expect(reloadEditor).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(2)
    expect(input.selectionEnd).toBe(5)
  })

  it('sends an authorized peer rename through the room without dirtying the peer account', () => {
    const view = createViewFor('note-1', 'Existing')
    view.setState = jest.fn()
    view.controller.saveAndAwaitLocalPropagation = jest.fn()
    const doc = new Y.Doc()
    const checkpoint = jest.fn()
    const registration = bindRoomTitle(
      view.application,
      'note-1',
      () => 'local-lease',
      doc,
      () => true,
      () => true,
      checkpoint,
    )
    CollaborationSaverRegistry.set('note-1', {
      active: true,
      leaseId: 'local-lease',
      isSaver: false,
      paused: false,
      saveRequest: 0,
    })
    CollaborationStatusRegistry.setStatus('note-1', { kind: 'active' })
    view.onTitleChange({ currentTarget: { value: 'Shared rename' } } as never)
    expect(roomTitle(view.application, 'note-1')?.read()).toBe('Shared rename')
    expect(view.setState).toHaveBeenCalledWith({ editorTitle: 'Shared rename' })
    expect(checkpoint).toHaveBeenCalledTimes(1)
    Object.assign(view.state, { noteLocked: true })
    view.onTitleChange({ currentTarget: { value: 'Forbidden' } } as never)
    expect(roomTitle(view.application, 'note-1')?.read()).toBe('Shared rename')
    expect(view.controller.saveAndAwaitLocalPropagation).not.toHaveBeenCalled()
    registration.dispose()
    doc.destroy()
  })

  it('keeps a joining shared room title read-only before a saver is installed', () => {
    const view = createViewFor('note-1', 'Existing title')
    const originalTitle = view.state.editorTitle
    view.controller.saveAndAwaitLocalPropagation = jest.fn()
    CollaborationStatusRegistry.setStatus('note-1', { kind: 'preparing', readonly: true })
    view.onTitleChange({ currentTarget: { value: 'Early title' } } as never)
    expect(view.controller.saveAndAwaitLocalPropagation).not.toHaveBeenCalled()
    expect(view.state.editorTitle).toBe(originalTitle)
  })

  it.each([false, true])('refuses a title change when the room saver is unavailable (paused=%s)', (paused) => {
    const view = createViewFor('note-1', 'Existing title')
    const originalTitle = view.state.editorTitle
    const save = jest.fn()
    view.controller.saveAndAwaitLocalPropagation = save
    CollaborationSaverRegistry.set('note-1', {
      active: true,
      leaseId: 'local-lease',
      isSaver: paused,
      paused,
      saveRequest: 0,
    })
    view.onTitleChange({ currentTarget: { value: 'Racing title' } } as never)
    expect(save).not.toHaveBeenCalled()
    expect(view.state.editorTitle).toBe(originalTitle)
  })

  it('blocks direct saves when the elected device lacks a room binding and leaves ordinary notes editable', () => {
    const view = createViewFor('note-1', 'Existing title')
    const calls: string[] = []
    view.setState = jest.fn()
    view.controller.flushEditorSerialize = jest.fn(() => {
      calls.push('body')
    })
    view.controller.saveAndAwaitLocalPropagation = jest.fn(async () => {
      calls.push('title')
    })
    CollaborationSaverRegistry.set('note-1', {
      active: true,
      leaseId: 'local-lease',
      isSaver: true,
      paused: false,
      saveRequest: 0,
    })
    view.onTitleChange({ currentTarget: { value: 'New title' } } as never)
    expect(calls).toEqual([])
    CollaborationSaverRegistry.clear('note-1', 'local-lease')
    view.onTitleChange({ currentTarget: { value: 'Ordinary title' } } as never)
    expect(calls).toEqual(['title'])
  })
})

describe('focusTitle with more than one note open', () => {
  it('focuses the second tile’s own title input, leaving the first tile untouched', () => {
    const first = createViewFor('note-1', 'First note')
    const second = createViewFor('note-2', 'Second note')
    const firstInput = mountTitleInput(first)
    const secondInput = mountTitleInput(second)

    // The premise of the whole test, asserted so it cannot quietly stop holding: both
    // tiles render the SAME id, and an id lookup answers the first tile.
    expect(firstInput.id).toBe(ElementIds.NoteTitleEditor)
    expect(secondInput.id).toBe(ElementIds.NoteTitleEditor)
    expect(document.getElementById(ElementIds.NoteTitleEditor)).toBe(firstInput)
    expect(firstInput.dataset.srnNoteUuid).toBe('note-1')
    expect(secondInput.dataset.srnNoteUuid).toBe('note-2')

    act(() => second.focusTitle())

    expect(document.activeElement).toBe(secondInput)
    expect(document.activeElement).not.toBe(firstInput)
  })

  it('focuses the first tile’s input when it is the first tile asking', () => {
    // The mirror image: the fix must address the asking instance, not simply "the last
    // mounted input" (which would pass the test above for the wrong reason).
    const first = createViewFor('note-1', 'First note')
    const second = createViewFor('note-2', 'Second note')
    const firstInput = mountTitleInput(first)
    const secondInput = mountTitleInput(second)

    act(() => second.focusTitle())
    expect(document.activeElement).toBe(secondInput)

    act(() => first.focusTitle())

    expect(document.activeElement).toBe(firstInput)
  })

  it('populates each view’s own ref from its own render', () => {
    const first = createViewFor('note-1', 'First note')
    const second = createViewFor('note-2', 'Second note')
    const firstInput = mountTitleInput(first)
    const secondInput = mountTitleInput(second)

    expect(titleRefOf(first).current).toBe(firstInput)
    expect(titleRefOf(second).current).toBe(secondInput)
    expect(titleRefOf(first).current).not.toBe(titleRefOf(second).current)
  })

  it('still focuses the only input when a single note is open', () => {
    const only = createViewFor('note-1', 'Only note')
    const input = mountTitleInput(only)

    act(() => only.focusTitle())

    expect(document.activeElement).toBe(input)
  })

  /**
   * The print path cannot use a ref — it reads the DOM from outside the component — so it
   * narrows to one tile by the markers rendered here (see Print/PrintNote.ts, which scopes
   * a named note's title AND body to one `data-srn-note-view` subtree). Without this
   * assertion, deleting either marker would leave PrintNote.spec's hand-built fixtures
   * green while the real app silently went back to reading whichever tile is first.
   */
  it('marks the tile and the title input with the note they belong to', () => {
    const view = createViewFor('note-1', 'First note')
    const tree = view.render() as ReactElement<Record<string, unknown>>

    expect(tree.props['data-srn-note-view']).toBe('note-1')
    expect(mountTitleInput(view).dataset.srnNoteUuid).toBe('note-1')
  })

  it('does nothing when this view has no mounted input', () => {
    // A protected overlay renders instead of the title bar, and `focusTitle` is reached
    // from a setTimeout: it must not throw, and must not grab a sibling tile's field.
    const mounted = createViewFor('note-1', 'First note')
    const unmounted = createViewFor('note-2', 'Second note')
    const mountedInput = mountTitleInput(mounted)

    expect(() => unmounted.focusTitle()).not.toThrow()

    expect(document.activeElement).not.toBe(mountedInput)
  })
})
