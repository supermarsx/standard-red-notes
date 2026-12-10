/** @jest-environment jsdom */
import { act, createElement, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { $createParagraphNode, $createTextNode, $getRoot, type LexicalEditor } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { DocumentPages, pageCountForWidth, screenPageGeometry } from './DocumentPages'
import { DEFAULT_NOTE_LAYOUT, loadNoteLayout, saveNoteLayout } from './layoutSettings'
import { scrollDocumentTarget } from './pageViewNavigation'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let editor: LexicalEditor
function Seed() {
  const [instance] = useLexicalComposerContext()
  useEffect(() => {
    editor = instance
    instance.update(
      () => {
        const text = $createTextNode('Paged editing')
        $getRoot().clear().append($createParagraphNode().append(text))
        text.select(0, 5)
      },
      { discrete: true },
    )
  }, [instance])
  return null
}
it('uses physical paper dimensions and groups fragmented columns into pages', () => {
  const portrait = screenPageGeometry(DEFAULT_NOTE_LAYOUT)
  const landscape = screenPageGeometry({ ...DEFAULT_NOTE_LAYOUT, orientation: 'landscape' })
  expect(portrait.width).toBeCloseTo((210 * 96) / 25.4)
  expect(landscape.width).toBe(portrait.height)
  expect(
    screenPageGeometry({
      ...DEFAULT_NOTE_LAYOUT,
      pageSizeId: 'custom',
      customPageWidthMm: 100,
      customPageHeightMm: 150,
    }).width,
  ).toBeCloseTo((100 * 96) / 25.4)
  expect(pageCountForWidth(600, 600, 100)).toBe(1)
  expect(pageCountForWidth(1300, 600, 100)).toBe(2)
  expect(pageCountForWidth(2000, 600, 100)).toBe(3)
})
it('switches pages and preview independently without replacing the editor or changing document content', async () => {
  jest.useFakeTimers()
  localStorage.clear()
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () =>
      root.render(
        createElement(
          LexicalComposer,
          {
            initialConfig: {
              namespace: 'document-pages',
              onError: (error: Error) => {
                throw error
              },
            },
          },
          createElement(DocumentPages, {
            noteUuid: 'pages',
            children: createElement(RichTextPlugin, {
              contentEditable: createElement(ContentEditable, { className: 'ContentEditable__root' }),
              placeholder: null,
              ErrorBoundary: LexicalErrorBoundary,
            }),
          }),
          createElement(Seed),
        ),
      ),
    )
    const liveRoot = editor.getRootElement(),
      before = JSON.stringify(editor.getEditorState().toJSON())
    act(() => saveNoteLayout('pages', { ...DEFAULT_NOTE_LAYOUT, pagedEditing: true, pagePreview: true }))
    await act(async () => jest.advanceTimersByTimeAsync(160))
    expect(container.querySelector('[data-srn-paged-editing="true"]')).not.toBeNull()
    expect(container.querySelector('[aria-label="Paginated note preview"]')?.textContent).toContain('Paged editing')
    expect(container.querySelectorAll('[contenteditable="true"]')).toHaveLength(1)
    expect(editor.getRootElement()).toBe(liveRoot)
    expect(JSON.stringify(editor.getEditorState().toJSON())).toBe(before)
    act(() => saveNoteLayout('pages', { ...loadNoteLayout('pages'), pagedEditing: false }))
    await act(async () => jest.advanceTimersByTimeAsync(160))
    expect(container.querySelector('[data-srn-paged-editing]')).toBeNull()
    expect(container.querySelector('[aria-label="Paginated note preview"]')).not.toBeNull()
    act(() =>
      editor.update(
        () => {
          $getRoot()
            .clear()
            .append($createParagraphNode().append($createTextNode('Updated body')))
        },
        { discrete: true },
      ),
    )
    await act(async () => jest.advanceTimersByTimeAsync(160))
    expect(container.querySelector('[aria-label="Page preview content"]')?.textContent).toBe('Updated body')
    act(() => {
      editor.setEditable(false)
      saveNoteLayout('pages', { ...loadNoteLayout('pages'), pagedEditing: true, pagePreview: false })
    })
    expect(container.querySelector('[data-srn-paged-editing="true"]')).not.toBeNull()
    expect(container.querySelector('[aria-label="Paginated note preview"]')).toBeNull()
    expect(editor.isEditable()).toBe(false)
    expect(editor.getRootElement()).toBe(liveRoot)
  } finally {
    act(() => root.unmount())
    container.remove()
    jest.useRealTimers()
  }
})

