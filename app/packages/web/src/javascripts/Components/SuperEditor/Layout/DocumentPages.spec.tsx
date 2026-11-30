/** @jest-environment jsdom */
import { act, createElement, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { $createParagraphNode, $createTextNode, $getRoot, type LexicalEditor } from 'lexical'
import { DocumentPages, pageCountForWidth, screenPageGeometry } from './DocumentPages'
import { DEFAULT_NOTE_LAYOUT, loadNoteLayout, saveNoteLayout } from './layoutSettings'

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
