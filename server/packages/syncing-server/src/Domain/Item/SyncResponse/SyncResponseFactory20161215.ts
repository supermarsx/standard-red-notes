import { ConflictType } from '@standardnotes/responses'
import { MapperInterface } from '@standardrednotes/domain-core'

import { Item } from '../Item'
import { ItemConflict } from '../ItemConflict'
import { ItemHash } from '../ItemHash'
import { SyncResponse20161215 } from './SyncResponse20161215'
import { SyncResponseFactoryInterface } from './SyncResponseFactoryInterface'
import { SyncItemsResponse } from '../../UseCase/Syncing/SyncItems/SyncItemsResponse'
import { ItemHttpRepresentation } from '../../../Mapping/Http/ItemHttpRepresentation'

export class SyncResponseFactory20161215 implements SyncResponseFactoryInterface {
  private readonly LEGACY_MIN_CONFLICT_INTERVAL = 20_000_000

  constructor(private mapper: MapperInterface<Item, ItemHttpRepresentation>) {}

  async createResponse(syncItemsResponse: SyncItemsResponse): Promise<SyncResponse20161215> {
    const conflicts = syncItemsResponse.conflicts.filter(
      (itemConflict: ItemConflict) => itemConflict.type === ConflictType.UuidConflict,
    )

    const pickOutConflictsResult = this.pickOutConflicts(
      syncItemsResponse.savedItems,
      syncItemsResponse.retrievedItems,
      conflicts,
    )

    const unsaved = []
    for (const conflict of pickOutConflictsResult.unsavedItems) {
      unsaved.push({
        item: conflict.serverItem ? this.mapper.toProjection(conflict.serverItem) : (conflict.unsavedItem as ItemHash),
        error: {
          tag: conflict.type,
        },
      })
    }

    const retrievedItems = []
    for (const item of pickOutConflictsResult.retrievedItems) {
      retrievedItems.push(this.mapper.toProjection(item))
    }

    const savedItems = []
    for (const item of syncItemsResponse.savedItems) {
      savedItems.push(this.mapper.toProjection(item))
    }

    return {
      retrieved_items: retrievedItems,
      saved_items: savedItems,
      unsaved,
      sync_token: syncItemsResponse.syncToken,
      cursor_token: syncItemsResponse.cursorToken,
    }
  }

  private pickOutConflicts(
    savedItems: Array<Item>,
    retrievedItems: Array<Item>,
    unsavedItems: Array<ItemConflict>,
  ): {
    unsavedItems: Array<ItemConflict>
    retrievedItems: Array<Item>
  } {
    if (!savedItems.length || !retrievedItems.length) {
      return { retrievedItems, unsavedItems }
    }

    // Keep the first match on each side and emit conflicts in saved order.
    const savedById = new Map<string, Item>()
    for (const item of savedItems) {
      const id = item.id.toString()
      if (!savedById.has(id)) {
        savedById.set(id, item)
      }
    }

    const overlaps = new Map<string, Item>()
    const remaining = retrievedItems.filter((item) => {
      const id = item.id.toString()
      if (!savedById.has(id)) {
        return true
      }
      if (!overlaps.has(id)) {
        overlaps.set(id, item)
      }
      return false
    })

    for (const [id, savedItem] of savedById) {
      const conflictedItem = overlaps.get(id)
      if (!conflictedItem) {
        continue
      }

      const difference = savedItem.props.timestamps.updatedAt - conflictedItem.props.timestamps.updatedAt

      if (Math.abs(difference) > this.LEGACY_MIN_CONFLICT_INTERVAL) {
        unsavedItems.push({
          serverItem: conflictedItem,
          type: ConflictType.ConflictingData,
        })
      }
    }

    return { retrievedItems: remaining, unsavedItems }
  }
}
