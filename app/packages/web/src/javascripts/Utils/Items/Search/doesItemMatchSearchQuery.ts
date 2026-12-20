import { DecryptedItemInterface, ItemContent, isNote, isTag } from '@standardrednotes/snjs'
import { WebApplicationInterface } from '@standardrednotes/ui-services'

export function getItemTitleInContextOfLinkBubble(
  item: DecryptedItemInterface<ItemContent>,
  application?: WebApplicationInterface,
) {
  if (item.title) {
    return item.title
  }
  return isNote(item) && !item.protected && !application?.protections.requiresPasscode(item) ? item.preview_plain : ''
}

function getItemSearchableString(item: DecryptedItemInterface<ItemContent>, application: WebApplicationInterface) {
  if (isNote(item)) {
    if (item.title.length > 0) {
      return item.title
    } else if (!item.protected && !application.protections.requiresPasscode(item)) {
      return item.preview_plain
    }
  } else if (isTag(item)) {
    return application.items.getTagLongTitle(item)
  }

  return item.title ?? ''
}

export function doesItemMatchSearchQuery(
  item: DecryptedItemInterface<ItemContent>,
  searchQuery: string,
  application: WebApplicationInterface,
) {
  const title = getItemSearchableString(item, application).toLowerCase()
  const matchesQuery = title.includes(searchQuery.toLowerCase())
  const isArchivedOrTrashed = item.archived || item.trashed
  const isValidSearchResult = matchesQuery && !isArchivedOrTrashed

  return isValidSearchResult
}
