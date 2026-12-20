import { runTodoTool, todoTools } from './McpTodoTools'
import type { ProductivityNote } from './McpProductivityTypes'
import { parseSuperChecklistDocument } from '../Components/TodoAggregate/superChecklistDocument'

type Args = Record<string, unknown>
const note = (doc: unknown, noteType = 'super'): ProductivityNote => ({
  uuid: 'note',
  title: 'Title',
  text: JSON.stringify(doc),
  noteType,
  data: { keep: true },
})
const other = { type: 'paragraph', children: [{ type: 'text', text: 'Keep' }] }
const superNote = (...children: unknown[]) =>
  note({ root: { type: 'root', children: [other, { type: 'list', listType: 'check', children }] } })
const task = (doc: unknown) => note(doc, 'task')
const entry = {
  type: 'listitem',
  checked: false,
  children: [{ type: 'text', text: 'Parent', format: 1 }],
  $: { srnChecklistTodoId: 'parent-id', custom: 3 },
}
const original = superNote(entry)
const dueAt = '2028-02-29T10:00:00+01:00'
const utc = '2028-02-29T09:00:00.000Z'
function change(n: ProductivityNote, tool: string, args: Args) {
  const result = runTodoTool('todos.' + tool, n, args)
  expect(Object.keys(result)).toEqual(['text'])
  return { ...n, text: result.text! }
}
const rows = (n: ProductivityNote) => runTodoTool('todos.list', n, {}).rows!

