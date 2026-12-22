import { action, makeObservable, observable, runInAction } from 'mobx'
import { PrefKey } from '@standardrednotes/snjs'
import { WebApplication } from '@/Application/WebApplication'
import {
  DEFAULT_SEARCH_INDEX_SETTINGS,
  normalizeSearchIndexSettings,
  SearchIndexRunnerStatus,
  SearchIndexSchedulerMode,
  SearchIndexScope,
  SearchIndexScopeMode,
  SearchIndexSettings,
  SearchIndexSettingsKey,
} from './searchIndexSettings'

/**
 * Standard Red Notes: imperative runner for the background search indexer.
 *
 * Owns the runtime controls the Search & Indexing settings pane exposes:
 *  - enable/disable the background indexer (master on/off, persisted);
 *  - start()/stop() the runner imperatively;
 *  - a scheduler with several modes:
 *      'on-change' — keep the index live via the controller's incremental
 *                    collectIndexUpdates path (no scheduled full rebuild);
 *      'idle'      — refresh on app idle via requestIdleCallback (timer fallback);
 *      'interval'  — periodic full re-index every intervalMinutes;
 *      'manual'    — only rebuild on an explicit rebuildNow() call;
 *  - a scope (whitelist/blacklist by tag) controlling WHICH notes get indexed;
 *  - a manual purge that clears the index and resets status.
 *
 * The heavy work itself runs OFF the main thread inside ThreadedSearchIndex (the
 * ItemListController owns that instance); this runner just drives WHEN a rebuild
 * happens and WHAT the scope is. When disabled or stopped, search transparently
 * falls back to the existing on-demand index/substring path in the controller.
 *
 * Settings persist via the app-storage K/V (no @standardrednotes/models changes).
 */
export class SearchIndexRunner {
  settings: SearchIndexSettings = DEFAULT_SEARCH_INDEX_SETTINGS
  status: SearchIndexRunnerStatus = 'disabled'
  /** True while a rebuild is in flight (drives the "indexing…" UI state). */
  isIndexing = false
  /** True once start() has been called and the runner is active. */
  isRunning = false
  /**
   * True after the user KILLED the worker thread (killWorker()) and before a
   * restartWorker(). Distinct from stop(): the worker OS thread is terminated, not
   * just the scheduler. Drives the "stopped" status + restart affordance in the UI.
   */
  isWorkerKilled = false
  /**
   * Live "current job" the indexer is working on: processed/total notes of the
   * in-flight rebuild, or null when idle. Fed by the worker's progress heartbeats.
   */
  currentJob: { processed: number; total: number } | null = null

  private cancelWarmup?: () => void
  private intervalHandle: ReturnType<typeof setInterval> | null = null
  private idleHandle: number | null = null
  private idleCooldownHandle: ReturnType<typeof setTimeout> | null = null
  private schedulerGeneration = 0
  private disposed = false
  /** Minimum delay between scheduled idle rebuilds, independent of browser idle time. */
  private static readonly IDLE_RESCHEDULE_MS = 5 * 60 * 1000

  constructor(private application: WebApplication) {
    makeObservable(this, {
      settings: observable,
      status: observable,
      isIndexing: observable,
      isRunning: observable,
      isWorkerKilled: observable,
      currentJob: observable,
      setSettings: action,
      setStatus: action,
      setIsIndexing: action,
      setIsRunning: action,
      setIsWorkerKilled: action,
      setCurrentJob: action,
    })

    this.settings = this.readSettings()
    this.status = this.settings.enabled ? 'idle' : 'disabled'

    // Push the persisted scope into the controller before any (re)build so the
    // very first index respects the configured whitelist/blacklist.
    this.syncScopeToController()

    // Subscribe to the worker's live rebuild progress so the settings UI can show
    // the "current job" (processed / total). Best-effort: the controller may not be
    // constructed during very early launch (mirrors syncScopeToController).
    this.subscribeToProgress()

    // Auto-start the scheduler on launch when the user left it enabled.
    if (this.settings.enabled) {
      this.setIsRunning(true)
      this.armScheduler()
      // Timed modes already have a first tick. Only on-change needs a baseline.
      if (this.settings.schedulerMode === 'on-change') {
        this.scheduleWarmup()
      }
    }
  }

  // --- persistence ---------------------------------------------------------

  private readSettings(): SearchIndexSettings {
    try {
      const raw = this.application.getValue<Partial<SearchIndexSettings> | undefined>(SearchIndexSettingsKey)
      return normalizeSearchIndexSettings(raw)
    } catch {
      return normalizeSearchIndexSettings(undefined)
    }
  }

  private persist(settings: SearchIndexSettings): void {
    try {
      this.application.setValue(SearchIndexSettingsKey, settings)
    } catch {
      // Storage may be unavailable (e.g. before launch); in-memory state still applies.
    }
  }

  // --- mobx action setters -------------------------------------------------

  setSettings = (settings: SearchIndexSettings): void => {
    this.settings = settings
  }

  setStatus = (status: SearchIndexRunnerStatus): void => {
    this.status = status
  }

  setIsIndexing = (value: boolean): void => {
    this.isIndexing = value
  }

