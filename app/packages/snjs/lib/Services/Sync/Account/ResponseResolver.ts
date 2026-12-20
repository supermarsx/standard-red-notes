import { persistedJsonValuesEqual } from '@standardrednotes/utils'
import { ConflictConflictingDataParams, ConflictParams, ConflictType } from '@standardrednotes/responses'
import {
  ImmutablePayloadCollection,
  HistoryMap,
  DeltaRemoteRetrieved,
  DeltaRemoteSaved,
  DeltaRemoteDataConflicts,
  FullyFormedPayloadInterface,
  ServerSyncPushContextualPayload,
  ServerSyncSavedContextualPayload,
  DeltaRemoteUuidConflicts,
  DeltaRemoteRejected,
  DeltaEmit,
  ContentReference,
  getIncrementedDirtyIndex,
  isLitePayload,
  type SyncConflictPolicy,
  isDecryptedPayload,
  isDeletedPayload,
} from '@standardrednotes/models'
import { ContentType } from '@standardnotes/domain-core'
import { DecryptedServerConflictMap } from './ServerConflictMap'

type Row = FullyFormedPayloadInterface
type DataConflict = ConflictConflictingDataParams<Row>

function noteScope(row: Row | ServerSyncSavedContextualPayload): string {
  return JSON.stringify([row.uuid, row.shared_vault_uuid, row.key_system_identifier])
}

function comparableNote(row: Row): string | undefined {
  if (
    row.content_type === ContentType.TYPES.Note &&
    (isDeletedPayload(row) || (isDecryptedPayload(row) && !isLitePayload(row)))
  ) {
    return noteScope(row)
  }
  return undefined
}

type PayloadSet = {
  retrievedPayloads: FullyFormedPayloadInterface[]
  savedPayloads: ServerSyncSavedContextualPayload[]
  conflicts: DecryptedServerConflictMap
}

/**
 * Given a remote sync response, the resolver applies the incoming changes on top
 * of the current base state, and returns what the new global state should look like.
 * The response resolver is purely functional and does not modify global state, but instead
 * offers the 'recommended' new global state given a sync response and a current base state.
 */
export class ServerSyncResponseResolver {
  constructor(
    private payloadSet: PayloadSet,
    private baseCollection: ImmutablePayloadCollection<FullyFormedPayloadInterface>,
    private payloadsSavedOrSaving: ServerSyncPushContextualPayload[],
    private historyMap: HistoryMap,
    private conflictPolicy?: SyncConflictPolicy,
  ) {}

  public result(): DeltaEmit[] {
    const { retrieved, conflicts, newest } = this.coalesceNoteRevisions()
    const emits: DeltaEmit[] = []

    emits.push(this.processRetrievedPayloads(retrieved))
    emits.push(this.processSavedPayloads(newest))
    emits.push(this.processUuidConflictUnsavedPayloads())
    emits.push(this.processDataConflictServerPayloads(conflicts))
    emits.push(this.processRejectedPayloads())

    this.mergeConflictReferences(emits)
    return emits
  }

  private processSavedPayloads(newest: ReadonlyMap<string, number>): DeltaEmit {
    const savedPayloads = this.payloadSet.savedPayloads.filter((saved) => {
      if (
        saved.content_type !== ContentType.TYPES.Note ||
        !Number.isSafeInteger(saved.updated_at_timestamp) ||
        saved.updated_at_timestamp <= 0
      ) {
        return true
      }
      // A stale ACK would restore the pre-response body after a newer retrieval.
      const base = this.baseCollection.find(saved.uuid)
      const timestamp = saved.updated_at_timestamp
      return (
        !(base && Number.isSafeInteger(base.updated_at_timestamp) && base.updated_at_timestamp > timestamp) &&
        (newest.get(noteScope(saved)) ?? 0) <= timestamp
      )
    })
    const delta = new DeltaRemoteSaved(this.baseCollection, savedPayloads)

    return delta.result()
  }

  // Both deltas resolve against the same snapshot. Select revisions before either
  // can duplicate the local edit, including when a page repeats rows out of order.
  private coalesceNoteRevisions() {
    const retrieved = this.payloadSet.retrievedPayloads
    const conflicts = this.getConflictsForType<DataConflict>(ConflictType.ConflictingData)
    const newest = new Map<string, number>()
    const explicit = new Map<string, Row[]>()

    function record(row: Row) {
      const key = comparableNote(row)
      const timestamp = row.updated_at_timestamp
      if (key && Number.isSafeInteger(timestamp) && timestamp > (newest.get(key) ?? 0)) {
        newest.set(key, timestamp)
      }
    }

    retrieved.forEach(record)
    for (const { server_item } of conflicts) {
      if (server_item) {
        record(server_item)
      }
    }

    // Visit conflicts first so they own exact replays. Equal clocks alone
    // do not prove identity, so compare metadata as well as content.
    function keep(row: Row, isExplicit: boolean) {
      const key = comparableNote(row)
      if (!key) {
        return true
      }
      const timestamp = row.updated_at_timestamp
      if (Number.isSafeInteger(timestamp) && timestamp > 0 && timestamp < (newest.get(key) ?? 0)) {
        return false
      }
      const seen = explicit.get(key)
      if (
        seen?.some(
          (other) =>
            other.updated_at_timestamp === timestamp && persistedJsonValuesEqual(other.ejected(), row.ejected()),
        )
      ) {
        return false
      }
      if (isExplicit) {
        if (seen) {
          seen.push(row)
        } else {
          explicit.set(key, [row])
        }
      }
      return true
    }

    const uniqueConflicts = conflicts.filter(({ server_item }) => !server_item || keep(server_item, true))
    return {
      newest,
      conflicts: uniqueConflicts,
      retrieved: retrieved.filter((row) => keep(row, false)),
    }
  }

