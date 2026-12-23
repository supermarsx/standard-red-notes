import type { ListableContentItem } from '@/Components/ContentListView/Types/ListableContentItem'

export type ExplorerColumn = 'title' | 'tags' | 'type' | 'modified' | 'created' | 'pinned' | 'protected' | 'id'
export type ExplorerSort = {
  column: ExplorerColumn
  descending: boolean
  value: (item: ListableContentItem) => string | number
  locale: string
}

export const LARGE_LIST = 16384

type Entry = { item: ListableContentItem; key: string | number; position?: number }
export type ExplorerOrderCache = {
  sort?: ExplorerSort
  keys?: (string | number)[]
  pins?: Uint8Array
  order?: Uint32Array
}
function comparator(sort: ExplorerSort) {
  const collator = new Intl.Collator(sort.locale, { numeric: true, sensitivity: 'base' })
  return (a: Entry, b: Entry) => {
    if (sort.column !== 'pinned' && !!a.item.pinned !== !!b.item.pinned) {
      return a.item.pinned ? -1 : 1
    }
    const order =
      typeof a.key === 'number' && typeof b.key === 'number'
        ? a.key - b.key
        : collator.compare(String(a.key), String(b.key))
    return sort.descending ? -order : order
  }
}

export function orderExplorerItems(items: ListableContentItem[], sort?: ExplorerSort) {
  if (!sort) {
    return items
  }
  return items
    .map((item) => ({ item, key: sort.value(item) }))
    .sort(comparator(sort))
    .map((entry) => entry.item)
}

// Yield a task, not just a microtask. Input, painting and incoming sync can run
// between slices. A background tab must make progress without animation frames.
export function yieldListWork(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler
  return scheduler?.yield?.() ?? new Promise((resolve) => setTimeout(resolve, 0))
}

// Stable merge of short native-sort runs. Resolve each localized key once on
// the main thread (tag relationships and editor metadata are not cloneable).
export async function orderLargeExplorerItems(
  items: ListableContentItem[],
  sort: ExplorerSort,
  current: () => boolean,
  pause = yieldListWork,
  cache?: ExplorerOrderCache,
) {
  const compare = comparator(sort)
  const count = items.length
  const runSize = 512
  // A body edit often leaves every sort key unchanged. Reuse the permutation,
  // never old note objects. Reading keys again catches changes to tag names.
  const keys = new Array<string | number>(count)
  const pins = new Uint8Array(count)
  let deadline = performance.now() + 6
  let reuse = cache?.sort === sort && cache.order?.length === count
  for (let i = 0; i < count; i++) {
    keys[i] = sort.value(items[i])
    pins[i] = Number(!!items[i].pinned)
    if (reuse && (keys[i] !== cache?.keys?.[i] || pins[i] !== cache?.pins?.[i])) {
      reuse = false
    }
    if ((i & 255) === 255 && performance.now() >= deadline) {
      await pause()
      if (!current()) {
        return
      }
      deadline = performance.now() + 6
    }
  }
  if (reuse && cache?.order) {
    const order = cache.order
    return items.map((_, i) => items[order[i]])
  }
  let source = new Array<Entry>(count)
  let target = new Array<Entry>(count)
  for (let start = 0; start < count; start += runSize) {
    const run = items
      .slice(start, start + runSize)
      .map((item, i) => ({ item, key: keys[start + i], position: start + i }))
      .sort(compare)
    for (let i = 0; i < run.length; i++) {
      source[start + i] = run[i]
    }
    if (performance.now() >= deadline) {
      await pause()
      if (!current()) {
        return
      }
      deadline = performance.now() + 6
    }
  }
  for (let width = runSize; width < count; width *= 2) {
    for (let start = 0; start < count; start += width * 2) {
      const middle = Math.min(start + width, count)
      const end = Math.min(start + width * 2, count)
      let left = start
      let right = middle
      for (let i = start; i < end; i++) {
        target[i] =
          right === end || (left < middle && compare(source[left], source[right]) <= 0)
            ? source[left++]
            : source[right++]
        if ((i & 511) === 511 && performance.now() >= deadline) {
          await pause()
          if (!current()) {
            return
          }
          deadline = performance.now() + 6
        }
      }
    }
    const swap = source
    source = target
    target = swap
  }
  const order = new Uint32Array(count)
  const sorted = new Array<ListableContentItem>(count)
  for (let i = 0; i < count; i++) {
    order[i] = source[i].position!
    sorted[i] = source[i].item
    if ((i & 1023) === 1023 && performance.now() >= deadline) {
      await pause()
      if (!current()) {
        return
      }
      deadline = performance.now() + 6
    }
  }
  if (cache) {
    Object.assign(cache, { sort, keys, pins, order })
  }
  return sorted
}

export async function filterLargeExplorerItems(
  items: ListableContentItem[],
  matches: (item: ListableContentItem) => boolean,
  current: () => boolean,
) {
  const result: ListableContentItem[] = []
  let deadline = performance.now() + 6
  for (let i = 0; i < items.length; i++) {
    if (matches(items[i])) {
      result.push(items[i])
    }
    if ((i & 63) === 63 && performance.now() >= deadline) {
      await yieldListWork()
      if (!current()) {
        return
      }
      deadline = performance.now() + 6
    }
  }
  return result
}
