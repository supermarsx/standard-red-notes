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
