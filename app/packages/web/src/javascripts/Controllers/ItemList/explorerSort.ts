import type { ListableContentItem } from '@/Components/ContentListView/Types/ListableContentItem'

export type ExplorerColumn = 'title' | 'tags' | 'type' | 'modified' | 'created'
export type ExplorerSort = {
  column: ExplorerColumn
  descending: boolean
  value: (item: ListableContentItem) => string | number
  locale: string
}

export function orderExplorerItems(items: ListableContentItem[], sort?: ExplorerSort) {
  if (!sort) {
    return items
  }
  const collator = new Intl.Collator(sort.locale, { numeric: true, sensitivity: 'base' })
  // Resolve relationships and localized editor names once per item, never inside the comparator.
  return items
    .map((item) => ({ item, key: sort.value(item) }))
    .sort((a, b) => {
      if (!!a.item.pinned !== !!b.item.pinned) {
        return a.item.pinned ? -1 : 1
      }
      const order =
        typeof a.key === 'number' && typeof b.key === 'number'
          ? a.key - b.key
          : collator.compare(String(a.key), String(b.key))
      return sort.descending ? -order : order
    })
    .map((entry) => entry.item)
}
