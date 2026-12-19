import { isEqual } from 'lodash'
import { ContentType } from '@standardnotes/domain-core'
import { isDecryptedPayload } from '../../Abstract/Payload/Interfaces/TypeCheck'
import { ConflictDelta, type SyncConflictPolicy } from './Conflict'
import { FullyFormedPayloadInterface, PayloadEmitSource } from '../../Abstract/Payload'
import { ImmutablePayloadCollection } from '../Collection/Payload/ImmutablePayloadCollection'
import { HistoryMap } from '../History'
import { extendSyncDelta, SyncDeltaEmit } from './Abstract/DeltaEmit'
import { SyncDeltaInterface } from './Abstract/SyncDeltaInterface'
import { payloadByFinalizingSyncState } from './Utilities/ApplyDirtyState'
import { ConflictConflictingDataParams } from '@standardnotes/responses'

export class DeltaRemoteDataConflicts implements SyncDeltaInterface {
  constructor(
    readonly baseCollection: ImmutablePayloadCollection,
    readonly conflicts: ConflictConflictingDataParams<FullyFormedPayloadInterface>[],
    readonly historyMap: HistoryMap,
    readonly conflictPolicy?: SyncConflictPolicy,
  ) {}

  public result(): SyncDeltaEmit {
    const result: SyncDeltaEmit = {
      emits: [],
      ignored: [],
      source: PayloadEmitSource.RemoteRetrieved,
    }

    const lastNote = new Map<string, FullyFormedPayloadInterface>()
    for (const conflict of this.conflicts) {
      if (conflict.server_item == undefined) {
        // Defensive: a conflicting_data conflict must carry a server_item. If the server
        // sent one that failed payload filtering it is handled as an InvalidServerItem
        // elsewhere; skip here rather than dereferencing undefined and aborting the sync.
        continue
      }

      const incoming = conflict.server_item
      // Every resolution here sees the SAME immutable base. Replaying a row
      // would mint another conflict UUID, including for an intentional clear.
      // Compare the entire row, including metadata, never just title or text.
      const previous = lastNote.get(incoming.uuid)
      if (incoming.content_type === ContentType.TYPES.Note && isDecryptedPayload(incoming)) {
        if (
          previous &&
          previous.updated_at_timestamp === incoming.updated_at_timestamp &&
          isEqual(previous, incoming)
        ) {
          continue
        }
        lastNote.set(incoming.uuid, incoming)
      } else if (previous) {
        lastNote.delete(incoming.uuid)
      }

      const base = this.baseCollection.find(incoming.uuid)

      const isBaseDeleted = base == undefined

      if (isBaseDeleted) {
        result.emits.push(payloadByFinalizingSyncState(conflict.server_item, this.baseCollection))

        continue
      }

      const delta = new ConflictDelta(
        this.baseCollection,
        base,
        conflict.server_item,
        this.historyMap,
        this.conflictPolicy,
      )

      extendSyncDelta(result, delta.result())
    }

    return result
  }
}
