/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {
  ElementNode,
  $createParagraphNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isParagraphNode,
  $isRangeSelection,
  $isTextNode,
} from 'lexical'

import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import {
  $deleteTableColumnAtSelection,
  $deleteTableRowAtSelection,
  $getNodeTriplet,
  $getTableCellNodeFromLexicalNode,
  $getTableColumnIndexFromTableCellNode,
  $getTableNodeFromLexicalNodeOrThrow,
  $getTableRowIndexFromTableCellNode,
  $insertTableRowAtSelection,
  $isTableCellNode,
  $isTableRowNode,
  $isTableSelection,
  $unmergeCell,
  getTableObserverFromTableElement,
  HTMLTableElementWithWithTableSelectionState,
  TableCellHeaderStates,
  TableCellNode,
  TableSelection,
} from '@lexical/table'
import { ReactPortal, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import invariant from '../../Lexical/Shared/invariant'
import Popover from '@/Components/Popover/Popover'
import RoundIconButton from '@/Components/Button/RoundIconButton'
import Menu from '@/Components/Menu/Menu'
import MenuItem from '@/Components/Menu/MenuItem'
import MenuItemSeparator from '@/Components/Menu/MenuItemSeparator'
import { registerRafCoalescedScrollListener } from './registerRafCoalescedScrollListener'
import { TableActionSubmenu } from './TableActionSubmenu'
import { $insertTableColumnOnPhysicalSide, tableCellMenuPosition } from './tableDirection'
import { TableLayoutMenuSection } from './TableLayoutMenuSection'
import TableFilterMenuSection from '../TableFilterPlugin/TableFilterMenuSection'

function computeSelectionCount(selection: TableSelection): {
  columns: number
  rows: number
} {
  const selectionShape = selection.getShape()
  return {
    columns: selectionShape.toX - selectionShape.fromX + 1,
    rows: selectionShape.toY - selectionShape.fromY + 1,
  }
}

// This is important when merging cells as there is no good way to re-merge weird shapes (a result
// of selecting merged cells and non-merged)
function isGridSelectionRectangular(selection: TableSelection): boolean {
  const nodes = selection.getNodes()
  const currentRows: Array<number> = []
  let currentRow = null
  let expectedColumns = null
  let currentColumns = 0
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if ($isTableCellNode(node)) {
      const row = node.getParentOrThrow()
      invariant($isTableRowNode(row), 'Expected CellNode to have a RowNode parent')
      if (currentRow !== row) {
        if (expectedColumns !== null && currentColumns !== expectedColumns) {
          return false
        }
        if (currentRow !== null) {
          expectedColumns = currentColumns
        }
        currentRow = row
        currentColumns = 0
      }
      const colSpan = node.__colSpan
      for (let j = 0; j < colSpan; j++) {
        if (currentRows[currentColumns + j] === undefined) {
          currentRows[currentColumns + j] = 0
        }
        currentRows[currentColumns + j] += node.__rowSpan
      }
      currentColumns += colSpan
    }
  }
  return (
    (expectedColumns === null || currentColumns === expectedColumns) && currentRows.every((v) => v === currentRows[0])
  )
}

function $canUnmerge(): boolean {
  const selection = $getSelection()
  if (
    ($isRangeSelection(selection) && !selection.isCollapsed()) ||
    ($isTableSelection(selection) && !selection.anchor.is(selection.focus)) ||
    (!$isRangeSelection(selection) && !$isTableSelection(selection))
  ) {
    return false
  }
  const [cell] = $getNodeTriplet(selection.anchor)
  return cell.__colSpan > 1 || cell.__rowSpan > 1
}

function $cellContainsEmptyParagraph(cell: TableCellNode): boolean {
  if (cell.getChildrenSize() !== 1) {
    return false
  }
  const firstChild = cell.getFirstChildOrThrow()
  if (!$isParagraphNode(firstChild) || !firstChild.isEmpty()) {
    return false
  }
  return true
}

function $selectLastDescendant(node: ElementNode): void {
  const lastDescendant = node.getLastDescendant()
  if ($isTextNode(lastDescendant)) {
    lastDescendant.select()
  } else if ($isElementNode(lastDescendant)) {
    lastDescendant.selectEnd()
  } else if (lastDescendant !== null) {
    lastDescendant.selectNext()
  }
}

