type Entry<T> = { key: string; value: T; deadline: number; order: number; index: number }

/** Indexed min-heap. Renewals update one node, never retaining stale deadlines.
 * Equal deadlines retain Map insertion order for control-budget eviction. */
export class DeadlineMap<T> {
  private readonly heap: Entry<T>[] = []
  private readonly entries = new Map<string, Entry<T>>()
  private sequence = 0

  get size(): number {
    return this.heap.length
  }

  get(key: string): T | undefined {
    return this.entries.get(key)?.value
  }

  first(): Readonly<Entry<T>> | undefined {
    return this.heap[0]
  }

  set(key: string, value: T, deadline: number): void {
    const existing = this.entries.get(key)
    if (existing) {
      existing.value = value
      if (existing.deadline !== deadline) {
        existing.deadline = deadline
        this.repair(existing)
      }
      return
    }
    const entry = { key, value, deadline, order: this.sequence++, index: this.heap.length }
    this.entries.set(key, entry)
    this.heap.push(entry)
    this.repair(entry)
  }

  delete(key: string): void {
    const entry = this.entries.get(key)
    if (!entry) {
      return
    }
    this.entries.delete(key)
    const last = this.heap.pop()!
    if (last !== entry) {
      last.index = entry.index
      this.repair(last)
    }
  }

  clear(): void {
    this.entries.clear()
    this.heap.length = 0
  }

  private before(a: Entry<T>, b: Entry<T>): boolean {
    return a.deadline < b.deadline || (a.deadline === b.deadline && a.order < b.order)
  }

  private repair(entry: Entry<T>): void {
    let i = entry.index
    while (i > 0) {
      const parent = this.heap[Math.floor((i - 1) / 2)]
      if (!this.before(entry, parent)) {
        break
      }
      const next = parent.index
      this.heap[i] = parent
      parent.index = i
      i = next
    }
    while (2 * i + 1 < this.heap.length) {
      const left = this.heap[2 * i + 1]
      const right = this.heap[2 * i + 2]
      const child = right && this.before(right, left) ? right : left
      if (!this.before(child, entry)) {
        break
      }
      const next = child.index
      this.heap[i] = child
      child.index = i
      i = next
    }
    this.heap[i] = entry
    entry.index = i
  }
}
