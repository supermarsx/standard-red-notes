import { naturalSort, ContentType, FolderContentType } from '@standardrednotes/snjs'
import { createLinkFromItem } from './createLinkFromItem'
import { doesItemMatchSearchQuery } from './doesItemMatchSearchQuery'
import { isSearchResultAlreadyLinkedToItem } from './isSearchResultAlreadyLinkedToItem'
import { isSearchResultExistingTag } from './isSearchResultExistingTag'
import { ItemLink } from './ItemLink'
import { LinkableItem } from './LinkableItem'
import { WebApplicationInterface } from '@standardrednotes/ui-services'

const MaxLinkedResults = 50

// Match naturalSort's numeric title order. With short result lists, discard
// worse candidates immediately and insert after ties to preserve input order.
const titleOrder = typeof Intl !== 'undefined' ? new Intl.Collator('en', { numeric: true }) : undefined

function offerMatch(group: LinkableItem[], item: LinkableItem, limit: number) {
  if (!titleOrder || limit > 64) {
    group.push(item)
    return
  }
  if (group.length === limit && titleOrder.compare(String(item.title), String(group[limit - 1].title)) >= 0) {
    return
  }
  let low = 0
  let high = group.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (titleOrder.compare(String(item.title), String(group[mid].title)) < 0) {
      high = mid
    } else {
      low = mid + 1
    }
  }
  group.splice(low, 0, item)
  if (group.length > limit) {
    group.pop()
  }
}

function resultLimitForSearchQuery(query: string): number {
  const limitPerContentType = 10
  return Math.max(limitPerContentType, query.length * 3)
}

export function getLinkingSearchResults(
  searchQuery: string,
  application: WebApplicationInterface,
  activeItem?: LinkableItem,
  options: {
    contentType?: string
    returnEmptyIfQueryEmpty?: boolean
    /**
     * Offer folders alongside tags/notes/files. Opt-in, because the other consumers of
     * this function embed whatever is picked into the note body (the SuperEditor
     * `@`-mention plugin dispatches INSERT_BUBBLE_COMMAND) and a folder is a location,
     * not something to embed.
     */
    includeFolders?: boolean
  } = { returnEmptyIfQueryEmpty: true },
): {
  linkedResults: ItemLink<LinkableItem>[]
  linkedItems: LinkableItem[]
  unlinkedItems: LinkableItem[]
  shouldShowCreateTag: boolean
} {
  let unlinkedItems: LinkableItem[] = []
  let linkedItems: LinkableItem[] = []
  const linkedResults: ItemLink<LinkableItem>[] = []
  let shouldShowCreateTag = false

  const defaultReturnValue = {
    linkedResults,
    unlinkedItems,
    linkedItems,
    shouldShowCreateTag,
  }

  if (!activeItem) {
    return defaultReturnValue
  }

  if (!searchQuery.length && options.returnEmptyIfQueryEmpty) {
    return defaultReturnValue
  }

  const searchableContentTypes = [ContentType.TYPES.Note, ContentType.TYPES.File, ContentType.TYPES.Tag]

  if (options.includeFolders) {
    searchableContentTypes.push(FolderContentType)
  }

  // Title collation is expensive on large libraries. Filtering first preserves
  // stable tie order and still applies the per-type limits after sorting.
  const matches = application.items
    .getItems(searchableContentTypes)
    .filter(
      (item) =>
        item.uuid !== activeItem.uuid &&
        (!options.contentType || item.content_type === options.contentType) &&
        (!searchQuery.length || doesItemMatchSearchQuery(item, searchQuery, application)),
    )
  const limit = options.contentType == null ? resultLimitForSearchQuery(searchQuery) : Infinity
  const groups = new Map<string, LinkableItem[]>([
    [FolderContentType, []],
    [ContentType.TYPES.Tag, []],
    [ContentType.TYPES.Note, []],
    [ContentType.TYPES.File, []],
  ])
  for (const item of matches) {
    if (isSearchResultAlreadyLinkedToItem(item, activeItem)) {
      linkedItems.push(item)
      continue
    }
    const group = groups.get(item.content_type)
    if (group) {
      offerMatch(group, item, limit)
    }
  }

  linkedItems = naturalSort(linkedItems, 'title')
  for (const item of linkedItems.slice(0, MaxLinkedResults)) {
    linkedResults.push(createLinkFromItem(item, 'linked'))
  }

  // Group insertion order keeps folders first, then tags, notes and files.
  unlinkedItems = [...groups.values()].flatMap((group) => {
    return titleOrder && limit <= 64 ? group : naturalSort(group, 'title').slice(0, limit)
  })

  shouldShowCreateTag =
    !linkedResults.find((link) => isSearchResultExistingTag(link.item, searchQuery)) &&
    !unlinkedItems.find((item) => isSearchResultExistingTag(item, searchQuery))

  return {
    linkedResults,
    linkedItems,
    unlinkedItems,
    shouldShowCreateTag,
  }
}
