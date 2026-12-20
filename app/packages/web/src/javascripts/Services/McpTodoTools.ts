import type { ProductivityNote, ProductivityResult, ProductivityTool } from './McpProductivityTypes'

const fields =
  'checked?:boolean, dueAt?:string|null (ISO timestamp with seconds and timezone, null clears, Task stores as metadata). All strings nonblank, max 16384 characters'
const target = 'exactly one of todoId:string or matchText:string (unique exact label)'
export const todoTools: ProductivityTool[] = [
  {
    name: 'todos.list',
    mutating: false,
    description: 'List todos in one Super or Task note in document order. Args {}. Legacy rows may lack todoId.',
  },
  {
    name: 'todos.add',
    mutating: true,
    description:
      'Append a todo. Args text:string, parentId?:string (Super parent todoId), group?:string (existing Task group name, required with multiple groups), ' +
      fields +
      '.',
  },
  {
    name: 'todos.update',
    mutating: true,
    description: 'Edit a todo. Args ' + target + ' and at least one of text?:string, ' + fields + '.',
  },
  { name: 'todos.remove', mutating: true, description: 'Remove one leaf todo. Args ' + target + '.' },
]

type Obj = Record<string, unknown>
function requireValid(condition: unknown, message = 'Invalid checklist document'): asserts condition {
  if (!condition) {
    throw new Error(message)
  }
}
function record(value: unknown): Obj {
  requireValid(value !== null && typeof value === 'object' && !Array.isArray(value))
  return value as Obj
}
function array(value: unknown): unknown[] {
  requireValid(Array.isArray(value))
  return value
}
function label(value: unknown): string {
  requireValid(
    typeof value === 'string' && value.length <= 16384 && value.trim() && !value.includes('\0'),
    'Invalid todo string',
  )
  return value
}
function instant(value: unknown): string {
  const error = 'Expected a valid ISO timestamp with seconds and timezone'
  requireValid(
    typeof value === 'string' &&
      /^\d{4}-\d\d-\d\dT[0-2]\d:[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value),
    error,
  )
  const local = new Date(value.slice(0, 19) + 'Z')
  const date = new Date(value)
  requireValid(
    Number.isFinite(local.getTime()) &&
      local.toISOString().startsWith(value.slice(0, 19)) &&
      date.getUTCFullYear() >= 1970 &&
      date.getUTCFullYear() <= 9999,
    error,
  )
  return date.toISOString()
}

function argumentsFor(name: string, args: Obj, superNote: boolean) {
  const add = name === 'todos.add'
  const edit = name === 'todos.update'
  const remove = name === 'todos.remove'
  requireValid(add || edit || remove || name === 'todos.list', 'Unknown todo tool')
  const allowed = [
    ...(add || edit ? ['text', 'checked', 'dueAt'] : []),
    ...(edit || remove ? ['todoId', 'matchText'] : []),
    ...(add ? [superNote ? 'parentId' : 'group'] : []),
  ]
  const proto = Object.getPrototypeOf(record(args))
  requireValid(proto === Object.prototype || proto === null, 'Invalid todo args')
  const values: Obj = Object.create(null)
  for (const key of Reflect.ownKeys(args)) {
    const field = Object.getOwnPropertyDescriptor(args, key)
    requireValid(
      typeof key === 'string' && allowed.includes(key) && field && 'value' in field && field.value !== undefined,
      'Invalid todo argument',
    )
    values[key] = field.value
  }
  const { text, checked, dueAt, todoId, matchText, parentId, group } = values
  if (edit || remove) {
    requireValid((todoId === undefined) !== (matchText === undefined), 'Supply one todo selector')
  }
  if (edit) {
    requireValid(text !== undefined || checked !== undefined || dueAt !== undefined, 'Empty todo update')
  }
  requireValid(checked === undefined || typeof checked === 'boolean', 'Expected boolean checked')
  return {
    text: add || text !== undefined ? label(text) : undefined,
    checked,
    dueAt: dueAt == null ? dueAt : instant(dueAt),
    todoId: todoId === undefined ? undefined : label(todoId),
    matchText: matchText === undefined ? undefined : label(matchText),
    parentId: parentId === undefined ? undefined : label(parentId),
    group: group === undefined ? undefined : label(group),
  }
}

