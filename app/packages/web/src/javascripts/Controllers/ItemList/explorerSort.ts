import type { ListableContentItem } from '@/Components/ContentListView/Types/ListableContentItem'

export type ExplorerColumn = 'title' | 'tags' | 'type' | 'modified' | 'created' | 'pinned' | 'protected' | 'id'
export type ExplorerSort = {
  column: ExplorerColumn
  descending: boolean
  value: (item: ListableContentItem) => string | number
  locale: string
}

export const LARGE_LIST = 16384

type Entry = { item: ListableContentItem; key: string | number }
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

// Only return rows that passed the live visibility filters. Rank IDs can
// include hidden notes and stale matches. Unranked rows keep model order.
export function orderByExplorerRank<T extends { uuid: string }>(items: T[], ids: readonly string[]) {
  if (!ids.length || !items.length) {
    return items
  }
  // A folder or operator can leave only a handful of visible matches in
  // a vault-wide hit list. Bound temporary storage by those visible rows.
  if (ids.length > items.length * 2) {
    const remaining = new Map<string, T>()
    for (const item of items) {
      remaining.set(item.uuid, item)
    }
    // Duplicate rows need the stable fallback below. For duplicate hits,
    // the last occurrence determines rank, so consume matches backwards.
    if (remaining.size === items.length) {
      const result: T[] = []
      for (let i = ids.length - 1; i >= 0 && remaining.size; i--) {
        const row = remaining.get(ids[i])
        if (row) {
          result.push(row)
          remaining.delete(ids[i])
        }
      }
      result.reverse()
      for (const row of remaining.values()) {
        result.push(row)
      }
      return result
    }
  }
  const rank = new Map<string, number>()
  for (let i = 0; i < ids.length; i++) {
    rank.set(ids[i], i)
  }
  const slots = new Array<T | undefined>(ids.length)
  const tail: T[] = []
  for (const item of items) {
    const index = rank.get(item.uuid)
    if (index === undefined) {
      tail.push(item)
    } else if (slots[index]) {
      // Preserve duplicate visible rows if a nonstandard source provides them.
      return items.slice().sort((a, b) => (rank.get(a.uuid) ?? ids.length) - (rank.get(b.uuid) ?? ids.length))
    } else {
      slots[index] = item
    }
  }
  const result: T[] = []
  for (const row of slots) {
    if (row) {
      result.push(row)
    }
  }
  for (const row of tail) {
    result.push(row)
  }
  return result
}

// Yield a task, not just a microtask. Input, painting and incoming sync can run
// between slices. A background tab must make progress without animation frames.
export function yieldListWork(): Promise<void> {
  // Repeated scheduler.yield continuations can outrank ordinary timers for
  // an entire multi-pass merge. Queue a normal task so debounced searches run.
  const scheduler = (globalThis as { scheduler?: { postTask?: (task: () => void) => Promise<void> } }).scheduler
  return scheduler?.postTask?.(() => undefined) ?? new Promise((resolve) => setTimeout(resolve, 0))
}

