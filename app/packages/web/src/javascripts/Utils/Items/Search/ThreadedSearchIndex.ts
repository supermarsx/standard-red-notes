// Main-thread client that runs the heavy index BUILD off the UI thread.
//
// The synchronous SearchIndex (SearchIndex.ts) is unchanged and still owns the
// query path: ThreadedSearchIndex keeps a local SearchIndex instance that serves
// search()/isBuilt/size synchronously exactly as before. What moves to the worker
// is the expensive O(n) tokenization in rebuild()/updateMany(): we post the note
// text to searchIndex.worker.ts, it builds and returns a structured-clone
// snapshot, and we adopt it on the main thread via loadSnapshot() (cheap Map/Set
// rehydration, no re-tokenization). The UI never janks on a big rebuild.
//
// Fallback: when Workers are unavailable (jest/jsdom, SSR, or worker construction
// failure) we transparently build on the main thread — identical results, just
// without the offload. Gate is `typeof Worker !== 'undefined'`.

import { IndexableNote, SearchIndex, SearchIndexOptions, SearchQueryOptions } from './SearchIndex'
import { SearchIndexWorkerRequest, SearchIndexWorkerResponse } from './searchIndexWorkerProtocol'
// worker-loader rewrites this module into a Worker constructor at build time (see
// the `/\.worker\.tsx?$/` rule in web.webpack.config.js). Importing it as a
// namespace and casting to a Worker constructor — instead of `new Worker(new
// URL(..., import.meta.url))` — keeps ts-jest happy (its CommonJS module target
// rejects `import.meta`) while still giving webpack the worker. The constructor is
// only ever called when `typeof Worker !== 'undefined'`, so jest (jsdom has no
// Worker) never evaluates it and always takes the inline main-thread fallback.
import * as SearchIndexWorkerModule from './searchIndex.worker'

// worker-loader (esModule: true, the default) emits the Worker constructor as the
// module's DEFAULT export, so `import * as M` yields `{ default: Ctor }`. Casting
// the namespace object straight to a constructor — `M as { new(): Worker }` — makes
// `new M()` throw ("M is not a constructor"), which silently disabled the worker and
// pinned this index to the main-thread fallback. Pick `.default` when present, else
// fall back to the namespace (covers esModule: false). Mirrors DecryptionPool.
const SearchIndexWorker = ((SearchIndexWorkerModule as { default?: { new (): Worker } }).default ??
  (SearchIndexWorkerModule as unknown as { new (): Worker })) as { new (): Worker }

/**
 * Per-request response deadline. A worker that HANGS mid-rebuild never fires onerror,
 * so without this rebuild()/updateMany() would await send() forever. On expiry we
 * tear the worker down (settling every pending send) and the caller falls back to the
 * synchronous local build — the index is never left unbuilt and the UI never freezes.
 */
const REQUEST_TIMEOUT_MS = 30_000

/** Lifetime cap on worker restarts; past it we stay on the inline main-thread path. */
const MAX_WORKER_RESTARTS = 5

/** Base backoff before restarting a crashed/hung worker; grows with the attempt. */
const RESTART_BACKOFF_MS = 1_000

type PendingResolver = (response: SearchIndexWorkerResponse) => void

/** Live "current job" heartbeat surfaced to the settings UI while a rebuild runs. */
export type SearchIndexProgress = { processed: number; total: number }

/** Subscriber for progress heartbeats; see setProgressListener. */
export type SearchIndexProgressListener = (progress: SearchIndexProgress) => void

/**
 * Omit that distributes over a union, so each member of the discriminated
 * SearchIndexWorkerRequest union keeps its own shape minus `requestId` (a plain
 * `Omit<Union, K>` would collapse to only the common keys).
 */
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never

type SearchIndexWorkerRequestPayload = DistributiveOmit<SearchIndexWorkerRequest, 'requestId'>

export class ThreadedSearchIndex {
  /** Synchronous main-thread index that always serves queries (kept in sync). */
  private readonly local: SearchIndex
  private worker: Worker | null = null
  private nextRequestId = 1
  private readonly pending = new Map<number, PendingResolver>()
  private readonly options: SearchIndexOptions
  private destroyed = false
  private workerRestarts = 0
  /** The latest build owns adoption; incremental edits are replayed after its snapshot. */
  private activeBuild: { updates: Map<string, IndexableNote | null> } | null = null
  /**
   * True after an explicit, user-initiated killWorker(). Distinct from a crash/hang
   * teardown: while set, the worker is deliberately absent and must NOT auto-restart
   * (search degrades to the already-built local index / substring fallback) until
   * restartWorker() clears it. Distinct from `destroyed`, which is permanent.
   */
  private killed = false
  private progressListener: SearchIndexProgressListener | null = null

  private workerStartAttempted = false