type TableCellActionMenuProps = Readonly<{
  onClose: () => void
  tableCellNode: TableCellNode
  cellMerge: boolean
}>

function TableActionMenu({ onClose, tableCellNode: _tableCellNode, cellMerge }: TableCellActionMenuProps) {
  const { t } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const dropDownRef = useRef<HTMLDivElement | null>(null)
  const [tableCellNode, updateTableCellNode] = useState(_tableCellNode)
  const [selectionCounts, updateSelectionCounts] = useState({
    columns: 1,
    rows: 1,
  })
  const [canMergeCells, setCanMergeCells] = useState(false)
  const [canUnmergeCell, setCanUnmergeCell] = useState(false)

  useEffect(() => {
    return editor.registerMutationListener(TableCellNode, (nodeMutations) => {
      const nodeUpdated = nodeMutations.get(tableCellNode.getKey()) === 'updated'

      if (nodeUpdated) {
        editor.getEditorState().read(() => {
          updateTableCellNode(tableCellNode.getLatest())
        })
      }
    })
  }, [editor, tableCellNode])

  useEffect(() => {
    editor.getEditorState().read(() => {
      const selection = $getSelection()
      // Merge cells
      if ($isTableSelection(selection)) {
        const currentSelectionCounts = computeSelectionCount(selection)
        updateSelectionCounts(computeSelectionCount(selection))
        setCanMergeCells(
          isGridSelectionRectangular(selection) &&
            (currentSelectionCounts.columns > 1 || currentSelectionCounts.rows > 1),
        )
      }
      // Unmerge cell
      setCanUnmergeCell($canUnmerge())
    })
  }, [editor])

  const clearTableSelection = useCallback(() => {
    editor.update(() => {
      if (tableCellNode.isAttached()) {
        const tableNode = $getTableNodeFromLexicalNodeOrThrow(tableCellNode)
        const tableElement = editor.getElementByKey(tableNode.getKey()) as HTMLTableElementWithWithTableSelectionState

        if (!tableElement) {
          throw new Error('Expected to find tableElement in DOM')
        }

        const tableSelection = getTableObserverFromTableElement(tableElement)
        if (tableSelection !== null) {
          tableSelection.$clearHighlight()
        }

        tableNode.markDirty()
        updateTableCellNode(tableCellNode.getLatest())
      }

      const rootNode = $getRoot()
      rootNode.selectStart()
    })
  }, [editor, tableCellNode])

  const mergeTableCellsAtSelection = () => {
    editor.update(() => {
      const selection = $getSelection()
      if ($isTableSelection(selection)) {
        const { columns, rows } = computeSelectionCount(selection)
        const nodes = selection.getNodes()
        let firstCell: null | TableCellNode = null
        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i]
          if ($isTableCellNode(node)) {
            if (firstCell === null) {
              node.setColSpan(columns).setRowSpan(rows)
              firstCell = node
              const isEmpty = $cellContainsEmptyParagraph(node)
              let firstChild
              if (isEmpty && $isParagraphNode((firstChild = node.getFirstChild()))) {
                firstChild.remove()
              }
            } else if ($isTableCellNode(firstCell)) {
              const isEmpty = $cellContainsEmptyParagraph(node)
              if (!isEmpty) {
                firstCell.append(...node.getChildren())
              }
              node.remove()
            }
          }
        }
        if (firstCell !== null) {
          if (firstCell.getChildrenSize() === 0) {
            firstCell.append($createParagraphNode())
          }
          $selectLastDescendant(firstCell)
        }
        onClose()
      }
    })
  }

  const unmergeTableCellsAtSelection = () => {
    editor.update(() => {
      $unmergeCell()
    })
  }

  const insertTableRowAtSelection = useCallback(
    (shouldInsertAfter: boolean) => {
      editor.update(() => {
        $insertTableRowAtSelection(shouldInsertAfter)
        onClose()
      })
    },
    [editor, onClose],
  )

  const insertTableColumnAtSelection = useCallback(
    (toRight: boolean) => {
      editor.update(() => {
        for (let i = 0; i < selectionCounts.columns; i++) {
          $insertTableColumnOnPhysicalSide(editor, toRight ? 'right' : 'left')
        }
        onClose()
      })
    },
    [editor, onClose, selectionCounts.columns],
  )

  const deleteTableRowAtSelection = useCallback(() => {
    editor.update(() => {
      $deleteTableRowAtSelection()
      onClose()
    })
  }, [editor, onClose])

  const deleteTableAtSelection = useCallback(() => {
    editor.update(() => {
      const tableNode = $getTableNodeFromLexicalNodeOrThrow(tableCellNode)
      tableNode.remove()

      clearTableSelection()
      onClose()
    })
  }, [editor, tableCellNode, clearTableSelection, onClose])

  const deleteTableColumnAtSelection = useCallback(() => {
    editor.update(() => {
      $deleteTableColumnAtSelection()
      onClose()
    })
  }, [editor, onClose])

  const toggleTableRowIsHeader = useCallback(
    (headerState?: number) => {
      editor.update(() => {
        const tableNode = $getTableNodeFromLexicalNodeOrThrow(tableCellNode)

        const tableRowIndex = $getTableRowIndexFromTableCellNode(tableCellNode)

        const tableRows = tableNode.getChildren()

        if (tableRowIndex >= tableRows.length || tableRowIndex < 0) {
          throw new Error('Expected table cell to be inside of table row.')
        }

        const tableRow = tableRows[tableRowIndex]

        if (!$isTableRowNode(tableRow)) {
          throw new Error('Expected table row')
        }

        tableRow.getChildren().forEach((tableCell) => {
          if (!$isTableCellNode(tableCell)) {
            throw new Error('Expected table cell')
          }

          if (headerState === undefined) {
            tableCell.toggleHeaderStyle(TableCellHeaderStates.ROW)
            return
          }

          tableCell.setHeaderStyles(headerState)
        })

        clearTableSelection()
        onClose()
      })
    },
    [editor, tableCellNode, clearTableSelection, onClose],
  )

  const toggleTableColumnIsHeader = useCallback(
    (headerState?: number) => {
      editor.update(() => {
        const tableNode = $getTableNodeFromLexicalNodeOrThrow(tableCellNode)

        const tableColumnIndex = $getTableColumnIndexFromTableCellNode(tableCellNode)

        const tableRows = tableNode.getChildren()

        for (let r = 0; r < tableRows.length; r++) {
          const tableRow = tableRows[r]

          if (!$isTableRowNode(tableRow)) {
            throw new Error('Expected table row')
          }

          const tableCells = tableRow.getChildren()

          if (tableColumnIndex >= tableCells.length || tableColumnIndex < 0) {
            throw new Error('Expected table cell to be inside of table row.')
          }

          const tableCell = tableCells[tableColumnIndex]

          if (!$isTableCellNode(tableCell)) {
            throw new Error('Expected table cell')
          }

          if (headerState === undefined) {
            tableCell.toggleHeaderStyle(TableCellHeaderStates.COLUMN)
            continue
          }

          tableCell.setHeaderStyles(headerState)
        }

        clearTableSelection()
        onClose()
      })
    },
    [editor, tableCellNode, clearTableSelection, onClose],
  )

  let mergeCellButton: null | React.JSX.Element = null
  if (cellMerge) {
    if (canMergeCells) {
      mergeCellButton = <MenuItem onClick={mergeTableCellsAtSelection}>{t('tableMergeCells')}</MenuItem>
    } else if (canUnmergeCell) {
      mergeCellButton = <MenuItem onClick={unmergeTableCellsAtSelection}>{t('tableUnmergeCells')}</MenuItem>
    }
  }

  const isCurrentCellRowHeader = (tableCellNode.__headerState & TableCellHeaderStates.ROW) === TableCellHeaderStates.ROW
  const isCurrentCellColumnHeader =
    (tableCellNode.__headerState & TableCellHeaderStates.COLUMN) === TableCellHeaderStates.COLUMN

  return (
    <Menu className="dropdown !px-0" ref={dropDownRef} a11yLabel={t('tableActionsMenu')}>
      {mergeCellButton}
      {!!mergeCellButton && <MenuItemSeparator />}
      <MenuItem onClick={() => insertTableRowAtSelection(false)}>
        {selectionCounts.rows === 1 ? t('insertRowAbove') : t('tableInsertRowsAbove', { count: selectionCounts.rows })}
      </MenuItem>
      <MenuItem onClick={() => insertTableRowAtSelection(true)}>
        {selectionCounts.rows === 1 ? t('insertRowBelow') : t('tableInsertRowsBelow', { count: selectionCounts.rows })}
      </MenuItem>
      <MenuItemSeparator />
      <MenuItem onClick={() => insertTableColumnAtSelection(false)}>
        {selectionCounts.columns === 1
          ? t('insertColumnLeft')
          : t('tableInsertColumnsLeft', { count: selectionCounts.columns })}
      </MenuItem>
      <MenuItem onClick={() => insertTableColumnAtSelection(true)}>
        {selectionCounts.columns === 1
          ? t('insertColumnRight')
          : t('tableInsertColumnsRight', { count: selectionCounts.columns })}
      </MenuItem>
      <MenuItemSeparator />
      <MenuItem onClick={deleteTableColumnAtSelection}>{t('deleteColumn')}</MenuItem>
      <MenuItem onClick={deleteTableRowAtSelection}>{t('deleteRow')}</MenuItem>
      <MenuItemSeparator />
      {/*
        The frequent actions — insert and delete a row or column — stay one click
        away above. Only the rarer ones are nested, because a submenu costs a step
        on every use: marking a header row or column, and deleting the whole table,
        which also benefits from not sitting next to "Delete row".

        The submenu is an IN-PLACE disclosure, not a floating one. The menu's
        keyboard navigation collects its items from inside this <menu> with a
        subtree MutationObserver, so revealed items join Up/Down navigation
        immediately, whereas a portaled submenu would be unreachable by keyboard.
      */}
      <TableActionSubmenu label={t('tableHeadersAndTable')}>
        <MenuItem
          onClick={() => {
            toggleTableRowIsHeader(isCurrentCellRowHeader ? TableCellHeaderStates.NO_STATUS : TableCellHeaderStates.ROW)
          }}
        >
          {t(isCurrentCellRowHeader ? 'tableRemoveRowHeader' : 'tableAddRowHeader')}
        </MenuItem>
        <MenuItem
          onClick={() => {
            toggleTableColumnIsHeader(
              isCurrentCellColumnHeader ? TableCellHeaderStates.NO_STATUS : TableCellHeaderStates.COLUMN,
            )
          }}
        >
          {t(isCurrentCellColumnHeader ? 'tableRemoveColumnHeader' : 'tableAddColumnHeader')}
        </MenuItem>
        <MenuItem onClick={deleteTableAtSelection}>{t('deleteTable')}</MenuItem>
      </TableActionSubmenu>
      {/*
        Layout (t115-A). Table width method, the selected column's width policy and
        whether headers are styled distinctly. One element; the policy model, node
        state and DOM projection live in `Lexical/Nodes/TableLayoutPolicy.ts`. It
        brings its own separator and sections, so it needs no coordination with the
        action items above or the filtering group below.
      */}
      <MenuItemSeparator />
      <TableLayoutMenuSection editor={editor} tableCellNode={tableCellNode} />
      {/*
        Filtering (t115-B). One element, placed LAST so it sits after whatever
        else this menu grows; everything it needs lives in
        `Plugins/TableFilterPlugin/`. It brings its own separator, so a section
        inserted above it needs no coordination with it.
      */}
      <TableFilterMenuSection tableCellNode={tableCellNode} />
    </Menu>
  )
}