const element = { version: 1, direction: null, format: '', indent: 0 }
function list(children: unknown[]): Obj {
  return { ...element, type: 'list', listType: 'check', tag: 'ul', start: 1, children }
}
function item(children: unknown[], value: number): Obj {
  return { ...element, type: 'listitem', value, children }
}
type Row = {
  node: Obj
  siblings: unknown[]
  text: string
  todoId?: string
  checked: boolean
  dueAt?: string
  group?: string
  parent?: Row
  depth: number
  locked: boolean
  nested: Obj[]
  prune?: () => void
}
function readRow(node: Obj, siblings: unknown[], superNote: boolean, text: string, parent?: Row): Row {
  const state = superNote && node.$ !== undefined ? record(node.$) : {}
  const id = superNote ? (state.srnChecklistTodoId ?? node.todoId) : node.id
  const checked = superNote ? node.checked : node.completed
  requireValid(checked === undefined || typeof checked === 'boolean')
  requireValid(
    id === undefined || (typeof id === 'string' && id.trim() && (!superNote || /^[A-Za-z0-9_-]{8,96}$/.test(id))),
  )
  if (superNote && node.todoId !== undefined) {
    requireValid(id === node.todoId, 'Conflicting todo identities')
  }
  const schedule = state.srnChecklistSchedule === undefined ? undefined : record(state.srnChecklistSchedule)
  if (schedule) {
    requireValid(
      schedule.version === 1 &&
        Object.keys(schedule).every((key) => ['version', 'cleared', 'dueAt', 'recurrence'].includes(key)) &&
        (schedule.cleared === true
          ? schedule.dueAt === undefined
          : schedule.cleared === undefined && typeof schedule.dueAt === 'string'),
      'Unsupported checklist schedule',
    )
  }
  const due = schedule ? schedule.dueAt : (state.srnChecklistDueAt ?? node.dueAt)
  return {
    node,
    siblings,
    text,
    todoId: id,
    checked: checked === true,
    dueAt: due == null ? undefined : instant(due),
    parent,
    depth: parent ? parent.depth + 1 : 0,
    nested: [],
    locked: !!(
      parent?.locked ||
      state.srnChecklistOccurrenceSummary ||
      state.srnChecklistPerPerson ||
      schedule?.recurrence ||
      state.srnChecklistRecurrence ||
      node.recurrence
    ),
  }
}

// A Lexical indent wrapper follows its parent as a sibling. Older trees may
// instead carry the nested list directly after the parent's inline content.
function scanSuper(root: Obj, rows: Row[]) {
  requireValid(root.type === 'root' && Array.isArray(root.children))
  let remaining = 50000
  function visit(node: Obj, depth: number, prune?: () => void, parent?: Row): string {
    requireValid(depth <= 128 && --remaining >= 0, 'Checklist too large')
    const children = node.children === undefined && node.type !== 'list' ? [] : array(node.children)
    if (node.type !== 'list' || node.listType !== 'check') {
      let text = typeof node.text === 'string' ? node.text : ''
      for (const child of children) {
        text += visit(record(child), depth + 1, () => children.splice(children.indexOf(child), 1))
      }
      return text
    }
    let previous: Row | undefined
    for (const child of children) {
      const entry = record(child)
      requireValid(--remaining >= 0 && (entry.type === 'listitem' || entry.type === 'checklist-item'))
      const parts = array(entry.children).map(record)
      const nested = parts.filter((p) => p.type === 'list')
      const inline = parts.filter((p) => p.type !== 'list')
      if (!nested.length || inline.length) {
        const text = inline.map((p) => visit(p, depth + 2)).join('')
        previous = readRow(entry, children, true, text, parent)
        previous.prune = prune
        rows.push(previous)
      }
      const owner = previous
      for (const sub of nested) {
        requireValid(owner, 'Orphan checklist wrapper')
        owner.nested.push(sub)
        visit(
          sub,
          depth + 2,
          () => {
            const content = array(entry.children)
            content.splice(content.indexOf(sub), 1)
            if (!content.length) {
              children.splice(children.indexOf(child), 1)
            }
          },
          owner,
        )
      }
    }
    return ''
  }
  visit(root, 0)
}

function scanTask(doc: Obj, rows: Row[]) {
  requireValid((doc.groups === undefined) !== (doc.tasks === undefined), 'Expected groups or tasks')
  return (doc.groups === undefined ? [doc] : array(doc.groups).map(record)).map((group) => {
    const name = typeof group.name === 'string' ? group.name : undefined
    const tasks = array(group.tasks)
    for (const task of tasks) {
      const node = record(task)
      requireValid(typeof node.description === 'string')
      const row = readRow(node, tasks, false, node.description)
      row.group = name
      requireValid(
        !['children', 'tasks', 'subtasks', 'parentId'].some((key) => node[key] != null),
        'Unsupported Task hierarchy',
      )
      rows.push(row)
    }
    return { name, tasks }
  })
}

function select(rows: Row[], id?: string, text?: string) {
  const matches = rows.filter((row) => (id !== undefined ? row.todoId === id : row.text === text))
  requireValid(matches.length === 1, 'Missing or ambiguous todo')
  requireValid(!matches[0].locked, 'Cannot edit protected, recurring or unsupported todo')
  return matches[0]
}

