import { ApplicationEvent } from '@standardnotes/snjs'
import { SYNC_COMMAND_REFUSAL_CODES, SYNC_FALLBACK_REASON_EXPLANATIONS } from './syncTransportProtocol'
import type { WebApplication } from '@/Application/WebApplication'
import { getManualSyncModeEnabled } from '@/Utils/ManualSyncSetting'
import { WebBuildRevision } from '@/Constants/BuildRevision'

const CAPACITY = 60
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

export type ItemDatabaseStallOperation =
  'open' | 'getAllPayloads' | 'getAllMetadata' | 'getPayloadsForKeys' | 'getAllKeys'
type RecordedEvent =
  | (typeof EVENTS)[keyof typeof EVENTS]
  | 'startup-began'
  | 'startup-failed'
  | 'database-stalled'
  | 'retry-requested'
  | 'retry-failed'
  | 'browser-online'
  | 'browser-offline'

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
])

function failureDetail(value: unknown): { code?: string; httpStatus?: number } {
  if (!value || typeof value !== 'object') return {}
  const outer = value as { status?: unknown; error?: unknown; code?: unknown; errorCode?: unknown; name?: unknown }
  const nested = outer.error && typeof outer.error === 'object' ? (outer.error as typeof outer) : undefined
  const candidate = [outer.errorCode, outer.code, nested?.errorCode, nested?.code, outer.name, nested?.name].find(
    (part): part is string => typeof part === 'string' && KNOWN_ERRORS.has(part),
  )
  const status = typeof outer.status === 'number' ? outer.status : nested?.status
  return {
    ...(candidate ? { code: candidate } : {}),
    ...(typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599
      ? { httpStatus: status }
      : {}),
  }
}

type Entry = { elapsedMs: number; event: RecordedEvent; code?: string; httpStatus?: number }

/** Per-workspace, in-memory only. Read raw failures through an allowlist before retaining anything. */
export class ClientSyncDiagnostics {
  private readonly start = performance.now()
  private entries: Entry[] = []
  private dropped = 0

  record(event: RecordedEvent, error?: unknown) {
    this.append(event, failureDetail(error))
  }

  databaseStalled(operation: ItemDatabaseStallOperation) {
    this.append('database-stalled', { code: operation })
  }

  observe = async (event: ApplicationEvent, data?: unknown) => {
    if (event === ApplicationEvent.SignedOut) {
      this.entries = []
      this.dropped = 0
    }
    const recorded = EVENTS[event as keyof typeof EVENTS]
    if (recorded) this.record(recorded, recorded.endsWith('-failed') ? data : undefined)
  }

  private append(event: RecordedEvent, detail: Omit<Entry, 'event' | 'elapsedMs'>) {
    if (this.entries.length === CAPACITY) {
      this.entries.shift()
      this.dropped++
    }
    this.entries.push({ elapsedMs: Math.round(performance.now() - this.start), event, ...detail })
  }

  snapshot() {
    return { events: [...this.entries], eventsDropped: this.dropped }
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
  const lane = application.syncSaveLane
  const reason = status?.fallbackReason
  const fallbackReason = reason && Object.hasOwn(SYNC_FALLBACK_REASON_EXPLANATIONS, reason) ? reason : undefined
  const revision = (value: string | undefined) => (/^[0-9a-f]{40}$/.test(value ?? '') ? value : undefined)
  const version = application.version
  return {
    reportVersion: 1,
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
      },
      rounds: ledger?.syncRoundCounts,
      lastRound: ledger?.lastSyncRound,
      transitions: ledger?.transitions,
      transitionsDropped: ledger?.transitionsDropped,
    },
    ...application.clientSyncDiagnostics.snapshot(),
  }
}
