/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { $getRoot, $setSelection, createEditor, type LexicalEditor } from 'lexical'
import {
  $createTableNodeWithDimensions,
  $createTableSelectionFrom,
  TableNode,
  TableRowNode,
  TableCellNode,
} from '@lexical/table'
import TableActionMenuPlugin from './index'

let mockEditor: LexicalEditor
jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: () => [mockEditor] }))
jest.mock('@/Hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm', md: 'md' },
}))
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, opts?: { count?: number }) => key + (opts?.count ?? '') }),
}))
jest.mock(
  '@/Components/Popover/Popover',
  () =>
    ({ children, anchorPoint }: { children: React.ReactNode; anchorPoint: { x: number; y: number } }) => (
      <div data-point={anchorPoint.x + ',' + anchorPoint.y}>{children}</div>
    ),
)
jest.mock('./TableLayoutMenuSection', () => ({ TableLayoutMenuSection: () => null }))
jest.mock('../TableFilterPlugin/TableFilterMenuSection', () => () => null)
jest.mock('../EditorContextEditActions', () => () => null)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLElement, root: Root, content: HTMLElement, table: HTMLTableElement
const cell = (row: number, col: number) => table.rows[row].cells[col]
const menu = () => host.querySelector('menu')
const action = async (name: string) => {
  const button = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === name)
  expect(button).toBeDefined()
  await act(async () => button!.click())
}
const fire = async (node: Element, event: Event) => {
  await act(async () => {
    node.dispatchEvent(event)
  })
  return event.defaultPrevented
}
const context = (node: Element) =>
  fire(node, new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 150, clientY: 120 }))
function select(multiple = false) {
  mockEditor.update(
    () => {
      const grid = $getRoot().getFirstChildOrThrow() as TableNode
      const a = (grid.getFirstChildOrThrow() as TableRowNode).getFirstChildOrThrow() as TableCellNode
      const b = (grid.getChildAtIndex(1) as TableRowNode).getChildAtIndex(1) as TableCellNode
      if (multiple) $setSelection($createTableSelectionFrom(grid, b, a))
      else a.selectStart()
    },
    { discrete: true },
  )
}
beforeEach(async () => {
  host = document.createElement('div')
  content = document.createElement('div')
  content.setAttribute('contenteditable', 'true')
  document.body.append(host, content)
  mockEditor = createEditor({ nodes: [TableNode, TableRowNode, TableCellNode] })
  mockEditor.setRootElement(content)
  mockEditor.update(
    () => {
      $getRoot().append($createTableNodeWithDimensions(3, 3, false))
    },
    { discrete: true },
  )
  table = content.querySelector('table')!
  root = createRoot(host)
  await act(async () => root.render(<TableActionMenuPlugin anchorElem={host} cellMerge />))
  select()
})
afterEach(async () => {
  await act(async () => root.unmount())
  mockEditor.setRootElement(null)
  content.remove()
  host.remove()
  jest.useRealTimers()
})
it('has no overlay on selection and acts on the right-clicked cell after focus changes', async () => {
  expect(host.querySelector('button')).toBeNull()
  const original = cell(0, 0)
  const clicked = cell(2, 2)
  expect(await context(clicked.querySelector('p')!)).toBe(true)
  expect(host.querySelector('[data-point="150,120"]')).not.toBeNull()
  mockEditor.update(
    () => {
      $setSelection(null)
    },
    { discrete: true },
  )
  await action('deleteRow')
  expect(table.rows).toHaveLength(2)
  expect(original.isConnected).toBe(true)
  expect(clicked.isConnected).toBe(false)
  expect(menu()).toBeNull()
})
it('preserves a reversed rectangle when invoked from inside, including merge', async () => {
  select(true)
  await context(cell(1, 0))
  expect(menu()?.textContent).toContain('tableInsertRowsAbove2')
  await action('tableMergeCells')
  expect(cell(0, 0).colSpan).toBe(2)
  expect(cell(0, 0).rowSpan).toBe(2)
  await context(cell(0, 0))
  await action('tableUnmergeCells')
  expect(table.rows[1].cells).toHaveLength(3)
})
it('inserts the advertised row count and retargets outside a range', async () => {
  select(true)
  await context(cell(1, 1))
  await action('tableInsertRowsBelow2')
  expect(table.rows).toHaveLength(5)
  select(true)
  await context(cell(2, 2))
  expect(menu()?.textContent).not.toContain('tableMergeCells')
  await action('deleteColumn')
  expect(table.rows[0].cells).toHaveLength(2)
})
it('inserts every selected column even when Lexical moves the selection on the first insert', async () => {
  select(true)
  await context(cell(1, 1))
  await action('tableInsertColumnsRight2')
  expect(table.rows[0].cells).toHaveLength(5)
})
it('does not delete a changed rectangle after a concurrent row insertion', async () => {
  select(true)
  await context(cell(0, 0))
  await act(async () =>
    mockEditor.update(
      () => {
        const grid = $getRoot().getFirstChildOrThrow() as TableNode
        const row = $createTableNodeWithDimensions(1, 3, false).getFirstChildOrThrow()
        grid.getFirstChildOrThrow().insertAfter(row)
      },
      { discrete: true },
    ),
  )
  await action('deleteRow')
  expect(table.rows).toHaveLength(4)
})
it.each(['F10', 'ContextMenu'])('opens from the keyboard using %s and restores focus on Escape', async (key) => {
  jest.spyOn(cell(0, 0), 'getBoundingClientRect').mockReturnValue({ left: 90, bottom: 70 } as DOMRect)
  expect(
    await fire(
      content,
      new KeyboardEvent('keydown', { key, shiftKey: key === 'F10', bubbles: true, cancelable: true }),
    ),
  ).toBe(true)
  expect(host.querySelector('[data-point="90,70"]')).not.toBeNull()
  await fire(menu()!, new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  expect(menu()).toBeNull()
  expect(document.activeElement).toBe(content)
})
it('leaves inputs, non-table areas and readonly editors alone', async () => {
  const input = document.createElement('input')
  cell(0, 0).appendChild(input)
  expect(await context(input)).toBe(false)
  expect(await context(content)).toBe(false)
  await act(async () => mockEditor.setEditable(false))
  expect(await context(cell(0, 0))).toBe(false)
  expect(menu()).toBeNull()
})
it('cancels a moving touch, opens on a hold and suppresses its follow-up click', async () => {
  jest.useFakeTimers()
  const target = cell(2, 1)
  const touch = (type: string, x = 0) =>
    fire(
      target,
      Object.assign(new MouseEvent(type, { bubbles: true, clientX: x }), { pointerType: 'touch', pointerId: 1 }),
    )
  await touch('pointerdown')
  await touch('pointermove', 32)
  await act(async () => {
    jest.advanceTimersByTime(600)
  })
  expect(menu()).toBeNull()
  await touch('pointerdown')
  await act(async () => {
    jest.advanceTimersByTime(600)
  })
  expect(menu()).not.toBeNull()
  await touch('pointerup')
  expect(await fire(target, new MouseEvent('click', { bubbles: true, cancelable: true }))).toBe(true)
})
