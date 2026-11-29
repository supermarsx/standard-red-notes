/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { $createListItemNode, $createListNode, ListItemNode, ListNode } from '@lexical/list'
import { $createTextNode, $getNodeByKey, $getRoot, $isTextNode, createEditor as createLexicalEditor } from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $getChecklistFlags } from '../Lexical/Nodes/ChecklistItemNode'
import ChecklistItemMenu from './ChecklistItemMenu'

jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: jest.fn() }))
jest.mock('@/Components/ApplicationProvider', () => ({ useApplicationOrNull: () => undefined }))
jest.mock('@/Components/Popover/Popover', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('@/Components/Menu/Menu', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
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
  }: {
    children: React.ReactNode
    onClick: () => void
    disabled?: boolean
  }) => (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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
    await act(async () => root.render(<ChecklistItemMenu flushChanges={flushChanges} />))
    await action('High priority')
    await action('Bold')
    editor.getEditorState().read(() => {
      const first = $getNodeByKey<ListItemNode>(keys[0])!
      const second = $getNodeByKey<ListItemNode>(keys[1])!
      expect($getChecklistFlags(first).priority).toBe('normal')
      expect($getChecklistFlags(second).priority).toBe('high')
      const text = second.getFirstChild()
      expect($isTextNode(text) && text.hasFormat('bold')).toBe(true)
    })
    expect(flushChanges).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
    editor.setRootElement(null)
    editorElement.remove()
    menuElement.remove()
  }
})