// Stable merge of short native-sort runs. Resolve each localized key once on
// the main thread (tag relationships and editor metadata are not cloneable).
export async function orderLargeExplorerItems(
  items: ListableContentItem[],
  requestedSort: ExplorerSort,
  current: () => boolean,
  pause = yieldListWork,
  cache?: ExplorerOrderCache,
  background?: (
    keys: (string | number)[],
    pins: Uint8Array,
    sort: ExplorerSort,
  ) => Promise<{ source: Uint32Array; width: number } | undefined>,
) {
  if (!current()) {
    return
  }
  // Keep the cache independent of a caller reusing its sort control object.
  const sort = { ...requestedSort }
  const count = items.length
  const keys = new Array<string | number>(count)
  const pins = new Uint8Array(count)
  let deadline = performance.now() + 6
  const resume = async () => {
    await pause()
    deadline = performance.now() + 6
    return current()
  }
  const previous = cache?.sort?.column === sort.column && cache.sort.locale === sort.locale ? cache : undefined
  const reversing = previous?.sort && previous.sort.descending !== sort.descending
  const oldKeys = previous?.keys
  const oldPins = previous?.pins
  const oldOrder = previous?.order
  let unchanged = oldOrder?.length === count
  for (let i = 0; i < count; i++) {
    keys[i] = sort.value(items[i])
    pins[i] = Number(!!items[i].pinned)
    if (unchanged && (keys[i] !== oldKeys?.[i] || pins[i] !== oldPins?.[i])) {
      unchanged = false
    }
    if ((i & 255) === 255 && performance.now() >= deadline && !(await resume())) {
      return
    }
  }
  let order = unchanged && !reversing ? oldOrder : undefined
  if (!order) {
    let collate: Intl.Collator['compare'] | undefined
    const compareKeys = (a: number, b: number) => {
      if (sort.column !== 'pinned' && pins[a] !== pins[b]) {
        return pins[b] - pins[a]
      }
      const x = keys[a],
        y = keys[b]
      if (x === y) {
        return 0
      }
      const diff =
        typeof x === 'number' && typeof y === 'number'
          ? x - y
          : (collate ??= new Intl.Collator(sort.locale, { numeric: true, sensitivity: 'base' }).compare)(
              String(x),
              String(y),
            )
      return sort.descending ? -diff : diff
    }
    const compare = (a: number, b: number) => compareKeys(a, b) || a - b
    // Reverse groups, preserving source order inside equal keys and keeping
    // pinned and ordinary rows in separate partitions.
    if (reversing && unchanged && oldOrder) {
      order = new Uint32Array(count)
      let start = 0,
        out = 0
      while (start < count) {
        let end = start + 1
        while (end < count && (sort.column === 'pinned' || pins[oldOrder[end]] === pins[oldOrder[start]])) {
          end++
        }
        let group = end
        for (let i = end - 1; i >= start; i--) {
          if (i === start || compareKeys(oldOrder[i - 1], oldOrder[i]) !== 0) {
            for (let j = i; j < group; j++) {
              order[out++] = oldOrder[j]
            }
            group = i
          }
          if ((i & 511) === 0 && performance.now() >= deadline && !(await resume())) {
            return
          }
        }
        start = end
      }
    }
    // Reuse a monotone subsequence of source positions. It stays sorted even
    // for equivalent localized keys because source-order ties never reverse.
    // A rename, pin, insertion or move usually leaves just one row to insert.
    if (!reversing && oldOrder && oldKeys && oldPins && Math.abs(oldOrder.length - count) <= 128) {
      const match = (i: number, j: number) => keys[i] === oldKeys[j] && pins[i] === oldPins[j]
      const remap = new Uint32Array(oldOrder.length)
      const pending: number[] = []
      let i = 0,
        j = 0,
        skips = 0
      while (i < count && j < oldOrder.length && pending.length + skips <= 128) {
        if (match(i, j)) {
          remap[j++] = ++i
        } else if (match(i + 1, j)) {
          pending.push(i++)
        } else if (match(i, j + 1)) {
          j++
          skips++
        } else {
          pending.push(i++)
          j++
          skips++
        }
        if (((i + j) & 2046) === 0 && performance.now() >= deadline && !(await resume())) {
          return
        }
      }
      if (pending.length + skips + count - i + oldOrder.length - j <= 128) {
        while (i < count) {
          pending.push(i++)
        }
        order = new Uint32Array(count)
        let size = 0
        for (let k = 0; k < oldOrder.length; k++) {
          const next = remap[oldOrder[k]]
          if (next) {
            order[size++] = next - 1
          }
          if ((k & 2047) === 2047 && performance.now() >= deadline && !(await resume())) {
            return
          }
        }
        // Insert from right to left, moving each retained range only once.
        pending.sort(compare)
        for (let k = pending.length - 1; k >= 0; k--) {
          let lo = 0,
            hi = size
          const row = pending[k]
          while (lo < hi) {
            const mid = (lo + hi) >>> 1
            if (compare(order[mid], row) < 0) {
              lo = mid + 1
            } else {
              hi = mid
            }
          }
          order.copyWithin(lo + k + 1, lo, size)
          order[lo + k] = row
          size = lo
        }
      }
    }
    // Metadata often has only a handful of distinct values. Sort their
    // representatives once and scatter rows in source order. Bound the
    // dictionary so diverse tag combinations fall back to the worker.
    if (!order && count >= LARGE_LIST && ['type', 'tags', 'protected', 'pinned'].includes(sort.column)) {
      type Bucket = { first: number; count: number; next: number }
      const groups: Bucket[] = []
      const partitions = [new Map<string | number, Bucket>(), new Map<string | number, Bucket>()]
      const partition = (i: number) => partitions[sort.column === 'pinned' ? 0 : pins[i]]
      const maxGroups = 128
      for (let i = 0; i < count; i++) {
        const map = partition(i)
        let group = map.get(keys[i])
        if (!group) {
          group = { first: i, count: 0, next: 0 }
          groups.push(group)
          if (groups.length > maxGroups) {
            break
          }
          map.set(keys[i], group)
        }
        group.count++
        if ((i & 511) === 511 && performance.now() >= deadline && !(await resume())) {
          return
        }
      }
      if (groups.length <= maxGroups) {
        groups.sort((a, b) => compareKeys(a.first, b.first))
        let offset = 0
        let previousGroup: Bucket | undefined
        for (const group of groups) {
          // Collation can equate different spellings. Share one insertion
          // cursor so their interleaved source order survives in either direction.
          if (previousGroup && compareKeys(previousGroup.first, group.first) === 0) {
            partition(group.first).set(keys[group.first], previousGroup)
          } else {
            group.next = offset
            previousGroup = group
          }
          offset += group.count
        }
        order = new Uint32Array(count)
        for (let i = 0; i < count; i++) {
          const group = partition(i).get(keys[i])!
          order[group.next++] = i
          if ((i & 1023) === 1023 && performance.now() >= deadline && !(await resume())) {
            return
          }
        }
      }
    }
    if (!order) {
      const runs = background ? await background(keys, pins, sort) : undefined
      if (!current()) {
        return
      }
      const runSize = runs?.width ?? 512
      let source = runs?.source ?? new Uint32Array(count)
      let target: Uint32Array = new Uint32Array(count)
      for (let start = runs ? count : 0; start < count; start += runSize) {
        const end = Math.min(start + runSize, count)
        for (let i = start; i < end; i++) {
          source[i] = i
        }
        source.subarray(start, end).sort(compare)
        if (performance.now() >= deadline && !(await resume())) {
          return
        }
      }
      for (let width = runSize; width < count; width *= 2) {
        for (let start = 0; start < count; start += width * 2) {
          const middle = Math.min(start + width, count),
            end = Math.min(start + 2 * width, count)
          if (middle === end || compare(source[middle - 1], source[middle]) <= 0) {
            target.set(source.subarray(start, end), start)
            continue
          }
          let left = start,
            right = middle
          for (let i = start; i < end; i++) {
            target[i] =
              right === end || (left < middle && compare(source[left], source[right]) <= 0)
                ? source[left++]
                : source[right++]
            if ((i & 511) === 511 && performance.now() >= deadline && !(await resume())) {
              return
            }
          }
        }
        const swap = source
        source = target
        target = swap
      }
      order = source
    }
  }
  const sorted = new Array<ListableContentItem>(count)
  for (let i = 0; i < count; i++) {
    sorted[i] = items[order[i]]
    if ((i & 2047) === 2047 && performance.now() >= deadline && !(await resume())) {
      return
    }
  }
  if (!current()) {
    return
  }
  if (cache && (!unchanged || reversing)) {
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

// Group equal scores in source order. Large queries typically have only a
// handful of distinct scores. Avoid creating a scored copy of every document.
export async function rankLargeExplorerItems<T>(
  items: T[],
  score: (row: T) => number,
  current: () => boolean,
  pause = yieldListWork,
) {
  const groups = new Map<number, T[]>()
  let deadline = performance.now() + 6
  for (let i = 0; i < items.length; i++) {
    const row = items[i]
    const value = score(row)
    const group = groups.get(value)
    if (group) {
      group.push(row)
    } else {
      groups.set(value, [row])
    }
    if ((i & 63) === 63 && performance.now() >= deadline) {
      await pause()
      if (!current()) {
        return
      }
      deadline = performance.now() + 6
    }
  }
  if (!current()) {
    return
  }
  if (!groups.size || (groups.size === 1 && groups.has(0))) {
    return null
  }
  const result: T[] = []
  for (const key of [...groups.keys()].sort((a, b) => b - a)) {
    for (const row of groups.get(key)!) {
      result.push(row)
    }
  }
  return result
}
