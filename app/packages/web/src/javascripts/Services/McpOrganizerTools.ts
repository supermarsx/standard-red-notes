import type { ProductivityNote, ProductivityResult, ProductivityTool } from './McpProductivityTypes'

type Row = Record<string, unknown>
const descriptions: Record<string, string> = {
  'bookmarks.list': 'List note bookmarks with IDs, locations and labels.',
  'bookmarks.add':
    'Bookmark a plain or Super note. args: label, optional offset (UTF-16, default 0, Super counts text nodes only), color (#RRGGBB), icon.',
  'bookmarks.update': 'Update a bookmark. args: id and one or more of label, color (#RRGGBB), icon.',
  'bookmarks.remove': 'Remove a bookmark and its inline anchor. args: id.',
  'reminders.list': 'List synced reminders including upcoming occurrences. Optional args: before (ISO timestamp).',
  'reminders.set':
    'Create or reschedule an in-app reminder. args: dueAt (ISO with timezone), optional id for update, message, frequency (none/daily/weekly/monthly/yearly). No email.',
  'reminders.snooze': 'Move a reminder to a future time. args: id, dueAt (ISO with timezone).',
  'reminders.remove': 'Remove an in-app reminder. args: id. Manage email reminders in Red Notes.',
  'notifications.list':
    'Check synced reminder notifications due or already fired. Optional args: status (due/fired). Excludes local device and account alerts.',
}
export const organizerTools: ProductivityTool[] = Object.entries(descriptions).map(([name, description]) => ({
  name,
  description,
  mutating: !name.endsWith('.list'),
}))

function field(value: unknown, max = 256) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error('Missing or invalid organizer field')
  }
  return value.trim()
}
function date(value: unknown) {
  const s = field(value, 64)
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(s) ||
    !Number.isFinite(Date.parse(s))
  ) {
    throw new Error('Use an ISO timestamp with time zone')
  }
  return new Date(s).toISOString()
}

type Node = { type: string; children?: Node[]; text?: string; bookmarkId?: string; version?: number; mode?: string }
function moveAnchor(text: string, id: string, offset?: number) {
  const document = JSON.parse(text) as { root: Node }
  let found = false
  let position = 0
  function walk(node: Node, depth: number) {
    if (depth > 100) {
      throw new Error('Document too deep')
    }
    if (!node.children || found) {
      return
    }
    const children = node.children
    for (let i = 0; i < children.length && !found; i++) {
      const child = children[i]
      if (offset === undefined) {
        if (child.type === 'bookmark-anchor' && child.bookmarkId === id) {
          children.splice(i, 1)
          found = true
        } else {
          walk(child, depth + 1)
        }
        continue
      }
      if (child.type !== 'text' || typeof child.text !== 'string') {
        walk(child, depth + 1)
        continue
      }
      const index = offset - position
      position += child.text.length
      if (index > child.text.length) {
        continue
      }
      if ((child.mode && child.mode !== 'normal') || /[\uD800-\uDBFF]/.test(child.text.charAt(index - 1))) {
        throw new Error('Choose a plain text boundary')
      }
      children.splice(
        i,
        1,
        ...(index ? [{ ...child, text: child.text.slice(0, index) }] : []),
        { type: 'bookmark-anchor', bookmarkId: id, version: 1 },
        ...(index < child.text.length ? [{ ...child, text: child.text.slice(index) }] : []),
      )
      found = true
    }
  }
  walk(document.root, 0)
  if (!found && offset !== undefined) {
    throw new Error('Choose an offset within Super text')
  }
  return found ? JSON.stringify(document) : text
}

