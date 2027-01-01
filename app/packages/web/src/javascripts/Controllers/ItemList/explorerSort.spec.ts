import { sortRun } from './explorerSort.worker'
import type { SNNote } from '@standardrednotes/snjs'
import {
  rankLargeExplorerItems,
  orderByExplorerRank,
  filterLargeExplorerItems,
  orderLargeExplorerItems,
  orderExplorerItems,
  ExplorerSort,
} from './explorerSort'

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

it('preserves stable natural order across runs and cancels superseded work', async () => {
  const rows = Array.from({ length: 100000 }, (_, i) => note('Note ' + (i % 71), i % 37 === 0))
  const sort: ExplorerSort = { column: 'title', descending: false, locale: 'en', value: (item) => item.title }
  const pause = jest.fn(async () => undefined)
  const result = await orderLargeExplorerItems(rows, sort, () => true, pause)
  const expected = orderExplorerItems(rows, sort)
  expect(result?.every((row, i) => row === expected[i])).toBe(true)
  expect(pause).toHaveBeenCalled()
  expect(await orderLargeExplorerItems(rows, sort, () => false, pause)).toBeUndefined()
})

it('reuses positions without retaining old note instances and invalidates on key or pin changes', async () => {
  const rows = [note('B'), note('A')]
  const sort: ExplorerSort = { column: 'title', descending: false, locale: 'en', value: (item) => item.title }
  const cache = {}
  const sorted = () => orderLargeExplorerItems(rows, sort, () => true, undefined, cache)
  await sorted()
  rows[0] = note('B')
  expect((await sorted())?.[1]).toBe(rows[0])
  rows[0] = note('0')
  expect((await sorted())?.[0]).toBe(rows[0])
  rows[1] = note('A', true)
  expect((await sorted())?.[0]).toBe(rows[1])
})

it('filters a large list in model order', async () => {
  const rows = Array.from({ length: 100000 }, (_, i) => note(String(i)))
  const filtered = await filterLargeExplorerItems(
    rows,
    (item) => item.title.endsWith('9999'),
    () => true,
  )
  expect(filtered).toHaveLength(10)
  expect(filtered?.[9]).toBe(rows[99999])
})

it('preserves local visibility, duplicate rank semantics and unranked order', () => {
  const visible = ['a', 'b', 'c', 'd'].map((uuid) => ({ uuid }))
  expect(orderByExplorerRank(visible, ['d', 'not-visible', 'c', 'd'])).toEqual([
    visible[2],
    visible[3],
    visible[0],
    visible[1],
  ])
})
it('ranks small filtered views by the last hit without reintroducing hidden rows', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((uuid) => ({ uuid }))
  const hits = ['c', 'hidden', 'a', ...Array.from({ length: 100000 }, (_, i) => String(i)), 'c']
  const rows = [b, c, d, a]
  expect(orderByExplorerRank(rows, hits)).toEqual([a, c, b, d])
  expect(rows).toEqual([b, c, d, a])
  const anotherA = { uuid: 'a' }
  expect(orderByExplorerRank([...rows, anotherA], hits)).toEqual([a, anotherA, c, b, d])
  expect(orderByExplorerRank([b, d], hits)).toEqual([b, d])
  expect(orderByExplorerRank([c, a], hits)).toEqual([a, c])
})

it('ranks equal scores stably and lets the index handle queries with no scores', async () => {
  const rows = [0, 5, 7, 5, 0].map((score, id) => ({ score, id }))
  expect(
    (
      await rankLargeExplorerItems(
        rows,
        (r) => r.score,
        () => true,
      )
    )?.map((r) => r.id),
  ).toEqual([2, 1, 3, 0, 4])
  expect(
    await rankLargeExplorerItems(
      rows,
      () => 0,
      () => true,
    ),
  ).toBeNull()
  expect(
    await rankLargeExplorerItems(
      rows,
      () => 1,
      () => false,
    ),
  ).toBeUndefined()
})
it('repairs sparse moves, renames, pins and deletions like a fresh stable localized sort', async () => {
  for (const descending of [false, true]) {
    const rows = Array.from({ length: 2049 }, (_, i) => note((i % 3 ? 'Résumé ' : 'resume ') + (i % 31), i % 13 === 0))
    const sort: ExplorerSort = { column: 'title', descending, locale: 'en', value: (item) => item.title }
    const cache = {}
    for (let i = 0; i < 20; i++) {
      const result = await orderLargeExplorerItems(
        rows,
        sort,
        () => true,
        async () => undefined,
        cache,
      )
      const reference = orderExplorerItems(rows, sort)
      expect(result?.every((row, index) => row === reference[index])).toBe(true)
      rows.splice(3 * i, 0, rows.splice(1700 - i, 1)[0])
      rows[i * 13] = note('resume ' + (i % 31), i % 2 === 0)
      if (i % 2) {
        rows.splice(23, 1)
      } else {
        rows.push(note('Note ' + i))
      }
    }
  }
})

