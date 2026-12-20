import { NoteType, SNNote } from '@standardrednotes/snjs'
import { parseSuperChecklistDocument } from './superChecklistDocument'
import type { ChecklistRecurrence } from '../SuperEditor/Checklist/checklistRecurrence'
import type { ChecklistOccurrenceSummaryState } from '../SuperEditor/Lexical/Nodes/ChecklistItemNode'
import { DEFAULT_TODO_HIERARCHY_OPTIONS, isCountableTodoItem, type TodoHierarchyOptions } from './todoHierarchy'

/**
 * Standard Red Notes: cross-note Todo / checklist aggregate collector.
 *
 * Two todo sources are aggregated:
 *
 *  1. **Super checklist blocks** — a Super note (`noteType === NoteType.Super`)
 *     stores a Lexical JSON tree in `note.text`. A checklist is a `list` node
 *     with `listType: "check"`; each `listitem` child carries a `checked`
 *     boolean and its label is the concatenation of descendant text nodes. We
 *     walk the serialized tree (no Lexical runtime needed) and pull these out.
 *
 *  2. **Advanced Checklist note type** — the community `com.sncommunity.
 *     advanced-checklist` editor (`noteType === NoteType.Task`) stores JSON in
 *     `note.text` shaped roughly as `{ groups: [{ name, tasks: [{ id,
 *     description, completed }] }] }`. We parse that shape defensively.
 *
 * ## Honest limitations
 *  - The advanced-checklist payload is produced by a third-party iframe editor
 *    we do not own; its exact schema can vary by version. We parse the common
 *    `groups[].tasks[]` shape and tolerate a top-level `tasks[]` array, but if a
 *    note uses an unrecognized shape we surface zero todos for it rather than
 *    guessing (it simply won't appear in the aggregate).
 *  - Super "checklist" detection keys purely on `listType: "check"`. Plain
 *    bullet/number lists are intentionally NOT treated as todos.
 *  - Nested checklists are flattened; each checkable item becomes one row.
 *
 * Pure, in-memory, never throws — safe to run on a throttle.
 */

/** A single todo item extracted from a note, with its checked state. */
export type TodoItem = {
  /** Stable persisted ID when available; exact legacy locator until migration. */
  id: string
  text: string
  checked: boolean
  /** Persisted identity used for mutation/selection; absent only on legacy rows. */
  todoId?: string
  /** Exact legacy tree locator used only for guarded one-time identity migration. */
  locator?: string
  /** Canonical UTC due instant for Super checklist items. */
  dueAt?: string
  /** Canonical recurrence rule and wall-time anchor for Super checklist items. */
  recurrence?: ChecklistRecurrence
  /**
   * Structural level: the depth contributed by enclosing heading sections plus
   * the task's own checklist nesting. 0 at the top, 1 for a subtask or for a task
   * under an `h1`, and so on. Super checklists nest arbitrarily (bounded by the
   * parser); Advanced Checklist payloads are flat and have no headings, so every
   * one of their tasks is level 0.
   */
  depth: number
  /**
   * The depth contributed by enclosing heading sections alone — the floor a row
   * keeps when its own parent row is absent. Super rows only.
   */
  sectionDepth?: number
  /** Locator of the task or heading section this one sits under, absent at the top. */
  parentLocator?: string
  /**
   * 1..6 on a heading section row, absent on every task. Super rows only: the
   * advanced-checklist payload has no headings, and its `groups[]` name sections
   * rather than nest them.
   */
  headingLevel?: number
  /**
   * A heading section's description — the text the user wrote under it. ABSENT
   * rather than empty when there is none, so a row with no description renders no
   * description line at all.
   */
  description?: string
  /**
   * The occurrence-summary record a capped generation pass left behind. A RECORD,
   * not work: excluded from {@link NoteTodos.total}/`completed` and from selection.
   */
  occurrenceSummary?: ChecklistOccurrenceSummaryState
  /**
   * Name of the Advanced Checklist section this task was authored under
   * (`groups[].name`). Present ONLY for advanced-checklist notes, and only when
   * that note actually named the group — Super checklists have no equivalent
   * concept, so this is undefined for every Super row.
   */
  groupName?: string
}

/**
 * All todos from one source note, plus progress, for grouped rendering.
 *
 * `completed`/`total` count WORK ONLY: a heading section row is context the user
 * authored to organise the list, and an occurrence-summary row is a record of what
 * a capped generation pass did not write down. Counting either would corrupt the
 * progress bar — a document could read 3/9 with six of those nine being headings.
 * `items` still holds every row, because they all have to be rendered.
 */
export type NoteTodos = {
  note: SNNote
  source: 'super' | 'advanced-checklist'
  items: TodoItem[]
  completed: number
  total: number
}

// ---------------------------------------------------------------------------
// Super checklist parsing (Lexical JSON tree walk)
// ---------------------------------------------------------------------------

/** Parse Super check-list items from a note's serialized Lexical text. */
export function parseSuperChecklist(
  noteText: string,
  options: TodoHierarchyOptions = DEFAULT_TODO_HIERARCHY_OPTIONS,
): TodoItem[] {
  return parseSuperChecklistDocument(noteText, options)
}

// ---------------------------------------------------------------------------
// Advanced Checklist parsing (third-party JSON)
// ---------------------------------------------------------------------------

type RawTask = {
  id?: unknown
  description?: unknown
  completed?: unknown
}

const MAX_ADVANCED_GROUPS = 10_000
const MAX_ADVANCED_TODOS = 10_000
const MAX_ADVANCED_LABEL_LENGTH = 16_384
const MAX_ADVANCED_ID_LENGTH = 256

