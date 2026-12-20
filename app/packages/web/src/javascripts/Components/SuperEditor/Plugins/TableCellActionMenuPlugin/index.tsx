/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $setSelection,
  type LexicalEditor,
  type LexicalNode,
  type RangeSelection,
} from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import {
  $getTableCellNodeFromLexicalNode,
  $getTableNodeFromLexicalNodeOrThrow,
  $isTableCellNode,
  $isTableSelection,
  type TableCellNode,
  type TableSelection,
} from '@lexical/table'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import Popover from '@/Components/Popover/Popover'
import Menu from '@/Components/Menu/Menu'
import MenuItem from '@/Components/Menu/MenuItem'
import MenuItemSeparator from '@/Components/Menu/MenuItemSeparator'
import { TableActionSubmenu } from './TableActionSubmenu'
import { TableLayoutMenuSection } from './TableLayoutMenuSection'
import TableFilterMenuSection from '../TableFilterPlugin/TableFilterMenuSection'
import {
  $applyTableAction,
  $tableRibbonState,
  type TableAction,
  type TableTarget,
} from '../ToolbarPlugin/tableRibbonCommands'
import { MAX_TABLE_COLUMNS, MAX_TABLE_ROWS } from '../TablePlugin'
import { registerCellContextMenu, type MenuPoint } from './registerCellContextMenu'
import EditorContextEditActions from '../EditorContextEditActions'

type Target = {
  cell: TableCellNode
  keys: TableTarget
  selection?: TableSelection | RangeSelection
  cells: string[]
}

function $selectedCells(selection: TableSelection) {
  return selection
    .getNodes()
    .filter($isTableCellNode)
    .filter((cell) => $getTableNodeFromLexicalNodeOrThrow(cell).getKey() === selection.tableKey)
    .map((cell) => cell.getKey())
}

function $target(editor: LexicalEditor, element: Element, keyboard: boolean): Target | undefined {
  const root = editor.getRootElement()
  const control = element.closest('button,[contenteditable="false"]')
  if (!root || element.closest('[data-lexical-editor]') !== root || (control && root.contains(control))) {
    return
  }
  const selection = $getSelection()
  const origin =
    keyboard && element === root && ($isRangeSelection(selection) || $isTableSelection(selection))
      ? selection.focus.getNode()
      : $getNearestNodeFromDOMNode(element)
  const cell = origin && $getTableCellNodeFromLexicalNode(origin)
  if (!cell || (!keyboard && editor.getElementByKey(cell.getKey()) !== element.closest('td,th'))) {
    return
  }
  const tableKey = $getTableNodeFromLexicalNodeOrThrow(cell).getKey()
  const key = cell.getKey()
  if ($isTableSelection(selection) && selection.tableKey === tableKey && selection.isValid()) {
    const cells = $selectedCells(selection)
    if (cells.includes(key)) {
      return {
        cell,
        keys: { tableKey, anchorKey: selection.anchor.key, focusKey: selection.focus.key },
        selection: selection.clone(),
        cells,
      }
    }
  }
  // Headings and list items have their own context actions, including touch.
  for (let node: LexicalNode | null = origin; node && !node.is(cell); node = node.getParent()) {
    if (node.getType() === 'listitem' || node.getType() === 'heading') {
      return
    }
  }
  const inCell =
    $isRangeSelection(selection) &&
    $getTableCellNodeFromLexicalNode(selection.anchor.getNode())?.is(cell) &&
    $getTableCellNodeFromLexicalNode(selection.focus.getNode())?.is(cell)
  return {
    cell,
    keys: { tableKey, anchorKey: key, focusKey: key },
    selection: inCell && $isRangeSelection(selection) ? selection.clone() : undefined,
    cells: [key],
  }
}

