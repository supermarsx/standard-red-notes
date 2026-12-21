import { cloneDeepWith } from 'lodash'
import { FullyFormedPayloadInterface } from './../../../Abstract/Payload/Interfaces/UnionTypes'
import { UuidMap } from '@standardrednotes/utils'
import { PayloadCollection } from './PayloadCollection'

// UuidMap.makeCopy shares relationship arrays. Resolving a UUID on a working
// copy can then remove conflicts and references from the original snapshot.
// Copy the string arrays directly to retain both traversal orders in linear time.
function copyRelationships(index: UuidMap): UuidMap {
  return cloneDeepWith(index, (value) => (Array.isArray(value) ? value.slice() : undefined))
}

export class ImmutablePayloadCollection<
  P extends FullyFormedPayloadInterface = FullyFormedPayloadInterface,
> extends PayloadCollection<P> {
  public get payloads(): P[] {
    return this.all()
  }

  /** We don't use a constructor for this because we don't want the constructor to have
   * side-effects, such as calling collection.set(). */
  static WithPayloads<T extends FullyFormedPayloadInterface>(payloads: T[] = []): ImmutablePayloadCollection<T> {
    const collection = new ImmutablePayloadCollection<T>()
    if (payloads.length > 0) {
      collection.set(payloads)
    }

    Object.freeze(collection)
    return collection
  }

  static FromCollection<T extends FullyFormedPayloadInterface>(
    collection: PayloadCollection<T>,
  ): ImmutablePayloadCollection<T> {
    const mapCopy = Object.freeze(Object.assign({}, collection.map))
    const typedMapCopy = Object.freeze(collection.typedMap)
    const referenceMapCopy = Object.freeze(copyRelationships(collection.referenceMap)) as UuidMap
    const conflictMapCopy = Object.freeze(copyRelationships(collection.conflictMap)) as UuidMap

    const result = new ImmutablePayloadCollection<T>(true, mapCopy, typedMapCopy, referenceMapCopy, conflictMapCopy)

    Object.freeze(result)

    return result
  }

  mutableCopy(): PayloadCollection<P> {
    const mapCopy = Object.assign({}, this.map)
    const typedMapCopy = this.typedMap
    const referenceMapCopy = copyRelationships(this.referenceMap)
    const conflictMapCopy = copyRelationships(this.conflictMap)
    const result = new PayloadCollection(true, mapCopy, typedMapCopy, referenceMapCopy, conflictMapCopy)
    return result
  }
}
