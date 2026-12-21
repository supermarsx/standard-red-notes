/** @jest-environment jsdom */
import { FileItem } from '@standardrednotes/snjs'
import type { NavigationController } from '@/Controllers/Navigation/NavigationController'
import { filterItemsByFolder } from './FilesFolderBar'

const file = (uuid: string): FileItem => Object.create(FileItem.prototype, { uuid: { value: uuid } })

it('indexes each folder once and preserves order, duplicates and non-file handling across moves', () => {
  const files = Array.from({ length: 10000 }, (_, index) => file(String(index)))
  const note = { uuid: 'note' }
  const items = [note, ...files, files[2]]
  const read = jest.fn(() => [{ uuid: '2' }, { uuid: '1' }, { uuid: '2' }, note])
  const work = {
    uuid: 'work',
    get references() {
      return read()
    },
  }
  const other = { uuid: 'other', references: [{ uuid: '2' }, { uuid: '4' }] }
  const navigation = { folders: [work, other] } as unknown as NavigationController

  expect(filterItemsByFolder(items, 'all', navigation)).toBe(items)
  expect(filterItemsByFolder(items, 'missing', navigation)).toBe(items)
  expect(read).not.toHaveBeenCalled()
  const selected = filterItemsByFolder(items, 'work', navigation)
  expect(selected).toHaveLength(4)
  for (const [index, item] of [note, files[1], files[2], files[2]].entries()) {
    expect(selected[index]).toBe(item)
  }
  expect(read).toHaveBeenCalledTimes(1)
  const unfiled = filterItemsByFolder(items, 'none', navigation)
  expect(unfiled).toHaveLength(files.length - 2)
  expect(unfiled[0]).toBe(note)
  expect(unfiled[1]).toBe(files[0])
  expect(unfiled[2]).toBe(files[3])
  expect(unfiled[3]).toBe(files[5])
  expect(read).toHaveBeenCalledTimes(2)

  read.mockReturnValue([])
  expect(filterItemsByFolder(items, 'work', navigation)).toEqual([])
  expect(filterItemsByFolder(items, 'none', navigation)[2]).toBe(files[1])
})
