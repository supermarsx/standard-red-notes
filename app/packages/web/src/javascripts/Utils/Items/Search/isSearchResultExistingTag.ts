import { DecryptedItemInterface, ItemContent, ContentType } from '@standardrednotes/snjs'

export function isSearchResultExistingTag(result: DecryptedItemInterface<ItemContent>, searchQuery: string) {
  return result.content_type === ContentType.TYPES.Tag && result.title === searchQuery
}
