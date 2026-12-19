import { ContentType } from '@standardnotes/domain-core'

import { DatabaseItemMetadata } from './DatabaseItemMetadata'
import { DatabaseLoadOptions } from './DatabaseLoadOptions'

function priorityRanks(priority: string[]): Map<string, number> {
  const ranks = new Map<string, number>()
  // Duplicate priorities use their first occurrence, just like indexOf.
  for (let index = priority.length - 1; index >= 0; index--) {
    ranks.set(priority[index], index)
  }
  return ranks
}

type RankedPayload<T> = { payload: T; rank: number; time: number }

function sortRanked<T>(rows: RankedPayload<T>[]): T[] {
  // Stable sort preserves input order on ties, including invalid date comparisons.
  rows.sort((a, b) => a.rank - b.rank || b.time - a.time)
  return rows.map((row) => row.payload)
}

export function GetSortedPayloadsByPriority<T extends DatabaseItemMetadata = DatabaseItemMetadata>(
  payloads: T[],
  options: DatabaseLoadOptions,
): {
  itemsKeyPayloads: T[]
  keySystemRootKeyPayloads: T[]
  keySystemItemsKeyPayloads: T[]
  contentTypePriorityPayloads: T[]
  remainingPayloads: T[]
} {
  const itemsKeyPayloads: T[] = []
  const keySystemRootKeyPayloads: T[] = []
  const keySystemItemsKeyPayloads: T[] = []
  const contentRanks = priorityRanks(options.contentTypePriority)
  const uuidRanks = priorityRanks(options.uuidPriority)
  const prioritized: RankedPayload<T>[] = []
  const remaining: RankedPayload<T>[] = []

  for (let index = 0; index < payloads.length; index++) {
    const payload = payloads[index]

    if (payload.content_type === ContentType.TYPES.KeySystemRootKey) {
      keySystemRootKeyPayloads.push(payload)
    } else if (payload.content_type === ContentType.TYPES.KeySystemItemsKey) {
      keySystemItemsKeyPayloads.push(payload)
    } else if (payload.content_type === ContentType.TYPES.ItemsKey) {
      itemsKeyPayloads.push(payload)
    } else {
      const contentRank = contentRanks.get(payload.content_type)
      const rank = contentRank ?? uuidRanks.get(payload.uuid) ?? options.uuidPriority.length
      const updated = payload.updated_at
      const time = updated instanceof Date ? updated.getTime() : new Date(updated).getTime()
      const group = contentRank === undefined ? remaining : prioritized
      group.push({ payload, rank, time })
    }
  }

  return {
    itemsKeyPayloads,
    keySystemRootKeyPayloads,
    keySystemItemsKeyPayloads,
    contentTypePriorityPayloads: sortRanked(prioritized),
    remainingPayloads: sortRanked(remaining),
  }
}