  // PayloadsByDuplicating emits a fresh copy followed by base referrers with
  // one appended reference each. Those are patches, not competing full edits.
  private mergeConflictReferences(deltas: DeltaEmit[]): void {
    const patches = new Map<Row, { original: string; reference: ContentReference }>()
    const additions = new Map<string, Row[]>()
    for (const delta of deltas) {
      let copy: Row | undefined
      for (const row of delta.emits) {
        if (!row.dirty || !isDecryptedPayload(row)) {
          copy = undefined
          continue
        }
        const refs = row.content.references ?? []
        const reference = refs[refs.length - 1]
        if (copy?.duplicate_of && reference?.uuid === copy.uuid) {
          patches.set(row, { original: copy.duplicate_of, reference })
          const group = additions.get(row.uuid) ?? []
          group.push(row)
          additions.set(row.uuid, group)
        } else {
          copy =
            row.duplicate_of && row.content.conflict_of === row.duplicate_of && !this.baseCollection.find(row.uuid)
              ? row
              : undefined
        }
      }
    }
    if (!additions.size) {
      return
    }

    // Keep an independently resolved body (including ACK metadata or deletion)
    // at its own position. Otherwise use the final patch's position and dirty index.
    const resolved = new Map<string, Row>()
    for (const delta of deltas) {
      for (const row of delta.emits) {
        if (additions.has(row.uuid) && !patches.has(row)) {
          resolved.set(row.uuid, row)
        }
      }
    }
    const replacements = new Map<Row, Row>()
    for (const [uuid, group] of additions) {
      const primary = resolved.get(uuid)
      const target = primary ?? group[group.length - 1]
      const body = primary ?? this.baseCollection.find(uuid)
      if (!body || !isDecryptedPayload(body) || isLitePayload(body) || !isDecryptedPayload(target)) {
        continue
      }
      if (!primary && group.length === 1) {
        replacements.set(target, target)
        continue
      }
      const references = body.content.references.slice()
      const originals = new Map(references.map((ref) => [ref.uuid, ref]))
      for (const patch of group) {
        const { original, reference } = patches.get(patch)!
        const link = originals.get(original)
        if (link && !originals.has(reference.uuid)) {
          const added = { ...link, uuid: reference.uuid, content_type: reference.content_type }
          references.push(added)
          originals.set(added.uuid, added)
        }
      }
      if (references.length > body.content.references.length) {
        replacements.set(
          target,
          target.copyAsSyncResolved({
            content: { ...body.content, references },
            dirty: true,
            dirtyIndex: primary ? getIncrementedDirtyIndex() : target.dirtyIndex,
            lastSyncEnd: target.lastSyncEnd ?? new Date(),
          }),
        )
      }
    }
    for (const delta of deltas) {
      delta.emits = delta.emits
        .filter((row) => !patches.has(row) || replacements.has(row))
        .map((row) => replacements.get(row) ?? row)
    }
  }

  private processRetrievedPayloads(retrieved: Row[]): DeltaEmit {
    const collection = ImmutablePayloadCollection.WithPayloads(retrieved)

    const delta = new DeltaRemoteRetrieved(
      this.baseCollection,
      collection,
      this.payloadsSavedOrSaving,
      this.historyMap,
      this.conflictPolicy,
      this.payloadSet.savedPayloads,
    )

    return delta.result()
  }

  private getConflictsForType<T extends ConflictParams<FullyFormedPayloadInterface>>(type: ConflictType): T[] {
    const results = this.payloadSet.conflicts[type] || []

    return results as T[]
  }

  private processDataConflictServerPayloads(conflicts: DataConflict[]): DeltaEmit {
    const delta = new DeltaRemoteDataConflicts(this.baseCollection, conflicts, this.historyMap, this.conflictPolicy)

    return delta.result()
  }

  private processUuidConflictUnsavedPayloads(): DeltaEmit {
    const delta = new DeltaRemoteUuidConflicts(this.baseCollection, this.getConflictsForType(ConflictType.UuidConflict))

    return delta.result()
  }

  private processRejectedPayloads(): DeltaEmit {
    const conflicts = [
      ...this.getConflictsForType(ConflictType.ContentTypeError),
      ...this.getConflictsForType(ConflictType.ContentError),
      ...this.getConflictsForType(ConflictType.ReadOnlyError),
      ...this.getConflictsForType(ConflictType.UuidError),
      ...this.getConflictsForType(ConflictType.SharedVaultSnjsVersionError),
      ...this.getConflictsForType(ConflictType.SharedVaultInsufficientPermissionsError),
      ...this.getConflictsForType(ConflictType.SharedVaultNotMemberError),
      ...this.getConflictsForType(ConflictType.SharedVaultInvalidState),
      ...this.getConflictsForType(ConflictType.InvalidServerItem),
    ]

    const delta = new DeltaRemoteRejected(this.baseCollection, conflicts)
    const result = delta.result()
    return result
  }
}
