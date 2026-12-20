import type { WebApplication } from '@/Application/WebApplication'

export type AssistantActivityStatus = 'working' | 'reading' | 'editing'
export type AssistantActivity = {
  runId: string
  noteUuid: string
  userUuid?: string
  status: AssistantActivityStatus
  agent?: 'mcp'
  expiresAt?: number
}
export type RemoteAssistantActivity = AssistantActivity & { clientId: number; ownerName?: string }

const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9._:-]{1,128}$/.test(value)
const validStatus = (value: unknown): value is AssistantActivityStatus =>
  value === 'working' || value === 'reading' || value === 'editing'
const MAX_ACTIVITIES = 8
const MCP_LEASE_MS = 30_000
const MCP_MIN_VISIBLE_MS = 2_000

export function validMcpExpiry(value: unknown): value is number {
  const now = Date.now()
  return typeof value === 'number' && Number.isSafeInteger(value) && value > now && value <= now + MCP_LEASE_MS + 5_000
}

export function activityIdentity(entry: AssistantActivity): string {
  return JSON.stringify([entry.userUuid, entry.agent, entry.runId])
}

class AssistantPresenceRegistry {
  private local = new Map<symbol, AssistantActivity>()
  private edits = new Map<symbol, { noteUuid: string; userUuid: string }>()
  private remote = new Map<string, Map<symbol, RemoteAssistantActivity[]>>()
  private listeners = new Map<string, Set<() => void>>()

  hasCapacity(): boolean {
    return this.local.size < 64
  }

  start(activity: AssistantActivity): {
    update(noteUuid: string, status: AssistantActivityStatus): void
    dispose(): void
  } {
    const key = Symbol()
    if (
      validId(activity.runId) &&
      validId(activity.noteUuid) &&
      validStatus(activity.status) &&
      (activity.userUuid === undefined || validId(activity.userUuid)) &&
      this.hasCapacity()
    ) {
      this.local.set(key, { ...activity })
      this.emit(activity.noteUuid)
    }
    return {
      update: (noteUuid, status) => {
        const previous = this.local.get(key)
        if (!previous || !validId(noteUuid) || !validStatus(status)) {
          return
        }
        if (previous.noteUuid === noteUuid && previous.status === status) {
          return
        }
        this.local.set(key, { ...previous, noteUuid, status })
        this.emit(previous.noteUuid)
        if (noteUuid !== previous.noteUuid) {
          this.emit(noteUuid)
        }
      },
      dispose: () => {
        const previous = this.local.get(key)
        if (previous) {
          this.local.delete(key)
          this.emit(previous.noteUuid)
        }
      },
    }
  }

  beginEdit(noteUuid: string, userUuid: string): () => void {
    if (this.edits.size >= 64) {
      return () => undefined
    }
    const key = Symbol()
    this.edits.set(key, { noteUuid, userUuid })
    const finish = () => {
      if (this.edits.delete(key)) {
        clearTimeout(timer)
        this.emit(noteUuid)
      }
    }
    const timer = setTimeout(finish, 30_000)
    this.emit(noteUuid)
    return finish
  }

  getLocal(noteUuid: string, userUuid?: string): AssistantActivity[] {
    const entries = new Map<string, AssistantActivity>()
    for (const entry of this.local.values()) {
      if (entry.noteUuid !== noteUuid || (userUuid && entry.userUuid !== userUuid)) {
        continue
      }
      if (entry.agent === 'mcp' && !validMcpExpiry(entry.expiresAt)) {
        continue
      }
      entries.set(activityIdentity(entry), { ...entry })
    }
    // Project live mutations onto a matching chat without taking ownership of
    // its lifetime. Either side can finish or switch notes independently.
    const result = [...entries.values()]
    for (const edit of this.edits.values()) {
      if (edit.noteUuid !== noteUuid || (userUuid && edit.userUuid !== userUuid)) {
        continue
      }
      const matches = result.filter((entry) => !entry.agent && entry.userUuid === edit.userUuid)
      if (!matches.length) {
        result.unshift({ ...edit, runId: 'direct-edit', status: 'editing' })
      } else if (!matches.some((entry) => entry.status === 'editing')) {
        matches[0].status = 'editing'
      }
    }
    return result.slice(0, MAX_ACTIVITIES)
  }

