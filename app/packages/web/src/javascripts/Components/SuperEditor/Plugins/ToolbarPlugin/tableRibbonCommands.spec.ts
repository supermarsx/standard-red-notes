import {
  $computeTableMapSkipCellCheck,
  $createTableNodeWithDimensions,
  $createTableSelectionFrom,
  TableCellHeaderStates,
  TableCellNode,
  TableNode,
  TableRowNode,
} from '@lexical/table'
import { $getRoot, $setSelection, createEditor, type ParagraphNode } from 'lexical'
import {
  $getTableColumnWidthPolicies,
  $getTableWidthSetting,
  $getTableHeaderSetting,
} from '../../Lexical/Nodes/TableLayoutPolicy'
import { $applyTableAction, $tableRibbonState, $tableTarget, type TableAction } from './tableRibbonCommands'

function fixture() {
  const editor = createEditor({
    namespace: 'table-ribbon',
    nodes: [TableNode, TableRowNode, TableCellNode],
    onError: (error) => {
      throw error
    },
  })
  const update = (fn: () => void) => editor.update(fn, { discrete: true })
  const table = () => $getRoot().getFirstChild() as TableNode
  const cell = (row: number, col: number) => $computeTableMapSkipCellCheck(table(), null, null)[0][row][col].cell
  const select = (r: number, c: number, endRow = r, endColumn = c) =>
    update(() => {
      if (r === endRow && c === endColumn) {
        cell(r, c).selectStart()
      } else {
        $setSelection($createTableSelectionFrom(table(), cell(r, c), cell(endRow, endColumn)))
      }
    })
  const run = (action: TableAction) => update(() => $applyTableAction(editor, $tableTarget()!, action))
  const read = <T>(fn: () => T) => editor.getEditorState().read(fn)
  update(() => {
    $getRoot().append($createTableNodeWithDimensions(3, 3, false))
  })
  select(0, 0)
  return { editor, update, table, cell, select, run, read }
}

it('keeps saved per-column widths across AutoFit modes and resets them on request', () => {
  const { select, run, read, table, editor } = fixture()
  select(2, 2, 1, 1)
  run({ type: 'width', mode: 'percent', value: 30 })
  read(() => expect($getTableColumnWidthPolicies(table()).map((policy) => policy.value)).toEqual([undefined, 30, 30]))
  for (const value of ['equal', 'content', 'full', 'fixed'] as const) {
    run({ type: 'method', value })
    read(() => expect($getTableWidthSetting(table()).method).toBe(value))
  }
  const reloaded = editor.parseEditorState(JSON.stringify(editor.getEditorState()))
  reloaded.read(() => expect($getTableColumnWidthPolicies(table())[1]).toMatchObject({ mode: 'percent', value: 30 }))
  run({ type: 'tableResetWidths' })
  read(() => expect($getTableColumnWidthPolicies(table()).every((policy) => policy.mode === 'auto')).toBe(true))
})

it('applies formatting only inside a reversed rectangle and clears shading', () => {
  const { select, run, read, cell } = fixture()
  select(2, 1, 1, 0)
  run({ type: 'color', value: '#123abc' })
  run({ type: 'vertical', value: 'middle' })
  run({ type: 'horizontal', value: 'right' })
  read(() => {
    for (const entry of [cell(1, 0), cell(1, 1), cell(2, 0), cell(2, 1)]) {
      expect(entry.getBackgroundColor()).toBe('#123abc')
      expect(entry.getVerticalAlign()).toBe('middle')
      expect((entry.getFirstChild() as ParagraphNode).getFormatType()).toBe('right')
    }
    expect(cell(0, 0).getBackgroundColor()).toBeNull()
    expect(cell(1, 2).getVerticalAlign()).toBeUndefined()
  })
  run({ type: 'color', value: null })
  read(() => expect(cell(1, 0).getBackgroundColor()).toBeNull())
})

it('resizes selected rows, distributes heights and supports returning to automatic height', () => {
  const { select, run, read, table } = fixture()
  const heights = () =>
    read(() =>
      table()
        .getChildren()
        .map((row) => (row as TableRowNode).getHeight()),
    )
  run({ type: 'height', value: 40 })
  select(1, 0, 2, 1)
  run({ type: 'height', value: 70 })
  run({ type: 'height', value: -1 })
  expect(heights()).toEqual([40, 70, 70])
  run({ type: 'tableSelectAll' })
  run({ type: 'tableDistributeRows' })
  expect(heights()).toEqual([60, 60, 60])
  run({ type: 'height' })
  expect(heights()).toEqual([undefined, undefined, undefined])
})

it('uses logical header columns after merges and preserves other header bits', () => {
  const { select, run, read, cell, table } = fixture()
  select(0, 0, 0, 1)
  run({ type: 'tableMergeCells' })
  read(() => expect($tableRibbonState($tableTarget()!)?.canSplit).toBe(true))
  select(0, 2)
  run({ type: 'toggleRowHeader' })
  run({ type: 'toggleColumnHeader' })
  run({ type: 'tableHeadersDifferentiated' })
  read(() => {
    expect(cell(0, 2).getHeaderStyles()).toBe(TableCellHeaderStates.BOTH)
    expect(cell(2, 2).getHeaderStyles()).toBe(TableCellHeaderStates.COLUMN)
    expect(cell(0, 0).getHeaderStyles()).toBe(TableCellHeaderStates.ROW)
    expect($getTableHeaderSetting(table()).differentiated).toBe(false)
  })
})

it('inserts, selects and removes rows and columns through Lexical', () => {
  const { select, run, read, table } = fixture()
  const dimensions = () => read(() => [table().getChildrenSize(), table().getColumnCount()])
  run({ type: 'insertRowBelow' })
  select(0, 0)
  run({ type: 'insertColumnRight' })
  expect(dimensions()).toEqual([4, 4])
  select(1, 1)
  run({ type: 'tableSelectColumn' })
  run({ type: 'deleteColumn' })
  select(1, 1)
  run({ type: 'tableSelectRow' })
  run({ type: 'deleteRow' })
  expect(dimensions()).toEqual([3, 3])
  select(0, 0)
  run({ type: 'deleteTable' })
  read(() =>
    expect(
      $getRoot()
        .getChildren()
        .some((node) => node instanceof TableNode),
    ).toBe(false),
  )
})

it('shows mixed dimensions until one value is applied across the selection', () => {
  const { read, run, select } = fixture()
  run({ type: 'width', mode: 'fixed', value: 144 })
  run({ type: 'height', value: 48 })
  select(0, 0, 1, 1)
  const state = () => read(() => $tableRibbonState($tableTarget()!))
  expect(state()).toMatchObject({ mixedWidth: true, mixedHeight: true, mode: 'mixed' })
  run({ type: 'width', mode: 'fixed', value: 180 })
  run({ type: 'height', value: 60 })
  expect(state()).toMatchObject({ mixedWidth: false, mixedHeight: false, width: 180, height: 60 })
})

it('refuses stale targets and read-only edits', () => {
  const { read, select, editor, update, run, table } = fixture()
  const stale = read(() => $tableTarget()!)
  select(1, 1)
  update(() => $applyTableAction(editor, stale, { type: 'deleteTable' }))
  editor.setEditable(false)
  run({ type: 'deleteTable' })
  read(() => expect(table().getChildrenSize()).toBe(3))
})