// Menu focus can clear Lexical's selection. Revalidate the captured rectangle
// before restoring it, including any rows inserted remotely between its ends.
function $restore(target: Target) {
  const { cell, selection, keys, cells } = target
  if (!cell.isAttached() || $getTableNodeFromLexicalNodeOrThrow(cell).getKey() !== keys.tableKey) {
    return false
  }
  if ($isTableSelection(selection)) {
    const copy = selection.clone()
    if (
      !copy.isValid() ||
      !cells.every((key) => {
        const current = $getNodeByKey(key)
        return $isTableCellNode(current) && $getTableNodeFromLexicalNodeOrThrow(current).getKey() === keys.tableKey
      })
    ) {
      return false
    }
    const actual = $selectedCells(copy)
    if (actual.length !== cells.length || actual.some((key, i) => cells[i] !== key)) {
      return false
    }
    $setSelection(copy)
  } else if (
    selection &&
    $getNodeByKey(selection.anchor.key) &&
    $getNodeByKey(selection.focus.key) &&
    $getTableCellNodeFromLexicalNode(selection.anchor.getNode())?.is(cell) &&
    $getTableCellNodeFromLexicalNode(selection.focus.getNode())?.is(cell)
  ) {
    $setSelection(selection.clone())
  } else {
    cell.selectStart()
  }
  return true
}

function TableActionMenu({ target, cellMerge, onClose }: { target: Target; cellMerge: boolean; onClose: () => void }) {
  const { t } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const tableCellNode = target.cell
  const state = editor.getEditorState().read(() => $tableRibbonState(target.keys))
  if (!state) {
    return null
  }
  const { selection } = target
  const shape =
    $isTableSelection(selection) && target.cells.length > 1
      ? editor.getEditorState().read(() => selection.getShape())
      : null
  const rows = shape ? shape.toY - shape.fromY + 1 : 1
  const columns = shape ? shape.toX - shape.fromX + 1 : 1
  const canInsertRows = editor
    .getEditorState()
    .read(() => $getTableNodeFromLexicalNodeOrThrow(tableCellNode).getChildrenSize() + rows <= MAX_TABLE_ROWS)
  const canInsertColumns = state.columnCount + columns <= MAX_TABLE_COLUMNS
  function run(action?: TableAction, count = 1) {
    onClose()
    if (!editor.isEditable()) {
      return
    }
    editor.getRootElement()?.focus({ preventScroll: true })
    editor.update(() => {
      if (!editor.isEditable() || !$restore(target)) {
        return
      }
      if (action) {
        for (let i = 0; i < count; i++) {
          // Inserting a column moves the caret into the new column.
          if (i > 0 && $isTableSelection(selection)) {
            $setSelection(selection.clone())
          }
          $applyTableAction(editor, target.keys, action)
        }
      }
    })
  }
  return (
    <Menu
      role="menu"
      className="dropdown !px-0"
      a11yLabel={t('tableActionsMenu')}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          run()
        }
      }}
    >
      {$isRangeSelection(target.selection) && !target.selection.isCollapsed() && (
        <>
          <EditorContextEditActions
            editor={editor}
            targetKey={tableCellNode.getKey()}
            openingSelection={target.selection}
            close={onClose}
          />
          <MenuItemSeparator />
        </>
      )}
      {cellMerge && state.canMerge && (
        <MenuItem onClick={() => run({ type: 'tableMergeCells' })}>{t('tableMergeCells')}</MenuItem>
      )}
      {cellMerge && state.canSplit && (
        <MenuItem onClick={() => run({ type: 'tableUnmergeCells' })}>{t('tableUnmergeCells')}</MenuItem>
      )}
      <MenuItem disabled={!canInsertRows} onClick={() => run({ type: 'insertRowAbove' }, rows)}>
        {rows === 1 ? t('insertRowAbove') : t('tableInsertRowsAbove', { count: rows })}
      </MenuItem>
      <MenuItem disabled={!canInsertRows} onClick={() => run({ type: 'insertRowBelow' }, rows)}>
        {rows === 1 ? t('insertRowBelow') : t('tableInsertRowsBelow', { count: rows })}
      </MenuItem>
      <MenuItemSeparator />
      <MenuItem disabled={!canInsertColumns} onClick={() => run({ type: 'insertColumnLeft' }, columns)}>
        {columns === 1 ? t('insertColumnLeft') : t('tableInsertColumnsLeft', { count: columns })}
      </MenuItem>
      <MenuItem disabled={!canInsertColumns} onClick={() => run({ type: 'insertColumnRight' }, columns)}>
        {columns === 1 ? t('insertColumnRight') : t('tableInsertColumnsRight', { count: columns })}
      </MenuItem>
      <MenuItemSeparator />
      <MenuItem onClick={() => run({ type: 'deleteColumn' })}>{t('deleteColumn')}</MenuItem>
      <MenuItem onClick={() => run({ type: 'deleteRow' })}>{t('deleteRow')}</MenuItem>
      <MenuItemSeparator />
      <TableActionSubmenu label={t('tableHeadersAndTable')}>
        <MenuItem onClick={() => run({ type: 'toggleRowHeader' })}>
          {t(state.rowHeader ? 'tableRemoveRowHeader' : 'tableAddRowHeader')}
        </MenuItem>
        <MenuItem onClick={() => run({ type: 'toggleColumnHeader' })}>
          {t(state.columnHeader ? 'tableRemoveColumnHeader' : 'tableAddColumnHeader')}
        </MenuItem>
        <MenuItem onClick={() => run({ type: 'deleteTable' })}>{t('deleteTable')}</MenuItem>
      </TableActionSubmenu>
      <MenuItemSeparator />
      <TableLayoutMenuSection editor={editor} tableCellNode={tableCellNode} />
      <TableFilterMenuSection tableCellNode={tableCellNode} />
    </Menu>
  )
}

