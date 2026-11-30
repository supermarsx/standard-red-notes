import { createHeadlessEditor } from '@lexical/headless'
import { $createLinkNode, LinkNode } from '@lexical/link'
import { $createListItemNode, $createListNode, ListItemNode, ListNode } from '@lexical/list'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  type LexicalNode,
} from 'lexical'
import {
  $duplicateContextBlocks,
  $duplicateListItem,
  $insertListItem,
  $moveListItem,
  $sortListItems,
} from './ListContextActions'
import {
  $getChecklistDueAt,
  $getChecklistFlags,
  $getChecklistOccurrenceSummary,
  $getChecklistRecurrence,
  $getChecklistTodoId,
  $setChecklistFlags,
  $setChecklistOccurrenceSummary,
  $setChecklistSchedule,
  $setChecklistTodoId,
} from '../Nodes/ChecklistItemNode'
import {
  $getChecklistPersonalTicks,
  $isChecklistPerPerson,
  $setChecklistPerPerson,
  $setChecklistPersonalTick,
} from '../../Checklist/checklistPersonalTicks'
import { createChecklistRecurrence } from '../../Checklist/checklistRecurrence'
import { $ensureChecklistTotalId, DEFAULT_CHECKLIST_TOTAL } from '../../Checklist/checklistTotals'
import { $createChecklistTotalNode, ChecklistTotalNode } from '../Nodes/ChecklistTotalNode'
import { $createBookmarkAnchorNode, $isBookmarkAnchorNode, BookmarkAnchorNode } from '../Nodes/BookmarkAnchorNode'
import {
  $createFootnoteReferenceNode,
  $isFootnoteReferenceNode,
  FootnoteReferenceNode,
} from '../Nodes/FootnoteReferenceNode'
import { $createFootnotesNode, FootnotesNode } from '../Nodes/FootnotesNode'

const run = (operation: () => void) =>
  createHeadlessEditor({
    nodes: [
      ListNode,
      ListItemNode,
      LinkNode,
      ChecklistTotalNode,
      BookmarkAnchorNode,
      FootnoteReferenceNode,
      FootnotesNode,
    ],
    onError: (error) => {
      throw error
    },
  }).update(operation, { discrete: true })
const row = (text: string, checked?: boolean) => $createListItemNode(checked).append($createTextNode(text))
const wrapper = (list: ListNode) => $createListItemNode().append(list)
const keys = (list: ListNode) => list.getChildren().map((node) => node.getKey())
const expectOrder = (list: ListNode, ...nodes: ListItemNode[]) =>
  expect(keys(list)).toEqual(nodes.map((node) => node.getKey()))

it('duplicates rich checklist rows, formatting and nested wrappers with independent identities and one-time dates', () =>
  run(() => {
    const due = '2027-02-01T10:00:00.000Z'
    const original = row('Task')
    $setChecklistTodoId(original, 'task-source')
    $setChecklistSchedule(original, due, createChecklistRecurrence('daily', due, 'UTC'))
    $setChecklistFlags(original, { pinned: true, priority: 'high' })
    const link = $createLinkNode('https://example.test').append($createTextNode('guide').toggleFormat('bold'))
    original.append(link)
    const child = row('Subtask')
    $setChecklistTodoId(child, 'task-child')
    $setChecklistPerPerson(child, true)
    $setChecklistPersonalTick(child, 'account-one', true)
    const summary = row('Earlier occurrences')
    $setChecklistOccurrenceSummary(summary, {
      version: 1,
      missedCount: 3,
      oldestMissedAt: due,
      newestMissedAt: due,
      sourceTodoId: 'task-source',
    })
    const sublist = $createListNode('check').append(child, summary)
    const list = $createListNode('check').append(original, wrapper(sublist), row('Next'))
    $getRoot().append(list)

    $duplicateListItem(original)
    const [, , copy, copiedWrapper, next] = list.getChildren() as ListItemNode[]
    expect(next.getTextContent()).toBe('Next')
    expect(copy.getKey()).not.toBe(original.getKey())
    expect($getChecklistFlags(copy)).toEqual($getChecklistFlags(original))
    expect($getChecklistDueAt(copy)).toBe(due)
    expect($getChecklistRecurrence(copy)).toBeUndefined()
    expect($getChecklistRecurrence(original)?.frequency).toBe('daily')
    const copiedLink = copy.getLastChildOrThrow() as LinkNode
    expect(copiedLink.getURL()).toBe(link.getURL())
    expect(copiedLink.getFirstChildOrThrow().exportJSON()).toEqual(link.getFirstChildOrThrow().exportJSON())
    expect(copiedLink.getFirstChildOrThrow().is(link.getFirstChildOrThrow())).toBe(false)
    const [copiedChild, copiedSummary] = (
      copiedWrapper.getFirstChildOrThrow() as ListNode
    ).getChildren() as ListItemNode[]
    expect(new Set([original, child, copy, copiedChild].map($getChecklistTodoId)).size).toBe(4)
    expect($isChecklistPerPerson(copiedChild)).toBe(true)
    expect($getChecklistPersonalTicks(copiedChild)).toEqual([])
    expect($getChecklistPersonalTicks(child)).toEqual(['account-one'])
    expect($getChecklistOccurrenceSummary(copiedSummary)).toMatchObject({ missedCount: 3 })
    expect($getChecklistOccurrenceSummary(copiedSummary)?.sourceTodoId).toBeUndefined()
    expect($getChecklistOccurrenceSummary(summary)?.sourceTodoId).toBe('task-source')
  }))

