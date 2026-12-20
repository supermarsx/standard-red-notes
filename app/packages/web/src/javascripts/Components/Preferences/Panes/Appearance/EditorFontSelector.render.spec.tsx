/**
 * @jest-environment jsdom
 *
 * Standard Red Notes: VANISH GUARD for the editor-font picker in
 * Preferences → Appearance.
 *
 * `editorFont.spec.ts` proves the resolution and loading helpers behave. It
 * proves nothing about whether a user can SEE or REACH the bundled fonts: this
 * is the only surface that offers them, so if the control is not in this pane
 * the feature does not exist. This repo has twice shipped a control that
 * typechecked, passed its unit tests and rendered nowhere.
 *
 * It also pins the LEGACY-VALUE behaviour at the UI level: a preference saved as
 * `google:Open Sans` by an older build must open on the bundled "Open Sans"
 * entry, not on an empty box, and must not be rewritten just by opening the
 * pane.
 */
import { act, createElement, type ReactElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { EditorLineWidth, LocalPrefKey, PrefKey } from '@standardrednotes/snjs'

const prefs = new Map<string, unknown>()
const localPrefs = new Map<string, unknown>()
const setPreference = jest.fn(async () => undefined)
const setNoteEditorWidth = jest.fn(async () => undefined)
const addWithShortcut = jest.fn(
  (_command: unknown, _group: string, _title: string, _handler: (event: unknown) => void) => () => undefined,
)

const application = {
  getPreference: (key: string, defaultValue?: unknown) => (prefs.has(key) ? prefs.get(key) : defaultValue),
  setPreference,
  addEventObserver: () => () => undefined,
  addNativeMobileEventListener: () => () => undefined,
  commands: { addWithShortcut },
  notesController: {
    selectedNotesCount: 1,
    selectedNotes: [{ editorWidth: EditorLineWidth.Narrow }],
    getEditorWidthForNote: () => EditorLineWidth.Narrow,
    setNoteEditorWidth,
  },
  preferences: {
    getLocalValue: (key: string, defaultValue?: unknown) => (localPrefs.has(key) ? localPrefs.get(key) : defaultValue),
    setLocalValue: jest.fn(),
  },
} as unknown as import('@/Application/WebApplication').WebApplication

jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => application,
}))

jest.mock('@/NativeMobileWeb/useAndroidBackHandler', () => {
  const addListener = () => () => undefined
  return { useAndroidBackHandler: () => addListener }
})

import EditorAppearance from './EditorAppearance'
import EditorWidthSelectionModal from '@/Components/EditorWidthSelectionModal/EditorWidthSelectionModal'
import { BundledEditorFonts } from '@/Utils/editorFont'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLElement
let root: Root
const originalAnimate = HTMLElement.prototype.animate

const mount = async (component: ReactElement = createElement(EditorAppearance, { application })) => {
  await act(async () => {
    root = createRoot(container)
    root.render(component)
  })
}

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  // The pane's media-query and native-mobile touchpoints are absent in jsdom.
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  })
  HTMLElement.prototype.animate = () =>
    ({ finished: Promise.resolve(), cancel: () => undefined }) as unknown as Animation
})

afterAll(() => {
  HTMLElement.prototype.animate = originalAnimate
})

beforeEach(() => {
  prefs.clear()
  localPrefs.clear()
  setPreference.mockClear()
  addWithShortcut.mockClear()
  setNoteEditorWidth.mockClear()
  setNoteEditorWidth.mockResolvedValue(undefined)
  container = document.createElement('div')
  document.body.appendChild(container)
})

