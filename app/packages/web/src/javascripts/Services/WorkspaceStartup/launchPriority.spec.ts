/** @jest-environment jsdom */
import { ContentType } from '@standardrednotes/snjs'
import { WebOrDesktopDevice } from '@/Application/Device/WebOrDesktopDevice'
import { PersistenceService } from '@/Controllers/Abstract/PersistenceService'
import { MAX_LAUNCH_PRIORITIES } from './launchPriority'

const ids = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => prefix + index)

function setup() {
  const setLaunchPriorityUuids = jest.fn()
  const sync = { isDatabaseLoaded: jest.fn(() => true), setLaunchPriorityUuids }
  const storage = { getValue: jest.fn(() => true), setValue: jest.fn() }
  const list = {
    activeControllerItem: { uuid: 'active' },
    selectedUuids: new Set(ids('selected', 5000)),
    launchPinnedUuids: ids('pin', 6),
    getPersistableValue: () => ({ selectedUuids: [...list.selectedUuids] }),
  }
  const findItem = (uuid: string) => {
    return uuid === 'deleted' ? undefined : { content_type: ContentType.TYPES.Note, trashed: uuid === 'trash' }
  }
  const service = new PersistenceService(
    list as never,
    { getPersistableValue: () => ({ selectedTagUuid: 'tag' }) } as never,
    storage as never,
    { findItem } as never,
    sync as never,
    { addEventHandler: jest.fn() } as never,
    () => ({ recent: ['deleted', 'trash', ...ids('recent', 10)], tabs: ids('tab', 10) }),
  )
  return { service, setLaunchPriorityUuids, sync, storage }
}

async function chunks(priority: string[], batchSize = 5000) {
  const metadata = ['key', 'prefs', ...ids('bulk', 6000), ...priority].map((uuid, index) => ({
    uuid,
    content_type: [ContentType.TYPES.ItemsKey, ContentType.TYPES.UserPrefs][index] ?? ContentType.TYPES.Note,
    updated_at: new Date(100000 - index),
  }))
  const device = { databaseForIdentifier: () => ({ getAllMetadata: async () => metadata }) }
  return WebOrDesktopDevice.prototype.getDatabaseLoadChunks.call(
    device,
    { uuidPriority: priority, contentTypePriority: [ContentType.TYPES.UserPrefs], batchSize },
    'workspace',
  )
}

it('emits the bounded workspace ahead of newer bulk rows, after keys and preferences', async () => {
  const { service, setLaunchPriorityUuids } = setup()
  service.updateVisibleNotes(ids('visible', 100))
  service.persistCurrentState()
  expect(setLaunchPriorityUuids).toHaveBeenCalledTimes(1)
  const priority = setLaunchPriorityUuids.mock.calls[0][0]
  expect(priority).toEqual([
    'active',
    'tag',
    ...ids('selected', 4),
    'recent0',
    ...ids('visible', 10),
    ...ids('pin', 6),
    ...ids('recent', 6).slice(1),
    ...ids('tab', 4),
  ])
  expect(priority).toHaveLength(MAX_LAUNCH_PRIORITIES)
  const { keys, remainingChunksItemCount } = await chunks(priority)
  expect(keys.itemsKeys.keys).toEqual(['key'])
  expect(keys.remainingChunks.map((chunk) => chunk.keys.length)).toEqual([1, 32, 5000, 1000])
  expect(keys.remainingChunks[0].keys).toEqual(['prefs'])
  expect(keys.remainingChunks[1].keys).toEqual(priority)
  expect(new Set(keys.remainingChunks.flatMap((chunk) => chunk.keys)).size).toBe(remainingChunksItemCount)
})

it('caps legacy priorities, honors small batches and leaves ordinary loading unchanged without matches', async () => {
  const legacy = await chunks(ids('old', 500), 20)
  expect(legacy.keys.remainingChunks.slice(1, 4).map((chunk) => chunk.keys.length)).toEqual([20, 12, 20])
  expect(legacy.keys.remainingChunks[3].keys[0]).toBe('bulk0')
  expect((await chunks([])).keys.remainingChunks.map((chunk) => chunk.keys.length)).toEqual([1, 5000, 1000])
})

it('avoids partial startup writes, deduplicates notes and clears priorities when resume is disabled', () => {
  const { service, sync, storage, setLaunchPriorityUuids } = setup()
  sync.isDatabaseLoaded.mockReturnValue(false)
  service.persistCurrentState()
  expect(setLaunchPriorityUuids).not.toHaveBeenCalled()
  sync.isDatabaseLoaded.mockReturnValue(true)
  service.updateVisibleNotes(['active', 'recent0', 'pin0'])
  const priority = setLaunchPriorityUuids.mock.calls[0][0]
  expect(new Set(priority).size).toBe(priority.length)
  storage.getValue.mockReturnValue(false)
  service.refreshLaunchPriority()
  expect(setLaunchPriorityUuids).toHaveBeenLastCalledWith([])
})
