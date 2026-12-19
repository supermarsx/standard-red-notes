import { DeadlineMap } from './deadlineMap.js'

function addKey<K>(index: Map<K, Set<string>>, group: K, id: string): void {
  let keys = index.get(group)
  if (!keys) {
    keys = new Set()
    index.set(group, keys)
  }
  keys.add(id)
}

function removeKey<K>(index: Map<K, Set<string>>, group: K, id: string): void {
  const keys = index.get(group)!
  keys.delete(id)
  if (!keys.size) {
    index.delete(group)
  }
}

/** Lease room and connection identity are immutable through activation and renewal. */
export class LeaseMap<T extends { room: string; conn: object }> extends Map<string, T> {
  constructor() {
    super()
  }

  private readonly rooms = new Map<string, Set<string>>()
  private readonly connections = new Map<object, Set<string>>()

  override set(id: string, lease: T): this {
    const previous = this.get(id)
    if (previous?.room !== lease.room) {
      if (previous) {
        removeKey(this.rooms, previous.room, id)
      }
      addKey(this.rooms, lease.room, id)
    }
    if (previous?.conn !== lease.conn) {
      if (previous) {
        removeKey(this.connections, previous.conn, id)
      }
      addKey(this.connections, lease.conn, id)
    }
    return super.set(id, lease)
  }

  override delete(id: string): boolean {
    const lease = this.get(id)
    if (!lease) {
      return false
    }
    removeKey(this.rooms, lease.room, id)
    removeKey(this.connections, lease.conn, id)
    return super.delete(id)
  }

  override clear(): void {
    this.rooms.clear()
    this.connections.clear()
    super.clear()
  }

  // Snapshot before callbacks or awaits can mutate membership.
  inRoom(room: string): [string, T][] {
    return Array.from(this.rooms.get(room) ?? [], (id) => [id, this.get(id)!])
  }

  ownedBy(conn: object): [string, T][] {
    return Array.from(this.connections.get(conn) ?? [], (id) => [id, this.get(id)!])
  }
}

export class PresenceMap<T extends { lease: { room: string }; expiresAt: number }> extends Map<string, T> {
  private readonly deadlines = new DeadlineMap<T>()
  constructor() {
    super()
  }

  private readonly rooms = new Map<string, Set<string>>()

  override set(id: string, presence: T): this {
    const previous = this.get(id)
    if (previous?.lease.room !== presence.lease.room) {
      if (previous) {
        removeKey(this.rooms, previous.lease.room, id)
      }
      addKey(this.rooms, presence.lease.room, id)
    }
    this.deadlines.set(id, presence, presence.expiresAt)
    return super.set(id, presence)
  }

  override delete(id: string): boolean {
    const previous = this.get(id)
    if (!previous) {
      return false
    }
    removeKey(this.rooms, previous.lease.room, id)
    this.deadlines.delete(id)
    return super.delete(id)
  }

  override clear(): void {
    this.rooms.clear()
    this.deadlines.clear()
    super.clear()
  }

  roomSize(room: string): number {
    return this.rooms.get(room)?.size ?? 0
  }

  earliest(): T | undefined {
    return this.deadlines.first()?.value
  }
}

// liveLeases historically drops elapsed grace entries globally, without
// rotating epochs. Keep that distinct from the heartbeat's release path.
export class DetachedLeaseMap<T extends { room: string; conn: object; expiresAt: number }> extends LeaseMap<T> {
  private readonly deadlines = new DeadlineMap<T>()

  override set(id: string, lease: T): this {
    this.deadlines.set(id, lease, lease.expiresAt)
    return super.set(id, lease)
  }

  override delete(id: string): boolean {
    this.deadlines.delete(id)
    return super.delete(id)
  }

  override clear(): void {
    this.deadlines.clear()
    super.clear()
  }

  dropElapsed(now: number): void {
    let first = this.deadlines.first()
    while (first && first.deadline <= now) {
      this.delete(first.key)
      first = this.deadlines.first()
    }
  }
}
