/**
 * @jest-environment jsdom
 *
 * UI-render guard for the SuperExportModal export-format additions (task t46):
 * the OpenDocument text option and its hint must actually render. This
 * repo has twice shipped toolbar/menu options that were silently filtered out of
 * the DOM (MEMORY: "verify UI render paths"), so we render the real modal and
 * assert the odt path is present end-to-end:
 *  - the export-format Select button shows the selected "OpenDocument text (.odt)"
 *    label (proves `odt` is a real item in the dropdown list), and
 *  - the odt-specific hint renders when the format is odt (proves the
 *    `=== 'odt'` branch is reachable).
 * The dialog renders into a body portal, so we assert against document.body.
 */
import { createElement, act } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { NoteType, PrefKey, PrefDefaults } from '@standardrednotes/snjs'
import ApplicationProvider from '@/Components/ApplicationProvider'
import AndroidBackHandlerProvider from '@/NativeMobileWeb/useAndroidBackHandler'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { normalizeNoteLayout, resetNoteLayout, saveNoteLayout } from '../SuperEditor/Layout/layoutSettings'
import SuperExportModal from './SuperExportModal'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MockResizeObserver {
  constructor(_cb: ResizeObserverCallback) {}
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

type ExportNote = { text: string; uuid?: string; noteType?: NoteType }

const makeFakeApp = (exportFormat: string, selectedNotes: ExportNote[]) =>
  ({
    getPreference: (key: PrefKey, def: unknown) => (key === PrefKey.SuperNoteExportFormat ? exportFormat : def),
    addEventObserver: () => () => undefined,
    setPreference: () => Promise.resolve(),
    isAuthorizedToRenderItem: () => true,
    notesController: {
      selectedNotes,
      shouldShowSuperExportModal: true,
      closeSuperExportModal: () => undefined,
      downloadSelectedNotes: () => Promise.resolve(),
    },
    // AndroidBackHandlerProvider deps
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
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver
  // Report prefers-reduced-motion so the modal's enter animation short-circuits
  // (jsdom has no Element.prototype.animate); all other media queries → false.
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
  // Belt-and-suspenders: jsdom lacks WAAPI; return a resolved fake Animation.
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

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  document.body.querySelectorAll('[data-dialog-portal]').forEach((el) => el.remove())
  Element.prototype.animate = originalAnimate
})

const render = async (exportFormat: string, notes: ExportNote[] = [{ text: '' }]) => {
  const fakeApp = makeFakeApp(exportFormat, notes)
  await act(async () => {
    root.render(
      createElement(ApplicationProvider, {
        application: fakeApp,
        children: createElement(AndroidBackHandlerProvider, {
          application: fakeApp,
          children: createElement(SuperExportModal),
        }),
      }),
    )
  })
}

// Sanity: PrefDefaults still resolves (the widened union kept a valid default).
it('keeps a valid default export format', () => {
  expect(['json', 'md', 'html', 'pdf', 'docx', 'odt']).toContain(PrefDefaults[PrefKey.SuperNoteExportFormat])
})

it('relocalizes compatibility messages while keeping a blocked PDF export disabled', async () => {
  const uuid = 'export-compatibility-note'
  saveNoteLayout(
    uuid,
    normalizeNoteLayout({ columns: 2, watermark: { enabled: true, text: 'Draft', showInPrint: true } }),
  )

  try {
    await render('pdf', [{ uuid, noteType: NoteType.Super, text: '' }])
    const report = document.querySelector('section[aria-label="Export compatibility"]')!
    const blocker = report.querySelector('[role="alert"]')
    const exportButton = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')).find(
      (button) => button.textContent?.trim() === 'Export',
    )!
    expect(blocker?.textContent).toContain('Direct PDF requires a single column.')
    expect(exportButton.disabled).toBe(true)

    await act(() => changeLanguage('es'))
    expect(document.querySelector('section[aria-label="Compatibilidad de exportación"]')).toBe(report)
    expect(report.querySelector('[role="alert"]')).toBe(blocker)
    expect(blocker?.textContent).toContain('La exportación directa a PDF requiere una sola columna.')
    expect(report.textContent).toContain('La marca de agua está disponible al imprimir desde el navegador.')
    expect(exportButton.disabled).toBe(true)
  } finally {
    resetNoteLayout(uuid)
    await act(() => changeLanguage('en-US'))
  }
})

it('explains in the active language when page numbering leaves no room for PDF content', async () => {
  const uuid = 'export-page-number-space'
  saveNoteLayout(
    uuid,
    normalizeNoteLayout({
      pageSizeId: 'custom',
      customPageHeightMm: 25,
      marginId: 'custom',
      customMargin: '10mm',
      pageNumbering: { enabled: true },
    }),
  )

  try {
    await render('pdf', [{ uuid, noteType: NoteType.Super, text: '' }])
    const report = document.querySelector('section[aria-label="Export compatibility"]')!
    const blocker = report.querySelector('[role="alert"]')
    const exportButton = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')).find(
      (button) => button.textContent?.trim() === 'Export',
    )!
    expect(blocker?.textContent).toContain('The page is too short for its margins and header or footer.')
    expect(exportButton.disabled).toBe(true)

    await act(() => changeLanguage('ja'))
    expect(report.querySelector('[role="alert"]')).toBe(blocker)
    expect(blocker?.textContent).toContain('ページの高さが足りず、余白とヘッダーまたはフッターを収められません。')
    expect(exportButton.disabled).toBe(true)
  } finally {
    resetNoteLayout(uuid)
    await act(() => changeLanguage('en-US'))
  }
})

describe('SuperExportModal odt export option', () => {
  it('renders the OpenDocument text option as the selected format label', async () => {
    await render('odt')
    // The dialog portal is appended to document.body.
    expect(document.body.textContent).toContain('OpenDocument text (.odt)')
  })

  it('renders the odt-specific hint when odt is selected', async () => {
    await render('odt')
    expect(document.body.textContent).toContain('OpenDocument Text file (.odt)')
  })

  it('does NOT show the odt hint for a different format (guards the hint is conditional)', async () => {
    await render('md')
    expect(document.body.textContent).not.toContain('OpenDocument Text file (.odt)')
    // ...but the modal itself still rendered.
    expect(document.body.textContent).toContain('Choose export format')
  })

  it('updates the visible text and dialog name when the language changes', async () => {
    await render('odt')
    const dialog = document.body.querySelector('[role="dialog"][aria-label="Export notes"]')
    expect(dialog).not.toBeNull()

    try {
      await act(() => changeLanguage('pt-PT'))
      expect(dialog?.getAttribute('aria-label')).toBe('Exportar notas')
      expect(dialog?.textContent).toContain('Escolher o formato de exportação')
      expect(dialog?.textContent).toContain('Texto OpenDocument (.odt)')
      expect(dialog?.textContent).toContain('ficheiro de texto OpenDocument (.odt)')
      expect(dialog?.textContent).toContain('Cancelar')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates the selected native format label when the language changes', async () => {
    await render('json')
    expect(document.body.textContent).toContain('Red Note (.json)')
    try {
      await act(() => changeLanguage('pt-PT'))
      expect(document.body.textContent).toContain('Nota Red (.json)')
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })
})