it('reverses runs without reversing ties or mixing the pin partitions', async () => {
  for (const column of ['title', 'pinned'] as const) {
    const rows = Array.from({ length: 2021 }, (_, i) => note((i % 3 ? 'B' : 'b') + (i % 13), i % 4 === 0))
    const cache = {}
    for (const descending of [false, true, false]) {
      const sort: ExplorerSort = {
        column,
        locale: 'en',
        descending,
        value: (item) => (column === 'pinned' ? Number(item.pinned) : item.title),
      }
      const sorted = await orderLargeExplorerItems(
        rows,
        sort,
        () => true,
        async () => undefined,
        cache,
      )
      const reference = orderExplorerItems(rows, sort)
      expect(sorted?.every((row, index) => row === reference[index])).toBe(true)
    }
  }
})

it('merges worker runs with stable cross-run ties and uneven final runs', async () => {
  const rows = Array.from({ length: 2049 }, (_, i) =>
    note(['Z', '2', '22', '01', '1', 'Résumé', 'resume', 'あ', 'Å'][i % 9], i % 17 === 0),
  )
  for (const descending of [false, true]) {
    const sort: ExplorerSort = { column: 'title', descending, locale: 'sv', value: (row) => row.title }
    const sorted = await orderLargeExplorerItems(
      rows,
      sort,
      () => true,
      async () => {},
      {},
      async (keys, pins) => {
        const source = new Uint32Array(rows.length),
          width = 513
        for (let offset = 0; offset < rows.length; offset += width) {
          source.set(
            sortRun({
              keys: keys.slice(offset, offset + width) as string[],
              pins: pins.slice(offset, offset + width),
              offset,
              locale: sort.locale,
              descending,
            }),
            offset,
          )
        }
        return { source, width }
      },
    )
    const expected = orderExplorerItems(rows, sort)
    expect(sorted?.every((row, i) => row === expected[i])).toBe(true)
  }
})

it('discards late worker runs before publishing an order or writing cache', async () => {
  const cache = {}
  let current = true
  const sorted = await orderLargeExplorerItems(
    items,
    { column: 'title', descending: false, locale: 'en', value: (row) => row.title },
    () => current,
    async () => {},
    cache,
    async () => {
      current = false
      return { source: new Uint32Array(items.length), width: items.length }
    },
  )
  expect(sorted).toBeUndefined()
  expect(cache).toEqual({})
})

it('snapshots sort direction even if the caller mutates and reuses the control', async () => {
  const sort: ExplorerSort = { column: 'title', descending: false, locale: 'en', value: (item) => item.title }
  const cache = {}
  await orderLargeExplorerItems(items, sort, () => true, undefined, cache)
  sort.descending = true
  expect(await orderLargeExplorerItems(items, sort, () => true, undefined, cache)).toEqual(
    orderExplorerItems(items, sort),
  )
})

it.each(['type', 'tags', 'protected', 'pinned'] as const)(
  'stably groups repeated %s values without worker clones, preserving pins and localized ties',
  async (column) => {
    const rows = Array.from({ length: 20_000 }, (_, i) =>
      note(['Task 10', 'Résumé', 'Task 2', 'resume', 'Task 02', 'RESUME'][i % 6], i % 17 === 0),
    )
    const background = jest.fn(async () => undefined)
    for (const descending of [false, true]) {
      const sort: ExplorerSort = {
        column,
        locale: 'en',
        descending,
        value: (row) => {
          if (column === 'pinned') {
            return Number(row.pinned)
          }
          return column === 'protected' ? Number(row.title === 'Résumé') : row.title
        },
      }
      const actual = await orderLargeExplorerItems(
        rows,
        sort,
        () => true,
        async () => {},
        {},
        background,
      )
      const reference = orderExplorerItems(rows, sort)
      expect(actual?.every((row, i) => row === reference[i])).toBe(true)
    }
    expect(background).not.toHaveBeenCalled()
  },
)

it('falls back for diverse tags and discards a superseded result', async () => {
  const rows = Array.from({ length: 20_000 }, (_, i) => note('Tag ' + i))
  const sort: ExplorerSort = { column: 'tags', locale: 'en', descending: false, value: (row) => row.title }
  const cache = {}
  let active = true
  const background = jest.fn(async () => {
    active = false
    return undefined
  })
  const result = await orderLargeExplorerItems(
    rows,
    sort,
    () => active,
    async () => {},
    cache,
    background,
  )
  expect(background).toHaveBeenCalledTimes(1)
  expect(result).toBeUndefined()
  expect(cache).toEqual({})
})
