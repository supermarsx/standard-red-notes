import type { ListableContentItem } from '../Types/ListableContentItem'

/** The daily list owns this index. Months only look up their displayed dates. */
export type ItemsByDate = Readonly<Record<string, readonly ListableContentItem[]>>
