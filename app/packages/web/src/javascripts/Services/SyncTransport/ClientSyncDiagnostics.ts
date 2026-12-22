import { ApplicationEvent, ConflictType, SYNC_TRACE_ROUTES, type SyncRequestObservation } from '@standardrednotes/snjs'
import { SYNC_COMMAND_REFUSAL_CODES, SYNC_FALLBACK_REASON_EXPLANATIONS } from './syncTransportProtocol'
import type { ItemDatabaseReadRetryCode, ItemDatabaseStallOperation } from '@/Application/Database'
import type { WebApplication } from '@/Application/WebApplication'
import { getManualSyncModeEnabled } from '@/Utils/ManualSyncSetting'
import englishSyncDiagnostics from '@/Internationalization/Resources/en/syncDiagnosticsExtras'
import { WebBuildRevision } from '@/Constants/BuildRevision'
import { StartupTimings } from './StartupTimings'

const CAPACITY = 60
const REQUEST_CAPACITY = 40
const ITEM_CONFLICT_CAPACITY = 20
const EVENTS = {
  [ApplicationEvent.StorageReady]: 'storage-ready',
  [ApplicationEvent.Started]: 'startup-prepared',
  [ApplicationEvent.Launched]: 'workspace-unlocked',
  [ApplicationEvent.SignedIn]: 'signed-in',
  [ApplicationEvent.LocalDataLoaded]: 'local-notes-loaded',
  [ApplicationEvent.LocalDatabaseReadError]: 'local-read-failed',
  [ApplicationEvent.LocalDatabaseWriteError]: 'local-write-failed',
  [ApplicationEvent.WillSync]: 'sync-started',
  [ApplicationEvent.CompletedInitialSync]: 'initial-sync-completed',
  [ApplicationEvent.CompletedFullSync]: 'full-sync-completed',
  [ApplicationEvent.FailedSync]: 'sync-failed',
  [ApplicationEvent.InvalidSyncSession]: 'session-invalid',
  [ApplicationEvent.SyncTooManyRequests]: 'rate-limited',
  [ApplicationEvent.HighLatencySync]: 'sync-slow',
} as const satisfies Partial<Record<ApplicationEvent, string>>

type RecordedEvent =
  | (typeof EVENTS)[keyof typeof EVENTS]
  | 'startup-began'
  | 'startup-failed'
  | 'database-stalled'
  | 'database-read-retrying'
  | 'retry-requested'
  | 'retry-failed'
  | 'browser-online'
  | 'browser-offline'
  | 'conflict-copy-created'

const KNOWN_ERRORS = new Set<string>([
  ...SYNC_COMMAND_REFUSAL_CODES,
  'SYNC_RECOVERY_REQUIRED',
  'OUTBOX_UNAVAILABLE',
  'RECONNECT_GAP',
  'AbortError',
  'InvalidStateError',
  'QuotaExceededError',
  'SecurityError',
  'UnknownError',
  'VersionError',
  'NetworkError',
  'TimeoutError',
  'ItemDatabaseStalledError',
  'IndexedDBBlocked',
  'sync_command_pending',
  'sync_command_digest_mismatch',
  'collaboration_save_fence_lost',
  'collaboration_save_fence_busy',
])

const LOCAL_FAILURE_CODES = new Map([
  ['Refusing to load database payloads from a stale or incomplete storage context.', 'LOCAL_STORAGE_CONTEXT_STALE'],
  [
    'Secure keychain mutation requires the Web Locks API; refusing an unserialized keychain write.',
    'WEB_LOCKS_UNAVAILABLE',
  ],
])

function failureDetail(value: unknown): { code?: string; httpStatus?: number } {
  if (!value || typeof value !== 'object') {
    return {}
  }
  const outer = value as {
    status?: unknown
    error?: unknown
    code?: unknown
    errorCode?: unknown
    name?: unknown
    message?: unknown
  }
  const nested = outer.error && typeof outer.error === 'object' ? (outer.error as typeof outer) : undefined
  const recognized = [outer.errorCode, outer.code, nested?.errorCode, nested?.code, outer.name, nested?.name].find(
    (part): part is string => typeof part === 'string' && KNOWN_ERRORS.has(part),
  )
  const candidate =
    recognized ?? (typeof outer.message === 'string' ? LOCAL_FAILURE_CODES.get(outer.message) : undefined)
  const status = typeof outer.status === 'number' ? outer.status : nested?.status
  return {
    ...(candidate ? { code: candidate } : {}),
    ...(typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599
      ? { httpStatus: status }
      : {}),
  }
}

type Entry = {
  elapsedMs: number
  event: RecordedEvent
  code?: string
  httpStatus?: number
  operation?: ItemDatabaseStallOperation
}

