import { linkAcknowledgedNote, matchesParent, noteForkParent } from './NoteRevisionTree'
import { ContentReference } from '../../Abstract/Reference/ContentReference'
import { ContentType } from '@standardnotes/domain-core'
import { ImmutablePayloadCollection } from '../Collection/Payload/ImmutablePayloadCollection'
import { CreateDecryptedItemFromPayload, CreateItemFromPayload } from '../../Utilities/Item/ItemGenerator'
import { HistoryMap, historyMapFunctions } from '../History/HistoryMap'
import { ConflictStrategy } from '../../Abstract/Item/Types/ConflictStrategy'
import { PayloadsByDuplicating } from '../../Utilities/Payload/PayloadsByDuplicating'
import { PayloadContentsEqual } from '../../Utilities/Payload/PayloadContentsEqual'
import { FullyFormedPayloadInterface } from '../../Abstract/Payload'
import {
  isDecryptedPayload,
  isErrorDecryptingPayload,
  isDeletedPayload,
} from '../../Abstract/Payload/Interfaces/TypeCheck'
import { isLitePayload } from '../../Abstract/Payload/Lite/LitePayload'
import { SyncResolvedPayload } from './Utilities/SyncResolvedPayload'
import { ItemsKeyDelta } from './ItemsKeyDelta'
import { SourcelessSyncDeltaEmit } from './Abstract/DeltaEmit'
import { payloadByFinalizingSyncState } from './Utilities/ApplyDirtyState'
import { getIncrementedDirtyIndex } from '../DirtyCounter/DirtyCounter'

export type SyncConflictPolicy = (
  base: FullyFormedPayloadInterface,
  incoming: FullyFormedPayloadInterface,
) => ConflictStrategy.KeepBase | ConflictStrategy.KeepApply | undefined

export class ConflictDelta {
  constructor(
    protected readonly baseCollection: ImmutablePayloadCollection,
    protected readonly basePayload: FullyFormedPayloadInterface,
    protected readonly applyPayload: FullyFormedPayloadInterface,
    protected readonly historyMap: HistoryMap,
    protected readonly conflictPolicy?: SyncConflictPolicy,
  ) {}

  public result(): SourcelessSyncDeltaEmit {
    if (this.applyPayload.content_type === ContentType.TYPES.ItemsKey) {
      const keyDelta = new ItemsKeyDelta(this.baseCollection, [this.applyPayload])

      return keyDelta.result()
    }

    /**
     * LAZY-DECRYPT DATA-LOSS GUARD (defense-in-depth): a content-stripped ("lite") base payload is a
     * body-less in-memory projection of the real on-disk item and is NEVER locally dirty, so there is
     * no genuine local edit to conflict-resolve. Running the normal conflict strategy could route the
     * lite base through PayloadsByDuplicating and emit a dirty, body-less duplicate still carrying the
     * lite marker (a phantom empty conflicted-copy that the downstream sync tripwire would reject).
     * Instead, finalize directly from the server's full payload — the authoritative complete copy of
     * this uuid — discarding the lite projection. Not reachable today (lite payloads are dirty:false
     * and never enter the `conflicted` set), but this is the one otherwise-unguarded conflict seam.
     */
    if (isLitePayload(this.basePayload)) {
      return {
        emits: [payloadByFinalizingSyncState(this.applyPayload, this.baseCollection)],
        ignored: [],
      }
    }

    const strategy = this.getConflictStrategy()

    return {
      emits: this.handleStrategy(strategy),
      ignored: [],
    }
  }

