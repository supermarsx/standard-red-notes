import type { SNNote } from '@standardrednotes/snjs'
import { orderExplorerItems, ExplorerSort } from './explorerSort'

const note = (title: string, pinned = false) => ({ title, pinned }) as SNNote
const items = [note('Note 10'), note('Note 2'), note('Pinned', true), note('note 2')]

it('keeps pins first and ties stable in both directions without mutating the source', () => {
  const value = jest.fn((item: { title: string }) => item.title)
  const sort: ExplorerSort = { column: 'title', descending: false, value, locale: 'en' }
  expect(orderExplorerItems(items, sort)).toEqual([items[2], items[1], items[3], items[0]])
  expect(value).toHaveBeenCalledTimes(items.length)
  expect(orderExplorerItems(items, { ...sort, descending: true })).toEqual([items[2], items[0], items[1], items[3]])
  expect(orderExplorerItems(items)).toBe(items)
  expect(items[0].title).toBe('Note 10')
})

it('compares date keys numerically', () => {
  const result = orderExplorerItems(items.slice(0, 2), {
    column: 'modified',
    descending: true,
    value: (item) => (item === items[0] ? 99 : 100),
    locale: 'en',
  })
  expect(result).toEqual([items[1], items[0]])
})
