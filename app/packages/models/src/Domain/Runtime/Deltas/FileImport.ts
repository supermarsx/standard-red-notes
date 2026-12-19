import { ImmutablePayloadCollection } from '../Collection/Payload/ImmutablePayloadCollection'
import { ConflictDelta } from './Conflict'
import { FullyFormedPayloadInterface, isDecryptedPayload, PayloadEmitSource } from '../../Abstract/Payload'
import { HistoryMap } from '../History'
import { extendSyncDelta, SourcelessSyncDeltaEmit, SyncDeltaEmit } from './Abstract/DeltaEmit'
import { DeltaInterface } from './Abstract/DeltaInterface'
import { SyncResolvedPayload } from './Utilities/SyncResolvedPayload'
import { getIncrementedDirtyIndex } from '../DirtyCounter/DirtyCounter'

export class DeltaFileImport implements DeltaInterface {
  constructor(
    readonly baseCollection: ImmutablePayloadCollection,
    private readonly applyPayloads: FullyFormedPayloadInterface[],
    protected readonly historyMap: HistoryMap,
  ) {}

  public result(): SyncDeltaEmit {
    const result: SyncDeltaEmit = {
      emits: [],
      ignored: [],
      source: PayloadEmitSource.FileImport,
    }

    // Preserve Array.find semantics: the first conflict takes precedence over
    // the first direct match, even when both were emitted earlier in this import.
    const firstConflict = new Map<string, SyncResolvedPayload>()
    const firstByUuid = new Map<string, SyncResolvedPayload>()
    for (const payload of this.applyPayloads) {
      const current = firstConflict.get(payload.uuid) ?? firstByUuid.get(payload.uuid)
      const resolved = this.resolvePayload(payload, current)
      for (const emit of resolved.emits) {
        if (!firstByUuid.has(emit.uuid)) {
          firstByUuid.set(emit.uuid, emit)
        }
        const original = isDecryptedPayload(emit) && emit.content.conflict_of
        if (typeof original === 'string' && !firstConflict.has(original)) {
          firstConflict.set(original, emit)
        }
      }
      extendSyncDelta(result, resolved)
    }

    return result
  }

  private resolvePayload(payload: FullyFormedPayloadInterface, current?: SyncResolvedPayload): SourcelessSyncDeltaEmit {
    /**
     * If not found in current results, use the base value.
     */
    if (!current) {
      const base = this.baseCollection.find(payload.uuid)
      if (base && isDecryptedPayload(base)) {
        current = base as SyncResolvedPayload
      }
    }

    /**
     * If the current doesn't exist, we're creating a new item from payload.
     */
    if (!current) {
      return {
        emits: [
          payload.copyAsSyncResolved({
            dirty: true,
            dirtyIndex: getIncrementedDirtyIndex(),
            lastSyncEnd: new Date(0),
          }),
        ],
        ignored: [],
      }
    }

    const delta = new ConflictDelta(this.baseCollection, current, payload, this.historyMap)

    return delta.result()
  }
}
