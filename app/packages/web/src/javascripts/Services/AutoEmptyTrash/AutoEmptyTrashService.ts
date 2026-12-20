import { ApplicationEvent, SNNote } from '@standardrednotes/snjs'
import { WebApplication } from '@/Application/WebApplication'
import { achievements, METRICS } from '@/Achievements'

/**
 * Standard Red Notes: Auto-empty trash.
 *
 * Permanently deletes notes that have been sitting in the Trash longer than a
 * user-configured age. Because notes are end-to-end encrypted, the server cannot
 * decide what to delete — the CLIENT must perform the permanent deletion. This is
 * irreversible, so the feature is opt-in ("Never" is the default) and only
 * ever acts on items that are actually trashed (`item.trashed === true`).
 *
 * Storage: the chosen interval lives in scoped localStorage (web-only), deliberately NOT
 * in the published `@standardrednotes/models` PrefKey enum, so this stays a web-only
 * change (no build:snjs / models edits). It is therefore per-device, which is the
 * right scope for a destructive maintenance action.
 *
 * Trash age uses the encrypted trashed_at transition timestamp. Legacy items
 * without a known timestamp are retained; edits do not reset the trash clock.
 */

const STORAGE_KEY_PREFIX = 'sn-auto-empty-trash-interval-ms'

/** How often the cleanup pass may run while the app is open. */
const CLEANUP_THROTTLE_MS = 60 * 60 * 1000 // 1 hour

/** Max items to permanently delete per pass, to keep sync payloads reasonable. */
const MAX_DELETES_PER_PASS = 100

const DAY_MS = 24 * 60 * 60 * 1000

/** "Never" — the feature is disabled. */
export const AUTO_EMPTY_TRASH_NEVER = 0

/**
 * Selectable intervals (ms). Automatic deletion is disabled until the user
 * explicitly selects a non-zero interval.
 */
export const AutoEmptyTrashInterval = {
  Never: AUTO_EMPTY_TRASH_NEVER,
  OneDay: 1 * DAY_MS,
  ThreeDays: 3 * DAY_MS,
  OneWeek: 7 * DAY_MS,
  OneMonth: 30 * DAY_MS,
  SixMonths: 182 * DAY_MS,
  OneYear: 365 * DAY_MS,
  FiveYears: 5 * 365 * DAY_MS,
  TenYears: 10 * 365 * DAY_MS,
  TwentyYears: 20 * 365 * DAY_MS,
} as const

export type AutoEmptyTrashIntervalValue = (typeof AutoEmptyTrashInterval)[keyof typeof AutoEmptyTrashInterval]

/** Safe default: never delete anything automatically. */
export const DEFAULT_AUTO_EMPTY_TRASH_INTERVAL_MS: number = AutoEmptyTrashInterval.Never

export const AUTO_EMPTY_TRASH_OPTIONS = [
  { value: AutoEmptyTrashInterval.Never, duration: null },
  { value: AutoEmptyTrashInterval.OneDay, duration: { count: 1, unit: 'day' } },
  { value: AutoEmptyTrashInterval.ThreeDays, duration: { count: 3, unit: 'day' } },
  { value: AutoEmptyTrashInterval.OneWeek, duration: { count: 1, unit: 'week' } },
  { value: AutoEmptyTrashInterval.OneMonth, duration: { count: 1, unit: 'month' } },
  { value: AutoEmptyTrashInterval.SixMonths, duration: { count: 6, unit: 'month' } },
  { value: AutoEmptyTrashInterval.OneYear, duration: { count: 1, unit: 'year' } },
  { value: AutoEmptyTrashInterval.FiveYears, duration: { count: 5, unit: 'year' } },
  { value: AutoEmptyTrashInterval.TenYears, duration: { count: 10, unit: 'year' } },
  { value: AutoEmptyTrashInterval.TwentyYears, duration: { count: 20, unit: 'year' } },
] as const

const VALID_INTERVALS = new Set<number>(AUTO_EMPTY_TRASH_OPTIONS.map((o) => o.value))

/**
 * Scope destructive preferences to the signed-in account where possible and to
 * the persistent application profile for account-less use.
 */
export function autoEmptyTrashStorageScope(application: WebApplication): string {
  return application.sessions.getUser()?.uuid ?? application.identifier
}

function scopedStorageKey(scope: string): string {
  return `${STORAGE_KEY_PREFIX}:${encodeURIComponent(scope)}`
}

/**
 * Read the configured interval from scoped localStorage. Missing, legacy
 * unscoped, malformed, and inaccessible values all fail closed to Never.
 */
export function readAutoEmptyTrashInterval(scope: string): number {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_AUTO_EMPTY_TRASH_INTERVAL_MS
  }
  try {
    const raw = localStorage.getItem(scopedStorageKey(scope))
    if (raw === null) {
      return DEFAULT_AUTO_EMPTY_TRASH_INTERVAL_MS
    }
    const parsed = Number(raw)
    if (Number.isFinite(parsed) && VALID_INTERVALS.has(parsed)) {
      return parsed
    }
    return DEFAULT_AUTO_EMPTY_TRASH_INTERVAL_MS
  } catch {
    return DEFAULT_AUTO_EMPTY_TRASH_INTERVAL_MS
  }
}

