import { webcrypto } from 'node:crypto'
import { runProductivityTool as run, productivityTools } from './McpProductivity'
import { getNoteReminders, isReminderDue } from '@/Reminders/reminders'
import { getNoteBookmarks } from '@/Bookmarks/bookmarks'
import type { ProductivityNote } from './McpProductivityTypes'

const note: ProductivityNote = { uuid: 'n', title: 'A', text: 'red notes', noteType: 'plain-text', data: {} }
const reader = (data: Record<string, unknown>) => ({ getAppDomainValue: (key: string) => data[key] }) as never
beforeAll(() => Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true }))

it('registers unique tool names', () => {
  expect(new Set(productivityTools.map((t) => t.name)).size).toBe(productivityTools.length)
})
it('round trips a native plaintext bookmark and preserves the position', () => {
  const { data } = run('bookmarks.add', note, { offset: 4, label: 'Notes' })
  const [bookmark] = getNoteBookmarks(reader(data!))
  expect(bookmark.anchor).toEqual({ kind: 'plain', offset: 4, snippet: note.text })
  const updated = run('bookmarks.update', { ...note, data: data! }, { id: bookmark.id, label: 'Updated' })
  expect(getNoteBookmarks(reader(updated.data!))[0]).toMatchObject({ label: 'Updated', anchor: bookmark.anchor })
  expect(run('bookmarks.remove', { ...note, data: updated.data! }, { id: bookmark.id }).data).toEqual({ bookmarks: [] })
})
it('adds and removes an inline anchor without losing rich text', () => {
  const source = {
    ...note,
    noteType: 'super',
    text: JSON.stringify({
      root: { children: [{ type: 'paragraph', children: [{ type: 'text', format: 2, text: note.text }] }] },
    }),
  }
  const { text, data } = run('bookmarks.add', source, { offset: 4, label: 'Spot' })
  const [bookmark] = getNoteBookmarks(reader(data!))
  expect(JSON.parse(text!).root.children[0].children[1]).toMatchObject({
    type: 'bookmark-anchor',
    bookmarkId: bookmark.id,
  })
  const removed = run('bookmarks.remove', { ...source, text: text!, data: data! }, { id: bookmark.id })
  expect(JSON.parse(removed.text!).root.children[0].children).toEqual([
    { type: 'text', format: 2, text: 'red ' },
    { type: 'text', format: 2, text: 'notes' },
  ])
})
it('sets a recurring reminder, checks notifications, snoozes and removes it', () => {
  const dueAt = new Date(Date.now() + 3600000).toISOString()
  const { data } = run('reminders.set', note, { dueAt, frequency: 'weekly', message: 'Review' })
  const [reminder] = getNoteReminders(reader(data!))
  expect(reminder.recurrence).toEqual({ frequency: 'weekly' })
  expect(isReminderDue(reminder, Date.parse(dueAt))).toBe(true)
  const due = { ...note, data: { reminders: [{ ...reminder, dueAt: '2020-01-01T10:00:00Z' }] } }
  expect(run('notifications.list', due, {}).rows).toEqual([
    expect.objectContaining({ message: 'Review', status: 'due' }),
  ])
  const snoozed = run('reminders.snooze', due, { id: reminder.id, dueAt })
  expect(run('notifications.list', { ...note, data: snoozed.data! }, {}).rows).toEqual([])
  expect(run('reminders.remove', due, { id: reminder.id }).data).toEqual({ reminders: [] })
})
it('refuses email side effects and invalid dates', () => {
  expect(() =>
    run(
      'reminders.remove',
      { ...note, data: { reminders: [{ id: 'one', emailReminderId: 'server', dueAt: '2020-01-01T10:00:00Z' }] } },
      { id: 'one' },
    ),
  ).toThrow('email')
  expect(() => run('reminders.set', note, { dueAt: 'tomorrow' })).toThrow('ISO')
})
