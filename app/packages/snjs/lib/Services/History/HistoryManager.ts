import { ItemManager } from '@Lib/Services/Items/ItemManager'
import { DiskStorageService } from '@Lib/Services/Storage/DiskStorageService'
import { UuidString } from '../../Types/UuidString'
import * as Models from '@standardrednotes/models'
import { SNNote } from '@standardrednotes/models'
import {
  AbstractService,
  DeviceInterface,
  HistoryServiceInterface,
  InternalEventBusInterface,
} from '@standardrednotes/services'
import { ContentType } from '@standardnotes/domain-core'

/** The amount of revisions per item above which should call for an optimization. */
const DefaultItemRevisionsThreshold = 20

/**
 * The amount of characters added or removed that
 * constitute a keepable entry after optimization.
 */
const LargeEntryDeltaThreshold = 25
const MinimumCheckpointInterval = 30_000
const MaximumCheckpointInterval = 10 * 60_000

/**
 * The history manager is responsible for:
 * 1. Transient session history, which include keeping track of changes made in the
 *    current application session. These change logs (unless otherwise configured) are
 *    ephemeral and do not persist past application restart. Session history entries are
 *    added via change observers that trigger when an item changes.
 * 2. Remote server history. Entries are automatically added by the server and must be
 *    retrieved per item via an API call.
 */
export class HistoryManager extends AbstractService implements HistoryServiceInterface {
  private removeChangeObserver: () => void

  /**
   * When no history exists for an item yet, we first put it in the staging map.
   * Then, the next time the item changes and it has no history, we check the staging map.
   * If the entry from the staging map differs from the incoming change, we now add the incoming
   * change to the history map and remove it from staging. This is a way to detect when the first
   * actual change of an item occurs (especially new items), rather than tracking a change
   * as an item propagating through the different PayloadSource
   * lifecycles (created, local saved, presyncsave, etc)
   */
  private historyStaging: Partial<Record<UuidString, Models.HistoryEntry>> = {}
  private beforeDestructiveChange = new WeakSet<Models.HistoryEntry>()
  private lastCheckpointAt: Partial<Record<UuidString, number>> = {}
  private history: Models.HistoryMap = {}
  private itemRevisionThreshold = DefaultItemRevisionsThreshold

  constructor(
    private itemManager: ItemManager,
    private storageService: DiskStorageService,
    public deviceInterface: DeviceInterface,
    protected override internalEventBus: InternalEventBusInterface,
  ) {
    super(internalEventBus)
    this.removeChangeObserver = this.itemManager.addObserver(ContentType.TYPES.Note, ({ changed, inserted }) => {
      this.recordNewHistoryForItems(changed.concat(inserted) as SNNote[])
    })
  }

  public override deinit(): void {
    ;(this.itemManager as unknown) = undefined
    ;(this.storageService as unknown) = undefined
    ;(this.history as unknown) = undefined
    if (this.removeChangeObserver) {
      this.removeChangeObserver()
      ;(this.removeChangeObserver as unknown) = undefined
    }
    super.deinit()
  }

  private recordNewHistoryForItems(items: Models.SNNote[]) {
    for (const item of items) {
      const stagedEntry = this.historyStaging[item.uuid]
      // An empty first observation (including a lite projection) is discarded
      // by NoteHistoryEntry. A real clear must still checkpoint the staged text.
      if (!stagedEntry && !item.payload.content.text) {
        continue
      }
      const itemHistory = this.history[item.uuid] || []
      const latestEntry = Models.historyMapFunctions.getNewestRevision(itemHistory)
      // HistoryEntry already makes an independent payload copy.
      const currentValueEntry = Models.CreateHistoryEntryForPayload(item.payload, latestEntry)
      const beforeWipe =
        stagedEntry && stagedEntry.payload.content.text !== currentValueEntry.payload.content.text
          ? Models.isDestructiveNoteChange(
              Models.noteRevisionText(stagedEntry.payload.content.text ?? ''),
              Models.noteRevisionText(currentValueEntry.payload.content.text ?? ''),
            )
          : false

      if (currentValueEntry.isDiscardable()) {
        if (!beforeWipe) {
          continue
        }
        delete this.historyStaging[item.uuid]
      } else {
        this.historyStaging[item.uuid] = currentValueEntry
      }
      if (!stagedEntry || stagedEntry.isSameAsEntry(currentValueEntry)) {
        continue
      }

      const now = Date.now()
      if (latestEntry) {
        const staged = stagedEntry.payload.content
        const latest = latestEntry.payload.content
        if (staged.text === latest.text && staged.title === latest.title) {
          if (beforeWipe) {
            this.beforeDestructiveChange.add(latestEntry)
          }
          continue
        }
        const elapsed = now - (this.lastCheckpointAt[item.uuid] ?? now)
        if (!beforeWipe && elapsed < MaximumCheckpointInterval) {
          if (elapsed < MinimumCheckpointInterval) {
            continue
          }
          const significant =
            Models.noteRevisionChangeSize(
              Models.noteRevisionText(latest.text ?? ''),
              Models.noteRevisionText(staged.text ?? ''),
            ) >= 48
          if (!significant && staged.title === latest.title) {
            continue
          }
        }
      }

      this.lastCheckpointAt[item.uuid] = now
      if (beforeWipe) {
        this.beforeDestructiveChange.add(stagedEntry)
      }
      itemHistory.unshift(stagedEntry)
      this.history[item.uuid] = itemHistory

      this.optimizeHistoryForItem(item.uuid)
    }
  }

  sessionHistoryForItem(item: Models.SNNote): Models.HistoryEntry[] {
    return this.history[item.uuid] || []
  }

  getHistoryMapCopy(onlyUuids?: Iterable<string>): Models.HistoryMap {
    if (onlyUuids) {
      const subset: Models.HistoryMap = Object.create(null)
      for (const uuid of onlyUuids) {
        const entries = this.history[uuid]
        if (Array.isArray(entries)) {
          subset[uuid] = entries.slice()
        }
      }
      return Object.freeze(subset)
    }
    const copy = Object.assign({}, this.history)
    for (const [key, value] of Object.entries(copy)) {
      copy[key] = value.slice()
    }
    return Object.freeze(copy)
  }

  /**
   * Clean up if there are too many revisions. Note itemRevisionThreshold
   * is the amount of revisions which above, call for an optimization. An
   * optimization may not remove entries above this threshold. It will
   * determine what it should keep and what it shouldn't. So, it is possible
   * to have a threshold of 60 but have 600 entries, if the item history deems
   * those worth keeping.
   *
   * Rules:
   * - Keep an entry if it is the oldest entry
   * - Keep an entry if it is the latest entry
   * - Keep an entry if it is Significant
   * - If an entry is Significant and it is a deletion change, keep the entry before this entry.
   */
  optimizeHistoryForItem(uuid: string): void {
    const entries = this.history[uuid] || []
    if (entries.length <= this.itemRevisionThreshold) {
      return
    }

    const isEntrySignificant = (entry: Models.HistoryEntry) => {
      return entry.deltaSize() > LargeEntryDeltaThreshold
    }
    const keepEntries = new Set([entries[0], entries[entries.length - 1]])
    entries.forEach((entry, index) => {
      const significant = isEntrySignificant(entry)
      if (this.beforeDestructiveChange.has(entry) || significant) {
        keepEntries.add(entry)
      }
      if (significant && entry.operationVector() === -1 && entries[index + 1]) {
        keepEntries.add(entries[index + 1])
      }
    })
    this.history[uuid] = entries.filter((entry) => keepEntries.has(entry))
  }
}