/** Persist a validated configured interval. Invalid input is stored as Never. */
export function writeAutoEmptyTrashInterval(scope: string, intervalMs: number): void {
  if (typeof localStorage === 'undefined') {
    return
  }
  try {
    const safeInterval =
      Number.isFinite(intervalMs) && VALID_INTERVALS.has(intervalMs) ? intervalMs : AUTO_EMPTY_TRASH_NEVER
    localStorage.setItem(scopedStorageKey(scope), String(safeInterval))
  } catch {
    /* storage may be unavailable; the setting display is best-effort */
  }
}

/**
 * PURE selector — the heart of the feature, kept side-effect-free so it can be
 * unit-tested exhaustively. Given a list of items, the configured interval, and a
 * reference "now", returns exactly the trashed notes that are due for permanent
 * deletion.
 *
 * Rules:
 *   - intervalMs <= 0 ("Never") returns an empty array (feature disabled).
 *   - Only items with `trashed === true` are ever considered.
 *   - An item is due when (now - trashed_at) >= intervalMs.
 */
export function selectTrashedItemsDueForDeletion(items: SNNote[], intervalMs: number, now: number): SNNote[] {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    return []
  }

  return items.filter((item) => {
    if (!item.trashed) {
      return false
    }
    const modified = typeof item.content?.trashed_at === 'string' ? Date.parse(item.content.trashed_at) : NaN
    if (!Number.isFinite(modified) || modified > now) {
      return false
    }
    return now - modified >= intervalMs
  })
}

export class AutoEmptyTrashService {
  private lastRunAt = 0
  private hasRunInitialPass = false
  private running = false
  private disposer?: () => void

  constructor(private application: WebApplication) {
    this.disposer = this.application.addEventObserver(async (event) => {
      // Run after the first full sync so the trash list reflects the server,
      // then opportunistically on later full syncs subject to the throttle.
      if (event === ApplicationEvent.CompletedFullSync) {
        void this.runCleanupIfDue()
      }
    })
  }

  deinit(): void {
    this.disposer?.()
    this.disposer = undefined
    ;(this.application as unknown) = undefined
  }

  /** Throttled entry point. Safe to call as often as syncs occur. */
  async runCleanupIfDue(): Promise<void> {
    const now = Date.now()

    // Always allow the first pass after startup; afterwards honor the throttle.
    if (this.hasRunInitialPass && now - this.lastRunAt < CLEANUP_THROTTLE_MS) {
      return
    }

    await this.runCleanup(now)
  }

  /**
   * Perform one cleanup pass. Guards against offline/no-session and overlapping
   * runs, batches deletes, and catches errors per item so one bad item can't abort
   * the whole pass. Returns the number of items permanently deleted (for tests).
   */
  async runCleanup(now = Date.now()): Promise<number> {
    if (!this.application || this.running) {
      return 0
    }

    const application = this.application
    const scope = autoEmptyTrashStorageScope(application)
    const intervalMs = readAutoEmptyTrashInterval(scope)
    if (intervalMs <= 0) {
      // "Never" — feature disabled. Still mark the initial pass as done so the
      // throttle behaves consistently if the user later enables it.
      this.hasRunInitialPass = true
      this.lastRunAt = now
      return 0
    }

    // Offline guard: there is no point attempting destructive deletes + sync while
    // offline. navigator.onLine is a best-effort hint; a signed-out local-only
    // session is still allowed (deletes persist to local storage and sync later).
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return 0
    }

    this.running = true
    this.hasRunInitialPass = true
    this.lastRunAt = now

    try {
      const trashed = this.application.items.trashedItems
      const due = selectTrashedItemsDueForDeletion(trashed, intervalMs, now).slice(0, MAX_DELETES_PER_PASS)

      if (due.length === 0) {
        return 0
      }

      let deleted = 0
      for (const item of due) {
        // Re-read after each asynchronous deletion. Restore, retrash, permission
        // changes and account teardown must not act on this stale due-list.
        if (
          this.application !== application ||
          autoEmptyTrashStorageScope(application) !== scope ||
          readAutoEmptyTrashInterval(scope) !== intervalMs
        ) {
          break
        }
        const current = application.items.findItem<SNNote>(item.uuid)
        if (
          !current ||
          current.locked ||
          current.content.trashed_at !== item.content.trashed_at ||
          !selectTrashedItemsDueForDeletion([current], intervalMs, now).length
        ) {
          continue
        }
        const vault = application.vaults.getItemVault(current)
        if (
          !application.isAuthorizedToRenderItem(current) ||
          (vault?.isSharedVaultListing() && application.vaultUsers.isCurrentUserReadonlyVaultMember(vault))
        ) {
          continue
        }
        try {
          await application.mutator.deleteItem(current)
          deleted++
          achievements.increment(METRICS.itemsDeletedTotal)
        } catch (error) {
          console.error('[AutoEmptyTrash] Failed to permanently delete trashed item', error)
        }
      }

      if (deleted > 0 && this.application === application && autoEmptyTrashStorageScope(application) === scope) {
        application.sync.sync().catch(console.error)
        // eslint-disable-next-line no-console
        console.log(`[AutoEmptyTrash] Permanently deleted ${deleted} trashed note(s) older than the configured age.`)
      }

      return deleted
    } finally {
      this.running = false
    }
  }
}