  setIsRunning = (value: boolean): void => {
    this.isRunning = value
  }

  setIsWorkerKilled = (value: boolean): void => {
    this.isWorkerKilled = value
  }

  setCurrentJob = (job: { processed: number; total: number } | null): void => {
    this.currentJob = job
  }

  /** Wire the controller's worker-progress heartbeats into observable currentJob. */
  private subscribeToProgress(): void {
    try {
      this.application.itemListController.setSearchIndexProgressListener((progress) => {
        runInAction(() => this.setCurrentJob(progress))
      })
    } catch {
      // Controller not ready yet; the runner is created on LocalDataLoaded (after the
      // controller exists), so in practice this path is never taken.
    }
  }

  // --- public controls -----------------------------------------------------

  /** Current inclusion/exclusion scope (read by the controller's index build). */
  get scope(): SearchIndexScope {
    return this.settings.scope
  }

  /** Master enable/disable. Disabling stops the runner; enabling starts it. */
  setEnabled(enabled: boolean): void {
    const next = normalizeSearchIndexSettings({ ...this.settings, enabled })
    this.setSettings(next)
    this.persist(next)
    // Keep the existing query-time fast path in lockstep with the master toggle.
    void this.application.setPreference(PrefKey.SearchIndexEnabled, enabled)
    if (enabled) {
      this.start()
    } else {
      this.stop()
    }
  }

  /** Update the scheduler mode and (re)arm the scheduler. */
  setSchedulerMode(mode: SearchIndexSchedulerMode): void {
    const next = normalizeSearchIndexSettings({ ...this.settings, schedulerMode: mode })
    this.setSettings(next)
    this.persist(next)
    if (this.isRunning) {
      this.armScheduler()
    }
  }

  /** Update the re-index interval (minutes) and re-arm if running on interval mode. */
  setIntervalMinutes(minutes: number): void {
    const next = normalizeSearchIndexSettings({ ...this.settings, intervalMinutes: minutes })
    this.setSettings(next)
    this.persist(next)
    if (this.isRunning && next.schedulerMode === 'interval') {
      this.armScheduler()
    }
  }

  /** Replace the whole inclusion/exclusion scope and rebuild so it takes effect. */
  setScope(scope: SearchIndexScope): void {
    const next = normalizeSearchIndexSettings({ ...this.settings, scope })
    this.setSettings(next)
    this.persist(next)
    this.syncScopeToController()
    // The scope changes WHICH notes belong in the index, so a full rebuild is the
    // only way to apply it (incremental updates only react to item changes).
    if (this.settings.enabled) {
      void this.rebuildNow()
    }
  }

  /** Mirror the runner's scope into the controller that owns the index build. */
  private syncScopeToController(): void {
    try {
      this.application.itemListController.setSearchIndexScope(this.settings.scope)
    } catch {
      // Controller may not be constructed yet during early launch; the constructor
      // re-syncs and rebuildNow() reads the scope again, so this is best-effort.
    }
  }

  /** Convenience: change just the scope mode, keeping the selected tags. */
  setScopeMode(mode: SearchIndexScopeMode): void {
    this.setScope({ ...this.settings.scope, mode })
  }

  /** Convenience: change just the scope tag set, keeping the mode. */
  setScopeTagIds(tagIds: string[]): void {
    this.setScope({ ...this.settings.scope, tagIds })
  }

  /**
   * Start the background indexer: mark running, do an initial rebuild, and arm the
   * scheduler if configured. No-op when disabled or already running.
   */
  start(): void {
    if (this.disposed || !this.settings.enabled || this.isRunning) {
      return
    }
    this.setIsRunning(true)
    this.setStatus('idle')
    void this.rebuildNow()
    this.armScheduler()
  }

  /** Stop the runner: clear all schedulers and go disabled/idle. */
  stop(): void {
    this.clearScheduler()
    this.setIsRunning(false)
    this.setStatus(this.settings.enabled ? 'idle' : 'disabled')
  }

  /**
   * Force a fresh rebuild now (manual "Rebuild now" button or a scheduler tick).
   * Drives the indexing status and never overlaps two builds.
   */
  async rebuildNow(): Promise<void> {
    if (this.disposed || this.isIndexing) {
      return
    }
    this.cancelWarmup?.()
    this.setIsIndexing(true)
    this.setStatus('indexing')
    try {
      await this.application.itemListController.rebuildSearchIndex()
    } catch {
      // Swallow: the controller falls back to on-demand/substring search on failure.
    } finally {
      runInAction(() => {
        this.setIsIndexing(false)
        this.setCurrentJob(null)
        this.setStatus(this.workerKilledStatus() ?? (this.settings.enabled ? 'idle' : 'disabled'))
      })
    }
  }

  /** 'stopped' iff the worker was killed by the user; otherwise null (caller decides). */
  private workerKilledStatus(): SearchIndexRunnerStatus | null {
    return this.isWorkerKilled ? 'stopped' : null
  }

