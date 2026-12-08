/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { $createListItemNode, $createListNode, ListItemNode, ListNode } from '@lexical/list'
import {
  $createParagraphNode,
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  createEditor as createLexicalEditor,
} from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $createHeadingNode, HeadingNode } from '@lexical/rich-text'
import { $getChecklistFlags } from '../Lexical/Nodes/ChecklistItemNode'
import EditorElementContextMenu from '../Plugins/EditorElementContextMenu'

jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: jest.fn() }))
jest.mock('@/Components/ApplicationProvider', () => ({ useApplicationOrNull: () => undefined }))
jest.mock('@/Components/Popover/Popover', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('@/Components/Menu/Menu', () => ({
  __esModule: true,
  default: ({ children, a11yLabel, ...props }: React.ComponentProps<'menu'> & { a11yLabel?: string }) => (
    <menu aria-label={a11yLabel} {...props}>
      {children}
    </menu>
  ),
}))
jest.mock('@/Components/Menu/MenuSubmenu', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('@/Components/Menu/MenuItem', () => ({
  __esModule: true,
  default: ({
    children,
    onClick,
    disabled,
    icon,
  }: {
    children: React.ReactNode
    onClick: () => void
    disabled?: boolean
    icon?: string
  }) => (
    <button onClick={onClick} disabled={disabled} data-icon={icon}>
      {children}
    </button>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(async () => {
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => new DOMRect() })
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [] })
  initializeI18n()
  await changeLanguage('en')
})

it('targets the right-clicked task, applies priority and formatting, and leaves other rows untouched', async () => {
  const editor = createLexicalEditor({ namespace: 'task-context-menu', nodes: [ListNode, ListItemNode] })
  const editorElement = document.createElement('div')
  const menuElement = document.createElement('div')
  document.body.append(editorElement, menuElement)
  editor.setRootElement(editorElement)
  const keys: string[] = []
  editor.update(
    () => {
      const list = $createListNode('check')
      for (const label of ['First task', 'Second task']) {
        const item = $createListItemNode(false).append($createTextNode(label))
        list.append(item)
        keys.push(item.getKey())
      }
      $getRoot().append(list)
    },
    { discrete: true },
  )
  jest.mocked(useLexicalComposerContext).mockReturnValue([editor, {} as never])
  const root = createRoot(menuElement)
  const flushChanges = jest.fn()
  const action = async (label: string) => {
    await act(async () =>
      editor
        .getElementByKey(keys[1])
        ?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    )
    const option = [...menuElement.querySelectorAll('button')].find((button) => button.textContent === label)
    expect(option).toBeDefined()
    await act(async () => option?.click())
  }
  try {
    await act(async () => root.render(<EditorElementContextMenu flushChanges={flushChanges} />))
    await action('High priority')
    await action('Bold')
    await action('Duplicate item')
    editor.getEditorState().read(() => {
      const first = $getNodeByKey(keys[0]) as ListItemNode
      const second = $getNodeByKey(keys[1]) as ListItemNode
      expect($getChecklistFlags(first).priority).toBe('normal')
      expect($getChecklistFlags(second).priority).toBe('high')
      expect(second.getNextSibling()?.getTextContent()).toBe('Second task')
      const text = second.getFirstChild()
      expect($isTextNode(text) && text.hasFormat('bold')).toBe(true)
    })
    expect(flushChanges).toHaveBeenCalledTimes(3)
  } finally {
    await act(async () => root.unmount())
    editor.setRootElement(null)
    editorElement.remove()
    menuElement.remove()
  }
})

it('shares editing actions across list and heading menus and keeps plain paragraphs native', async () => {
  const editor = createLexicalEditor({
    namespace: 'element-context-menu',
    nodes: [ListNode, ListItemNode, HeadingNode],
  })
  const editorElement = document.createElement('div')
  const menuElement = document.createElement('div')
  document.body.append(editorElement, menuElement)
  editor.setRootElement(editorElement)
  jest.mocked(useLexicalComposerContext).mockReturnValue([editor, {} as never])
  const root = createRoot(menuElement)
  const keys = { heading: '', row: '', paragraph: '' }
  editorElement.tabIndex = 0
  editor.update(
    () => {
      const heading = $createHeadingNode('h2').append($createTextNode('Chapter'))
      const row = $createListItemNode().append($createTextNode('Zebra'))
      const list = $createListNode('bullet').append(row, $createListItemNode().append($createTextNode('Apple')))
      const paragraph = $createParagraphNode().append($createTextNode('Plain text'))
      keys.heading = heading.getKey()
      keys.row = row.getKey()
      keys.paragraph = paragraph.getKey()
      $getRoot().append(heading, list, paragraph)
    },
    { discrete: true },
  )
  const rightClick = async (key: string) => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    await act(async () => editor.getElementByKey(key)?.dispatchEvent(event))
    return event
  }
  const choose = async (name: string, icon?: string) => {
    const target = [...menuElement.querySelectorAll('button')].find((button) => button.textContent === name)
    expect(target).toBeDefined()
    if (icon) {
      expect(target?.dataset.icon).toBe(icon)
    }
    await act(async () => target?.click())
  }
  const expectEditingActions = () => {
    const names = [...menuElement.querySelectorAll('button')].map((button) => button.textContent)
    expect(names).toEqual(expect.arrayContaining(['Cut', 'Copy', 'Paste', 'Plain text', 'Markdown', 'Undo', 'Redo']))
  }
  try {
    await act(async () => root.render(<EditorElementContextMenu />))
    expect((await rightClick(keys.paragraph)).defaultPrevented).toBe(false)
    expect(menuElement.children).toHaveLength(0)

    expect((await rightClick(keys.row)).defaultPrevented).toBe(true)
    expectEditingActions()
    await choose('Text (A–Z)', 'arrows-sort-up')
    editor.getEditorState().read(() => {
      expect($getNodeByKey(keys.row)?.getPreviousSibling()?.getTextContent()).toBe('Apple')
    })

    expect((await rightClick(keys.heading)).defaultPrevented).toBe(true)
    expectEditingActions()
    await choose('Heading 3')
    editor.getEditorState().read(() => expect(($getNodeByKey(keys.heading) as HeadingNode | null)?.getTag()).toBe('h3'))

    await act(async () => {
      editor.update(() => $getNodeByKey(keys.row)?.selectStart(), { discrete: true })
      editorElement.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }),
      )
    })
    expect(menuElement.textContent).toContain('Duplicate item')
    const menu = menuElement.querySelector('[role="menu"]')!
    await act(async () => {
      menu.querySelector<HTMLButtonElement>('button')?.focus()
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    })
    expect(document.activeElement).toBe(editorElement)
    expect(menuElement.children).toHaveLength(0)

    const input = document.createElement('input')
    const rightClickInput = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    await act(async () => {
      editor.getElementByKey(keys.row)?.append(input)
      input.dispatchEvent(rightClickInput)
      input.remove()
    })
    expect(rightClickInput.defaultPrevented).toBe(false)
    expect(menuElement.children).toHaveLength(0)

    await rightClick(keys.row)
    await act(async () => editor.setEditable(false))
    expect(menuElement.children).toHaveLength(0)
    expect((await rightClick(keys.row)).defaultPrevented).toBe(false)
  } finally {
    await act(async () => root.unmount())
    editor.setRootElement(null)
    editorElement.remove()
    menuElement.remove()
  }
})

