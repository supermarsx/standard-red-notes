import { $createListItemNode, $isListItemNode, $isListNode, type ListItemNode } from '@lexical/list'
import { $copyNode, $getRoot, $isElementNode, type LexicalNode } from 'lexical'
import i18n from 'i18next'
import { $renewCopiedChecklistTotalId } from '../../Checklist/checklistTotals'
import type { ChecklistTotalNode } from '../Nodes/ChecklistTotalNode'
import { $isBookmarkAnchorNode } from '../Nodes/BookmarkAnchorNode'
import { $isFootnoteReferenceNode, createFootnoteId, type FootnoteReferenceNode } from '../Nodes/FootnoteReferenceNode'
import { $isFootnotesNode } from '../Nodes/FootnotesNode'
import { $getOrderedFootnoteReferences, computeFootnoteNumbering } from '../Nodes/FootnoteShared'
import {
  $getChecklistDueAt,
  $getChecklistFlags,
  $getChecklistItemText,
  $getChecklistOccurrenceSummary,
  $getChecklistRowSubtreeEnd,
  $isChecklistIndentWrapper,
  $isChecklistItemNode,
  $setChecklistFlags,
  $setChecklistOccurrenceSummary,
  $setChecklistSchedule,
  $setChecklistTodoId,
  createChecklistTodoId,
} from '../Nodes/ChecklistItemNode'
import {
  $getChecklistPersonalTicks,
  $isChecklistPerPerson,
  $setChecklistPerPerson,
  $setChecklistPersonalTick,
} from '../../Checklist/checklistPersonalTicks'

type SortOrder = 'alphabetical' | 'alphabetical-desc' | 'completed-last' | 'priority' | 'due-date'

/** A new task keeps its formatting, deadline, priority and completion mode. Its completion,
 * recurrence, personal ticks, and occurrence history belong to the original task. */
function $copyTaskProperties(source: ListItemNode, copy: ListItemNode): void {
  $setChecklistTodoId(copy, createChecklistTodoId())
  copy.setChecked(false)
  const summary = $getChecklistOccurrenceSummary(source)
  if (summary) {
    // A copied historical record remains inert, independent of the original series.
    $setChecklistOccurrenceSummary(copy, { ...summary, sourceTodoId: undefined })
  } else {
    $setChecklistSchedule(copy, $getChecklistDueAt(source))
  }
  $setChecklistFlags(copy, $getChecklistFlags(source))
  $setChecklistPerPerson(copy, $isChecklistPerPerson(source))
  // Persisted ticks from an unfamiliar account may still be unparsed NodeState.
  for (const account of $getChecklistPersonalTicks(copy)) {
    $setChecklistPersonalTick(copy, account, false)
  }
}

function $copyFootnoteEntries(references: FootnoteReferenceNode[]): void {
  if (references.length === 0) {
    return
  }
  const footnotes = $getRoot().getChildren().find($isFootnotesNode)
  const entries = footnotes?.getEntries() ?? []
  const byId = new Map(entries.map((entry) => [entry.footnoteId, entry.content]))
  const copiedEntries = references.map((reference) => {
    const content = byId.get(reference.getFootnoteId()) ?? ''
    const footnoteId = createFootnoteId()
    reference.setFootnoteId(footnoteId)
    return { footnoteId, content }
  })
  if (footnotes) {
    // The HTML export numbers entries in stored order. Keep other annotations, including orphan entries.
    const order = computeFootnoteNumbering(
      $getOrderedFootnoteReferences().map((reference) => reference.getFootnoteId()),
    )
    footnotes.setEntries(
      [...entries, ...copiedEntries].sort(
        (left, right) =>
          (order.get(left.footnoteId) ?? Number.MAX_SAFE_INTEGER) -
          (order.get(right.footnoteId) ?? Number.MAX_SAFE_INTEGER),
      ),
    )
  }
}

/** Insert independent copies after the source range. Each registered node supplies its own
 * clone logic, and iteration avoids a recursion limit on imported documents. */