  getConflictStrategy(): ConflictStrategy {
    const isBaseErrored = isErrorDecryptingPayload(this.basePayload)
    const isApplyErrored = isErrorDecryptingPayload(this.applyPayload)
    if (isBaseErrored || isApplyErrored) {
      if (isBaseErrored && !isApplyErrored) {
        return ConflictStrategy.KeepBaseDuplicateApply
      } else if (!isBaseErrored && isApplyErrored) {
        return ConflictStrategy.DuplicateBaseKeepApply
      } else if (isBaseErrored && isApplyErrored) {
        return ConflictStrategy.KeepApply
      }
    } else if (isDecryptedPayload(this.basePayload)) {
      // An app that retains an authenticated live document may prove this is a
      // covered CRDT revision. With no such proof the ordinary rules apply.
      if (isDecryptedPayload(this.applyPayload)) {
        let override: ReturnType<SyncConflictPolicy>
        try {
          override = this.conflictPolicy?.(this.basePayload, this.applyPayload)
        } catch {
          override = undefined
        }
        if (override === ConflictStrategy.KeepBase || override === ConflictStrategy.KeepApply) {
          return override
        }
      }
      const parent = isDecryptedPayload(this.applyPayload)
        ? noteForkParent(this.basePayload, this.applyPayload)
        : undefined
      if (parent && isDecryptedPayload(this.applyPayload)) {
        // Three-way comparison. A local undo is a clean branch. A remote
        // metadata-only save leaves the local branch as the sole edit.
        if (matchesParent(parent, this.basePayload)) {
          return ConflictStrategy.KeepApply
        }
        if (matchesParent(parent, this.applyPayload)) {
          return ConflictStrategy.KeepBase
        }
      }
      /**
       * Ensure no conflict has already been created with the incoming content.
       * This can occur in a multi-page sync request where in the middle of the request,
       * we make changes to many items, including duplicating, but since we are still not
       * uploading the changes until after the multi-page request completes, we may have
       * already conflicted this item.
       */
      const applyPayload = this.applyPayload
      const existingConflicts = this.baseCollection.conflictsOf(applyPayload.uuid)
      const incomingAlreadyConflicted =
        isDecryptedPayload(applyPayload) &&
        existingConflicts.some(
          (existingConflict) =>
            isDecryptedPayload(existingConflict) && PayloadContentsEqual(existingConflict, applyPayload),
        )
      if (incomingAlreadyConflicted) {
        /**
         * A conflict whose contents equal the incoming value already exists, so do
         * not make a redundant duplicate. We scan ALL conflictsOf(uuid) (not just
         * the first): an item may already carry multiple conflict_of duplicates,
         * and the incoming content can match a NON-first one. The single-conflict
         * case is a subset of this scan.
         */
        return ConflictStrategy.KeepBase
      } else {
        const tmpBaseItem = CreateDecryptedItemFromPayload(this.basePayload)
        const tmpApplyItem = CreateItemFromPayload(this.applyPayload)
        const historyEntries = this.historyMap[this.basePayload.uuid] || []
        // A later local checkpoint is not a shared ancestor. A peer may
        // intentionally revert to that value after the branches diverged.
        const newest = historyMapFunctions.getNewestRevision(historyEntries)
        const unconfirmedDraft = this.basePayload.content_type === ContentType.TYPES.Note && newest?.payload.dirty
        const previousRevision = parent || unconfirmedDraft ? undefined : newest

        return tmpBaseItem.strategyWhenConflictingWithItem(tmpApplyItem, previousRevision)
      }
    } else if (isDeletedPayload(this.basePayload) || isDeletedPayload(this.applyPayload)) {
      const baseDeleted = isDeletedPayload(this.basePayload)
      const applyDeleted = isDeletedPayload(this.applyPayload)
      if (baseDeleted && applyDeleted) {
        return ConflictStrategy.KeepApply
      } else {
        return ConflictStrategy.KeepApply
      }
    }

    throw Error('Unhandled strategy in Conflict Delta getConflictStrategy')
  }

  private handleStrategy(strategy: ConflictStrategy): SyncResolvedPayload[] {
    if (strategy === ConflictStrategy.KeepBase) {
      return this.handleKeepBaseStrategy()
    }

    if (strategy === ConflictStrategy.KeepApply) {
      return this.handleKeepApplyStrategy()
    }

    if (strategy === ConflictStrategy.KeepBaseDuplicateApply) {
      return this.handleKeepBaseDuplicateApplyStrategy()
    }

    if (strategy === ConflictStrategy.DuplicateBaseKeepApply) {
      return this.handleDuplicateBaseKeepApply()
    }

    if (strategy === ConflictStrategy.KeepBaseMergeRefs) {
      return this.handleKeepBaseMergeRefsStrategy()
    }

    throw Error('Unhandled strategy in conflict delta payloadsByHandlingStrategy')
  }