  getRemote(noteUuid: string): RemoteAssistantActivity[] {
    const unique = new Map<string, RemoteAssistantActivity>()
    for (const entries of this.remote.get(noteUuid)?.values() ?? []) {
      for (const entry of entries) {
        const key = activityIdentity(entry)
        if (unique.size < 64 && !unique.has(key)) {
          unique.set(key, { ...entry })
        }
      }
    }
    return [...unique.values()]
  }

  setRemote(noteUuid: string, source: symbol, entries: RemoteAssistantActivity[]): void {
    const sources = this.remote.get(noteUuid) ?? new Map<symbol, RemoteAssistantActivity[]>()
    const bounded = entries.slice(0, 64)
    const previous = sources.get(source)
    if ((!previous && !bounded.length) || JSON.stringify(previous) === JSON.stringify(bounded)) {
      return
    }
    if (entries.length) {
      sources.set(source, bounded)
      this.remote.set(noteUuid, sources)
    } else {
      sources.delete(source)
      if (!sources.size) {
        this.remote.delete(noteUuid)
      }
    }
    this.emit(noteUuid)
  }

  clearRemote(noteUuid: string, source: symbol): void {
    this.setRemote(noteUuid, source, [])
  }

  subscribe(noteUuid: string, listener: () => void): () => void {
    const listeners = this.listeners.get(noteUuid) ?? new Set<() => void>()
    listeners.add(listener)
    this.listeners.set(noteUuid, listeners)
    return () => {
      listeners.delete(listener)
      if (!listeners.size) {
        this.listeners.delete(noteUuid)
      }
    }
  }

  private emit(noteUuid: string): void {
    this.listeners.get(noteUuid)?.forEach((listener) => {
      try {
        listener()
      } catch {
        /* Decoration must never interrupt a chat run or its cleanup. */
      }
    })
  }
}

export const AssistantPresence = new AssistantPresenceRegistry()

/** Call only at an authorized mutation boundary and release in finally. */
export function beginAssistantEdit(application: WebApplication, noteUuid: string): () => void {
  const userUuid = application.sessions?.getUser?.()?.uuid
  if (!validId(userUuid) || !validId(noteUuid)) {
    return () => undefined
  }
  return AssistantPresence.beginEdit(noteUuid, userUuid)
}

// Each edit holds its own lease. The poller and concurrent relay edits share
// one visible participant per account without sharing disposal ownership.
export function startMcpLease(noteUuid: string, userUuid: string) {
  if (!validId(noteUuid) || !validId(userUuid) || !AssistantPresence.hasCapacity()) {
    return { dispose: () => undefined, complete: () => undefined }
  }
  const started = Date.now()
  const activity = AssistantPresence.start({
    noteUuid,
    userUuid,
    runId: 'mcp',
    agent: 'mcp',
    status: 'editing',
    expiresAt: started + MCP_LEASE_MS,
  })
  let completed = false
  let timer = setTimeout(dispose, MCP_LEASE_MS)
  function dispose() {
    completed = true
    clearTimeout(timer)
    activity.dispose()
  }
  return {
    dispose,
    complete() {
      if (completed) {
        return
      }
      completed = true
      const remaining = Math.min(MCP_MIN_VISIBLE_MS, started + MCP_MIN_VISIBLE_MS - Date.now())
      if (remaining <= 0) {
        dispose()
      } else {
        clearTimeout(timer)
        timer = setTimeout(dispose, remaining)
      }
    },
  }
}