export function $duplicateContextBlocks<T extends LexicalNode>(sources: readonly T[]): T[] {
  if (!sources.length) {
    return []
  }
  const roots: T[] = []
  const pending: [LexicalNode, LexicalNode][] = []
  let after = sources[sources.length - 1]
  for (const source of sources) {
    if (!$isBookmarkAnchorNode(source)) {
      const copy = $copyNode(source)
      after.insertAfter(copy, false)
      after = copy
      roots.push(copy)
      pending.push([source, copy])
    }
  }
  const scopeIds = new Map<string, string>()
  const totals: ChecklistTotalNode[] = []
  const references: FootnoteReferenceNode[] = []
  while (pending.length) {
    const [original, copy] = pending.pop()!
    if ($isChecklistItemNode(original) && $isListItemNode(copy)) {
      $copyTaskProperties(original, copy)
    } else if ($isListNode(copy)) {
      const id = $renewCopiedChecklistTotalId(copy)
      if (id) {
        scopeIds.set(id.original, id.replacement)
      }
    } else if (copy.getType() === 'checklist-total') {
      totals.push(copy as ChecklistTotalNode)
    } else if ($isFootnoteReferenceNode(copy)) {
      references.push(copy)
    }
    if ($isElementNode(original) && $isElementNode(copy)) {
      for (const child of original.getChildren()) {
        // Bookmarks live in note-level records that point to the single original anchor.
        if ($isBookmarkAnchorNode(child)) {
          continue
        }
        const copiedChild = $copyNode(child)
        copy.append(copiedChild)
        pending.push([child, copiedChild])
      }
    }
  }
  for (const total of totals) {
    const config = total.exportJSON().config
    const replacement = config.checklistId && scopeIds.get(config.checklistId)
    if (replacement) {
      total.setConfig({ ...config, checklistId: replacement })
    }
  }
  $copyFootnoteEntries(references)
  return roots
}

function $logicalRow(item: ListItemNode): boolean {
  return item.isAttached() && $isListNode(item.getParent()) && !$isChecklistIndentWrapper(item)
}

export function $insertListItem(item: ListItemNode, placement: 'before' | 'after'): void {
  if (!$logicalRow(item)) {
    return
  }
  const checklist = $isChecklistItemNode(item)
  const inserted = $createListItemNode(checklist ? false : undefined)
  if (checklist) {
    $setChecklistTodoId(inserted, createChecklistTodoId())
  }
  if (placement === 'before') {
    item.insertBefore(inserted)
  } else {
    $getChecklistRowSubtreeEnd(item).insertAfter(inserted)
  }
  inserted.selectStart()
}

/** Return each direct sibling wrapper owned by the row, together with the row itself. */
function $rowNodes(item: ListItemNode): ListItemNode[] {
  const nodes = [item]
  let sibling = item.getNextSibling()
  while ($isListItemNode(sibling) && $isChecklistIndentWrapper(sibling)) {
    nodes.push(sibling)
    sibling = sibling.getNextSibling()
  }
  return nodes
}

export function $duplicateListItem(item: ListItemNode): void {
  if (!$logicalRow(item)) {
    return
  }
  $duplicateContextBlocks($rowNodes(item))
}

export function $moveListItem(item: ListItemNode, direction: 'up' | 'down'): void {
  if (!$logicalRow(item)) {
    return
  }
  const nodes = $rowNodes(item)
  if (direction === 'up') {
    let previous = item.getPreviousSibling()
    while ($isListItemNode(previous) && $isChecklistIndentWrapper(previous)) {
      previous = previous.getPreviousSibling()
    }
    if (!$isListItemNode(previous)) {
      return
    }
    for (const node of nodes) {
      previous.insertBefore(node, false)
    }
  } else {
    const next = nodes[nodes.length - 1].getNextSibling()
    if (!$isListItemNode(next)) {
      return
    }
    let after = $getChecklistRowSubtreeEnd(next)
    for (const node of nodes) {
      after.insertAfter(node, false)
      after = node
    }
  }
}

const priority = { high: 0, normal: 1, low: 2 }

function $checklistSortRank(row: ListItemNode, order: SortOrder): number {
  switch (order) {
    case 'priority':
      return priority[$getChecklistFlags(row).priority]
    case 'completed-last':
      return Number(!$isChecklistPerPerson(row) && row.getChecked() === true)
    case 'due-date': {
      const due = $getChecklistDueAt(row)
      return due ? Date.parse(due) : Number.MAX_SAFE_INTEGER
    }
    default:
      return 0
  }
}

export function $sortListItems(item: ListItemNode, order: SortOrder): void {
  const list = item.getParent()
  if (!$logicalRow(item) || !$isListNode(list)) {
    return
  }
  const alphabetical = order === 'alphabetical' || order === 'alphabetical-desc'
  if (!alphabetical && list.getListType() !== 'check') {
    return
  }

  const rows = list
    .getChildren()
    .filter($isListItemNode)
    .filter((row) => !$isChecklistIndentWrapper(row))
  const groups = rows.map((row) => ({
    nodes: $rowNodes(row),
    rank: $checklistSortRank(row, order),
    title: alphabetical ? $getChecklistItemText(row) : '',
  }))
  const collator = alphabetical
    ? new Intl.Collator(i18n.resolvedLanguage, { numeric: true, sensitivity: 'base' })
    : undefined
  const ordered = [...groups].sort((left, right) => {
    if (collator) {
      return collator.compare(left.title, right.title) * (order === 'alphabetical-desc' ? -1 : 1)
    }
    return left.rank - right.rank
  })
  if (ordered.every((group, index) => group === groups[index])) {
    return
  }
  // A leading indentation wrapper has no sibling owner and stays exactly where it was.
  for (const group of ordered) {
    for (const node of group.nodes) {
      list.append(node)
    }
  }
}
