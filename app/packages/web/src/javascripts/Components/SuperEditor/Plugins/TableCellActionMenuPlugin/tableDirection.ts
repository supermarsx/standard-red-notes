import { $getSelection, $isRangeSelection, type LexicalEditor } from 'lexical'
import { $getTableCellNodeFromLexicalNode, $insertTableColumnAtSelection, $isTableSelection } from '@lexical/table'

function tableIsRtl(cell: HTMLElement | null) {
  const table = cell?.closest('table')
  return !!table && getComputedStyle(table).direction === 'rtl'
}

/** Lexical inserts in logical column order. The menu and ribbon name physical sides. */
export function $insertTableColumnOnPhysicalSide(editor: LexicalEditor, side: 'left' | 'right') {
  const selection = $getSelection()
  if (!$isRangeSelection(selection) && !$isTableSelection(selection)) {
    return
  }
  const cell = $getTableCellNodeFromLexicalNode(selection.anchor.getNode())
  if (cell) {
    const rtl = tableIsRtl(editor.getElementByKey(cell.getKey()))
    $insertTableColumnAtSelection(rtl ? side === 'left' : side === 'right')
  }
}

/** The portaled button is absolutely positioned from the anchor's physical left edge. */
export function tableCellMenuPosition(cell: HTMLElement, anchor: HTMLElement, button: HTMLElement) {
  const cellRect = cell.getBoundingClientRect()
  const anchorRect = anchor.getBoundingClientRect()
  const buttonRect = button.getBoundingClientRect()
  // Screen rectangles include the page editor's CSS zoom; the button's transform uses local pixels.
  const zoom = button.offsetWidth && buttonRect.width ? buttonRect.width / button.offsetWidth : 1
  const left = tableIsRtl(cell)
    ? (cellRect.left - anchorRect.left) / zoom + 8
    : (cellRect.right - anchorRect.left - buttonRect.width) / zoom - 8
  const top = (cellRect.top - anchorRect.top + buttonRect.height / 2) / zoom - 2
  return { left, top }
}
