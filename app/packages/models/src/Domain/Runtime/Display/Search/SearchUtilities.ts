import { ContentType } from '@standardnotes/domain-core'
import { SNTag } from '../../../Syncable/Tag'
import { FolderContentType, requiresItemPasscode } from '../../../Syncable/Folder'
import { SearchableItem } from './SearchableItem'
import { ReferenceLookupCollection, ItemFilter, SearchQuery, SearchableDecryptedItem } from './Types'

export function itemPassesFilters(item: SearchableDecryptedItem, filters: ItemFilter[]) {
  for (const filter of filters) {
    if (!filter(item)) {
      return false
    }
  }
  return true
}

export function isItemPasscodeProtectedInCollection(
  item: SearchableDecryptedItem,
  collection: ReferenceLookupCollection,
): boolean {
  return requiresItemPasscode(
    item,
    (candidate) => collection.elementsReferencingElement(candidate, FolderContentType),
    (uuid) => collection.findDecrypted?.(uuid),
  )
}

export function itemMatchesQuery(
  item: SearchableDecryptedItem,
  searchQuery: SearchQuery,
  collection: ReferenceLookupCollection,
): boolean {
  return createSearchFilter(searchQuery, collection)(item)
}

/** Compile once per list refresh. Never retain decrypted bodies or protection decisions. */
export function createSearchFilter(search: SearchQuery, collection: ReferenceLookupCollection): ItemFilter {
  if (!search.query) {
    return () => true
  }
  const query = search.query.toLowerCase()
  const phrase = stringBetweenQuotes(query)
  const uuid = !phrase && stringIsUuid(query)
  const words = phrase ? [phrase] : query.split(' ').filter(Boolean)
  const matches = (value: string | undefined) => {
    if (!value) {
      return false
    }
    const normalized = value.toLowerCase()
    return words.every((word) => normalized.includes(word))
  }
  const tagMatches = (tag: SNTag) =>
    uuid ? tag.uuid === query : matches(tag.title) || matches(searchableBodyForItem(tag))

  return (item) => {
    if (uuid) {
      // Preserve direct ID matching for passcode items and the existing protected-note policy.
      if (
        item.uuid === query &&
        (!item.protected || search.includeProtectedNoteText || isItemPasscodeProtectedInCollection(item, collection))
      ) {
        return true
      }
    } else if (
      matches(item.title) ||
      ((!item.protected || search.includeProtectedNoteText) &&
        !isItemPasscodeProtectedInCollection(item, collection) &&
        matches(searchableBodyForItem(item)))
    ) {
      return true
    }
    if (search.shouldCheckForSomeTagMatches === false) {
      return false
    }
    const tags = collection.elementsReferencingElement(item, ContentType.TYPES.Tag) as SNTag[]
    return tags.some(tagMatches)
  }
}

/**
 * Standard Red Notes: the body string the substring matcher should search.
 *
 * Normally this is the note's decrypted `text`. With lazy-decrypt enabled a cold
 * "lite" note has `text === ''` (its body was stripped from memory), so we fall
 * back to the always-resident preview (`preview_plain`, or `preview_html` with
 * tags stripped) so the note still matches on its preview with zero decrypt.
 * When `text` is present (flag off, or note already hydrated) behavior is
 * identical — the full body is matched and the preview fallback is unused.
 *
 * Exported because every OTHER filter that narrows the same list must use the same
 * body, or the two disagree: a note the substring matcher admitted on its preview
 * would then be dropped by the second filter for having an empty body, and would
 * reappear only once something else happened to hydrate it.
 */
export function searchableBodyForItem(item: SearchableItem): string | undefined {
  if (item.text && item.text.length > 0) {
    return item.text
  }
  if (item.preview_plain && item.preview_plain.length > 0) {
    return item.preview_plain
  }
  if (item.preview_html && item.preview_html.length > 0) {
    return item.preview_html.replace(/<[^>]*>/g, ' ')
  }
  return item.text
}

function stringBetweenQuotes(text: string) {
  const matches = text.match(/"(.*?)"/)
  return matches ? matches[1] : null
}

function stringIsUuid(text: string) {
  const matches = text.match(/\b[0-9a-f]{8}\b-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-\b[0-9a-f]{12}\b/)
  return matches ? true : false
}
