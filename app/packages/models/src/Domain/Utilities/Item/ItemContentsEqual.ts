import { omitInPlace, sortedCopy } from '@standardnotes/utils'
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
  return JSON.stringify(left) === JSON.stringify(right)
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
  if (JSON.stringify(left) !== JSON.stringify(right)) {
    return 'different'
  }
  return JSON.stringify(leftRefs) === JSON.stringify(rightRefs) ? 'equal' : 'references'
}

function comparableContent<C extends ItemContent>(
  content: C,
  keysToIgnore: (keyof C)[],
  appDataKeysToIgnore: AppDataField[],
): Partial<C> {
  /* Create copies of objects before running omit as not to modify source values directly. */
  const copy: Partial<C> = sortedCopy(content)
  if (copy.appData) {
    const domainData = copy.appData[DefaultAppDomain]
    omitInPlace(domainData, appDataKeysToIgnore)
    /**
     * We don't want to disqualify comparison if one object contains an empty domain object
     * and the other doesn't contain a domain object. This can happen if you create an item
     * without setting dirty, which means it won't be initialized with a client_updated_at
     */
    if (domainData) {
      if (Object.keys(domainData).length === 0) {
        delete copy.appData
      }
    } else {
      delete copy.appData
    }
  }
  omitInPlace<Partial<C>>(copy, keysToIgnore)

  return copy
}