type RequestEntry = Pick<SyncRequestObservation, 'route' | 'method' | 'carrier'> & {
  elapsedMs: number
  durationMs: number
  httpStatus?: number
  code?: string
  retryAfterSeconds?: number
}
type ItemConflictRound = {
  elapsedMs: number
  reasons: { code: ConflictType; count: number; reason: string }[]
}

/** Per-workspace, in-memory only. Read raw failures through an allowlist before retaining anything. */
export class ClientSyncDiagnostics {
  constructor(private readonly onlineDownloadCompleted: () => boolean = () => false) {}

  private healthListeners = new Set<(event: string, count: number) => void>()
  subscribeHealth(listener: (event: string, count: number) => void) {
    this.healthListeners.add(listener)
    return () => {
      this.healthListeners.delete(listener)
    }
  }
  private notifyHealth(event: string, count = 1) {
    for (const listener of this.healthListeners) {
      try {
        listener(event, count)
      } catch {
        /* Reporting must never interrupt sync. */
      }
    }
  }
  private readonly start = performance.now()
  readonly startupTimings = new StartupTimings(this.start)
  private readonly startedAt = new Date().toISOString()
  private entries: Entry[] = []
  private dropped = 0
  private requests: RequestEntry[] = []
  private requestsDropped = 0
  private lastConflict?: RequestEntry
  private itemConflictRounds: ItemConflictRound[] = []
  private itemConflictRoundsDropped = 0
  private generation = 0

  record(event: RecordedEvent, error?: unknown) {
    this.append(event, failureDetail(error))
  }

  databaseStalled(operation: ItemDatabaseStallOperation) {
    this.append('database-stalled', { code: operation })
  }

  databaseReadRetry(operation: ItemDatabaseStallOperation, code: ItemDatabaseReadRetryCode) {
    this.append('database-read-retrying', { operation, code })
  }

  recordSyncRequest = (observation: SyncRequestObservation) => {
    const { route, method, carrier, durationMs, status, error, timedOut, retryAfter } = observation
    if (!SYNC_TRACE_ROUTES.includes(route) || !Number.isFinite(durationMs) || durationMs < 0) {
      return
    }
    const httpStatus =
      typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined
    if (route === '/v1/items' && (!httpStatus || httpStatus >= 400)) {
      this.notifyHealth(
        !httpStatus
          ? timedOut
            ? 'timeout'
            : 'network'
          : httpStatus === 409
            ? 'sync-409'
            : httpStatus >= 500
              ? 'server'
              : 'sync-rejected',
      )
    }
    const code = httpStatus ? failureDetail(error).code : timedOut ? 'TimeoutError' : 'NetworkError'
    const retryAfterSeconds = retryAfter && /^\d{1,5}$/.test(retryAfter) ? Number(retryAfter) : undefined
    const entry: RequestEntry = {
      elapsedMs: Math.round(performance.now() - this.start),
      route,
      method,
      carrier,
      durationMs: Math.round(durationMs),
      httpStatus,
      code,
      retryAfterSeconds,
    }
    if (httpStatus === 409) {
      this.lastConflict = entry
    }
    if (this.requests.length === REQUEST_CAPACITY) {
      this.requests.shift()
      this.requestsDropped++
    }
    this.requests.push(entry)
  }

  /** A successful HTTP/socket reply can still reject individual item writes. */
  recordItemConflicts(response: unknown) {
    if (!response || typeof response !== 'object' || !('conflicts' in response)) {
      return
    }
    const conflicts = response.conflicts
    if (!conflicts || typeof conflicts !== 'object' || Array.isArray(conflicts)) {
      return
    }
    const reasons: ItemConflictRound['reasons'] = []
    for (const code of Object.values(ConflictType)) {
      if (!Object.hasOwn(conflicts, code)) {
        continue
      }
      const entries = (conflicts as Record<string, unknown>)[code]
      if (Array.isArray(entries) && entries.length > 0) {
        reasons.push({ code, count: entries.length, reason: englishSyncDiagnostics[`syncDiagItemReason_${code}`] })
      }
    }
    if (!reasons.length) {
      return
    }
    this.notifyHealth(
      'conflict-items',
      reasons.reduce((total, row) => total + row.count, 0),
    )
    if (this.itemConflictRounds.length === ITEM_CONFLICT_CAPACITY) {
      this.itemConflictRounds.shift()
      this.itemConflictRoundsDropped++
    }
    this.itemConflictRounds.push({ elapsedMs: Math.round(performance.now() - this.start), reasons })
  }

  /** Control-plane calls use fetch directly, outside the API HTTP service. */
  startControlPlaneRequest(method: 'GET' | 'POST', route: SyncRequestObservation['route']) {
    const started = performance.now()
    const generation = this.generation
    return (outcome: Pick<SyncRequestObservation, 'status' | 'error'>) => {
      if (generation === this.generation) {
        this.recordSyncRequest({ method, route, carrier: 'http', durationMs: performance.now() - started, ...outcome })
      }
    }
  }

