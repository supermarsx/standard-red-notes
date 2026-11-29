import { ContentType } from '@standardnotes/domain-core'
import { SNTag } from '../../../Syncable/Tag'
import { FolderContentType, requiresItemPasscode } from '../../../Syncable/Folder'
import { SearchableItem } from './SearchableItem'
import { ReferenceLookupCollection, ItemFilter, SearchQuery, SearchableDecryptedItem } from './Types'

enum MatchResult {
  None = 0,
  Title = 1,
  Text = 2,
  TitleAndText = Title + Text,
  Uuid = 5,
}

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
  itemToMatch: SearchableDecryptedItem,
  searchQuery: SearchQuery,
  collection: ReferenceLookupCollection,
): boolean {
  const shouldCheckForSomeTagMatches = searchQuery.shouldCheckForSomeTagMatches ?? true
  const itemTags = collection.elementsReferencingElement(itemToMatch, ContentType.TYPES.Tag) as SNTag[]
  const someTagsMatches =
    shouldCheckForSomeTagMatches &&
    itemTags.some((tag) => matchResultForStringQuery(tag, searchQuery.query) !== MatchResult.None)

  if (searchQuery.query && isItemPasscodeProtectedInCollection(itemToMatch, collection)) {
    return (
      matchResultForStringQuery({ uuid: itemToMatch.uuid, title: itemToMatch.title }, searchQuery.query) !==
        MatchResult.None || someTagsMatches
    )
  }

  if (itemToMatch.protected && !searchQuery.includeProtectedNoteText) {
    const match = matchResultForStringQuery(itemToMatch, searchQuery.query)
    return match === MatchResult.Title || match === MatchResult.TitleAndText || someTagsMatches
  }

  return matchResultForStringQuery(itemToMatch, searchQuery.query) !== MatchResult.None || someTagsMatches
}

function matchResultForStringQuery(item: SearchableItem, searchString: string): MatchResult {
  if (searchString.length === 0) {
    return MatchResult.TitleAndText
  }

  const title = item.title?.toLowerCase()
  const text = searchableBodyForItem(item)?.toLowerCase()
  const lowercaseText = searchString.toLowerCase()
  const words = lowercaseText.split(' ')
  const quotedText = stringBetweenQuotes(lowercaseText)

  if (quotedText) {
    return (
      (title?.includes(quotedText) ? MatchResult.Title : MatchResult.None) +
      (text?.includes(quotedText) ? MatchResult.Text : MatchResult.None)
    )
  }

  if (stringIsUuid(lowercaseText)) {
    return item.uuid === lowercaseText ? MatchResult.Uuid : MatchResult.None
  }

  const matchesTitle =
    title &&
    words.every((word) => {
      return title.indexOf(word) >= 0
    })

  const matchesBody =
    text &&
    words.every((word) => {
      return text.indexOf(word) >= 0
    })

  return (matchesTitle ? MatchResult.Title : 0) + (matchesBody ? MatchResult.Text : 0)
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