it('offers Select text, which selects exactly the pressed row’s own text', async () => {
  // On touch screens a long-press opens this menu instead of a native selection,
  // so the menu is the way to select a row's text.
  const editor = createLexicalEditor({ namespace: 'task-select-text', nodes: [ListNode, ListItemNode] })
  const editorElement = document.createElement('div')
  const menuElement = document.createElement('div')
  document.body.append(editorElement, menuElement)
  editor.setRootElement(editorElement)
  const keys: string[] = []
  editor.update(
    () => {
      const list = $createListNode('check')
      for (const label of ['First task', 'Second task', 'Third task']) {
        const item = $createListItemNode(false).append($createTextNode(label))
        list.append(item)
        keys.push(item.getKey())
      }
      $getRoot().append(list)
    },
    { discrete: true },
  )
  jest.mocked(useLexicalComposerContext).mockReturnValue([editor, {} as never])
  const root = createRoot(menuElement)
  try {
    await act(async () => root.render(<EditorElementContextMenu />))
    await act(async () =>
      editor
        .getElementByKey(keys[1])
        ?.querySelector('span')
        ?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    )
    const option = [...menuElement.querySelectorAll('button')].find((button) => button.textContent === 'Select text')
    expect(option?.getAttribute('data-icon')).toBe('select-all')
    await act(async () => option?.click())
    editor.getEditorState().read(() => {
      const selection = $getSelection()
      expect($isRangeSelection(selection) && selection.getTextContent()).toBe('Second task')
    })
    expect(menuElement.querySelector('[role="menu"]')).toBeNull()
    await act(async () => {
      await changeLanguage('pt-PT')
    })
    await act(async () =>
      editor
        .getElementByKey(keys[0])
        ?.querySelector('span')
        ?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    )
    const localized = [...menuElement.querySelectorAll('button')].find(
      (button) => button.getAttribute('data-icon') === 'select-all',
    )
    expect(localized?.textContent).toBe('Selecionar texto')
  } finally {
    await changeLanguage('en')
    await act(async () => root.unmount())
    editor.setRootElement(null)
    editorElement.remove()
    menuElement.remove()
  }
})
