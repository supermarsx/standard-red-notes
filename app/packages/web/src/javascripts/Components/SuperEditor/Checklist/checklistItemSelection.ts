import { $isListItemNode, $isListNode, type ListItemNode } from '@lexical/list'
import {
  $createRangeSelection,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  type LexicalNode,
} from 'lexical'

/** The nearest checklist row at or above `node` (not the wrapper row of a nested list). */
export function $nearestChecklistItem(node: LexicalNode | null): ListItemNode | null {
  for (let current = node; current; current = current.getParent()) {
    if ($isListItemNode(current)) {
      const list = current.getParent()
      if ($isListNode(list) && list.getListType() === 'check' && !current.getChildren().some($isListNode)) {
        return current
      }
    }
  }
  return null
}

/**
 * Select exactly the row's own text — never the non-editable schedule shell
 * beside it and never the next row, which is what a native paragraph selection
 * tends to include.
 */
export function $selectChecklistItemText(item: ListItemNode): void {
  const nestedList = item.getChildren().findIndex($isListNode)
  const children = item.getChildren().slice(0, nestedList < 0 ? undefined : nestedList)
  const first = children[0]
  const last = children.at(-1)
  const start = $isElementNode(first) ? first.getFirstDescendant() : first
  const end = $isElementNode(last) ? last.getLastDescendant() : last
  if ($isTextNode(start) && $isTextNode(end)) {
    const selection = $createRangeSelection()
    selection.setTextNodeRange(start, 0, end, end.getTextContentSize())
    $setSelection(selection)
  } else {
    item.select(0, children.length)
  }
}

/** Upper bound on rows walked for one selection; a select-all over a huge note expands nothing more. */
const MAX_SELECTED_ROWS = 200

/** Keys of the checklist rows the current range selection touches (the caret's row when collapsed). */
export function $checklistItemKeysInSelection(): string[] {
  const selection = $getSelection()
  if (!$isRangeSelection(selection)) {
    return []
  }
  if (selection.isCollapsed()) {
    const item = $nearestChecklistItem(selection.anchor.getNode())
    return item ? [item.getKey()] : []
  }
  const keys = new Set<string>()
  for (const node of selection.getNodes()) {
    const item = $nearestChecklistItem(node)
    if (item) {
      keys.add(item.getKey())
      if (keys.size >= MAX_SELECTED_ROWS) {
        break
      }
    }
  }
  return [...keys]
}