/** The relay's run identifier is never retained, rendered or put on the wire. */
export function beginMcpPresence(application: WebApplication, noteUuid: string, runId: string): () => void {
  const userUuid = application.sessions.getUser()?.uuid
  if (!validId(userUuid) || !validId(noteUuid) || !validId(runId)) {
    return () => undefined
  }
  return startMcpLease(noteUuid, userUuid).complete
}

type State = Record<string, unknown>
export type AssistantActivityAwareness = {
  clientID: number
  getLocalState(): State | null
  setLocalStateField(field: string, value: unknown): void
  getStates(): Map<number, State>
  on(event: 'change', listener: () => void): void
  off(event: 'change', listener: () => void): void
}

/** Adds AI metadata to the existing human client. Never creates a client/caret/lease. */
export function bridgeAssistantPresence(
  awareness: AssistantActivityAwareness,
  noteUuid: string,
  userUuid: string,
): () => void {
  const source = Symbol()
  let publishing = false
  let disposed = false
  let expiry: ReturnType<typeof setTimeout> | undefined
  const publish = () => {
    if (publishing || disposed) {
      return
    }
    publishing = true
    try {
      const local = awareness.getLocalState()
      const metadata = local?.awarenessData as State | undefined
      if (metadata?.userUuid === userUuid) {
        const activity = AssistantPresence.getLocal(noteUuid, userUuid).map(({ runId, status, agent, expiresAt }) => {
          return agent === 'mcp' ? { agent, status, expiresAt } : { runId, status }
        })
        if (JSON.stringify(metadata.assistantActivity ?? []) !== JSON.stringify(activity)) {
          awareness.setLocalStateField('awarenessData', { ...metadata, assistantActivity: activity })
        }
      }
      const entries: RemoteAssistantActivity[] = []
      let nextExpiry = Infinity
      awareness.getStates().forEach((state, clientId) => {
        if (clientId === awareness.clientID || !Number.isSafeInteger(clientId) || clientId < 0) {
          return
        }
        const data = state?.awarenessData as State | undefined
        if (!validId(data?.userUuid) || !Array.isArray(data?.assistantActivity)) {
          return
        }
        for (const entry of data.assistantActivity.slice(0, MAX_ACTIVITIES)) {
          if (!entry || !validStatus(entry.status) || entries.length >= 64) {
            continue
          }
          if (entry.agent === 'mcp') {
            if (entry.status !== 'editing' || !validMcpExpiry(entry.expiresAt)) {
              continue
            }
            nextExpiry = Math.min(nextExpiry, entry.expiresAt)
          } else if (entry.agent !== undefined || !validId(entry.runId)) {
            continue
          }
          entries.push({
            noteUuid,
            userUuid: data.userUuid,
            clientId,
            runId: entry.agent === 'mcp' ? 'mcp' : entry.runId,
            ...(entry.agent === 'mcp' ? { agent: 'mcp' as const, expiresAt: entry.expiresAt } : {}),
            status: entry.status,
            ...(typeof state.name === 'string' ? { ownerName: state.name.slice(0, 128) } : {}),
          })
        }
      })
      clearTimeout(expiry)
      if (Number.isFinite(nextExpiry)) {
        expiry = setTimeout(publish, Math.max(0, nextExpiry - Date.now()))
      }
      AssistantPresence.setRemote(noteUuid, source, entries)
    } finally {
      publishing = false
    }
  }
  const unsubscribe = AssistantPresence.subscribe(noteUuid, publish)
  awareness.on('change', publish)
  publish()
  return () => {
    disposed = true
    clearTimeout(expiry)
    unsubscribe()
    awareness.off('change', publish)
    const metadata = awareness.getLocalState()?.awarenessData as State | undefined
    if (metadata?.userUuid === userUuid && metadata.assistantActivity !== undefined) {
      const { assistantActivity: _removed, ...rest } = metadata
      awareness.setLocalStateField('awarenessData', rest)
    }
    AssistantPresence.clearRemote(noteUuid, source)
  }
}