function write(row: Row, superNote: boolean, args: ReturnType<typeof argumentsFor>) {
  const node = row.node
  if (args.checked !== undefined) {
    node[superNote ? 'checked' : 'completed'] = args.checked
  }
  const id = row.todoId ?? globalThis.crypto.randomUUID()
  if (!superNote) {
    node.id = id
    if (args.text !== undefined) {
      node.description = args.text
    }
    if (args.dueAt === null) {
      delete node.dueAt
    } else if (args.dueAt !== undefined) {
      node.dueAt = args.dueAt
    }
    return
  }
  const state = record((node.$ ??= {}))
  state.srnChecklistTodoId = id
  if (args.text !== undefined) {
    const children = array(node.children)
    const inline = children.map(record).filter((child) => child.type !== 'list')
    if (!inline.length) {
      children.unshift({ type: 'text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: args.text })
    } else {
      const first = inline[0]
      requireValid(
        inline.length === 1 &&
          first.type === 'text' &&
          typeof first.text === 'string' &&
          (!first.mode || first.mode === 'normal') &&
          !first.children,
        'Cannot replace rich todo content',
      )
      first.text = args.text
    }
  }
  if (args.dueAt !== undefined) {
    state.srnChecklistSchedule = args.dueAt === null ? { version: 1, cleared: true } : { version: 1, dueAt: args.dueAt }
    delete state.srnChecklistDueAt
    delete state.srnChecklistRecurrence
    delete node.dueAt
    delete node.recurrence
  }
}

export function runTodoTool(name: string, note: ProductivityNote, args: Record<string, unknown>): ProductivityResult {
  const superNote = note.noteType === 'super'
  const input = argumentsFor(name, args, superNote)
  if (!superNote && note.noteType !== 'task') {
    requireValid(name === 'todos.list', 'Expected a Super or Task note')
    return { rows: [] }
  }
  const doc = record(
    note.text.trim()
      ? JSON.parse(note.text)
      : superNote
        ? { root: { ...element, type: 'root', children: [] } }
        : { groups: [{ name: 'Tasks', tasks: [] }] },
  )
  const root = superNote && 'root' in doc ? record(doc.root) : doc
  const rows: Row[] = []
  const groups = superNote ? [] : scanTask(doc, rows)
  if (superNote) {
    scanSuper(root, rows)
  }
  requireValid(rows.length <= 10000, 'Too many todos')
  if (name === 'todos.list') {
    return {
      rows: rows.map(({ todoId, text, checked, dueAt, parent, depth, group, locked }) => ({
        todoId,
        text,
        checked,
        dueAt,
        parentId: parent?.todoId,
        depth,
        group,
        locked,
      })),
    }
  }
  const ids = rows.map((row) => row.todoId).filter(Boolean)
  requireValid(new Set(ids).size === ids.length, 'Duplicate todo identity')
  if (name === 'todos.add') {
    requireValid(rows.length < 10000, 'Too many todos')
    let tasks: unknown[]
    if (!superNote) {
      const matches = groups.filter((group) => input.group === undefined || input.group === group.name)
      requireValid(matches.length === 1, 'Missing or ambiguous Task group')
      tasks = matches[0].tasks
    } else if (input.parentId) {
      const parent = select(rows, input.parentId)
      requireValid(parent.text.trim() && parent.nested.length <= 1, 'Ambiguous sublist')
      if (!parent.nested.length) {
        const index = parent.siblings.indexOf(parent.node)
        const sub = list([])
        parent.siblings.splice(index + 1, 0, item([sub], index + 1))
        parent.nested.push(sub)
      }
      const sub = parent.nested[0]
      requireValid(sub.listType === 'check', 'Expected nested checklist')
      tasks = array(sub.children)
    } else {
      const children = array(root.children)
      const last = children.length ? record(children[children.length - 1]) : undefined
      if (last?.type === 'list' && last.listType === 'check') {
        tasks = array(last.children)
      } else {
        tasks = []
        children.push(list(tasks))
      }
    }
    const node = superNote ? { ...item([], tasks.length + 1), checked: false } : { completed: false }
    write(readRow(node, tasks, superNote, ''), superNote, input)
    tasks.push(node)
    if (superNote) {
      scanSuper(root, [])
    }
  } else {
    const row = select(rows, input.todoId, input.matchText)
    if (name === 'todos.remove') {
      requireValid(!row.nested.length, 'Cannot remove a parent todo')
      if (superNote) {
        requireValid(
          array(row.node.children).every((child) => record(child).type === 'text' && !record(child).children),
          'Cannot remove embedded content',
        )
      }
      row.siblings.splice(row.siblings.indexOf(row.node), 1)
      if (!row.siblings.length) {
        row.prune?.()
      }
    } else {
      write(row, superNote, input)
    }
  }
  return { text: JSON.stringify(doc) }
}