export default function TableActionMenuPlugin({
  anchorElem = document.body,
  cellMerge = false,
}: {
  anchorElem?: HTMLElement
  cellMerge?: boolean
}) {
  const [editor] = useLexicalComposerContext()
  const editable = useLexicalEditable()
  const { t } = useTranslation('editor')
  const [menu, setMenu] = useState<{ target: Target; point: MenuPoint }>()
  useEffect(() => {
    if (!editable) {
      setMenu(undefined)
      return
    }
    let unregister: (() => void) | undefined
    const stop = editor.registerRootListener((root) => {
      unregister?.()
      setMenu(undefined)
      if (!root) {
        return
      }
      unregister = registerCellContextMenu(root, (element, keyboard) => {
        if (!editor.isEditable()) {
          return
        }
        const target = editor.read(() => $target(editor, element, keyboard))
        const cell = target && editor.getElementByKey(target.cell.getKey())
        if (!target || !cell) {
          return
        }
        return {
          cell,
          open(point) {
            if (!editor.isEditable() || !root.contains(cell)) {
              return
            }
            editor.update(
              () => {
                if ($restore(target)) {
                  setMenu({ target, point })
                }
              },
              { discrete: true },
            )
          },
        }
      })
    })
    return () => {
      unregister?.()
      stop()
    }
  }, [editor, editable])

  useEffect(() => {
    if (!menu) {
      return
    }
    const close = () => setMenu(undefined)
    const root = editor.getRootElement()
    const stop = editor.registerUpdateListener(({ editorState }) => {
      if (!editorState.read(() => menu.target.cell.isAttached())) {
        close()
      }
    })
    window.addEventListener('resize', close)
    root?.addEventListener('scroll', close, true)
    return () => {
      stop()
      window.removeEventListener('resize', close)
      root?.removeEventListener('scroll', close, true)
    }
  }, [editor, menu])

  return editable && menu
    ? createPortal(
        <Popover
          open
          compactMenu
          anchorPoint={menu.point}
          togglePopover={() => setMenu(undefined)}
          title={t('tableActionsTitle')}
          disableMobileFullscreenTakeover
          containerClassName="md:!w-auto md:!min-w-0"
          className="max-h-[75vh] overflow-y-auto py-1"
        >
          <TableActionMenu
            key={menu.target.cell.getKey()}
            target={menu.target}
            cellMerge={cellMerge}
            onClose={() => setMenu(undefined)}
          />
        </Popover>,
        anchorElem,
      )
    : null
}