it('retains footnote contents across a duplicated row and its nested subtasks without aliasing bookmarks', () =>
  run(() => {
    const original = row('Task').append(
      $createFootnoteReferenceNode('task-entry'),
      $createBookmarkAnchorNode('task-location'),
    )
    const child = row('Child').append($createFootnoteReferenceNode('child-entry'))
    const list = $createListNode('check').append(original, wrapper($createListNode('check').append(child)))
    const notes = $createFootnotesNode([
      { footnoteId: 'task-entry', content: 'Task detail' },
      { footnoteId: 'child-entry', content: 'Child detail' },
    ])
    $getRoot().append(list, notes)
    $duplicateListItem(original)
    const [, , copied, copiedWrapper] = list.getChildren() as ListItemNode[]
    const copiedChild = (copiedWrapper.getFirstChildOrThrow() as ListNode).getFirstChildOrThrow() as ListItemNode
    const ids = [original, child, copied, copiedChild].map((item) =>
      item.getChildren().find($isFootnoteReferenceNode)!.getFootnoteId(),
    )
    expect(new Set(ids).size).toBe(4)
    const entryText = new Map(notes.getEntries().map(({ footnoteId, content }) => [footnoteId, content]))
    expect([...entryText.keys()]).toEqual(ids)
    expect(ids.map((id) => entryText.get(id))).toEqual(['Task detail', 'Child detail', 'Task detail', 'Child detail'])
    expect(original.getChildren().find($isBookmarkAnchorNode)?.getBookmarkId()).toBe('task-location')
    expect(copied.getChildren().some($isBookmarkAnchorNode)).toBe(false)
    notes.setEntryContent(ids[2], 'Edited copy')
    expect(notes.getEntries().find((entry) => entry.footnoteId === ids[0])?.content).toBe('Task detail')
  }))

it('keeps direct nested children and multiple sibling-wrapper subtrees on their owner while inserting and moving', () =>
  run(() => {
    const a = row('A'),
      b = row('B'),
      c = row('C')
    const one = wrapper($createListNode('bullet').append(row('a1')))
    const two = wrapper($createListNode('number').append(row('a2')))
    const other = wrapper($createListNode('number').append(row('b1')))
    a.append($createListNode('check').append(row('direct nested', true)))
    const list = $createListNode('number', 7).append(a, one, two, b, other, c)
    $getRoot().append(list)
    $moveListItem(a, 'up')
    $moveListItem(c, 'down')
    expectOrder(list, a, one, two, b, other, c)
    $moveListItem(a, 'down')
    expectOrder(list, b, other, a, one, two, c)
    $moveListItem(a, 'up')
    expectOrder(list, a, one, two, b, other, c)
    expect(a.getLastChildOrThrow().getTextContent()).toBe('direct nested')
    $insertListItem(a, 'after')
    const inserted = two.getNextSibling() as ListItemNode
    expect(inserted.getTextContent()).toBe('')
    expect(inserted.getNextSibling()?.is(b)).toBe(true)
    const selection = $getSelection()
    expect($isRangeSelection(selection) && selection.anchor.getNode().is(inserted)).toBe(true)
    $insertListItem(a, 'before')
    expect(list.getFirstChild()?.getTextContent()).toBe('')
    expect(list.getStart()).toBe(7)
  }))