  observe = async (event: ApplicationEvent, data?: unknown) => {
    if (event === ApplicationEvent.LocalDataLoaded) {
      this.startupTimings.localLoaded()
    } else if (event === ApplicationEvent.CompletedInitialSync) {
      this.startupTimings.initialSyncCompleted(this.onlineDownloadCompleted())
    }
    if (event === ApplicationEvent.SignedOut) {
      this.startupTimings.stop()
      this.notifyHealth('signed-out')
      this.entries = []
      this.dropped = 0
      this.requests = []
      this.requestsDropped = 0
      this.lastConflict = undefined
      this.itemConflictRounds = []
      this.itemConflictRoundsDropped = 0
      this.generation++
    }
    const recorded = EVENTS[event as keyof typeof EVENTS]
    if (recorded) {
      this.record(recorded, recorded.endsWith('-failed') ? data : undefined)
    }
  }

  private append(event: RecordedEvent, detail: Omit<Entry, 'event' | 'elapsedMs'>) {
    this.notifyHealth(event)
    if (this.entries.length === CAPACITY) {
      this.entries.shift()
      this.dropped++
    }
    this.entries.push({ elapsedMs: Math.round(performance.now() - this.start), event, ...detail })
  }

  snapshot() {
    return {
      traceStartedAt: this.startedAt,
      events: [...this.entries],
      eventsDropped: this.dropped,
      requests: [...this.requests],
      requestsDropped: this.requestsDropped,
      lastConflict: this.lastConflict,
      itemConflictRounds: [...this.itemConflictRounds],
      itemConflictRoundsDropped: this.itemConflictRoundsDropped,
    }
  }
}

function browserSummary(userAgent: string, platform: string, touchPoints: number) {
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && touchPoints > 1)
  return {
    platform: ios ? 'iOS/iPadOS' : /Android/.test(userAgent) ? 'Android' : 'Other',
    iosMajor: ios ? userAgent.match(/\bOS (\d{1,2})[_\s]/)?.[1] : undefined,
    safariMajor: /Safari\//.test(userAgent) ? userAgent.match(/\bVersion\/(\d{1,2})\b/)?.[1] : undefined,
  }
}

export function readClientSyncReport(application: WebApplication) {
  const status = application.syncTransportStatus
  const ledger = application.syncTransportLedger
  const worker = application.syncTransportWorkerBuild
  const workerActivity = application.syncTransportWorkerActivity
  const lane = application.syncSaveLane
  const reason = status?.fallbackReason
  const fallbackReason = reason && Object.hasOwn(SYNC_FALLBACK_REASON_EXPLANATIONS, reason) ? reason : undefined
  const revision = (value: string | undefined) => (/^[0-9a-f]{40}$/.test(value ?? '') ? value : undefined)
  const version = application.version
  return {
    reportVersion: 3,
    capturedAt: new Date().toISOString(),
    app: {
      version: /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-(?:dev|alpha|beta|rc)(?:[.-]\d{1,5})?)?$/.test(version)
        ? version
        : undefined,
      revision: revision(WebBuildRevision),
    },
    browser: {
      ...browserSummary(navigator.userAgent, navigator.platform, navigator.maxTouchPoints),
      online: navigator.onLine,
      indexedDB: 'indexedDB' in window,
      webSocket: typeof WebSocket === 'function',
      sharedWorker: typeof SharedWorker === 'function',
      webLocks: 'locks' in navigator,
      serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller),
    },
    startup: {
      timingsMs: application.clientSyncDiagnostics.startupTimings.snapshot(),
      prepared: application.isStarted(),
      unlocked: application.isLaunched(),
      localDatabaseLoaded: application.sync.isDatabaseLoaded(),
    },
    account: {
      signedIn: application.hasAccount(),
      manualSync: getManualSyncModeEnabled(),
      lastSync: application.sync.getLastSyncDate()?.toISOString(),
    },
    transport: {
      state: status?.state ?? 'not-installed',
      operations: status?.operations ?? [],
      fallbackReason,
      fallbackExplanation: fallbackReason && SYNC_FALLBACK_REASON_EXPLANATIONS[fallbackReason],
      saveLane: { usable: lane.usable, code: lane.code },
      worker: {
        state: worker?.state ?? 'not-installed',
        revision: worker?.state === 'reported' ? revision(worker.revision) : undefined,
        silentForMs: worker?.state === 'silent' ? worker.silentForMs : undefined,
        activity: workerActivity,
      },
      rounds: ledger?.syncRoundCounts,
      lastRound: ledger?.lastSyncRound,
      transitions: ledger?.transitions,
      transitionsDropped: ledger?.transitionsDropped,
    },
    ...application.clientSyncDiagnostics.snapshot(),
  }
}
