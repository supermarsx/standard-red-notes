import { ImmutablePayloadCollection } from './../Collection/Payload/ImmutablePayloadCollection'
import { ConflictDelta, type SyncConflictPolicy } from './Conflict'
import {
  isErrorDecryptingPayload,
  isDecryptedPayload,
  isDeletedPayload,
} from '../../Abstract/Payload/Interfaces/TypeCheck'
import { FullyFormedPayloadInterface, PayloadEmitSource } from '../../Abstract/Payload'
import { ContentType } from '@standardnotes/domain-core'
import { HistoryMap } from '../History'
import { ServerSyncPushContextualPayload } from '../../Abstract/Contextual/ServerSyncPush'
import { payloadByFinalizingSyncState } from './Utilities/ApplyDirtyState'
import { isKnownServerRevision, isStaleSelfEchoOfBase } from './Utilities/StaleSelfEcho'
import { ItemsKeyDelta } from './ItemsKeyDelta'
import { ServerSyncSavedContextualPayload } from '../../Abstract/Contextual/ServerSyncSaved'
import { isLitePayload } from '../../Abstract/Payload/Lite/LitePayload'
import { extendSyncDelta, SyncDeltaEmit } from './Abstract/DeltaEmit'
import { SyncDeltaInterface } from './Abstract/SyncDeltaInterface'

export class DeltaRemoteRetrieved implements SyncDeltaInterface {
  constructor(
    readonly baseCollection: ImmutablePayloadCollection,
    readonly applyCollection: ImmutablePayloadCollection,
    private itemsSavedOrSaving: ServerSyncPushContextualPayload[],
    readonly historyMap: HistoryMap,
    readonly conflictPolicy?: SyncConflictPolicy,
    readonly acknowledgedSaves: readonly ServerSyncSavedContextualPayload[] = [],
  ) {}

