/// <reference types="jest" />

import AsyncStorage from '@react-native-async-storage/async-storage'
import { Database } from './Database'
import { showLoadFailForItemIds } from './showLoadFailForItemIds'

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(), getMany: jest.fn() },
}))
jest.mock('@standardrednotes/snjs', () => ({ safeErrorLogMetadata: () => 'redacted' }))
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }))
jest.mock('react-native-mmkv', () => ({ createMMKV: jest.fn() }))
jest.mock('./showLoadFailForItemIds', () => ({ showLoadFailForItemIds: jest.fn() }))

describe('Android offline database reads', () => {
  beforeEach(() => {
    jest.mocked(AsyncStorage.getItem).mockImplementation(async (key) => JSON.stringify(key))
    jest
      .mocked(AsyncStorage.getMany)
      .mockImplementation(async (keys) =>
        Object.fromEntries([...keys].reverse().map((key) => [key, JSON.stringify(key)])),
      )
  })

  it('reads 1000 keys in 32 bounded calls and restores request order', async () => {
    const ids = Array.from({ length: 1000 }, (_, i) => String(i))
    const result = await new Database('work').multiGet(ids)
    expect(result).toEqual(ids.map((id) => 'work-Item-' + id))
    expect(AsyncStorage.getItem).not.toHaveBeenCalled()
    expect(AsyncStorage.getMany).toHaveBeenCalledTimes(32)
    expect(jest.mocked(AsyncStorage.getMany).mock.calls.every(([keys]) => keys.length <= 32)).toBe(true)
  })

  it('preserves legacy keys, duplicates, raw values and missing rows', async () => {
    const db = new Database('standardnotes')
    expect(await db.multiGet([])).toEqual([])
    expect(AsyncStorage.getMany).not.toHaveBeenCalled()
    jest.mocked(AsyncStorage.getMany).mockResolvedValueOnce({
      'Item-b': 'raw',
      'Item-a': '{"a":1}',
      'Item-missing': null,
    })
    expect(await db.multiGet(['a', 'missing', 'Item-b', 'a', 'omitted'])).toEqual([
      { a: 1 },
      'raw',
      { a: 1 },
      'Item-omitted',
    ])
    expect(AsyncStorage.getItem).toHaveBeenCalledTimes(1)
    expect(AsyncStorage.getItem).toHaveBeenCalledWith('Item-omitted')
  })

  it('isolates a rejected batch, alerts once for unreadable rows and resumes batching', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      jest.mocked(AsyncStorage.getMany).mockRejectedValueOnce(new Error('batch failed'))
      jest
        .mocked(AsyncStorage.getItem)
        .mockRejectedValueOnce(new Error('private'))
        .mockRejectedValueOnce(new Error('private'))
      const ids = Array.from({ length: 64 }, (_, i) => String(i))
      const result = await new Database('work').multiGet(ids)
      expect(result).toEqual(ids.slice(2).map((id) => 'work-Item-' + id))
      expect(AsyncStorage.getMany).toHaveBeenCalledTimes(2)
      expect(AsyncStorage.getItem).toHaveBeenCalledTimes(32)
      expect(showLoadFailForItemIds).toHaveBeenCalledTimes(1)
      expect(showLoadFailForItemIds).toHaveBeenCalledWith(['work-Item-0', 'work-Item-1'], expect.anything())
      expect(log).toHaveBeenCalledWith('Could not read a database item', 'redacted')
    } finally {
      log.mockRestore()
    }
  })
})