function TableCellActionMenuContainer({
  anchorElem,
  cellMerge,
}: {
  anchorElem: HTMLElement
  cellMerge: boolean
}): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  const { t } = useTranslation('editor')

  const menuButtonRef = useRef(null)
  const menuRootRef = useRef(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  const [tableCellNode, setTableMenuCellNode] = useState<TableCellNode | null>(null)

  const moveMenu = useCallback(() => {
    const menu = menuButtonRef.current
    const selection = $getSelection()
    const nativeSelection = window.getSelection()
    const activeElement = document.activeElement

    if (selection == null || menu == null) {
      setTableMenuCellNode(null)
      return
    }

    const rootElement = editor.getRootElement()

    if (
      $isRangeSelection(selection) &&
      rootElement !== null &&
      nativeSelection !== null &&
      rootElement.contains(nativeSelection.anchorNode)
    ) {
      const tableCellNodeFromSelection = $getTableCellNodeFromLexicalNode(selection.anchor.getNode())

      if (tableCellNodeFromSelection == null) {
        setTableMenuCellNode(null)
        return
      }

      const tableCellParentNodeDOM = editor.getElementByKey(tableCellNodeFromSelection.getKey())

      if (tableCellParentNodeDOM == null) {
        setTableMenuCellNode(null)
        return
      }

      setTableMenuCellNode(tableCellNodeFromSelection)
    } else if (!activeElement) {
      setTableMenuCellNode(null)
    }
  }, [editor])

  useEffect(() => {
    return editor.registerUpdateListener(() => {
      editor.getEditorState().read(() => {
        moveMenu()
      })
    })
  })

  const setMenuButtonPosition = useCallback(() => {
    const menuButtonDOM = menuButtonRef.current as HTMLButtonElement | null

    if (menuButtonDOM != null && tableCellNode != null) {
      const tableCellNodeDOM = editor.getElementByKey(tableCellNode.getKey())

      if (tableCellNodeDOM != null) {
        const { top, left } = tableCellMenuPosition(tableCellNodeDOM, anchorElem, menuButtonDOM)

        menuButtonDOM.style.opacity = '1'
        menuButtonDOM.style.transform = `translate(${left}px, ${top}px)`
      } else {
        menuButtonDOM.style.opacity = '0'
        menuButtonDOM.style.transform = 'translate(-10000px, -10000px)'
      }
    }
  }, [menuButtonRef, tableCellNode, editor, anchorElem])

  useEffect(() => {
    setMenuButtonPosition()
  }, [setMenuButtonPosition])

  useEffect(() => {
    const scrollerElem = editor.getRootElement()

    const update = () => {
      editor.getEditorState().read(() => {
        setMenuButtonPosition()
      })
      setIsMenuOpen(false)
    }

    window.addEventListener('resize', update)
    const direction = new MutationObserver(update)
    direction.observe(anchorElem.ownerDocument.documentElement, { attributes: true, attributeFilter: ['dir'] })
    const unregisterScrollListener = scrollerElem ? registerRafCoalescedScrollListener(scrollerElem, update) : undefined

    return () => {
      window.removeEventListener('resize', update)
      direction.disconnect()
      unregisterScrollListener?.()
    }
  }, [editor, anchorElem, setMenuButtonPosition])

  const prevTableCellDOM = useRef(tableCellNode)

  useEffect(() => {
    if (prevTableCellDOM.current !== tableCellNode) {
      setIsMenuOpen(false)
    }

    prevTableCellDOM.current = tableCellNode
  }, [prevTableCellDOM, tableCellNode])

  return (
    <div className="absolute top-0 left-0 will-change-transform" ref={menuButtonRef}>
      {tableCellNode != null && (
        <>
          <RoundIconButton
            label={t('tableOpenActionsMenu')}
            icon="chevron-down"
            iconProps={{
              size: 'small',
            }}
            className="bg-default !h-6 !min-w-6 md:!h-5 md:!min-w-5"
            onClick={(e) => {
              e.stopPropagation()
              setIsMenuOpen(!isMenuOpen)
            }}
            ref={menuRootRef}
          />
          <Popover
            open={isMenuOpen}
            title={t('tableActionsTitle')}
            className="py-1"
            anchorElement={menuRootRef}
            disableMobileFullscreenTakeover
          >
            <TableActionMenu onClose={() => setIsMenuOpen(false)} tableCellNode={tableCellNode} cellMerge={cellMerge} />
          </Popover>
        </>
      )}
    </div>
  )
}

export default function TableActionMenuPlugin({
  anchorElem = document.body,
  cellMerge = false,
}: {
  anchorElem?: HTMLElement
  cellMerge?: boolean
}): null | ReactPortal {
  const isEditable = useLexicalEditable()
  return createPortal(
    isEditable ? <TableCellActionMenuContainer anchorElem={anchorElem} cellMerge={cellMerge} /> : null,
    anchorElem,
  )
}