  private handleKeepBaseStrategy(): SyncResolvedPayload[] {
    const updatedAt = this.applyPayload.serverUpdatedAt

    const updatedAtTimestamp = this.applyPayload.updated_at_timestamp

    const leftPayload = this.basePayload.copyAsSyncResolved(
      {
        updated_at: updatedAt,
        updated_at_timestamp: updatedAtTimestamp,
        dirtyIndex: getIncrementedDirtyIndex(),
        dirty: true,
        lastSyncEnd: new Date(),
      },
      this.applyPayload.source,
    )

    // Keep the new fork point across repeated metadata-only server saves.
    // The local body is still pending, so it cannot serve as its own parent.
    if (
      isDecryptedPayload(this.applyPayload) &&
      isDecryptedPayload(leftPayload) &&
      isDecryptedPayload(this.basePayload) &&
      noteForkParent(this.basePayload, this.applyPayload)
    ) {
      linkAcknowledgedNote(this.applyPayload, leftPayload, updatedAtTimestamp)
    }
    return [leftPayload]
  }

  private handleKeepApplyStrategy(): SyncResolvedPayload[] {
    const result = this.applyPayload.copyAsSyncResolved(
      {
        lastSyncBegan: this.basePayload.lastSyncBegan,
        lastSyncEnd: new Date(),
        dirty: false,
      },
      this.applyPayload.source,
    )

    return [result]
  }

  private handleKeepBaseDuplicateApplyStrategy(): SyncResolvedPayload[] {
    const updatedAt = this.applyPayload.serverUpdatedAt

    const updatedAtTimestamp = this.applyPayload.updated_at_timestamp

    const leftPayload = this.basePayload.copyAsSyncResolved(
      {
        updated_at: updatedAt,
        updated_at_timestamp: updatedAtTimestamp,
        dirty: true,
        dirtyIndex: getIncrementedDirtyIndex(),
        lastSyncEnd: new Date(),
      },
      this.applyPayload.source,
    )

    const rightPayloads = PayloadsByDuplicating({
      payload: this.applyPayload,
      baseCollection: this.baseCollection,
      isConflict: true,
      source: this.applyPayload.source,
    })

    return [leftPayload].concat(rightPayloads)
  }

  private handleDuplicateBaseKeepApply(): SyncResolvedPayload[] {
    const leftPayloads = PayloadsByDuplicating({
      payload: this.basePayload,
      baseCollection: this.baseCollection,
      isConflict: true,
      source: this.applyPayload.source,
    })

    const rightPayload = this.applyPayload.copyAsSyncResolved(
      {
        lastSyncBegan: this.basePayload.lastSyncBegan,
        dirty: false,
        lastSyncEnd: new Date(),
      },
      this.applyPayload.source,
    )

    return leftPayloads.concat([rightPayload])
  }

  private handleKeepBaseMergeRefsStrategy(): SyncResolvedPayload[] {
    if (!isDecryptedPayload(this.basePayload) || !isDecryptedPayload(this.applyPayload)) {
      return []
    }

    const parent = noteForkParent(this.basePayload, this.applyPayload)
    const local = this.basePayload.content.references
    const remote = this.applyPayload.content.references
    const key = (ref: ContentReference) => JSON.stringify([ref.content_type, ref.uuid])

    // Only a proven fork point distinguishes a removal from a new addition.
    // Keep the first occurrence and its relationship metadata in local-first order.
    const inherited = new Set(parent?.references?.map(key))
    const merged = new Map<string, ContentReference>()
    for (const [branch, other] of [
      [local, remote],
      [remote, local],
    ]) {
      const retained = inherited.size ? new Set(other.map(key)) : undefined
      for (const reference of branch) {
        const id = key(reference)
        if (!merged.has(id) && (!inherited.has(id) || retained?.has(id))) {
          merged.set(id, reference)
        }
      }
    }

    const updatedAt = this.applyPayload.serverUpdatedAt

    const updatedAtTimestamp = this.applyPayload.updated_at_timestamp

    const payload = this.basePayload.copyAsSyncResolved(
      {
        updated_at: updatedAt,
        updated_at_timestamp: updatedAtTimestamp,
        dirty: true,
        dirtyIndex: getIncrementedDirtyIndex(),
        lastSyncEnd: new Date(),
        content: {
          ...this.basePayload.content,
          references: Array.from(merged.values()),
        },
      },
      this.applyPayload.source,
    )

    // The merged edit is still pending. Rebase it on the actual server row.
    if (parent && isDecryptedPayload(payload)) {
      linkAcknowledgedNote(this.applyPayload, payload, updatedAtTimestamp)
    }
    return [payload]
  }
}
