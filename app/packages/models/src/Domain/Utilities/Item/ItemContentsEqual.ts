import { isEqual } from 'lodash'
import { omitInPlace } from '@standardrednotes/utils'
import { ItemContent } from '../../Abstract/Content/ItemContent'
import { DefaultAppDomain } from '../../Abstract/Item/Types/DefaultAppDomain'
import { AppDataField } from '../../Abstract/Item/Types/AppDataField'

export function ItemContentsEqual<C extends ItemContent = ItemContent>(
  leftContent: C,
  rightContent: C,
  keysToIgnore: (keyof C)[],
  appDataKeysToIgnore: AppDataField[],
) {
  const left = comparableContent(leftContent, keysToIgnore, appDataKeysToIgnore)
  const right = comparableContent(rightContent, keysToIgnore, appDataKeysToIgnore)
  return isEqual(left, right)
}

// References are a separate top-level field. Compare them separately so a
// differing body never requires a second sort, deep copy and serialization.
export function compareConflictContent(
  leftContent: ItemContent,
  rightContent: ItemContent,
  keysToIgnore: (keyof ItemContent)[],
  appDataKeysToIgnore: AppDataField[],
): 'equal' | 'references' | 'different' {
  const left = comparableContent(leftContent, keysToIgnore, appDataKeysToIgnore)
  const right = comparableContent(rightContent, keysToIgnore, appDataKeysToIgnore)
  const leftRefs = left.references
  const rightRefs = right.references
  delete left.references
  delete right.references
  if (!isEqual(left, right)) {
    return 'different'
  }
  return isEqual(leftRefs, rightRefs) ? 'equal' : 'references'
}

function comparableContent<C extends ItemContent>(
  content: C,
  keysToIgnore: (keyof C)[],
  appDataKeysToIgnore: AppDataField[],
): Partial<C> {
  // Only these levels are edited. Leave large bodies, arrays and nested metadata
  // shared and compare structurally so object insertion order cannot cause a fork.
  const copy: Partial<C> = { ...content }
  if (copy.appData) {
    const domainData = { ...copy.appData[DefaultAppDomain] }
    omitInPlace(domainData, appDataKeysToIgnore)
    /**
     * We don't want to disqualify comparison if one object contains an empty domain object
     * and the other doesn't contain a domain object. This can happen if you create an item
     * without setting dirty, which means it won't be initialized with a client_updated_at
     */
    if (!Object.keys(domainData).length && Object.keys(copy.appData).length === 1) {
      delete copy.appData
    } else {
      copy.appData = { ...copy.appData, [DefaultAppDomain]: domainData }
    }
  }
  omitInPlace<Partial<C>>(copy, keysToIgnore)

  return copy
}
