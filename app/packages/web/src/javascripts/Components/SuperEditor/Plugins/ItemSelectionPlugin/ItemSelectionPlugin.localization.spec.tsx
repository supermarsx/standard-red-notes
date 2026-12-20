/** @jest-environment jsdom */
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentType, type SNNote } from '@standardrednotes/snjs'
import { $createParagraphNode, $createTextNode, $getRoot, COMMAND_PRIORITY_EDITOR, type LexicalEditor } from 'lexical'
import { act, type ReactNode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { INSERT_BUBBLE_COMMAND, INSERT_FILE_COMMAND } from '../Commands'
import { ItemSelectionPlugin } from './ItemSelectionPlugin'

const mockApplication = {}
const mockCurrentNote = { uuid: 'current-note' } as SNNote
const mockNote = { content_type: ContentType.TYPES.Note, uuid: 'matching-note', title: 'Family archive' }
const mockFile = { content_type: ContentType.TYPES.File, uuid: 'matching-file', title: 'Family photo.png' }
const mockLinking = { createAndAddNewTag: jest.fn() }
const mockSearch = jest.fn()

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@/Controllers/LinkingControllerProvider', () => ({ useLinkingController: () => mockLinking }))
jest.mock('@/Utils/Items/Search/getSearchResults', () => ({
  getLinkingSearchResults: (...args: unknown[]) => mockSearch(...args),
}))
jest.mock('@/Components/LinkedItems/LinkedItemMeta', () => ({
  __esModule: true,
  default: ({ item }: { item: { title: string } }) => <span>{item.title}</span>,
}))
jest.mock('@/Components/Popover/Popover', () => {
  const { createPortal } = jest.requireActual<typeof import('react-dom')>('react-dom')
  return {
    __esModule: true,
    default: ({ title, children }: { title: string; children: ReactNode }) =>
      createPortal(<div data-picker-title={title}>{children}</div>, document.body),
  }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the mounted typeahead and keeps its query, focus, highlighted option and callbacks', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const rangeRect = Object.getOwnPropertyDescriptor(Range.prototype, 'getBoundingClientRect')
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(30, 20, 100, 16),
  })
  const scrollIntoView = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: () => undefined })
  const resizeObserver = globalThis.ResizeObserver
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  mockSearch.mockImplementation(() => ({
    linkedItems: [mockNote],
    unlinkedItems: [mockFile],
    shouldShowCreateTag: true,
  }))
  mockLinking.createAndAddNewTag.mockResolvedValue({ uuid: 'new-topic' })
  const insertFile = jest.fn(() => true)
  const insertBubble = jest.fn(() => true)
  let editor!: LexicalEditor
  function Capture() {
    const [composerEditor] = useLexicalComposerContext()
    useEffect(() => {
      editor = composerEditor
      const unregisterFile = editor.registerCommand(INSERT_FILE_COMMAND, insertFile, COMMAND_PRIORITY_EDITOR)
      const unregisterBubble = editor.registerCommand(INSERT_BUBBLE_COMMAND, insertBubble, COMMAND_PRIORITY_EDITOR)
      return () => {
        unregisterFile()
        unregisterBubble()
      }
    }, [composerEditor])
    return null
  }

  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  try {
    await act(async () => {
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: 'item-selection-locale',
            onError: (error) => {
              throw error
            },
          }}
        >
          <RichTextPlugin
            contentEditable={<ContentEditable aria-label="Editor" />}
            placeholder={null}
            ErrorBoundary={LexicalErrorBoundary}
          />
          <ItemSelectionPlugin currentNote={mockCurrentNote} />
          <Capture />
        </LexicalComposer>,
      )
    })
    const editable = editor.getRootElement()!
    const typeQuery = (query: string) =>
      act(async () => {
        editable.focus()
        editor.update(
          () => {
            const text = $createTextNode(`@${query}`)
            $getRoot().clear().append($createParagraphNode().append(text))
            text.selectEnd()
          },
          { discrete: true },
        )
      })
    const key = (key: string) =>
      act(async () => {
        editable.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      })

    await typeQuery('Family')
    const anchor = document.getElementById('typeahead-menu')!
    const title = document.getElementById(anchor.getAttribute('aria-labelledby')!)!
    const options = document.getElementById(anchor.getAttribute('aria-owns')!)!
    expect(title.textContent).toBe('Select an item')
    expect(options.getAttribute('role')).toBe('group')
    expect(anchor.contains(options)).toBe(false)
    expect(editable.getAttribute('aria-controls')).toBe(anchor.id)
    await key('ArrowDown')
    expect(editable.getAttribute('aria-activedescendant')).toBe('typeahead-item-1')
    const file = options.querySelector('[aria-selected=true]')
    expect(file?.textContent).toBe('Family photo.png')
    const queries = mockSearch.mock.calls.length

    await act(() => changeLanguage('pt-PT'))
    expect(document.getElementById(anchor.id)).toBe(anchor)
    expect(document.getElementById(anchor.getAttribute('aria-labelledby')!)).toBe(title)
    expect(title.textContent).toBe('Selecionar um item')
    expect(options.querySelector('[aria-selected=true]')).toBe(file)
    expect(editable.getAttribute('aria-activedescendant')).toBe('typeahead-item-1')
    expect(document.activeElement).toBe(editable)
    expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toBe('@Family')
    expect(mockSearch).toHaveBeenCalledTimes(queries)
    expect(insertFile).not.toHaveBeenCalled()
    expect(insertBubble).not.toHaveBeenCalled()

    await key('Enter')
    expect(insertFile).toHaveBeenCalledWith('matching-file', editor)
    expect(document.getElementById('typeahead-menu')).toBeNull()
    expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toBe('')

    await typeQuery('Orçamento: 2027')
    const createTopic = [...document.querySelectorAll<HTMLButtonElement>('[role=option] button')].find((button) =>
      button.textContent?.includes('Criar e adicionar tópico'),
    )!
    expect(createTopic.textContent).toContain('Orçamento: 2027')
    await act(async () => createTopic.click())
    expect(mockLinking.createAndAddNewTag).toHaveBeenCalledWith('Orçamento: 2027')
    expect(insertBubble).toHaveBeenCalledWith('new-topic', editor)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    globalThis.ResizeObserver = resizeObserver
    for (const [prototype, property, descriptor] of [
      [Range.prototype, 'getBoundingClientRect', rangeRect],
      [Element.prototype, 'scrollIntoView', scrollIntoView],
    ] as const) {
      if (descriptor) {
        Object.defineProperty(prototype, property, descriptor)
      } else {
        Reflect.deleteProperty(prototype, property)
      }
    }
    await changeLanguage('en-US')
  }
})
