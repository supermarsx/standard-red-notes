import {
  $computeTableCellRectBoundary,
  $computeTableMap,
  $createTableSelectionFrom,
  $deleteTableColumnAtSelection,
  $deleteTableRowAtSelection,
  $getTableCellNodeFromLexicalNode,
  $getTableNodeFromLexicalNodeOrThrow,
  $insertTableRowAtSelection,
  $isTableCellNode,
  $isTableNode,
  $isTableRowNode,
  $isTableSelection,
  $mergeCells,
  $unmergeCellNode,
  TableCellHeaderStates,
  type TableCellNode,
} from '@lexical/table'
import {
  $addUpdateTag,
  $getNodeByKey,
  $getSelection,
  $getState,
  $isElementNode,
  $isRangeSelection,
  $setSelection,
  $setState,
  HISTORY_PUSH_TAG,
  SKIP_DOM_SELECTION_TAG,
  type LexicalEditor,
} from 'lexical'
import {
  $getTableHeaderSetting,
  $getTableWidthSetting,
  $setTableHeadersDifferentiated,
  $setTableWidthMethod,
  columnWidthState,
  makeColumnWidthPolicy,
  type TableWidthMethod,
  type TableColumnWidthMode,
} from '../../Lexical/Nodes/TableLayoutPolicy'
import { $insertTableColumnOnPhysicalSide } from '../TableCellActionMenuPlugin/tableDirection'
import { MAX_TABLE_COLUMNS, MAX_TABLE_ROWS } from '../TablePlugin'

export type TableTarget = { tableKey: string; anchorKey: string; focusKey: string }

export function $tableTarget(): TableTarget | null {
  const selection = $getSelection()
  if (!$isRangeSelection(selection) && !$isTableSelection(selection)) {
    return null
  }
  const anchor = $getTableCellNodeFromLexicalNode(selection.anchor.getNode())
  const focus = $getTableCellNodeFromLexicalNode(selection.focus.getNode())
  if (!anchor || !focus || ($isRangeSelection(selection) && !anchor.is(focus))) {
    return null
  }
  const table = $getTableNodeFromLexicalNodeOrThrow(anchor)
  return table.is($getTableNodeFromLexicalNodeOrThrow(focus))
    ? { tableKey: table.getKey(), anchorKey: anchor.getKey(), focusKey: focus.getKey() }
    : null
}

// Resolve logical coordinates, including reversed selections and row/column spans.
// Keep node instances inside the current Lexical read or update only.
function $grid(target: TableTarget) {
  const table = $getNodeByKey(target.tableKey)
  const anchor = $getNodeByKey(target.anchorKey)
  const focus = $getNodeByKey(target.focusKey)
  if (
    !$isTableNode(table) ||
    !table.isAttached() ||
    !$isTableCellNode(anchor) ||
    !$isTableCellNode(focus) ||
    !table.is($getTableNodeFromLexicalNodeOrThrow(anchor)) ||
    !table.is($getTableNodeFromLexicalNodeOrThrow(focus))
  ) {
    return null
  }
  const [map, a, b] = $computeTableMap(table, anchor, focus)
  const bounds = $computeTableCellRectBoundary(map, a, b)
  const { minRow, maxRow, minColumn, maxColumn } = bounds
  const cells = new Set<TableCellNode>()
  const rows = table.getChildren().filter($isTableRowNode)
  const columns = map.reduce((count, row) => Math.max(count, row.length), 0)
  const columnCells = new Set<TableCellNode>()
  for (let r = 0; r < map.length; r++) {
    for (let c = minColumn; c <= maxColumn; c++) {
      const cell = map[r][c]?.cell
      if (!cell) {
        continue
      }
      if (r >= minRow && r <= maxRow) {
        cells.add(cell)
      }
      if (cell.getColSpan() === 1) {
        columnCells.add(cell)
      }
    }
  }
  return { table, anchor, focus, map, rows, columns, cells: [...cells], columnCells: [...columnCells], ...bounds }
}

const { ROW, COLUMN, NO_STATUS } = TableCellHeaderStates
export const MAX_ROW_HEIGHT = 2000