  constructor(options: SearchIndexOptions = {}) {
    this.options = options
    this.local = new SearchIndex(options)
  }

  /** True when a real Web Worker is offloading builds; false for the inline fallback. */
  get isThreaded(): boolean {
    return this.worker !== null
  }

  /** True after an explicit killWorker() and before restartWorker() re-spawns it. */
  get isKilled(): boolean {
    return this.killed
  }

  /**
   * Subscribe to live rebuild progress ("current job") heartbeats. Pass null to
   * unsubscribe. Survives worker restarts (the listener lives on this client, not on
   * the Worker), so callers set it once.
   */
  setProgressListener(listener: SearchIndexProgressListener | null): void {
    this.progressListener = listener
  }

  get isBuilt(): boolean {
    return this.local.isBuilt
  }

  get size(): number {
    return this.local.size
  }

  private tryStartWorker(): void {
    this.workerStartAttempted = true
    if (typeof Worker === 'undefined' || this.destroyed || this.killed) {
      return
    }
    try {
      const worker = new SearchIndexWorker()
      this.worker = worker
      worker.onmessage = (event: MessageEvent<SearchIndexWorkerResponse>) => {
        if (this.worker !== worker) {
          return
        }
        // Progress heartbeats stream under the rebuild's requestId but must NOT settle
        // (or delete) the pending request — only the final 'rebuilt' does that.
        if (event.data.type === 'progress') {
          this.progressListener?.({ processed: event.data.processed, total: event.data.total })
          return
        }
        const resolver = this.pending.get(event.data.requestId)
        if (resolver) {
          this.pending.delete(event.data.requestId)
          resolver(event.data)
        }
      }
      worker.onerror = () => {
        // If the worker dies, fall back to main-thread building so search keeps working.
        this.teardownWorker(worker)
      }
      void this.send({ type: 'configure', options: this.options }).catch(() => this.teardownWorker(worker))
    } catch {
      this.worker = null
    }
  }

  private teardownWorker(expectedWorker: Worker | null = this.worker): void {
    if (this.worker !== expectedWorker) {
      return
    }
    if (this.worker) {
      // Drop the handlers before terminating so a late-queued message/error can't fire
      // into a torn-down client (belt-and-braces; terminate() already stops delivery).
      this.worker.onmessage = null
      this.worker.onerror = null
      this.worker.terminate()
      this.worker = null
    }
    // Settle every in-flight send so no caller is left awaiting: resolve each with an
    // error response, which makes rebuild()/updateMany() take their local fallback
    // instead of hanging on a promise that will never resolve.
    for (const [requestId, resolver] of this.pending) {
      resolver({ type: 'error', requestId, message: 'search index worker torn down' })
    }
    this.pending.clear()
    // Bring the worker back (bounded, with backoff) for FUTURE operations; the current
    // one already fell back to the local index. destroy() sets `destroyed` first so a
    // teardown-on-destroy never schedules a restart.
    this.scheduleRestart()
  }

  private scheduleRestart(): void {
    if (this.destroyed || this.killed || typeof Worker === 'undefined') {
      return
    }
    if (this.workerRestarts >= MAX_WORKER_RESTARTS) {
      return
    }
    this.workerRestarts++
    const delay = RESTART_BACKOFF_MS * this.workerRestarts
    setTimeout(() => {
      if (this.destroyed || this.worker) {
        return
      }
      this.tryStartWorker()
    }, delay)
  }

