import { expect, it, vi } from 'vitest'

import { DetachedLeaseMap, PresenceMap } from '../src/collaborationIndexes.js'
import { DeadlineMap } from '../src/deadlineMap.js'
import { ConnectionRegistry } from '../src/registry.js'
import { RoomRegistry, MAX_TRACKED_CONTROL_WINDOWS, CONTROL_FRAME_WINDOW_MS } from '../src/rooms.js'

it('matches a stable full scan across renewals, ties, backwards deadlines and arbitrary removal', () => {
  const deadlines = new DeadlineMap<number>()
  const reference = new Map<string, number>()
  let seed = 23
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)
  for (let i = 0; i < 5000; i++) {
    const key = String(next() % 137)
    if (next() % 3 === 0) {
      deadlines.delete(key)
      reference.delete(key)
    } else {
      const time = next() % 23
      deadlines.set(key, time, time)
      reference.set(key, time)
    }
    let earliest: string | undefined
    for (const [id, time] of reference) {
      if (earliest === undefined || time < reference.get(earliest)!) {
        earliest = id
      }
    }
    expect(deadlines.first()?.key).toBe(earliest)
    expect(deadlines.size).toBe(reference.size)
  }
  deadlines.clear()
  expect(deadlines.first()).toBeUndefined()
})

it('removes stale owner, room and deadline references on replacement, expiry and clear', () => {
  const first = { room: 'a', conn: {}, expiresAt: 1 }
  const second = { room: 'b', conn: {}, expiresAt: 2 }
  const leases = new DetachedLeaseMap<typeof first>()
  leases.set('same', first).set('same', second)
  leases.dropElapsed(1)
  expect(leases.inRoom('a')).toEqual([])
  expect(leases.ownedBy(first.conn)).toEqual([])
  expect(leases.ownedBy(second.conn)).toEqual([['same', second]])
  leases.dropElapsed(2)
  expect(leases.inRoom('b')).toEqual([])
  leases.set('same', first).clear()
  expect(leases.ownedBy(first.conn)).toEqual([])
  const presences = new PresenceMap<{ lease: typeof first; expiresAt: number }>()
  presences.set('id', { lease: first, expiresAt: 1 }).set('id', { lease: second, expiresAt: 2 })
  expect(presences.roomSize('a')).toBe(0)
  expect(presences.roomSize('b')).toBe(1)
  presences.clear()
  expect(presences.earliest()).toBeUndefined()
  expect(presences.roomSize('b')).toBe(0)
})

function connection(id: string) {
  return { socket: { send() {} }, connectionId: id, userUuid: id, sessionUuid: id }
}

it('counts sockets once across duplicate registration and repeated cleanup without scanning users', () => {
  const registry = new ConnectionRegistry()
  const scans = vi.spyOn(registry['byUser'], 'values')
  const sockets = Array.from({ length: 1024 }, (_, i) => connection(String(i)))
  for (const [i, conn] of sockets.entries()) {
    registry.add(conn.userUuid, conn)
    registry.add(conn.userUuid, conn)
    expect(registry.size()).toBe(i + 1)
  }
  for (const [i, conn] of sockets.entries()) {
    registry.remove(conn.userUuid, conn)
    registry.remove(conn.userUuid, conn)
    expect(registry.size()).toBe(sockets.length - i - 1)
  }
  expect(scans).not.toHaveBeenCalled()
  expect(registry.userCount()).toBe(0)
})

it('checks only the earliest scope per admission until deadlines are due', () => {
  let now = 0
  const rooms = new RoomRegistry(() => now)
  const heads = vi.spyOn(rooms['controlWindowsByScope'], 'first')
  for (let i = 0; i < MAX_TRACKED_CONTROL_WINDOWS; i++) {
    if (!rooms.allowControlFrame('room-join', 'r', connection(String(i)))) {
      throw Error('unexpected refusal')
    }
  }
  expect(heads).toHaveBeenCalledTimes(MAX_TRACKED_CONTROL_WINDOWS)
  now = CONTROL_FRAME_WINDOW_MS
  expect(rooms.allowControlFrame('room-join', 'r', connection('new'))).toBe(true)
  expect(rooms.trackedControlWindowCount()).toBe(1)
})