  /**
   * Hard-KILL the background index Web Worker thread (user action). Terminates the OS
   * thread via the controller, stops the scheduler, and transitions to a clear
   * "stopped" state. Search still works against the already-built index / substring
   * fallback; the index can be rebuilt and the worker restarted via restartWorker().
   */
  killWorker(): void {
    this.application.itemListController.killSearchIndexWorker()
    this.setIsWorkerKilled(true)
    // Stop scheduling rebuilds too — a killed worker shouldn't be handed fresh work.
    this.clearScheduler()
    this.setIsRunning(false)
    this.setCurrentJob(null)
    this.setStatus('stopped')
  }

  /**
   * Restart the worker after killWorker(): re-spawn the thread (cleanly, no leak /
   * double-worker) and, when the indexer is enabled, resume the runner + do a fresh
   * rebuild so the index is warm again.
   */
  restartWorker(): void {
    this.application.itemListController.restartSearchIndexWorker()
    this.setIsWorkerKilled(false)
    if (this.settings.enabled) {
      this.setStatus('idle')
      this.start()
    } else {
      this.setStatus('disabled')
    }
  }

  /**
   * Manual purge: clear the in-memory/worker index (and any lazily-cached query
   * results) and reset the runner status. The next query/rebuild repopulates it.
   */
  purgeIndex(): void {
    this.cancelWarmup?.()
    this.application.itemListController.flushSearchIndex()
    this.setIsIndexing(false)
    this.setStatus(this.settings.enabled ? 'idle' : 'disabled')
  }

  // --- scheduler -----------------------------------------------------------

  private scheduleWarmup(): void {
    // A query can finish building the index while launch is still busy.
    const run = () => {
      if (this.cancelWarmup !== cancel) {
        return
      }
      this.cancelWarmup = undefined
      if (!this.application.itemListController.searchIndexState.isBuilt) {
        void this.rebuildNow()
      }
    }
    const cancel = () => {
      this.cancelWarmup = undefined
      unschedule()
    }
    let unschedule: () => void
    if (typeof globalThis.requestIdleCallback === 'function') {
      const handle = globalThis.requestIdleCallback(run, { timeout: 5000 })
      unschedule = () => globalThis.cancelIdleCallback?.(handle)
    } else {
      const handle = setTimeout(run, 1000)
      unschedule = () => clearTimeout(handle)
    }
    this.cancelWarmup = cancel
  }

  private armScheduler(): void {
    this.clearScheduler()
    if (this.disposed || !this.isRunning) {
      return
    }
    const generation = this.schedulerGeneration
    switch (this.settings.schedulerMode) {
      case 'interval': {
        const periodMs = this.settings.intervalMinutes * 60 * 1000
        this.intervalHandle = setInterval(() => {
          if (generation === this.schedulerGeneration) {
            void this.rebuildNow()
          }
        }, periodMs)
        break
      }
      case 'idle':
        this.scheduleIdleRebuild(generation)
        break
      // 'on-change' relies on the controller's incremental collectIndexUpdates path
      // after warmup or the first query; 'manual'/'off' arm nothing.
      case 'on-change':
      case 'manual':
      case 'off':
        break
    }
  }

  /**
   * Wait for the cadence first, then request idle time. requestIdleCallback's
   * timeout is a deadline, so using it alone can continuously rebuild on idle PCs.
   * Fence both queued callbacks and async completions against scheduler changes.
   */
  private scheduleIdleRebuild(generation: number): void {
    const isCurrent = () =>
      !this.disposed &&
      generation === this.schedulerGeneration &&
      this.isRunning &&
      this.settings.schedulerMode === 'idle'
    this.idleCooldownHandle = setTimeout(() => {
      if (!isCurrent()) {
        return
      }
      this.idleCooldownHandle = null
      const run = () => {
        if (!isCurrent()) {
          return
        }
        this.idleHandle = null
        void this.rebuildNow().finally(() => {
          if (isCurrent()) {
            this.scheduleIdleRebuild(generation)
          }
        })
      }
      const ric = (globalThis as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number })
        .requestIdleCallback
      if (typeof ric === 'function') {
        this.idleHandle = ric(run, { timeout: SearchIndexRunner.IDLE_RESCHEDULE_MS })
      } else {
        run()
      }
    }, SearchIndexRunner.IDLE_RESCHEDULE_MS)
  }

  private clearScheduler(): void {
    this.cancelWarmup?.()
    this.schedulerGeneration++
    if (this.intervalHandle !== null) {
      clearInterval(this.intervalHandle)
      this.intervalHandle = null
    }
    if (this.idleCooldownHandle !== null) {
      clearTimeout(this.idleCooldownHandle)
      this.idleCooldownHandle = null
    }
    if (this.idleHandle !== null) {
      const cic = (globalThis as { cancelIdleCallback?: (handle: number) => void }).cancelIdleCallback
      if (typeof cic === 'function') {
        cic(this.idleHandle)
      }
      this.idleHandle = null
    }
  }

  /** Release timers + the progress subscription; call on application teardown. */
  deinit(): void {
    this.disposed = true
    this.setIsRunning(false)
    this.clearScheduler()
    try {
      this.application.itemListController.setSearchIndexProgressListener(null)
    } catch {
      // Controller may already be torn down; nothing to detach.
    }
  }
}