it('sorts only direct logical siblings, preserving ties, leading and owned wrappers, and global completion semantics', () =>
  run(() => {
    const a = row('item 10', true),
      b = row('Item 2'),
      c = row('item 2')
    const leading = wrapper($createListNode('check').append(row('unowned')))
    const sublist = $createListNode('check').append(row('z'), row('a'))
    const nested = wrapper(sublist)
    const list = $createListNode('check').append(leading, a, nested, b, c)
    $getRoot().append(list)
    $setChecklistPerPerson(b, true)
    $setChecklistPersonalTick(b, 'account', true)
    $setChecklistFlags(c, { priority: 'high' })
    $sortListItems(a, 'alphabetical')
    expectOrder(list, leading, b, c, a, nested)
    $sortListItems(c, 'alphabetical-desc')
    expectOrder(list, leading, a, nested, b, c)
    $sortListItems(b, 'completed-last')
    expectOrder(list, leading, b, c, a, nested)
    $sortListItems(a, 'priority')
    expectOrder(list, leading, c, b, a, nested)
    expect(sublist.getChildren().map((node) => node.getTextContent())).toEqual(['z', 'a'])
    $sortListItems(sublist.getFirstChildOrThrow() as ListItemNode, 'alphabetical')
    expect(sublist.getChildren().map((node) => node.getTextContent())).toEqual(['a', 'z'])
    expectOrder(list, leading, c, b, a, nested)
  }))

it('orders checklist siblings by earliest deadline, keeping equal and undated rows stable with their own subtasks', () =>
  run(() => {
    const undated = row('Undated')
    const later = row('Later')
    const early = row('Early')
    const equal = row('Equal deadline')
    const alsoUndated = row('Also undated')
    const sublist = $createListNode('check').append(row('First child'), row('Second child'))
    const children = wrapper(sublist)
    const list = $createListNode('check').append(undated, later, early, children, equal, alsoUndated)
    $getRoot().append(list)
    $setChecklistSchedule(later, '2027-03-02T12:00:00Z')
    $setChecklistSchedule(early, '2027-03-01T10:30:00Z')
    $setChecklistSchedule(equal, '2027-03-01T10:30:00Z')
    $setChecklistSchedule(sublist.getLastChildOrThrow() as ListItemNode, '2027-02-01T06:00:00Z')
    $sortListItems(undated, 'due-date')
    expectOrder(list, early, children, equal, later, undated, alsoUndated)
    expect(sublist.getChildren().map((node) => node.getTextContent())).toEqual(['First child', 'Second child'])
    list.setListType('bullet')
    $moveListItem(undated, 'up')
    $sortListItems(undated, 'due-date')
    expectOrder(list, early, children, equal, undated, later, alsoUndated)
  }))

it('remaps internal total references across copied blocks and preserves references outside the copied range', () =>
  run(() => {
    const list = $createListNode('check').append(row('Source'))
    const id = $ensureChecklistTotalId(list)
    const para = $createParagraphNode().append(
      $createChecklistTotalNode({ ...DEFAULT_CHECKLIST_TOTAL, checklistId: id }),
      $createChecklistTotalNode({ ...DEFAULT_CHECKLIST_TOTAL, checklistId: 'external-scope' }),
    )
    $getRoot().append(list, para)
    const [copy, copyPara] = $duplicateContextBlocks<LexicalNode>([list, para])
    const newId = $ensureChecklistTotalId(copy as ListNode)
    expect(newId).not.toBe(id)
    expect(
      ((copyPara as typeof para).getChildren() as ChecklistTotalNode[]).map(
        (node) => node.exportJSON().config.checklistId,
      ),
    ).toEqual([newId, 'external-scope'])
    expect((para.getFirstChildOrThrow() as ChecklistTotalNode).exportJSON().config.checklistId).toBe(id)
  }))
