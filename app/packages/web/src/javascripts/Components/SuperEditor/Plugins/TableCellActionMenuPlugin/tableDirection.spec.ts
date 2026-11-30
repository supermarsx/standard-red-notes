/** @jest-environment jsdom */
import { $getRoot, createEditor } from 'lexical'
import { $createTableNodeWithDimensions, TableCellNode, TableNode, TableRowNode } from '@lexical/table'
import { $insertTableColumnOnPhysicalSide, tableCellMenuPosition } from './tableDirection'

it.each([
  ['ltr', 'left', 1],
  ['ltr', 'right', 0],
  ['rtl', 'left', 0],
  ['rtl', 'right', 1],
] as const)('in a %s table, inserts on the physical %s side of the selected cell', (direction, side, expectedIndex) => {
  const editor = createEditor({ nodes: [TableNode, TableRowNode, TableCellNode] })
  const root = document.createElement('div')
  document.body.append(root)
  editor.setRootElement(root)
  try {
    editor.update(
      () => {
        $getRoot().append($createTableNodeWithDimensions(1, 2, false))
      },
      { discrete: true },
    )
    const table = root.querySelector('table')!
    table.style.direction = direction
    const original = table.rows[0].cells[0]
    // Cell text can read in a different direction from the table's column order.
    original.style.direction = direction === 'ltr' ? 'rtl' : 'ltr'
    editor.update(
      () => {
        const row = ($getRoot().getFirstChildOrThrow() as TableNode).getFirstChildOrThrow() as TableRowNode
        ;(row.getFirstChildOrThrow() as TableCellNode).selectStart()
        $insertTableColumnOnPhysicalSide(editor, side)
      },
      { discrete: true },
    )
    expect(table.rows[0].cells.length).toBe(3)
    expect(original.cellIndex).toBe(expectedIndex)
  } finally {
    editor.setRootElement(null)
    root.remove()
  }
})

it.each([
  ['ltr', 132],
  ['rtl', 28],
] as const)('anchors the menu inside a zoomed %s cell at its inline end', (direction, expectedLeft) => {
  const anchor = document.createElement('div'),
    table = document.createElement('table'),
    button = document.createElement('div')
  const cell = table.insertRow().insertCell()
  table.style.direction = direction
  anchor.append(table, button)
  document.body.append(anchor)
  try {
    Object.defineProperty(button, 'offsetWidth', { value: 20 })
    jest.spyOn(button, 'getBoundingClientRect').mockReturnValue({ width: 10, height: 10 } as DOMRect)
    jest.spyOn(cell, 'getBoundingClientRect').mockReturnValue({ left: 110, right: 180, top: 55 } as DOMRect)
    jest.spyOn(anchor, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 50 } as DOMRect)
    expect(tableCellMenuPosition(cell, anchor, button)).toEqual({ left: expectedLeft, top: 18 })
  } finally {
    anchor.remove()
  }
})