describe('MCP todo tools', () => {
  it('exposes one read and three mutations', () => {
    expect(todoTools.map((t) => [t.name, t.mutating])).toEqual([
      ['todos.list', false],
      ['todos.add', true],
      ['todos.update', true],
      ['todos.remove', true],
    ])
  })
  it('writes native nested siblings readable by the aggregate, then prunes the empty wrapper', () => {
    const child = change(original, 'add', { parentId: 'parent-id', text: 'Child', dueAt })
    const todoId = rows(child)[1].todoId
    expect(todoId).toMatch(/^[a-f0-9-]{36}$/)
    expect(rows(child)[1]).toMatchObject({ parentId: 'parent-id', depth: 1, dueAt: utc, checked: false })
    expect(parseSuperChecklistDocument(child.text)[1]).toMatchObject({
      todoId,
      text: 'Child',
      depth: 1,
      parentLocator: '1.0',
      dueAt: utc,
    })
    const sibling = change(child, 'add', { parentId: 'parent-id', text: 'Second' })
    expect(rows(sibling).map((r) => r.text)).toEqual(['Parent', 'Child', 'Second'])
    expect(() => change(child, 'remove', { todoId: 'parent-id' })).toThrow()
    const updated = change(child, 'update', { todoId, text: 'Done', checked: true, dueAt: null })
    expect(parseSuperChecklistDocument(updated.text)[1]).toMatchObject({ todoId, text: 'Done', checked: true })
    expect(rows(updated)[1].dueAt).toBeUndefined()
    expect(JSON.parse(change(updated, 'remove', { todoId }).text)).toEqual(JSON.parse(original.text))
  })
  it('keeps formatting and unrelated state, migrates legacy dates to atomic clear', () => {
    const legacy = superNote({ ...entry, $: { custom: 3, srnChecklistDueAt: dueAt } })
    expect(rows(legacy)[0].dueAt).toBe(utc)
    const updated = change(legacy, 'update', { matchText: 'Parent', text: 'New', dueAt: null })
    const [paragraph, list] = JSON.parse(updated.text).root.children
    expect(paragraph).toEqual(other)
    expect(list.children[0].children).toEqual([{ type: 'text', text: 'New', format: 1 }])
    expect(list.children[0].$).toEqual({
      custom: 3,
      srnChecklistTodoId: expect.any(String),
      srnChecklistSchedule: { version: 1, cleared: true },
    })
  })
  it('adds at the end of a Super document without converting ordinary lists', () => {
    const bullet = { type: 'list', listType: 'bullet', children: [entry] }
    const n = change(note({ root: { type: 'root', children: [bullet] } }), 'add', { text: 'New', checked: true })
    expect(rows(n)).toHaveLength(1)
    expect(JSON.parse(n.text).root.children[0]).toEqual(bullet)
    expect(parseSuperChecklistDocument(n.text)[0]).toMatchObject({ text: 'New', checked: true })
  })
  it('preserves Task groups and native fields', () => {
    const doc = {
      extra: 1,
      groups: [
        { name: 'A', tasks: [{ id: 'a', description: 'Original', completed: false, extra: 3 }] },
        { name: 'B', tasks: [] },
      ],
    }
    const n = task(doc)
    expect(() => change(n, 'add', { text: 'Missing group' })).toThrow()
    const added = change(n, 'add', { text: 'Next', group: 'B', dueAt })
    expect(rows(added)[1]).toMatchObject({ text: 'Next', checked: false, dueAt: utc, group: 'B' })
    const updated = change(added, 'update', { todoId: 'a', checked: true, text: 'First' })
    expect(JSON.parse(updated.text).groups[0].tasks[0]).toEqual({
      id: 'a',
      description: 'First',
      completed: true,
      extra: 3,
    })
    expect(JSON.parse(change(added, 'remove', { matchText: 'Next' }).text)).toEqual(doc)
  })
  it('handles flat legacy tasks and rejects unsupported nesting', () => {
    const n = task({ tasks: [{ description: 'Old' }] })
    expect(rows(change(n, 'update', { matchText: 'Old', checked: true }))[0]).toMatchObject({
      todoId: expect.any(String),
      checked: true,
    })
    expect(() => change(n, 'add', { text: 'New', parentId: 'missing' })).toThrow()
  })
  it('rejects duplicate identities, ambiguous labels, rich replacements and special rows', () => {
    expect(() => change(superNote(entry, entry), 'remove', { todoId: 'parent-id' })).toThrow()
    expect(() =>
      change(task({ tasks: [{ description: 'X' }, { description: 'X' }] }), 'remove', { matchText: 'X' }),
    ).toThrow()
    const rich = superNote({ ...entry, children: [...entry.children, { type: 'link', children: entry.children }] })
    expect(() => change(rich, 'update', { todoId: 'parent-id', text: 'X' })).toThrow()
    expect(() => change(rich, 'remove', { todoId: 'parent-id' })).toThrow()
    for (const state of [
      { srnChecklistSchedule: { version: 2, dueAt } },
      { srnChecklistRecurrence: {} },
      { srnChecklistPerPerson: true },
      { srnChecklistOccurrenceSummary: {} },
    ]) {
      expect(() =>
        change(superNote({ ...entry, $: state }), 'update', { matchText: 'Parent', checked: true }),
      ).toThrow()
    }
  })
  it('rejects untrusted arguments and malformed documents', () => {
    for (const args of [
      null,
      [],
      Object.create({ text: 'x' }),
      JSON.parse('{"text":"x","__proto__":{}}'),
      { text: ' ' },
      { text: 1 },
      { text: 'x', checked: 1 },
      { text: 'x', dueAt: '2026-02-30T00:00:00Z' },
      { text: 'x', dueAt: {} },
      { text: 'x', group: 'x' },
    ]) {
      expect(() => runTodoTool('todos.add', original, args)).toThrow()
    }
    for (const args of [
      { todoId: 'parent-id' },
      { checked: true },
      { todoId: 'parent-id', matchText: 'Parent', checked: false },
    ]) {
      expect(() => runTodoTool('todos.update', original, args)).toThrow()
    }
    for (const n of [
      note({}),
      task({ tasks: [], groups: [] }),
      { ...original, text: '{' },
      { ...original, noteType: 'plain-text' },
    ]) {
      expect(() => change(n, 'add', { text: 'X' })).toThrow()
    }
  })
})
