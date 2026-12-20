import type * as Y from 'yjs'
import type { WebApplication } from '@/Application/WebApplication'

export const TitleMapName = 'sn-note-title'

type Binding = {
  readonly leaseId: string | undefined
  ready(): boolean
  editable(): boolean
  read(): string | undefined
  write(value: string): boolean
}

type Room = { binding?: Binding; listeners: Set<() => void> }
const applications = new WeakMap<WebApplication, Map<string, Room>>()

function getRoom(application: WebApplication, uuid: string) {
  let rooms = applications.get(application)
  if (!rooms) {
    rooms = new Map()
    applications.set(application, rooms)
  }
  let room = rooms.get(uuid)
  if (!room) {
    room = { listeners: new Set() }
    rooms.set(uuid, room)
  }
  return room
}

function notify(application: WebApplication, uuid: string, room: Room) {
  for (const listener of room.listeners) {
    listener()
  }
  if (!room.binding && !room.listeners.size) {
    applications.get(application)?.delete(uuid)
  }
}

export function observeRoomTitle(application: WebApplication, uuid: string, listener: () => void) {
  const room = getRoom(application, uuid)
  room.listeners.add(listener)
  return () => {
    room.listeners.delete(listener)
    if (!room.binding && !room.listeners.size) {
      applications.get(application)?.delete(uuid)
    }
  }
}

export function roomTitle(application: WebApplication, uuid: string) {
  return applications.get(application)?.get(uuid)?.binding
}

// The register is absent until the first rename. Opening a room never publishes
// a potentially stale local title. Concurrent renames resolve as whole strings.
export function bindRoomTitle(
  application: WebApplication,
  uuid: string,
  currentLease: () => string | undefined,
  doc: Y.Doc,
  ready: () => boolean,
  editable: () => boolean,
  checkpoint: () => void,
) {
  const room = getRoom(application, uuid)
  const titles = doc.getMap<string>(TitleMapName)
  const binding: Binding = {
    get leaseId() {
      return currentLease()
    },
    ready,
    editable,
    read: () => {
      const value = titles.get('value')
      return typeof value === 'string' ? value : undefined
    },
    write: (value) => {
      if (room.binding !== binding || !currentLease() || !ready() || !editable()) {
        return false
      }
      if (titles.get('value') !== value) {
        titles.set('value', value)
      }
      return true
    },
  }
  const refresh = () => {
    if (room.binding === binding) {
      notify(application, uuid, room)
    }
  }
  const changed = () => {
    refresh()
    if (room.binding === binding && ready()) {
      checkpoint()
    }
  }
  room.binding = binding
  titles.observe(changed)
  refresh()
  return {
    refresh,
    dispose: () => {
      titles.unobserve(changed)
      if (room.binding === binding) {
        room.binding = undefined
        notify(application, uuid, room)
      }
    },
  }
}
