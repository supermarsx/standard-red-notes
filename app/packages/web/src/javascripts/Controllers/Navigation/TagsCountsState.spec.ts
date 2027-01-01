import { autorun } from 'mobx'
import type { ItemManagerInterface, SNFolder, SNTag } from '@standardrednotes/snjs'
import { TagsCountsState } from './TagsCountsState'

it('updates only affected badges and batches multiple changed counts', () => {
  const counts = new Map<string, number>()
  const read = ({ uuid }: { uuid: string }) => counts.get(uuid) ?? 0
  const state = new TagsCountsState({
    countableNotesForTag: read,
    countableNotesForFolder: read,
  } as unknown as ItemManagerInterface)
  const tags = [{ uuid: 'a' }, { uuid: 'b' }] as SNTag[]
  const folders = [{ uuid: 'c' }, { uuid: 'd' }] as SNFolder[]
  const observed: number[][] = []
  const stop = autorun(() =>
    observed.push([state.counts.get('a') ?? 0, state.counts.get('b') ?? 0, state.folderCounts.get('c') ?? 0]),
  )
  try {
    counts.set('a', 1).set('b', 2)
    state.update(tags)
    counts.set('c', 3)
    state.updateFolders(folders)
    state.update(tags)
    counts.set('other', 8)
    state.update([{ uuid: 'other' } as SNTag])
    counts.set('d', 4)
    state.updateFolders(folders)
    expect(observed).toEqual([
      [0, 0, 0],
      [1, 2, 0],
      [1, 2, 3],
    ])
    expect(state.folderCounts.get('d')).toBe(4)
    counts.set('a', 0)
    state.update([tags[0]])
    expect(observed.at(-1)).toEqual([0, 2, 3])
  } finally {
    stop()
  }
})