export function $tableRibbonState(target: TableTarget) {
  const grid = $grid(target)
  if (!grid) {
    return null
  }
  const { table, anchor, rows, columns, cells, columnCells, minRow, maxRow, minColumn, maxColumn, map } = grid
  // Widths are stored on non-spanning cells. Newly inserted rows can still
  // carry automatic widths, so read the first explicit setting per column.
  const policies = []
  for (let column = minColumn; column <= maxColumn; column++) {
    let policy = makeColumnWidthPolicy('auto')
    for (const row of map) {
      const cell = row[column]?.cell
      if (cell?.getColSpan() === 1) {
        policy = $getState(cell, columnWidthState)
        if (policy.mode !== 'auto') {
          break
        }
      }
    }
    policies.push(policy)
  }
  const policy = policies[0]
  const mixedWidth = policies.some((entry) => entry.mode !== policy.mode || entry.value !== policy.value)
  const height = rows[minRow]?.getHeight()
  const mixedHeight = rows.slice(minRow, maxRow + 1).some((row) => row.getHeight() !== height)
  const firstBlock = anchor.getFirstChild()
  return {
    ...target,
    method: $getTableWidthSetting(table).method,
    headers: $getTableHeaderSetting(table).differentiated,
    rowHeader: anchor.hasHeaderState(ROW),
    columnHeader: anchor.hasHeaderState(COLUMN),
    canMerge: cells.length > 1,
    canSplit: cells.length === 1 && (anchor.getColSpan() > 1 || anchor.getRowSpan() > 1),
    canAddRow: rows.length < MAX_TABLE_ROWS,
    canAddColumn: columns < MAX_TABLE_COLUMNS,
    canSize: columnCells.length > 0,
    mode: policies.some((entry) => entry.mode !== policy.mode) ? ('mixed' as const) : policy.mode,
    mixedWidth,
    mixedHeight,
    width: mixedWidth ? undefined : policy.value,
    height: mixedHeight ? undefined : height,
    columnCount: columns,
    vertical: anchor.getVerticalAlign() || 'top',
    horizontal: $isElementNode(firstBlock) ? firstBlock.getFormatType() : '',
    color: anchor.getBackgroundColor(),
  }
}
export type TableRibbonState = NonNullable<ReturnType<typeof $tableRibbonState>>

export type TableAction =
  | {
      type:
        | 'insertRowAbove'
        | 'insertRowBelow'
        | 'insertColumnLeft'
        | 'insertColumnRight'
        | 'deleteRow'
        | 'deleteColumn'
        | 'deleteTable'
        | 'toggleRowHeader'
        | 'toggleColumnHeader'
        | 'tableHeadersDifferentiated'
        | 'tableMergeCells'
        | 'tableUnmergeCells'
        | 'tableSelectRow'
        | 'tableSelectColumn'
        | 'tableSelectAll'
        | 'tableDistributeRows'
        | 'tableResetWidths'
    }
  | { type: 'method'; value: TableWidthMethod }
  | { type: 'width'; mode: TableColumnWidthMode; value?: number }
  | { type: 'height'; value?: number }
  | { type: 'vertical'; value: 'top' | 'middle' | 'bottom' }
  | { type: 'horizontal'; value: 'left' | 'center' | 'right' }
  | { type: 'color'; value: string | null }