/** Section names are labels, not documents; a long one is truncated, not trusted. */
export const MAX_ADVANCED_GROUP_NAME_LENGTH = 128

/**
 * The section name to attribute a group's tasks to, or undefined when the
 * payload gave none. Untitled sections stay undefined rather than becoming an
 * empty-string label that would show up as a blank filter option.
 */
function parseGroupName(group: unknown): string | undefined {
  if (!group || typeof group !== 'object') {
    return undefined
  }
  const name = (group as { name?: unknown }).name
  if (typeof name !== 'string') {
    return undefined
  }
  const trimmed = name.slice(0, MAX_ADVANCED_GROUP_NAME_LENGTH).trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function parseTask(raw: unknown, index: number, groupName?: string): TodoItem | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const task = raw as RawTask
  const text = typeof task.description === 'string' ? task.description.slice(0, MAX_ADVANCED_LABEL_LENGTH).trim() : ''
  if (text.length === 0) {
    return null
  }
  return {
    id:
      typeof task.id === 'string' && task.id.length > 0
        ? `adv-${task.id.slice(0, MAX_ADVANCED_ID_LENGTH)}-${index}`
        : `adv-${index}`,
    text,
    checked: task.completed === true,
    // The third-party payload has no task nesting — its `groups` name sections,
    // not parents — so every advanced-checklist task is top level. The section
    // name rides along as a label instead, which is what it actually is.
    depth: 0,
    ...(groupName === undefined ? {} : { groupName }),
  }
}

/** Parse advanced-checklist tasks from a note's JSON text. */
export function parseAdvancedChecklist(noteText: string): TodoItem[] {
  if (!noteText || noteText.length === 0) {
    return []
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(noteText)
  } catch {
    return []
  }
  if (!parsed || typeof parsed !== 'object') {
    return []
  }

  const items: TodoItem[] = []
  let index = 0

  const groups = (parsed as { groups?: unknown }).groups
  if (Array.isArray(groups)) {
    for (let groupIndex = 0; groupIndex < groups.length && groupIndex < MAX_ADVANCED_GROUPS; groupIndex += 1) {
      const group = groups[groupIndex]
      const groupName = parseGroupName(group)
      const tasks = group && typeof group === 'object' ? (group as { tasks?: unknown }).tasks : undefined
      if (Array.isArray(tasks)) {
        for (const task of tasks) {
          if (index >= MAX_ADVANCED_TODOS) {
            break
          }
          const item = parseTask(task, index, groupName)
          index += 1
          if (item) {
            items.push(item)
          }
        }
      }
      if (index >= MAX_ADVANCED_TODOS) {
        break
      }
    }
    return items
  }

  // Fallback: some payload shapes expose a flat top-level `tasks` array.
  const flatTasks = (parsed as { tasks?: unknown }).tasks
  if (Array.isArray(flatTasks)) {
    for (const task of flatTasks) {
      if (index >= MAX_ADVANCED_TODOS) {
        break
      }
      const item = parseTask(task, index)
      index += 1
      if (item) {
        items.push(item)
      }
    }
  }
  return items
}

// ---------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------

/** True if a note is an Advanced Checklist (Task) note type. */
export function isAdvancedChecklistNote(note: SNNote): boolean {
  return note.noteType === NoteType.Task
}

/** True if a note is a Super note (may contain checklist blocks). */
export function isSuperNote(note: SNNote): boolean {
  return note.noteType === NoteType.Super
}

/** Build the per-note todo summary, or null if the note has no parseable todos. */
export function todosForNote(
  note: SNNote,
  options: TodoHierarchyOptions = DEFAULT_TODO_HIERARCHY_OPTIONS,
): NoteTodos | null {
  let source: NoteTodos['source']
  let items: TodoItem[]

  if (isAdvancedChecklistNote(note)) {
    source = 'advanced-checklist'
    items = parseAdvancedChecklist(note.text)
  } else if (isSuperNote(note)) {
    source = 'super'
    items = parseSuperChecklist(note.text, options)
  } else {
    return null
  }

  if (items.length === 0) {
    return null
  }

  // Context rows and records are rendered but never counted; see NoteTodos.
  const countable = items.filter((item) => isCountableTodoItem(item))
  const completed = countable.reduce((count, item) => count + (item.checked ? 1 : 0), 0)
  return { note, source, items, completed, total: countable.length }
}

/**
 * Collect todos across all (non-trashed) notes, grouped by source note. Notes
 * without parseable todos are omitted. Ordered with notes that have outstanding
 * (incomplete) items first, then by title, so the most actionable lists surface.
 */
export function collectAllTodos(
  notes: SNNote[],
  options: TodoHierarchyOptions = DEFAULT_TODO_HIERARCHY_OPTIONS,
  locale?: string,
): NoteTodos[] {
  const result: NoteTodos[] = []
  for (const note of notes) {
    if (note.trashed) {
      continue
    }
    const todos = todosForNote(note, options)
    if (todos) {
      result.push(todos)
    }
  }
  return result.sort((a, b) => {
    const aOutstanding = a.total - a.completed
    const bOutstanding = b.total - b.completed
    if (aOutstanding !== bOutstanding) {
      return bOutstanding - aOutstanding
    }
    return (a.note.title || '').localeCompare(b.note.title || '', locale)
  })
}

/** Aggregate progress across every collected note. */
export function totalTodoProgress(groups: NoteTodos[]): { completed: number; total: number } {
  let completed = 0
  let total = 0
  for (const group of groups) {
    completed += group.completed
    total += group.total
  }
  return { completed, total }
}
