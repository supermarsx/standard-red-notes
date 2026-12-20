/**
 * @jest-environment jsdom
 *
 * UI-render + confirm-flow guard for the file AI tag-suggestion feature (task t63).
 * This repo has twice shipped tsc-green components that never rendered (MEMORY:
 * "verify UI render paths"), so we render the REAL modal end-to-end and assert:
 *  - the file-tailored exposure warning + "Suggest topics" button render,
 *  - generating yields checkbox rows (existing vs new),
 *  - NOTHING is applied until the explicit "Add N topics" confirm, and applying
 *    goes through findOrCreateTag + addTagToItem(tag, file, false) + one sync,
 *  - the FileViewWithoutProtection title bar actually mounts the "Suggest topics"
 *    trigger (the surface that opens this modal).
 * The assistant call + on-device extraction are mocked (no network / no OCR).
 */
import { createElement, act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { AssistantCompletionError, assistantProviderFailure } from '@/Assistant/AssistantCompletionError'
import { assistantHttpErrorDescription } from '@/Assistant/AssistantHttpError'

// --- Mocks (hoisted) --------------------------------------------------------
jest.mock('@standardrednotes/filepicker', () => ({ formatSizeToReadableString: () => '2 KB' }))

const addToastMock = jest.fn()
jest.mock('@standardrednotes/toast', () => ({
  addToast: (...args: unknown[]) => addToastMock(...args),
  ToastType: { Success: 'success', Error: 'error', Regular: 'regular' },
}))
jest.mock('@/Utils/addLocalizedToast', () => ({
  addLocalizedToast: (options: object, copy: () => { message: string }) => addToastMock({ ...options, ...copy() }),
}))

const availabilityMock = jest.fn(() => ({ available: true }) as { available: boolean; reason?: string })
jest.mock('@/Assistant/selectionActions', () => ({ getSelectionAIAvailability: () => availabilityMock() }))

const suggestTagsForFileMock = jest.fn()
const suggestTagsForNoteMock = jest.fn()
jest.mock('@/Assistant/tagSuggestions', () => ({
  notePlaintextForTags: (text: string) => text,
  suggestTagsForNote: (...args: unknown[]) => suggestTagsForNoteMock(...args),
  suggestTagsForFile: (...args: unknown[]) => suggestTagsForFileMock(...args),
}))

const extractFileTextForTagsMock = jest.fn()
jest.mock('@/Components/FilePreview/fileTextExtraction', () => ({
  extractFileTextForTags: (...args: unknown[]) => extractFileTextForTagsMock(...args),
}))

// Heavy siblings of the file view — stubbed so the title-bar render test is focused.
jest.mock('@/Components/FilePreview/FilePreview', () => () => null)
jest.mock('@/Components/FileContextMenu/FileOptionsPanel', () => () => null)
jest.mock('@/Components/LinkedItems/LinkedItemsButton', () => () => null)
jest.mock('@/Components/LinkedItems/LinkedItemBubblesContainer', () => () => null)
jest.mock('@/Components/Popover/Popover', () => () => null)
jest.mock('@/Components/NoteGroupView/MobileItemsListButton', () => () => null)
jest.mock('@/Components/FileDragNDropProvider', () => ({
  useFileDragNDrop: () => ({ addDragTarget: () => undefined, removeDragTarget: () => undefined }),
}))
jest.mock('@/Hooks/useItemVaultInfo', () => ({ useItemVaultInfo: () => ({ vault: undefined }) }))
import ApplicationProvider from '@/Components/ApplicationProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import SuggestTagsModal from '@/Components/NotesOptions/SuggestTagsModal'
import SuggestTagsForFileModal from './SuggestTagsForFileModal'
import FileViewWithoutProtection from './FileViewWithoutProtection'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MockResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const file = {
  name: 'invoice.txt',
  mimeType: 'text/plain',
  decryptedSize: 2048,
  uuid: 'file-1',
  remoteIdentifier: 'remote-1',
  protected: false,
} as never

const findOrCreateTagMock = jest.fn(async (name: string) => ({ title: name, uuid: `tag-${name}` }))
const addTagToItemMock = jest.fn(async (_tag: unknown, _item: unknown, _sync: boolean) => undefined)
const syncMock = jest.fn(async () => undefined)

const makeApp = (existingTags: { title: string }[] = []) =>
  ({
    items: { getDisplayableTags: () => existingTags },
    mutator: { findOrCreateTag: findOrCreateTagMock },
    linkingController: { addTagToItem: addTagToItemMock },
    sync: { sync: syncMock },
    // FileViewWithoutProtection deps
    vaultUsers: {
      isCurrentUserReadonlyVaultMember: () => false,
      addEventObserver: () => () => undefined,
    },
    // AndroidBackHandler deps (Modal uses them via the back handler)
    addAndroidBackHandlerEventListener: () => () => undefined,
    setAndroidBackHandlerFallbackListener: () => undefined,
    addNativeMobileEventListener: () => () => undefined,
  }) as never

let container: HTMLElement
let root: Root
let originalAnimate: typeof Element.prototype.animate

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(() => {
  jest.clearAllMocks()
  availabilityMock.mockReturnValue({ available: true })
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver
  window.matchMedia = ((query: string) => ({
    matches: /prefers-reduced-motion/.test(query),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  originalAnimate = Element.prototype.animate
  Element.prototype.animate = function () {
    return {
      finished: Promise.resolve(),
      cancel: () => undefined,
      finish: () => undefined,
      currentTime: 0,
    } as unknown as Animation
  }
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.querySelectorAll('[data-dialog-portal]').forEach((el) => el.remove())
  Element.prototype.animate = originalAnimate
})

const withProviders = (app: never, child: ReturnType<typeof createElement>) =>
  createElement(ApplicationProvider, {
    application: app,
    children: createElement(AndroidBackHandlerProvider, { application: app, children: child }),
  })

const renderModal = (app = makeApp()) => {
  act(() => {
    root.render(
      withProviders(
        app,
        createElement(SuggestTagsForFileModal, { application: app, file, isOpen: true, close: () => undefined }),
      ),
    )
  })
}

const renderNoteModal = (app = makeApp()) => {
  const note = { title: 'Draft title', text: 'Draft body' } as never
  act(() => {
    root.render(
      withProviders(
        app,
        createElement(SuggestTagsModal, { application: app, note, isOpen: true, close: () => undefined }),
      ),
    )
  })
}

// Exact (trimmed) text match so "Add" (the custom-topic button) is not shadowed by
// the "Add N topics" primary action.
const findButton = (label: string): HTMLButtonElement | undefined =>
  Array.from(document.body.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === label) as
    HTMLButtonElement | undefined

/** Set a controlled input's value the way React's onChange listener will observe. */
const setInputValue = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

it.each([
  ['note', renderNoteModal, suggestTagsForNoteMock],
  ['file', renderModal, suggestTagsForFileMock],
] as const)('relabels an existing %s topic failure with its provider detail', async (_target, render, suggest) => {
  extractFileTextForTagsMock.mockResolvedValue({ text: '', onlyMetadataAvailable: true })
  const providerDetail = 'upstream quota marker'
  const describe = await assistantHttpErrorDescription(
    { status: 429, headers: { get: () => 'text/plain' }, text: async () => providerDetail } as unknown as Response,
    'direct',
  )
  suggest.mockRejectedValueOnce(new AssistantCompletionError(assistantProviderFailure(describe)))
  try {
    render()
    await act(async () => findButton('Suggest topics')!.click())
    const alert = document.body.querySelector('[role=alert]')
    expect(alert?.textContent).toContain('Assistant endpoint returned HTTP 429.')
    await act(() => changeLanguage('pt-PT'))
    expect(alert?.textContent).toContain('O ponto de acesso do assistente devolveu HTTP 429.')
    expect(alert?.textContent).toContain(providerDetail)
    expect(suggest).toHaveBeenCalledTimes(1)
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

it('shows a translated fallback when the file cannot be read', async () => {
  extractFileTextForTagsMock.mockRejectedValueOnce(new Error('Internal file error'))
  renderModal()
  try {
    await act(async () => findButton('Suggest topics')!.click())
    const alert = document.body.querySelector('[role=alert]')
    expect(alert?.textContent).toBe('Could not suggest topics.')
    await act(() => changeLanguage('pt-PT'))
    expect(alert?.textContent).toBe('Não foi possível sugerir tópicos.')
    expect(suggestTagsForFileMock).not.toHaveBeenCalled()
  } finally {
    await act(() => changeLanguage('en-US'))
  }
})

describe('SuggestTagsForFileModal', () => {
  it('renders the file-tailored exposure warning and the Suggest topics button', () => {
    renderModal()
    expect(document.body.textContent).toContain('the file name, type, size, your existing tag names')
    expect(document.body.textContent).toContain('only text and metadata')
    expect(findButton('Suggest topics')).toBeDefined()
    // Nothing applied on mount.
    expect(findOrCreateTagMock).not.toHaveBeenCalled()
    expect(addTagToItemMock).not.toHaveBeenCalled()
  })

  it('generates suggestions as checkbox rows and applies ONLY on confirm', async () => {
    extractFileTextForTagsMock.mockResolvedValue({ text: 'quarterly figures', onlyMetadataAvailable: false })
    suggestTagsForFileMock.mockResolvedValue(['invoices', '2024'])
    renderModal()

    await act(async () => {
      findButton('Suggest topics')!.click()
    })

    // Checkbox rows rendered for each suggestion; nothing applied yet.
    const checkboxes = document.body.querySelectorAll('input[type="checkbox"]')
    expect(checkboxes.length).toBe(2)
    expect(document.body.textContent).toContain('invoices')
    expect(document.body.textContent).toContain('2024')
    expect(document.body.textContent).toContain('(new tag)')
    expect(findOrCreateTagMock).not.toHaveBeenCalled()
    expect(addTagToItemMock).not.toHaveBeenCalled()

    // Confirm.
    await act(async () => {
      findButton('Add 2 topics')!.click()
    })

    expect(findOrCreateTagMock).toHaveBeenCalledTimes(2)
    expect(addTagToItemMock).toHaveBeenCalledTimes(2)
    // Linked to the FILE, without a per-tag sync.
    expect(addTagToItemMock.mock.calls[0][1]).toBe(file)
    expect(addTagToItemMock.mock.calls[0][2]).toBe(false)
    expect(syncMock).toHaveBeenCalledTimes(1)
  })

  it('marks a suggestion that matches an existing tag as existing (reuse, not new)', async () => {
    extractFileTextForTagsMock.mockResolvedValue({ text: '', onlyMetadataAvailable: true })
    suggestTagsForFileMock.mockResolvedValue(['Work'])
    renderModal(makeApp([{ title: 'Work' }]))

    await act(async () => {
      findButton('Suggest topics')!.click()
    })

    expect(document.body.textContent).toContain('(existing tag)')
    // Exposure copy reflects that only metadata was sent for this file.
    expect(document.body.textContent).toContain('The request uses metadata and existing tag names.')
  })

  it('drops a rapid double-confirm — the tag path runs exactly ONCE (t74 re-entrancy guard)', async () => {
    // One suggestion → a clean 1-vs-2 count. The synchronous applyingRef latch
    // must drop the second click that lands in the pre-render window (before
    // React re-renders the button as disabled). Without the ref guard this fires
    // findOrCreateTag/addTagToItem twice; with it, exactly once.
    extractFileTextForTagsMock.mockResolvedValue({ text: 'quarterly figures', onlyMetadataAvailable: false })
    suggestTagsForFileMock.mockResolvedValue(['invoices'])
    // Make findOrCreateTag hang until we release it, so both synchronous clicks land
    // while the first apply is still in-flight (mid-await, pre-finally, pre-re-render).
    let releaseFindOrCreate: (value: { title: string; uuid: string }) => void = () => undefined
    findOrCreateTagMock.mockImplementationOnce(
      (name: string) =>
        new Promise((resolve) => {
          releaseFindOrCreate = () => resolve({ title: name, uuid: `tag-${name}` })
        }),
    )
    renderModal()

    await act(async () => {
      findButton('Suggest topics')!.click()
    })

    // Two synchronous clicks in ONE act, before any microtask flush / re-render.
    const confirm = findButton('Add 1 topic')!
    await act(async () => {
      confirm.click()
      confirm.click()
      releaseFindOrCreate({ title: 'invoices', uuid: 'tag-invoices' })
    })

    // Exactly one apply happened despite the double-click.
    expect(findOrCreateTagMock).toHaveBeenCalledTimes(1)
    expect(addTagToItemMock).toHaveBeenCalledTimes(1)
    expect(syncMock).toHaveBeenCalledTimes(1)
  })

  it('lets the user add their own topic, applied only on confirm', async () => {
    renderModal()
    const input = document.body.querySelector('input[type="text"]') as HTMLInputElement
    expect(input).toBeTruthy()
    await act(async () => {
      setInputValue(input, 'personal')
    })
    await act(async () => {
      findButton('Add')!.click()
    })
    expect(document.body.textContent).toContain('personal')
    // Still not applied until the primary confirm.
    expect(findOrCreateTagMock).not.toHaveBeenCalled()

    await act(async () => {
      findButton('Add 1 topic')!.click()
    })
    expect(findOrCreateTagMock).toHaveBeenCalledWith('personal')
    expect(addTagToItemMock).toHaveBeenCalledTimes(1)
  })

  it('updates the disclosure and selected count without rerunning suggestions or changing the draft', async () => {
    extractFileTextForTagsMock.mockResolvedValue({ text: 'quarterly figures', onlyMetadataAvailable: false })
    suggestTagsForFileMock.mockResolvedValue(['invoices', '2024'])
    renderModal()
    await act(async () => findButton('Suggest topics')!.click())

    const choices = document.body.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
    const draft = document.body.querySelector<HTMLInputElement>('input[type="text"]')!
    await act(async () => {
      choices[0].click()
      setInputValue(draft, 'Draft topic')
      draft.focus()
    })

    try {
      await act(async () => changeLanguage('fr'))
      expect(document.body.textContent).toContain('les noms de vos étiquettes existantes')
      expect(findButton('Ajouter 1 sujet')).toBeDefined()
      expect(draft.getAttribute('aria-label')).toBe('Ajouter votre propre sujet')
      expect(draft.value).toBe('Draft topic')
      expect(document.activeElement).toBe(draft)
      expect(choices[0].checked).toBe(false)
      expect(choices[1].checked).toBe(true)
      expect(suggestTagsForFileMock).toHaveBeenCalledTimes(1)
      expect(findOrCreateTagMock).not.toHaveBeenCalled()
    } finally {
      await act(async () => changeLanguage('en-US'))
    }
  })
})

describe('FileViewWithoutProtection trigger', () => {
  it('mounts the "Suggest topics" trigger in the title bar (render-path guard)', () => {
    const app = makeApp()
    act(() => {
      root.render(withProviders(app, createElement(FileViewWithoutProtection, { application: app, file })))
    })
    // The RoundIconButton uses its label as aria-label.
    const trigger = document.body.querySelector('button[aria-label="Suggest topics"]')
    expect(trigger).toBeTruthy()
  })
})

describe('SuggestTagsModal', () => {
  it('updates note-specific copy and pluralizes the confirmation without sending another request', async () => {
    const app = makeApp([{ title: 'Work' }])
    suggestTagsForNoteMock.mockResolvedValue(['Work', 'invoices'])
    renderNoteModal(app)
    await act(async () => findButton('Suggest topics')!.click())

    try {
      await act(async () => changeLanguage('ru'))
      expect(document.body.textContent).toContain('заголовок и читаемый текст заметки')
      expect(document.body.textContent).toContain('названия существующих тегов')
      expect(findButton('Добавить 2 темы')).toBeDefined()
      expect(suggestTagsForNoteMock).toHaveBeenCalledTimes(1)
      expect(suggestTagsForNoteMock.mock.calls[0][1]).toEqual({
        title: 'Draft title',
        plaintext: 'Draft body',
        existingTags: ['Work'],
      })
      expect(addTagToItemMock).not.toHaveBeenCalled()

      await act(async () => findButton('Добавить 2 темы')!.click())
      expect(addTagToItemMock).toHaveBeenCalledTimes(2)
      expect(addToastMock).toHaveBeenCalledWith(expect.objectContaining({ message: 'К заметке добавлено 2 темы.' }))
    } finally {
      await act(async () => changeLanguage('en-US'))
    }
  })
})
