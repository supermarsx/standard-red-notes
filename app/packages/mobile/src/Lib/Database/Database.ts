import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  DatabaseItemMetadata,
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
    this.metadataStore.deleteMetadataItem(itemUuid)
    return this.multiDelete([key])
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
      items.map((item) => {
        return Promise.all([
          AsyncStorage.setItem(this.databaseKeyForPayloadId(item.uuid), JSON.stringify(item)),
          this.metadataStore.setMetadataForPayloads([item]),
        ])
      }),
    )
  }

  async getLoadChunks(options: DatabaseLoadOptions): Promise<DatabaseKeysLoadChunkResponse> {
    const metadataItems = await this.getMetadataForLoad()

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

  private async getMetadataForLoad(): Promise<DatabaseItemMetadata[]> {
    const prefix = this.getDatabaseKeyPrefix()
    const unindexedKeys = new Set(await this.getAllKeys())
    const metadata = this.metadataStore.getAllMetadataItems().filter((item) => {
      return unindexedKeys.delete(this.databaseKeyForPayloadId(item.uuid))
    })

    // AsyncStorage is authoritative. Read only missing metadata's payloads, and keep
    // reconciliation in memory so we never rewrite encrypted data or overwrite an
    // index entry concurrently published by setItems.
    const addMissingMetadata = (key: string, value: string | null | undefined) => {
      if (!value) {
        return
      }
      try {
        const payload = JSON.parse(value) as { uuid?: unknown; content_type?: unknown; updated_at?: unknown } | null
        if (
          payload?.uuid === key.slice(prefix.length) &&
          typeof payload.content_type === 'string' &&
          typeof payload.updated_at === 'string'
        ) {
          const { uuid, content_type, updated_at } = payload
          metadata.push({ uuid, content_type, updated_at: new Date(updated_at) })
        }
      } catch {
        // Leave malformed payloads untouched.
      }
    }

    const missing = [...unindexedKeys]
    if (Platform.OS === 'android') {
      const failedItemIds: string[] = []
      for (const key of missing) {
        try {
          addMissingMetadata(key, await AsyncStorage.getItem(key))
        } catch (error) {
          console.error('Could not read a database item', safeErrorLogMetadata(error))
          failedItemIds.push(key)
        }
      }
      if (failedItemIds.length > 0) {
        showLoadFailForItemIds(failedItemIds, this.getAlertCopy())
      }
    } else {
      const batchSize = 64
      for (let i = 0; i < missing.length; i += batchSize) {
        const batch = missing.slice(i, i + batchSize)
        try {
          const record = await AsyncStorage.getMany(batch)
          for (const key of batch) {
            addMissingMetadata(key, record[key])
          }
        } catch (error) {
          console.error('Could not read database items', safeErrorLogMetadata(error))
        }
      }
    }

    return metadata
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
