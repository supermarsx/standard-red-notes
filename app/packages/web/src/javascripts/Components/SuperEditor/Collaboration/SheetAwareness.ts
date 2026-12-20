import type { LexicalEditor } from 'lexical'
import type { Awareness } from 'y-protocols/awareness'
import { collaboratorColor } from './collaboratorColor'

export type SheetCell = { row: number; col: number }
export type SheetCursor = { id: string; first: SheetCell; last: SheetCell; editing: boolean }
export type SheetPeer = SheetCursor & { client: number; name: string; color: string }

function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Reflect.ownKeys(value).length === keys.length &&
    keys.every((key) => Object.getOwnPropertyDescriptor(value, key)?.value !== undefined)
  )
}
function cell(value: unknown): value is SheetCell {
  return (
    exact(value, ['row', 'col']) &&
    typeof value.row === 'number' &&
    Number.isInteger(value.row) &&
    value.row >= 0 &&
    value.row < 1048576 &&
    typeof value.col === 'number' &&
    Number.isInteger(value.col) &&
    value.col >= 0 &&
    value.col < 16384
  )
}

// This is the entire sheet wire format. Never attach a draft, formula, column label or DOM event.
export function validSheetCursor(value: unknown): value is SheetCursor {
  return (
    exact(value, ['id', 'first', 'last', 'editing']) &&
    typeof value.id === 'string' &&
    /^[a-zA-Z0-9._:-]{1,128}$/.test(value.id) &&
    typeof value.editing === 'boolean' &&
    cell(value.first) &&
    cell(value.last) &&
    value.first.row <= value.last.row &&
    value.first.col <= value.last.col
  )
}

type Channel = {
  publish?: (owner: HTMLElement, cursor?: SheetCursor) => void
  peers: Map<string, SheetPeer[]>
  listeners: Set<() => void>
  subscribe: (listener: () => void) => () => void
}
const channels = new WeakMap<LexicalEditor, Channel>()
export function sheetChannel(editor: LexicalEditor): Channel {
  let channel = channels.get(editor)
  if (!channel) {
    const listeners = new Set<() => void>()
    channel = {
      listeners,
      peers: new Map(),
      subscribe(listener) {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
    }
    channels.set(editor, channel)
  }
  return channel
}

export function bindSheetAwareness(editor: LexicalEditor, awareness: Awareness) {
  const channel = sheetChannel(editor)
  let owner: HTMLElement | undefined
  let pending: SheetCursor | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let next = 0
  function flush() {
    timer = undefined
    const state = awareness.getLocalState()
    if (!state || !pending || !owner?.isConnected) {
      return
    }
    if (JSON.stringify(state.sheetSelection) !== JSON.stringify(pending)) {
      next = Date.now() + 80
      awareness.setLocalStateField('sheetSelection', pending)
    }
    pending = undefined
  }
  function clear() {
    if (!owner) {
      return
    }
    owner = undefined
    clearTimeout(timer)
    timer = undefined
    pending = undefined
    const state = awareness.getLocalState()
    if (state?.sheetSelection) {
      const copy = { ...state }
      delete copy.sheetSelection
      awareness.setLocalState(copy)
    }
  }
  function publish(element: HTMLElement, cursor?: SheetCursor) {
    if (!validSheetCursor(cursor)) {
      if (owner === element) {
        clear()
      }
      return
    }
    owner = element
    pending = cursor
    if (timer !== undefined) {
      return
    }
    const delay = next - Date.now()
    if (delay > 0) {
      timer = setTimeout(flush, delay)
    } else {
      flush()
    }
  }
  function refresh() {
    // A reconnect can restore Lexical identity before a trailing drag timer fires.
    if (owner && !awareness.getLocalState()) {
      clear()
    }
    const peers = new Map<string, SheetPeer[]>()
    let count = 0
    for (const [client, state] of awareness.getStates()) {
      if (client === awareness.clientID || !validSheetCursor(state?.sheetSelection)) {
        continue
      }
      const cursor = state.sheetSelection
      const list = peers.get(cursor.id) ?? []
      list.push({
        ...cursor,
        client,
        name: typeof state.name === 'string' && state.name.trim() ? state.name.trim().slice(0, 64) : '#' + client,
        color:
          typeof state.color === 'string' && /^#[0-9a-f]{6}$/i.test(state.color)
            ? state.color
            : collaboratorColor(String(client)),
      })
      peers.set(cursor.id, list)
      if (++count >= 32) {
        break
      }
    }
    // Ordinary Lexical caret traffic must not rerender every embedded grid.
    for (const [id, list] of channel.peers) {
      if (JSON.stringify(list) === JSON.stringify(peers.get(id))) {
        peers.set(id, list)
      }
    }
    channel.peers = peers
    channel.listeners.forEach((listener) => listener())
  }
  function outside(event: Event) {
    if (owner && !event.composedPath().includes(owner)) {
      clear()
    }
  }
  function visibility() {
    if (document.hidden) {
      clear()
    }
  }
  channel.publish = publish
  awareness.on('change', refresh)
  refresh()
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('focusin', outside, true)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('blur', clear)
  return () => {
    awareness.off('change', refresh)
    document.removeEventListener('pointerdown', outside, true)
    document.removeEventListener('focusin', outside, true)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('blur', clear)
    clear()
    channel.publish = undefined
    channel.peers.clear()
    channel.listeners.forEach((listener) => listener())
  }
}