it.each(['ltr', 'rtl'])('moves through fragmented pages in %s using native scroll offsets', async (direction) => {
  jest.useFakeTimers()
  const host = document.createElement('div')
  host.dir = direction
  document.body.append(host)
  const root = createRoot(host)
  const width = jest.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(1950)
  const note = 'direction-' + direction
  const previousDirection = document.documentElement.dir
  try {
    saveNoteLayout(note, { ...DEFAULT_NOTE_LAYOUT, pagedEditing: true, pagePreview: true })
    await act(async () =>
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: note,
            onError: (error) => {
              throw error
            },
          }}
        >
          <DocumentPages noteUuid={note}>
            <ContentEditable className="ContentEditable__root" />
          </DocumentPages>
          <Seed />
        </LexicalComposer>,
      ),
    )
    await act(async () => jest.advanceTimersByTimeAsync(160))
    const viewport = host.querySelector<HTMLElement>('.srn-document-edit-viewport')!
    viewport.style.direction = direction
    const scrollTo = jest.fn()
    viewport.scrollTo = scrollTo
    const buttons = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
    const step = screenPageGeometry(DEFAULT_NOTE_LAYOUT).width + 24
    const stride = step * 0.75 * (direction === 'rtl' ? -1 : 1)
    act(() => buttons('Next editing page').click())
    expect(scrollTo).toHaveBeenCalledWith({ left: stride, behavior: 'auto' })
    viewport.scrollLeft = stride * 2
    act(() => {
      viewport.dispatchEvent(new Event('scroll'))
    })
    expect(host.querySelector('[aria-label="editing page"]')?.textContent).toContain('Page 3 of 3')
    expect(buttons('Next editing page').disabled).toBe(true)
    act(() => buttons('Next preview page').click())
    expect(
      host.querySelector<HTMLElement>('.srn-preview-flow-host')!.style.getPropertyValue('--srn-preview-offset'),
    ).toBe(`${step}px`)
    expect(host.querySelector('[aria-label="preview page"]')?.textContent).toContain('Page 2 of 3')
    viewport.style.direction = direction === 'ltr' ? 'rtl' : 'ltr'
    await act(async () => {
      document.documentElement.dir = viewport.style.direction
    })
    expect(scrollTo).toHaveBeenLastCalledWith({ left: -2 * stride, behavior: 'auto' })
  } finally {
    act(() => root.unmount())
    document.documentElement.dir = previousDirection
    width.mockRestore()
    host.remove()
    jest.useRealTimers()
  }
})