export function $applyTableAction(editor: LexicalEditor, target: TableTarget, action: TableAction) {
  if (!editor.isEditable()) {
    return
  }
  const current = $tableTarget()
  if (
    $getSelection() &&
    (current?.tableKey !== target.tableKey ||
      current.anchorKey !== target.anchorKey ||
      current.focusKey !== target.focusKey)
  ) {
    return
  }
  const grid = $grid(target)
  if (!grid) {
    return
  }
  const { table, anchor, focus, rows, columns, cells, map, columnCells, minRow, maxRow, minColumn, maxColumn } = grid
  if (!current) {
    // Native ribbon inputs can temporarily move browser focus out of the editor.
    if (anchor.is(focus)) {
      anchor.selectStart()
    } else {
      $setSelection($createTableSelectionFrom(table, anchor, focus))
    }
  }
  $addUpdateTag(HISTORY_PUSH_TAG)
  const root = editor.getRootElement()
  if (root && !root.contains(root.ownerDocument.activeElement)) {
    $addUpdateTag(SKIP_DOM_SELECTION_TAG)
  }
  const selectedRows = rows.slice(minRow, maxRow + 1)
  switch (action.type) {
    case 'method':
      $setTableWidthMethod(table, action.value)
      break
    case 'width': {
      if (!columnCells.length || (action.mode !== 'auto' && !Number.isFinite(action.value))) {
        return
      }
      const policy = makeColumnWidthPolicy(action.mode, action.value)
      // Same cell-backed policy as the cell menu, in one pass for a whole selection.
      for (const cell of columnCells) {
        $setState(cell, columnWidthState, policy)
      }
      if (action.mode !== 'auto') {
        $setTableWidthMethod(table, 'fixed')
      }
      table.markDirty()
      break
    }
    case 'tableResetWidths':
      for (const row of rows) {
        for (const cell of row.getChildren().filter($isTableCellNode)) {
          $setState(cell, columnWidthState, makeColumnWidthPolicy('auto'))
          cell.setWidth(undefined)
        }
      }
      table.setColWidths(undefined)
      $setTableWidthMethod(table, 'full')
      break
    case 'height':
      if (
        action.value !== undefined &&
        (!Number.isFinite(action.value) || action.value < 1 || action.value > MAX_ROW_HEIGHT)
      ) {
        return
      }
      selectedRows.forEach((row) => row.setHeight(action.value))
      break
    case 'tableDistributeRows': {
      const group = selectedRows.length > 1 ? selectedRows : rows
      const total = group.reduce(
        (sum, row) => sum + (editor.getElementByKey(row.getKey())?.offsetHeight || row.getHeight() || 0),
        0,
      )
      group.forEach((row) => row.setHeight(Math.ceil(total / group.length) || undefined))
      break
    }
    case 'color':
      if (action.value === null || /^#[0-9a-f]{6}$/i.test(action.value)) {
        cells.forEach((cell) => cell.setBackgroundColor(action.value))
      }
      break
    case 'vertical':
      cells.forEach((cell) => cell.setVerticalAlign(action.value === 'top' ? undefined : action.value))
      break
    case 'horizontal':
      for (const cell of cells) {
        for (const block of cell.getChildren().filter($isElementNode)) {
          block.setFormat(action.value)
        }
      }
      break
    case 'toggleRowHeader':
    case 'toggleColumnHeader': {
      const byRow = action.type === 'toggleRowHeader'
      const mask = byRow ? ROW : COLUMN
      const value = anchor.hasHeaderState(mask) ? NO_STATUS : mask
      const headers = new Set<TableCellNode>()
      map.forEach((row, r) =>
        row.forEach(({ cell }, c) => {
          if (byRow ? r >= minRow && r <= maxRow : c >= minColumn && c <= maxColumn) {
            headers.add(cell)
          }
        }),
      )
      headers.forEach((cell) => cell.setHeaderStyles(value, mask))
      break
    }
    case 'tableHeadersDifferentiated':
      $setTableHeadersDifferentiated(table, !$getTableHeaderSetting(table).differentiated)
      break
    case 'tableSelectAll':
    case 'tableSelectRow':
    case 'tableSelectColumn': {
      const byRow = action.type === 'tableSelectRow'
      const byColumn = action.type === 'tableSelectColumn'
      const start = map[byRow ? minRow : 0]?.[byColumn ? minColumn : 0]?.cell
      const end = map[byRow ? maxRow : rows.length - 1]?.[byColumn ? maxColumn : columns - 1]?.cell
      if (start && end) {
        $setSelection($createTableSelectionFrom(table, start, end))
      }
      break
    }
    case 'tableMergeCells':
      if (cells.length > 1) {
        $mergeCells(cells)?.selectStart()
      }
      break
    case 'tableUnmergeCells':
      if (cells.length === 1 && (anchor.getRowSpan() > 1 || anchor.getColSpan() > 1)) {
        $unmergeCellNode(anchor)
        anchor.selectStart()
      }
      break
    case 'insertRowAbove':
    case 'insertRowBelow':
      if (rows.length < MAX_TABLE_ROWS) {
        $insertTableRowAtSelection(action.type === 'insertRowBelow')
      }
      break
    case 'insertColumnLeft':
    case 'insertColumnRight':
      if (columns < MAX_TABLE_COLUMNS) {
        $insertTableColumnOnPhysicalSide(editor, action.type === 'insertColumnLeft' ? 'left' : 'right')
      }
      break
    case 'deleteRow':
      $deleteTableRowAtSelection()
      break
    case 'deleteColumn':
      $deleteTableColumnAtSelection()
      break
    case 'deleteTable':
      table.selectPrevious()
      table.remove()
      break
  }
}