  private send(message: SearchIndexWorkerRequestPayload): Promise<SearchIndexWorkerResponse> {
    const worker = this.worker
    if (!worker) {
      return Promise.reject(new Error('worker unavailable'))
    }
    const requestId = this.nextRequestId++
    return new Promise<SearchIndexWorkerResponse>((resolve, reject) => {
      // Bounded wait: a hung worker never posts back, so without this rebuild() would
      // await forever. On expiry, tear the worker down (settling siblings + scheduling
      // a restart) and reject so the caller builds locally.
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        this.teardownWorker(worker)
        reject(new Error('search index worker timed out'))
      }, REQUEST_TIMEOUT_MS)

      this.pending.set(requestId, (response) => {
        clearTimeout(timer)
        resolve(response)
      })
      try {
        worker.postMessage({ ...message, requestId } as SearchIndexWorkerRequest)
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(requestId)
        reject(error)
      }
    })
  }

  /**
   * (Re)build the whole index from the given notes. Off-thread when possible; the
   * resulting snapshot is adopted by the local index so subsequent search() calls
   * are synchronous and identical to the non-threaded path. Falls back to building
   * locally if the worker is missing or errors.
   */
  async rebuild(notes: IndexableNote[]): Promise<void> {
    if (this.destroyed) {
      return
    }
    // Defer worker creation until needed. Subsequent attempts belong to the
    // bounded restart policy or an explicit restartWorker().
    if (!this.workerStartAttempted) {
      this.tryStartWorker()
    }
    const build = { updates: new Map<string, IndexableNote | null>() }
    this.activeBuild = build
    const worker = this.worker
    const input = notes.map((note) => ({ ...note }))
    try {
      let snapshot: Extract<SearchIndexWorkerResponse, { type: 'rebuilt' }>['snapshot'] = null
      if (worker) {
        try {
          const response = await this.send({ type: 'rebuild', notes: input })
          if (response.type === 'rebuilt') {
            snapshot = response.snapshot
          }
        } catch {
          this.teardownWorker(worker)
        }
      }
      // A purge, shutdown or newer rebuild revoked this result, including fallback.
      if (this.activeBuild !== build || this.destroyed) {
        return
      }
      if (snapshot) {
        this.local.loadSnapshot(snapshot)
      } else {
        this.local.rebuild(input)
      }
      const changed: IndexableNote[] = []
      const removed: string[] = []
      for (const [uuid, note] of build.updates) {
        if (note) {
          changed.push(note)
        } else {
          removed.push(uuid)
        }
      }
      if (build.updates.size) {
        this.local.updateMany(changed, removed)
      }
    } finally {
      if (this.activeBuild === build) {
        this.activeBuild = null
      }
    }
  }

  /** Ensure the index is built once; lazy/async build via the worker when needed. */
  async ensureBuilt(notesProvider: () => IndexableNote[]): Promise<void> {
    if (this.local.isBuilt) {
      return
    }
    await this.rebuild(notesProvider())
  }

  /**
   * Apply a coalesced batch of incremental changes. Mirrors SearchIndex.updateMany.
   * Applied to the local index immediately (incremental work is cheap and keeps
   * queries correct without a round-trip) and forwarded to the worker so its copy
   * stays in sync for the next full rebuild.
   */
  updateMany(changedOrInserted: IndexableNote[], removed: string[]): void {
    if (this.destroyed) {
      return
    }
    if (this.activeBuild) {
      for (const uuid of removed) {
        this.activeBuild.updates.set(uuid, null)
      }
      for (const note of changedOrInserted) {
        this.activeBuild.updates.set(note.uuid, { ...note })
      }
    }
    this.local.updateMany(changedOrInserted, removed)
    if (this.worker) {
      const worker = this.worker
      void this.send({ type: 'updateMany', changedOrInserted, removed }).catch(() => this.teardownWorker(worker))
    }
  }

  /** Synchronous query — identical behavior/return contract to SearchIndex.search. */
  search(query: string, options: SearchQueryOptions = {}): string[] | null {
    return this.local.search(query, options)
  }

  /** Clear the index everywhere; the next ensureBuilt() rebuilds lazily. */
  flush(): void {
    this.activeBuild = null
    this.local.flush()
    if (this.worker) {
      const worker = this.worker
      void this.send({ type: 'flush' }).catch(() => this.teardownWorker(worker))
    }
  }

  refresh(): void {
    this.flush()
  }

  /**
   * User-initiated HARD STOP of the worker thread. Terminates the Web Worker,
   * settles every in-flight send (so nothing hangs), clears its handlers + our
   * reference, and — unlike a crash teardown — does NOT auto-restart. Search keeps
   * working against whatever the local index already holds (and the substring
   * fallback); the index can still be rebuilt on the main thread. Reversible via
   * restartWorker(). Idempotent.
   */
  killWorker(): void {
    this.activeBuild = null
    this.killed = true
    if (this.worker) {
      this.worker.onmessage = null
      this.worker.onerror = null
      this.worker.terminate()
      this.worker = null
    }
    // Settle in-flight sends so no rebuild()/updateMany() is left awaiting forever.
    for (const [requestId, resolver] of this.pending) {
      resolver({ type: 'error', requestId, message: 'search index worker killed' })
    }
    this.pending.clear()
  }

  /**
   * Re-spawn the worker after a killWorker() (a no-op if it is already live or the
   * client was destroyed). Clears the killed flag, resets the restart budget so a
   * FUTURE crash can still self-heal, and re-configures the fresh worker. The
   * progress listener persists on this client, so live progress resumes cleanly with
   * no leak and no double-worker.
   */
  restartWorker(): void {
    if (this.destroyed) {
      return
    }
    this.killed = false
    this.workerRestarts = 0
    if (!this.worker) {
      this.tryStartWorker()
    }
  }

  /** Release the worker. Call when the owning controller is torn down. */
  destroy(): void {
    // Set first so the teardown below settles pending sends but never schedules a
    // restart of a pool we are deliberately shutting down.
    this.destroyed = true
    this.activeBuild = null
    this.teardownWorker()
  }
}