it('keeps the in-progress width choice when the open modal changes languages', async () => {
  await mount(createElement(EditorWidthSelectionModal))
  const command = addWithShortcut.mock.calls.at(-1)![3]
  await act(async () => command(undefined))

  const dialog = document.querySelector('[role="dialog"][aria-label="Change editor width"]')!
  const radioLabel = Array.from(dialog.querySelectorAll('label')).find((label) => label.textContent === 'Wide')!
  await act(async () => radioLabel.click())
  expect(dialog.textContent).toContain('Max. 720px')

  await act(async () => changeLanguage('pt-PT'))
  expect(dialog.getAttribute('aria-label')).toBe('Alterar a largura do editor')
  expect(dialog.textContent).toContain('Máx. 720px')
  expect(dialog.textContent).toContain('Esta nota mantém a largura personalizada.')
  expect(setNoteEditorWidth).not.toHaveBeenCalled()

  const apply = Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent === 'Aplicar')!
  await act(async () => apply.click())
  expect(setNoteEditorWidth).toHaveBeenCalledWith({ editorWidth: EditorLineWidth.Narrow }, EditorLineWidth.Wide)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  await changeLanguage('en-US')
})

/** The visible text of every <option>/listbox row the pane rendered. */
const renderedText = () => container.textContent ?? ''

describe('EditorFontSelector renders the bundled-font path', () => {
  it('offers a "Bundled font" source, and no longer offers the Google Font source', async () => {
    await mount()
    const text = renderedText()
    expect(text).toContain('Bundled font')
    // The removed network path must not come back by accident.
    expect(text).not.toContain('Google Font')
    expect(text).not.toContain('fonts.googleapis.com')
  })

  it('opens on the bundled picker for a LEGACY google: preference, showing that family', async () => {
    prefs.set(PrefKey.EditorFontFamily, 'google:Open Sans')
    await mount()

    const text = renderedText()
    // The mode dropdown's button shows the selected source...
    expect(text).toContain('Bundled font')
    // ...and the font dropdown's button shows the mapped family, NOT a blank.
    expect(text).toContain('Open Sans')
  })

  it('does not rewrite a stored legacy value merely by rendering the pane', async () => {
    prefs.set(PrefKey.EditorFontFamily, 'google:Open Sans')
    await mount()
    expect(setPreference).not.toHaveBeenCalled()
  })

  it('opens on the bundled picker for a stored stack written by this build', async () => {
    prefs.set(PrefKey.EditorFontFamily, "'JetBrains Mono', monospace")
    await mount()

    const text = renderedText()
    expect(text).toContain('Bundled font')
    expect(text).toContain('JetBrains Mono')
  })

  it('still offers the local/system and built-in sources', async () => {
    await mount()
    const text = renderedText()
    expect(text).toContain('Local / system font')
    expect(text).toContain('Built-in font')
    expect(text).toContain('Default (theme)')
  })

  it('states how many bundled fonts are offered, matching the catalog', async () => {
    prefs.set(PrefKey.EditorFontFamily, 'google:Open Sans')
    await mount()
    expect(BundledEditorFonts.length).toBeGreaterThan(30)
    expect(renderedText()).toContain(`${BundledEditorFonts.length} open-source fonts`)
  })

  it('updates the visible font and width labels in place without rewriting a legacy selection', async () => {
    prefs.set(PrefKey.EditorFontFamily, 'google:Open Sans')
    localPrefs.set(LocalPrefKey.EditorLineWidth, EditorLineWidth.FullWidth)
    await mount()

    expect(container.querySelector('[aria-label="Editor width: Full width"]')).not.toBeNull()
    await act(async () => changeLanguage('pt-PT'))

    expect(renderedText()).toContain('Tipo de letra incluído')
    expect(renderedText()).toContain('Open Sans')
    expect(container.querySelector('[aria-label="Largura do editor: Largura total"]')).not.toBeNull()
    expect(setPreference).not.toHaveBeenCalled()
  })

  it('keeps the typed local font draft when switching languages', async () => {
    prefs.set(PrefKey.EditorFontFamily, 'Local Test Typeface')
    await mount()

    const input = container.querySelector<HTMLInputElement>('input[aria-label="Local font name"]')!
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setInputValue.call(input, 'Edited Test Typeface ')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(setPreference).toHaveBeenCalledWith(PrefKey.EditorFontFamily, 'Edited Test Typeface')

    await act(async () => changeLanguage('pt-PT'))

    expect(container.querySelector('input[aria-label="Nome do tipo de letra local"]')).toBe(input)
    expect(input.value).toBe('Edited Test Typeface ')
    expect(setPreference).toHaveBeenCalledTimes(1)
  })
})
