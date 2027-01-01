import {
  AppDataField,
  DefaultAppDomain,
  isDestructiveNoteChange,
  noteRevisionChangeSize,
  noteRevisionText,
} from '@standardrednotes/models'

type Payload = {
  uuid: string
  content_type: string
  content?: unknown
  deleted?: boolean
  updated_at_timestamp?: number
}
type Snapshot = {
  value: string
  timestamp: number
  lastUpload?: number
  checkpoint?: { body: string; otherContent: string; at: number }
}
type Candidate = { value: string; checkpoint?: NonNullable<Snapshot['checkpoint']> }

function splitSnapshot(value: string) {
  const { text, ...other } = JSON.parse(value) as { text?: string }
  return { body: noteRevisionText(typeof text === 'string' ? text : ''), otherContent: JSON.stringify(other) }
}

const MaxSnapshotLength = 65_536
const operational = new Set<string>([
  AppDataField.UserModifiedDate,
  AppDataField.CollaborationRevision,
  AppDataField.Pinned,
  AppDataField.Archived,
  AppDataField.Locked,
  AppDataField.LastSize,
  AppDataField.MobileActive,
])

/** Local-only comparisons: no plaintext or content fingerprint leaves this device. */
function snapshot(payload: Payload): string | undefined {
  if (payload.deleted || payload.content_type !== 'Note' || !payload.content || typeof payload.content !== 'object') {
    return undefined
  }
  const content = payload.content as Record<string, unknown>
  const sort = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(sort)
    }
    if (!value || typeof value !== 'object') {
      return value
    }
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, entry]) => [key, sort(entry)]),
    )
  }
  try {
    // JSON escaping can only increase the length of a string. Avoid copying
    // a large body and traversing its metadata when it cannot fit.
    const { text, title } = content
    if (
      (typeof text === 'string' && text.length >= MaxSnapshotLength) ||
      (typeof title === 'string' && title.length >= MaxSnapshotLength)
    ) {
      return undefined
    }
    const appData =
      content.appData && typeof content.appData === 'object'
        ? { ...(content.appData as Record<string, unknown>) }
        : content.appData
    if (appData && typeof appData === 'object') {
      const domain = (appData as Record<string, unknown>)[DefaultAppDomain]
      if (domain && typeof domain === 'object') {
        ;(appData as Record<string, unknown>)[DefaultAppDomain] = Object.fromEntries(
          Object.entries(domain).filter(([key]) => !operational.has(key)),
        )
      }
    }
    const value = JSON.stringify(sort({ title, text, appData }))
    return value.length <= MaxSnapshotLength ? value : undefined
  } catch {
    return undefined
  }
}

export class RevisionChangeTracker {
  private readonly baselines = new Map<string, Snapshot>()
  private pending = new WeakMap<object, Candidate>()
  observe(payload: Payload): void {
    const value = snapshot(payload)
    if (value !== undefined) {
      const known = this.baselines.get(payload.uuid)
      if (known?.value === value) {
        this.remember(payload.uuid, { ...known, timestamp: payload.updated_at_timestamp ?? 0 })
      } else {
        this.remember(payload.uuid, { value, timestamp: payload.updated_at_timestamp ?? 0 })
      }
    } else if (payload.deleted) {
      this.baselines.delete(payload.uuid)
    }
  }
  prepare(payload: Payload, upload: object): 'automatic' | 'metadata' | undefined {
    if (payload.content_type !== 'Note' || payload.deleted) {
      return undefined
    }
    const value = snapshot(payload)
    if (value === undefined) {
      return 'automatic'
    }
    const known = this.baselines.get(payload.uuid)
    if (known?.value === value) {
      this.pending.set(upload, { value })
      return 'metadata'
    }
    const now = Date.now()
    const next = splitSnapshot(value)
    const checkpoint = known?.checkpoint
    if (
      known?.lastUpload !== undefined &&
      checkpoint &&
      checkpoint.body.length >= 64 &&
      checkpoint.otherContent === next.otherContent &&
      now - known.lastUpload < 120_000 &&
      now - checkpoint.at < 900_000 &&
      !isDestructiveNoteChange(splitSnapshot(known.value).body, next.body) &&
      noteRevisionChangeSize(checkpoint.body, next.body) < 48
    ) {
      this.pending.set(upload, { value })
      return 'metadata'
    }
    this.pending.set(upload, { value, checkpoint: { ...next, at: now } })
    return 'automatic'
  }
  acknowledge(uploads: Array<Payload & object>, saved: Array<{ uuid: string; updated_at_timestamp?: number }>): void {
    const timestamps = new Map(saved.map((payload) => [payload.uuid, payload.updated_at_timestamp ?? 0]))
    for (const upload of uploads) {
      const candidate = this.pending.get(upload)
      if (candidate !== undefined && timestamps.has(upload.uuid)) {
        this.remember(upload.uuid, {
          value: candidate.value,
          timestamp: timestamps.get(upload.uuid)!,
          checkpoint: candidate.checkpoint ?? this.baselines.get(upload.uuid)?.checkpoint,
          lastUpload: Date.now(),
        })
        this.pending.delete(upload)
      }
    }
  }
  private remember(uuid: string, snapshot: Snapshot): void {
    if ((this.baselines.get(uuid)?.timestamp ?? -1) > snapshot.timestamp) {
      return
    }
    this.baselines.delete(uuid)
    this.baselines.set(uuid, snapshot)
    if (this.baselines.size > 128) {
      this.baselines.delete(this.baselines.keys().next().value!)
    }
  }
  clear(): void {
    this.baselines.clear()
    this.pending = new WeakMap()
  }
}