  public result(): SyncDeltaEmit {
    const result: SyncDeltaEmit = {
      emits: [],
      ignored: [],
      source: PayloadEmitSource.RemoteRetrieved,
    }

    const conflicted: FullyFormedPayloadInterface[] = []
    const savingUuids = new Set<string>()
    for (const saving of this.itemsSavedOrSaving) {
      savingUuids.add(saving.uuid)
    }
    const acknowledgedByUuid = new Map<string, ServerSyncSavedContextualPayload>()
    for (const saved of this.acknowledgedSaves) {
      acknowledgedByUuid.set(saved.uuid, saved)
    }

    /**
     * If we have retrieved an item that was saved as part of this ongoing sync operation,
     * or if the item is locally dirty, filter it out of retrieved_items, and add to potential conflicts.
     */
    for (const apply of this.applyCollection.all()) {
      if (
        apply.content_type === ContentType.TYPES.ItemsKey ||
        apply.content_type === ContentType.TYPES.KeySystemItemsKey
      ) {
        const itemsKeyDeltaEmit = new ItemsKeyDelta(this.baseCollection, [apply]).result()

        extendSyncDelta(result, itemsKeyDeltaEmit)

        continue
      }

      const isSavedOrSaving = savingUuids.has(apply.uuid)
      const base = this.baseCollection.find(apply.uuid)
      // Pages can arrive out of order even across sync operations. A strictly
      // older row cannot replace a clean note, delete it or undo its deletion.
      // Equal revisions still allow hydration and ordinary re-delivery.
      if (
        base &&
        !base.dirty &&
        base.content_type === ContentType.TYPES.Note &&
        apply.content_type === base.content_type &&
        apply.shared_vault_uuid === base.shared_vault_uuid &&
        apply.key_system_identifier === base.key_system_identifier &&
        (isDecryptedPayload(base) || isDeletedPayload(base)) &&
        (isDecryptedPayload(apply) || isDeletedPayload(apply)) &&
        isKnownServerRevision(base.updated_at_timestamp) &&
        isKnownServerRevision(apply.updated_at_timestamp) &&
        apply.updated_at_timestamp < base.updated_at_timestamp
      ) {
        continue
      }

      const acknowledged = acknowledgedByUuid.get(apply.uuid)
      if (
        base &&
        (base.dirty || isSavedOrSaving) &&
        isDecryptedPayload(base) &&
        !isLitePayload(base) &&
        isDecryptedPayload(apply) &&
        base.content_type === apply.content_type &&
        base.shared_vault_uuid === apply.shared_vault_uuid &&
        base.key_system_identifier === apply.key_system_identifier
      ) {
        // A pending upload does not turn an already-known older server row into a
        // competing edit. A matching save ACK additionally proves progression past
        // the pre-upload timestamp, even when the user edited again during transit.
        const coveredByAcknowledgement =
          isSavedOrSaving &&
          acknowledged &&
          !acknowledged.deleted &&
          acknowledged.content_type === apply.content_type &&
          acknowledged.shared_vault_uuid === apply.shared_vault_uuid &&
          acknowledged.key_system_identifier === apply.key_system_identifier &&
          isKnownServerRevision(apply.updated_at_timestamp) &&
          isKnownServerRevision(acknowledged.updated_at_timestamp) &&
          apply.updated_at_timestamp <= acknowledged.updated_at_timestamp
        if (isStaleSelfEchoOfBase(apply, base) || coveredByAcknowledgement) {
          continue
        }
      }

      if (isSavedOrSaving && (!base || base.dirty || !isDecryptedPayload(base))) {
        conflicted.push(apply)

        continue
      }

      if (base?.dirty && !isErrorDecryptingPayload(base)) {
        /**
         * SELF-ECHO, NOT A CONFLICT.
         *
         * A retrieval that does not advance the row's server timestamp is this client's own
         * older state coming back — the server has not been written by anyone since our last
         * acknowledged save of this item (see isStaleSelfEchoOfBase for why that is exact and
         * not a heuristic). There is nothing to resolve: the dirty local payload already
         * contains everything the echo carries, plus the edit the user has not pushed yet.
         *
         * Routing it into `conflicted` anyway is a visible regression, not a no-op. The
         * strategy only compares *content*, so once the user's edit has settled past
         * GenericItem's twenty-second `userModifiedDate` window and no history revision
         * matches the incoming content, it answers DuplicateBaseKeepApply: the echoed older
         * content takes the original uuid and the newer edit is exiled to a conflict copy. The
         * note the user is looking at reverts. Nothing is lost on disk, but the operator sees
         * their work vanish from under the cursor and a stray "conflicted copy" appear.
         *
         * This cannot swallow a genuine two-device conflict: a peer's write raises the row's
         * timestamp strictly above the value our base holds, so it compares strictly greater
         * and falls through to the conflict path below unchanged.
         */
        if (isStaleSelfEchoOfBase(apply, base)) {
          continue
        }

        conflicted.push(apply)

        continue
      }

      result.emits.push(payloadByFinalizingSyncState(apply, this.baseCollection))
    }

    /**
     * For any potential conflict above, we compare the values with current
     * local values, and if they differ, we create a new payload that is a copy
     * of the server payload.
     */
    for (const conflict of conflicted) {
      /**
       * A DELETED payload is fully formed but is not a *decrypted* payload, so it used to fall
       * through this loop — after already having been removed from the normal emit path above by
       * being pushed onto `conflicted`. The delta then emitted nothing at all for that uuid: the
       * server's deletion was silently dropped and the dirty local item survived to be pushed
       * back up, resurrecting an item the user had deleted on another device. Route it through
       * ConflictDelta instead, which preserves a dirty local edit as a conflict copy and applies
       * the tombstone to the original uuid — the same resolution DeltaRemoteDataConflicts already
       * produces for an identical server deletion arriving as a sync_conflict.
       */
      const isDeletedConflict = isDeletedPayload(conflict)

      if (!isDecryptedPayload(conflict) && !isDeletedConflict) {
        continue
      }

      const base = this.baseCollection.find(conflict.uuid)
      if (!base) {
        continue
      }

      if (isDeletedConflict && isErrorDecryptingPayload(base)) {
        /**
         * Deliberately NOT routed through ConflictDelta, and this asymmetry should stay.
         *
         * An errored base holds no readable local edit, so there is nothing for the conflict
         * strategy to protect. It would answer KeepBaseDuplicateApply here, and
         * PayloadsByDuplicating on a DELETED payload yields a copy that is still
         * `deleted: true` but `dirty: true` — and `DeletedPayload.discardable` is `!dirty`,
         * so that duplicate would never be discarded from the collection and would instead be
         * pushed up as a brand-new deleted item on the server. Manufacturing that garbage to
         * satisfy a symmetry argument is strictly worse than applying the deletion directly.
         */
        result.emits.push(payloadByFinalizingSyncState(conflict, this.baseCollection))

        continue
      }

      const delta = new ConflictDelta(this.baseCollection, base, conflict, this.historyMap, this.conflictPolicy)

      extendSyncDelta(result, delta.result())
    }

    return result
  }
}