export function runOrganizerTool(name: string, note: ProductivityNote, args: Row): ProductivityResult {
  const tool = organizerTools.find((t) => t.name === name)
  if (!tool) {
    throw new Error('Unknown organizer tool')
  }
  const bookmarks = name.startsWith('bookmarks.')
  const key = bookmarks ? 'bookmarks' : 'reminders'
  const raw = note.data[key] ?? []
  if (!Array.isArray(raw)) {
    if (!tool.mutating) {
      return { rows: [] }
    }
    throw new Error('Unexpected note metadata')
  }
  const rows: Row[] = raw.filter(
    (row) =>
      row &&
      typeof row.id === 'string' &&
      (bookmarks ? typeof row.label === 'string' : Number.isFinite(Date.parse(row.dueAt))),
  )
  if (!tool.mutating) {
    if (name === 'notifications.list') {
      if (args.status !== undefined && !['due', 'fired'].includes(String(args.status))) {
        throw new Error('Unknown notification status')
      }
      return {
        rows: rows
          .filter((r) => r.notified || Date.parse(String(r.dueAt)) <= Date.now())
          .map((r) => ({ id: r.id, dueAt: r.dueAt, message: r.message, status: r.notified ? 'fired' : 'due' }))
          .filter((r) => args.status === undefined || args.status === r.status),
      }
    }
    if (name === 'reminders.list' && args.before !== undefined) {
      const before = Date.parse(date(args.before))
      return { rows: rows.filter((r) => Date.parse(String(r.dueAt)) < before) }
    }
    return { rows }
  }
  if (rows.length !== raw.length) {
    throw new Error('Repair invalid metadata before editing')
  }
  const create = name === 'bookmarks.add' || (name === 'reminders.set' && args.id === undefined)
  const id = create ? globalThis.crypto.randomUUID() : field(args.id)
  const matches = rows.filter((row) => row.id === id)
  if (!create && matches.length !== 1) {
    throw new Error('No unique matching entry')
  }
  const old = matches[0]
  if (!bookmarks && old?.emailReminderId) {
    throw new Error('Manage email reminders in Red Notes')
  }
  let text: string | undefined
  if (name.endsWith('.remove')) {
    if (bookmarks && (old.anchor as Row)?.kind === 'super' && note.noteType === 'super') {
      text = moveAnchor(note.text, id)
    }
    return { data: { [key]: rows.filter((row) => row.id !== id) }, ...(text !== undefined && { text }) }
  }
  const row: Row = { ...old, id }
  if (bookmarks) {
    if (create || args.label !== undefined) {
      row.label = field(args.label)
    }
    if (args.icon !== undefined) {
      row.icon = field(args.icon, 48)
    }
    if (args.color !== undefined) {
      const color = field(args.color, 7)
      if (!/^#[0-9a-f]{6}$/i.test(color)) {
        throw new Error('Use #RRGGBB')
      }
      row.color = color
    }
    if (create) {
      const offset = args.offset ?? 0
      if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0 || offset > note.text.length) {
        throw new Error('Invalid bookmark offset')
      }
      row.createdAt = new Date().toISOString()
      if (note.noteType === 'super') {
        text = moveAnchor(note.text, id, offset)
        row.anchor = { kind: 'super', bookmarkId: id }
      } else {
        if (!['plain-text', 'plain', 'markdown'].includes(note.noteType)) {
          throw new Error('Unsupported bookmark editor')
        }
        row.anchor = { kind: 'plain', offset, snippet: note.text.slice(Math.max(0, offset - 24), offset + 24) }
      }
    } else if (args.label === undefined && args.icon === undefined && args.color === undefined) {
      throw new Error('Specify a bookmark change')
    }
  } else {
    const dueAt = date(args.dueAt)
    if (Date.parse(dueAt) <= Date.now()) {
      throw new Error('Choose a future reminder time')
    }
    row.dueAt = dueAt
    row.notified = false
    if (name === 'reminders.set') {
      if (args.message !== undefined) {
        row.message = field(args.message, 2000)
      }
      if (args.frequency !== undefined) {
        const frequency = field(args.frequency)
        if (!['none', 'daily', 'weekly', 'monthly', 'yearly'].includes(frequency)) {
          throw new Error('Invalid recurrence')
        }
        row.recurrence = { frequency }
      }
    }
  }
  return {
    rows: [row],
    data: { [key]: create ? [...rows, row] : rows.map((entry) => (entry === old ? row : entry)) },
    ...(text !== undefined && { text }),
  }
}
