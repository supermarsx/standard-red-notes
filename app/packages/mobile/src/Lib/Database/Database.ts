import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  DatabaseKeysLoadChunk,
  DatabaseKeysLoadChunkResponse,
  DatabaseLoadOptions,
  GetSortedPayloadsByPriority,
  safeErrorLogMetadata,
  TransferPayload,
} from '@standardnotes/snjs'
import { Platform } from 'react-native'
import { getNativeAlertCopy } from '../nativeAlertCopy'
import { DatabaseInterface } from './DatabaseInterface'
import { DatabaseMetadata } from './DatabaseMetadata'
import { FlashKeyValueStore } from './FlashKeyValueStore'
import { isLegacyIdentifier } from './LegacyIdentifier'
import { showLoadFailForItemIds } from './showLoadFailForItemIds'

export class Database implements DatabaseInterface {
  private metadataStore: DatabaseMetadata

  constructor(
    private identifier: string,
    private getAlertCopy = getNativeAlertCopy,
  ) {
    const flashStorage = new FlashKeyValueStore(identifier)
    this.metadataStore = new DatabaseMetadata(identifier, flashStorage)
  }

  private databaseKeyForPayloadId(id: string) {
    return `${this.getDatabaseKeyPrefix()}${id}`
  }

  private getDatabaseKeyPrefix() {
    if (this.identifier && !isLegacyIdentifier(this.identifier)) {
      return `${this.identifier}-Item-`
    } else {
      return 'Item-'
    }
  }

  async getAllEntries<T extends TransferPayload = TransferPayload>(): Promise<T[]> {
    const keys = await this.getAllKeys()
    return this.multiGet(keys)
  }

  async getAllKeys(): Promise<string[]> {
    const keys = await AsyncStorage.getAllKeys()
    const filtered = keys.filter((key) => {
      return key.startsWith(this.getDatabaseKeyPrefix())
    })
    return filtered
  }

  async multiDelete(keys: string[]): Promise<void> {
    return AsyncStorage.removeMany(keys)
  }

  async deleteItem(itemUuid: string): Promise<void> {
    const key = this.databaseKeyForPayloadId(itemUuid)
    await this.multiDelete([key])
    this.metadataStore.deleteMetadataItem(itemUuid)
  }

  async deleteAll(): Promise<void> {
    const keys = await this.getAllKeys()
    await this.multiDelete(keys)
    this.metadataStore.deleteAll()
  }

  async setItems(items: TransferPayload[]): Promise<void> {
    if (items.length === 0) {
      return
    }

    await Promise.all(
      items.map(async (item) => {
        await AsyncStorage.setItem(this.databaseKeyForPayloadId(item.uuid), JSON.stringify(item))
        this.metadataStore.setMetadataForPayloads([item])
      }),
    )
  }

  async getLoadChunks(options: DatabaseLoadOptions): Promise<DatabaseKeysLoadChunkResponse> {
    // A shutdown between the payload write and its index update can leave a
    // partially populated index. Recover from local storage even without sync.
    const keys = new Set(await this.getAllKeys())
    const metadataItems = this.metadataStore
      .getAllMetadataItems()
      .filter((item) => keys.delete(this.databaseKeyForPayloadId(item.uuid)))
    const missing = Array.from(keys)
    for (let i = 0; i < missing.length; i += options.batchSize) {
      const batch = missing.slice(i, i + options.batchSize)
      const entries = await this.multiGet<TransferPayload>(batch)
      const expected = new Set(batch)
      if (
        entries.length !== batch.length ||
        entries.some((item) => !item?.uuid || !expected.delete(this.databaseKeyForPayloadId(item.uuid)))
      ) {
        throw new Error('Could not rebuild the local note index')
      }
      metadataItems.push(...this.metadataStore.runMigration(entries))
    }

    const {
      itemsKeyPayloads,
      keySystemRootKeyPayloads,
      keySystemItemsKeyPayloads,
      contentTypePriorityPayloads,
      remainingPayloads,
    } = GetSortedPayloadsByPriority(metadataItems, options)

    const itemsKeysChunk: DatabaseKeysLoadChunk = {
      keys: itemsKeyPayloads.map((item) => this.databaseKeyForPayloadId(item.uuid)),
    }

    const keySystemRootKeysChunk: DatabaseKeysLoadChunk = {
      keys: keySystemRootKeyPayloads.map((item) => this.databaseKeyForPayloadId(item.uuid)),
    }

    const keySystemItemsKeysChunk: DatabaseKeysLoadChunk = {
      keys: keySystemItemsKeyPayloads.map((item) => this.databaseKeyForPayloadId(item.uuid)),
    }

    const contentTypePriorityChunk: DatabaseKeysLoadChunk = {
      keys: contentTypePriorityPayloads.map((item) => this.databaseKeyForPayloadId(item.uuid)),
    }

    const remainingKeys = remainingPayloads.map((item) => this.databaseKeyForPayloadId(item.uuid))

    const remainingKeysChunks: DatabaseKeysLoadChunk[] = []
    for (let i = 0; i < remainingKeys.length; i += options.batchSize) {
      remainingKeysChunks.push({
        keys: remainingKeys.slice(i, i + options.batchSize),
      })
    }

    const result: DatabaseKeysLoadChunkResponse = {
      keys: {
        itemsKeys: itemsKeysChunk,
        keySystemRootKeys: keySystemRootKeysChunk,
        keySystemItemsKeys: keySystemItemsKeysChunk,
        remainingChunks: [contentTypePriorityChunk, ...remainingKeysChunks],
      },
      remainingChunksItemCount: contentTypePriorityPayloads.length + remainingPayloads.length,
    }

    return result
  }

  async multiGet<T>(keys: string[]): Promise<T[]> {
    const results: T[] = []
    const databaseKeys = keys.map((key) => {
      return key.startsWith(this.getDatabaseKeyPrefix()) ? key : this.databaseKeyForPayloadId(key)
    })

    if (Platform.OS === 'android') {
      const failedItemIds: string[] = []
      for (const key of databaseKeys) {
        try {
          const item = await AsyncStorage.getItem(key)
          if (item) {
            try {
              results.push(JSON.parse(item) as T)
            } catch {
              results.push(item as T)
            }
          }
        } catch (error) {
          console.error('Could not read a database item', safeErrorLogMetadata(error))
          failedItemIds.push(key)
        }
      }
      if (failedItemIds.length > 0) {
        showLoadFailForItemIds(failedItemIds, this.getAlertCopy())
      }
    } else {
      try {
        const record = await AsyncStorage.getMany(databaseKeys)
        for (const value of Object.values(record)) {
          if (value) {
            try {
              results.push(JSON.parse(value))
            } catch {
              results.push(value as T)
            }
          }
        }
      } catch (error) {
        console.error('Could not read database items', safeErrorLogMetadata(error))
      }
    }

    return results
  }
}