it('shows stacked reading pages and sends heading and bookmark jumps to the vertical viewport', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.useFakeTimers()
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const width = jest.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(1950)
  const NumberFormat = Intl.NumberFormat
  const formatter = jest
    .spyOn(Intl, 'NumberFormat')
    .mockImplementation((locale, options) => new NumberFormat(locale === 'ar' ? 'ar-EG' : locale, options))
  const note = 'vertical-pages'
  try {
    saveNoteLayout(note, {
      ...DEFAULT_NOTE_LAYOUT,
      pagedEditing: true,
      pageMovement: 'vertical',
      showRuler: true,
      showGridlines: true,
      header: { enabled: true, text: 'Header {page} / {total}', align: 'left' },
      footer: { enabled: true, text: 'Footer', align: 'center' },
      pageNumbering: { ...DEFAULT_NOTE_LAYOUT.pageNumbering, enabled: true, format: 'n-of-total' },
    })
    await act(async () =>
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: note,
            onError: (error) => {
              throw error
            },
          }}
        >
          <DocumentPages noteUuid={note}>
            <ContentEditable className="ContentEditable__root" />
          </DocumentPages>
          <Seed />
        </LexicalComposer>,
      ),
    )
    await act(async () => jest.advanceTimersByTimeAsync(160))
    expect(host.querySelector('.srn-document-pages')?.getAttribute('data-srn-page-movement')).toBe('vertical')
    expect(host.querySelector('.srn-document-pages')?.getAttribute('data-srn-gridlines')).toBe('true')
    expect(host.querySelector('[role="img"]')).not.toBeNull()
    expect(host.querySelectorAll('.srn-vertical-page-slot')).toHaveLength(3)
    expect(host.querySelector('.srn-vertical-page-slot')?.textContent).toContain('Header 1')
    expect(host.querySelector('.srn-vertical-page-slot')?.textContent).toContain('Paged editing')
    const liveRoot = editor.getRootElement()!
    const target = liveRoot.firstElementChild as HTMLElement
    const viewport = host.querySelector<HTMLElement>('.srn-document-edit-viewport')!
    viewport.scrollTo = jest.fn()
    const geometry = screenPageGeometry(loadNoteLayout(note))
    // An anchor near the right edge of page two must still navigate to page two.
    target.getBoundingClientRect = () => ({ ...liveRoot.getBoundingClientRect(), left: geometry.width + 400 })
    act(() => scrollDocumentTarget(target, { behavior: 'smooth' }))
    expect(viewport.scrollTo).toHaveBeenLastCalledWith({ top: (geometry.height + 24) * 0.75, behavior: 'auto' })
    expect(host.querySelector('[aria-label="reading page"]')?.textContent).toContain('Page 2 of 3')
    const zoomOption = host.querySelector('select option[value="1"]')
    expect(zoomOption?.textContent).toBe('100%')

    await act(() => changeLanguage('ar'))
    const readingControls = host.querySelector('[aria-label="صفحة القراءة"]')
    expect(readingControls?.querySelector('[aria-label="صفحة القراءة السابقة"]')).toBeInstanceOf(HTMLButtonElement)
    expect(readingControls?.querySelector('[aria-label="صفحة القراءة التالية"]')).toBeInstanceOf(HTMLButtonElement)
    expect(host.querySelector('.srn-vertical-page-slot .srn-paper-header')?.textContent).toBe('Header ١ / ٣')
    expect(host.querySelector('.srn-vertical-page-slot .srn-paper-footer')?.textContent).toContain('١ / ٣')
    expect(zoomOption?.textContent).toBe(new NumberFormat('ar-EG', { style: 'percent' }).format(1))
    expect(readingControls?.textContent).toContain('صفحة ٢ من ٣')

    await act(() => changeLanguage('tr'))
    expect(host.querySelector('[aria-label="okuma sayfası"]')?.textContent).toContain('Sayfa 2 / 3')
    await act(() => changeLanguage('en-US'))

    act(() => saveNoteLayout(note, { ...loadNoteLayout(note), pageMovement: 'horizontal' }))
    expect(host.querySelector('.srn-vertical-page-track')).toBeNull()
    expect(editor.getRootElement()).toBe(liveRoot)
    expect(host.querySelectorAll('[contenteditable="true"]')).toHaveLength(1)

    await act(async () => {
      editor.setEditable(false)
      saveNoteLayout(note, { ...loadNoteLayout(note), pageMovement: 'vertical' })
      await changeLanguage('ja')
    })
    const sideToSide = Array.from(host.querySelectorAll('button')).find(
      (button) => button.textContent === 'ページを横に並べる',
    )!
    expect(sideToSide).toBeDefined()
    await act(async () => sideToSide.click())
    expect(host.querySelector('[data-srn-page-movement]')?.getAttribute('data-srn-page-movement')).toBe('horizontal')
    expect(host.querySelector('[aria-label="閲覧ページ"]')?.textContent).toContain('ページ目')
    expect(host.querySelector('[aria-label="編集ページ"]')).toBeNull()
    expect(editor.isEditable()).toBe(false)

    act(() => saveNoteLayout(note, { ...loadNoteLayout(note), marginId: 'custom', customMargin: '110mm' }))
    const warning = host.querySelector('[role="alert"]')
    expect(warning?.textContent).toBe(
      '余白が大きすぎるため、印刷できる領域がありません。余白を狭くするか、ページサイズを大きくしてください。',
    )
    await act(() => changeLanguage('tr'))
    expect(warning?.textContent).toBe(
      'Kenar boşlukları yazdırılabilir alan bırakmıyor. Kenar boşluklarını azaltın veya sayfa boyutlarını artırın.',
    )
  } finally {
    await act(async () => root.unmount())
    width.mockRestore()
    formatter.mockRestore()
    host.remove()
    jest.useRealTimers()
    await changeLanguage('en-US')
  }
})
