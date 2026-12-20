import { HistoryEntry, HistoryMap, SNNote } from '@standardrednotes/models'

export interface HistoryServiceInterface {
  getHistoryMapCopy(): HistoryMap
  sessionHistoryForItem(item: SNNote): HistoryEntry[]
}
