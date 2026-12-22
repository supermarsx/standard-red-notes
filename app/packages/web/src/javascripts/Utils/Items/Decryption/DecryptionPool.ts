// Main-thread manager for the off-main-thread decryption worker pool.
//
// Fans batches of payloads out across a pool of decryption workers, so
// cold-loading a large vault decrypts in parallel across CPU cores instead of
// blocking the main thread with one long synchronous WASM loop. Implements
// PayloadDecryptionPoolInterface, which ItemsEncryptionService calls when
// AVAILABLE + ENABLED, falling back to its sync path otherwise.
//
// Workers are spawned LAZILY up to a max. Each worker compiles its OWN libsodium
// WASM on first use, so eagerly spinning N workers on a 40-core box made SMALL
// vaults SLOWER (heavy per-worker init + structured-clone overhead dominated the
// tiny amount of real work). Instead we start with INITIAL_WORKERS and add a
// worker only when a decrypt call has more batches than live workers, capped at
// `maxWorkers`. A small vault that only queues a couple batches therefore never
// spins more than a couple workers (no 40x WASM init), while a big cold-load grows
// the pool up to a bounded automatic cap (or an explicit user ceiling).
//
// Worker construction MIRRORS ThreadedSearchIndex: worker-loader rewrites the
// `*.worker.ts` import into a Worker constructor at build time (see the
// `/\.worker\.tsx?$/` rule in web.webpack.config.js). We import it as a namespace
// and cast — instead of `new Worker(new URL(..., import.meta.url))` — so ts-jest
// (CommonJS target, no import.meta) stays happy. The constructor only runs when
// `typeof Worker !== 'undefined'`, so jest/jsdom (no Worker) never evaluates it.

import {
  DecryptedParameters,
  ErrorDecryptingParameters,
  ItemContent,
  PayloadDecryptionPoolInterface,
  PooledDecryptionJob,
} from '@standardrednotes/snjs'
import { DecryptionWorkerRequest, DecryptionWorkerResponse } from './decryptionWorkerProtocol'
import * as DecryptionWorkerModule from './decryption.worker'

// worker-loader (esModule: true, the default) emits the Worker constructor as the
// module's DEFAULT export, so `import * as M` yields `{ default: Ctor }`. Casting
// the namespace object straight to a constructor — `M as { new(): Worker }` — makes
// `new M()` throw ("M is not a constructor"), which silently zeroed the pool. Pick
// `.default` when present, else fall back to the namespace (covers esModule: false).
const DecryptionWorker = ((DecryptionWorkerModule as { default?: { new (): Worker } }).default ??
  (DecryptionWorkerModule as unknown as { new (): Worker })) as { new (): Worker }

/**
 * Max payloads per postMessage batch, and the small/medium-load ramp granularity
 * (one worker spun per BATCH_SIZE jobs). Large enough to amortize the structured
 * clone + round-trip cost, small enough that batches spread evenly across workers
 * and the first results stream back quickly. We never send a bigger message than
 * this, so peak per-message clone size is bounded regardless of pool width.
 */
const BATCH_SIZE = 500

// V004 ciphertext is ASCII. Budget the dominant clone cost without encoding the
// strings again. A single larger item must travel alone, never split or skipped.
const MAX_BATCH_CONTENT_CHARS = 1024 * 1024

/**
 * Floor on the count-based target before applying the ciphertext budget, so
 * saturating a high-core box doesn't degenerate into a flood of trivially small
 * postMessages (each still carries fixed per-round-trip overhead).
 */
const MIN_BATCH_SIZE = 64

/**
 * At/above this job count a decrypt call is treated as a bulk cold-load and is
 * fanned across EVERY available worker (up to maxWorkers), slicing finer than
 * BATCH_SIZE so no core sits idle. Below it we keep the original conservative
 * ramp (one worker per BATCH_SIZE jobs) so small/medium vaults never pay an
 * N-worker WASM-init stampede. Chosen comfortably above the couple-of-batches
 * small-load range and below the web cold-load batch size (loadBatchSize 5000).
 */
const SATURATE_THRESHOLD = 2000

/**
 * Workers spawned eagerly at construction. Kept tiny (a couple) so a small vault
 * pays at most a couple per-worker WASM inits; additional workers materialize only
 * when a real decrypt call demands more parallelism.
 */
const INITIAL_WORKERS = 2

/** Each worker owns a WASM runtime; leave browser/editor headroom on high-core devices. */
const AUTO_MAX_WORKERS = 8

/**
 * Per-batch response deadline. A worker that HANGS (an infinite WASM loop, a wedged
 * event loop) never fires onerror, so without this a hung worker would leave
 * decrypt()'s Promise.all pending forever → cold-load freeze. On expiry we treat the
 * worker as dead: terminate + respawn it and retry the batch on a fresh worker.
 * 30s comfortably clears even a huge legitimate BATCH_SIZE batch on a slow device.
 */
const BATCH_TIMEOUT_MS = 30_000

/**
 * How many times a single batch is retried on a freshly respawned worker before we
 * give up and let decrypt() reject — at which point the caller (ItemsEncryption)
 * re-runs those exact payloads on its synchronous main-thread path, so nothing is
 * ever dropped or left encrypted-by-accident.
 */
const MAX_BATCH_RETRIES = 2

/**
 * Lifetime cap on worker respawns across the whole pool. A permanently broken worker
 * environment (WASM won't compile, OOM) must not spin up an unbounded respawn storm;
 * once exhausted the pool stops respawning and every decrypt() rejects into the
 * caller's sync fallback.
 */
const MAX_RESPAWNS = 12

/** Base backoff before a respawn-and-retry; grows linearly with the attempt index. */
const RESPAWN_BACKOFF_MS = 250

type PendingResolver = (response: DecryptionWorkerResponse) => void

interface PoolWorker {
  worker: Worker
  pending: Map<number, PendingResolver>
}

/**
 * Configuration for the pool's worker ceiling. `maxWorkers` of 0 (or omitted)
 * selects the auto policy: at most 8, leaving one logical core free where possible. A positive value is clamped to
 * [1, hardwareConcurrency], letting the user dedicate the full thread count.
 */
export interface DecryptionPoolConfig {
  /** Pref-driven ceiling. 0 == auto: min(8, max(1, hardwareConcurrency - 1)). */
  maxWorkers?: number
}

export class DecryptionPool implements PayloadDecryptionPoolInterface {
  private workers: PoolWorker[] = []
  private nextWorker = 0
  private readonly waiting: (() => void)[] = []
  private nextRequestId = 1
  private destroyed = false
  private maxWorkers: number
  /** True once the (lazy) initial workers have been spawned. */
  private warmedUp = false

  /**
   * Runtime visibility into whether the pool is actually doing work or silently
   * falling back to the sync path (e.g. libsodium failing to init in the worker).
   * Exposed on globalThis.__srnDecryptPool so the stress harness can read it.
   * `spawned` is the count of live workers; `maxWorkers` the lazy-growth ceiling.
   */
  readonly stats = {
    workers: 0,
    spawned: 0,
    maxWorkers: 0,
    batchesOk: 0,
    batchesFailed: 0,
    workerErrors: 0,
    /** Batches that hit the response deadline (a hung, not cleanly-errored, worker). */
    batchTimeouts: 0,
    /** Times a batch was retried on a freshly respawned worker. */
    batchRetries: 0,
    /** Workers respawned after a timeout/error (capped at MAX_RESPAWNS). */
    respawns: 0,
    lastError: '',
  }

  /** Lifetime respawn counter, capped at MAX_RESPAWNS. */
  private respawnCount = 0

  constructor(config: DecryptionPoolConfig = {}) {
    this.maxWorkers = this.resolveMaxWorkers(config.maxWorkers)
    this.stats.maxWorkers = this.maxWorkers
    if (typeof globalThis !== 'undefined') {
      ;(globalThis as unknown as { __srnDecryptPool?: unknown }).__srnDecryptPool = this.stats
    }
    if (typeof Worker === 'undefined') {
      return
    }
    // Eagerly spawn only a tiny initial set; the rest grow on demand (see decrypt()).
    this.ensureWorkers(INITIAL_WORKERS)
    this.warmedUp = true
  }

  /**
   * Translate the configured ceiling into an absolute worker count.
   * - undefined / 0 -> auto: hardwareConcurrency - 1, bounded to [1, 8].
   * - > 0           -> min(value, hardwareConcurrency) (the user may use every core).
   */
  private resolveMaxWorkers(configured?: number): number {
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined
    const hardware = Math.max(1, cores || 4)
    if (configured && configured > 0) {
      return Math.min(configured, hardware)
    }
    return Math.min(AUTO_MAX_WORKERS, Math.max(1, hardware - 1))
  }

  /**
   * Update the worker ceiling at runtime (e.g. when the pref loads after launch).
   * Lowering the cap retires surplus workers. Raising it lets the next big batch
   * spawn more workers lazily.
   */
  setMaxWorkers(configured?: number): void {
    if (this.destroyed) {
      return
    }
    this.maxWorkers = this.resolveMaxWorkers(configured)
    this.stats.maxWorkers = this.maxWorkers
    if (this.workers.length > this.maxWorkers) {
      const surplus = this.workers.splice(this.maxWorkers)
      for (const entry of surplus) {
        this.dropWorker(entry, new Error('decryption pool max workers lowered'))
      }
      this.stats.spawned = this.workers.length
      this.stats.workers = this.workers.length
    }
  }

  /**
   * Lazily grow the pool toward `target`, never exceeding `maxWorkers`. Returns the
   * resulting live-worker count. A no-op when Workers are unavailable.
   */
  private ensureWorkers(target: number): number {
    if (typeof Worker === 'undefined' || this.destroyed) {
      return this.workers.length
    }
    const desired = Math.min(Math.max(target, 0), this.maxWorkers)
    while (this.workers.length < desired) {
      const created = this.tryCreateWorker()
      if (!created) {
        break
      }
      this.workers.push(created)
    }
    this.stats.spawned = this.workers.length
    this.stats.workers = this.workers.length
    return this.workers.length
  }

  /** True only when at least one real worker is alive (or can still be spawned). */
  get isAvailable(): boolean {
    if (this.destroyed || typeof Worker === 'undefined') {
      return false
    }
    // After warm-up a zero count means construction failed (no real worker ever
    // materialized); before warm-up the constructor handles it.
    return this.warmedUp ? this.workers.length > 0 : true
  }

  private tryCreateWorker(): PoolWorker | null {
    try {
      const worker = new DecryptionWorker()
      const entry: PoolWorker = { worker, pending: new Map() }
      worker.onmessage = (event: MessageEvent<DecryptionWorkerResponse>) => {
        const resolver = entry.pending.get(event.data.requestId)
        if (resolver) {
          entry.pending.delete(event.data.requestId)
          resolver(event.data)
        }
      }
      worker.onerror = () => {
        // A dead worker rejects its in-flight batches; the caller falls back to
        // the sync path for those, and we drop it from rotation.
        this.stats.workerErrors++
        this.dropWorker(entry, new Error('decryption worker errored'))
      }
      return entry
    } catch (error) {
      this.stats.lastError = error instanceof Error ? error.message : String(error)
      return null
    }
  }

  private dropWorker(entry: PoolWorker, error: Error): void {
    const index = this.workers.indexOf(entry)
    if (index !== -1) {
      this.workers.splice(index, 1)
    }
    for (const resolver of entry.pending.values()) {
      resolver({ type: 'error', requestId: -1, message: error.message })
    }
    entry.pending.clear()
    try {
      entry.worker.terminate()
    } catch {
      /* already gone */
    }
    this.stats.spawned = this.workers.length
    this.stats.workers = this.workers.length
  }

  private send(entry: PoolWorker, jobs: PooledDecryptionJob[]): Promise<DecryptionWorkerResponse> {
    const requestId = this.nextRequestId++
    return new Promise<DecryptionWorkerResponse>((resolve, reject) => {
      // Bounded wait: a HUNG worker never posts back and never fires onerror, so
      // without this the promise (and decrypt()'s Promise.all) would hang forever.
      const timer = setTimeout(() => {
        // Stop listening for this request, then treat the worker as dead: drop it
        // (terminating + settling its other pending batches) and reject so the retry
        // loop can respawn and re-send on a fresh worker.
        entry.pending.delete(requestId)
        this.stats.batchTimeouts++
        this.stats.workerErrors++
        this.stats.lastError = 'decryption worker timed out'
        this.dropWorker(entry, new Error('decryption worker timed out'))
        reject(new Error('decryption worker timed out'))
      }, BATCH_TIMEOUT_MS)

      entry.pending.set(requestId, (response) => {
        clearTimeout(timer)
        resolve(response)
      })
      const message: DecryptionWorkerRequest = { type: 'decryptBatch', requestId, jobs }
      try {
        entry.worker.postMessage(message)
      } catch (error) {
        // postMessage can reject synchronously (clone failure or a dead worker).
        // Retire it now; otherwise retries reuse it and its abandoned timer fires
        // much later, potentially killing a different batch on the same entry.
        clearTimeout(timer)
        entry.pending.delete(requestId)
        const failure = error instanceof Error ? error : new Error('decryption worker refused batch')
        this.stats.workerErrors++
        this.stats.lastError = failure.message
        this.dropWorker(entry, failure)
        reject(failure)
      }
    })
  }

  private respawn(): boolean {
    if (this.destroyed || typeof Worker === 'undefined' || this.respawnCount >= MAX_RESPAWNS) {
      return false
    }
    this.respawnCount++
    this.stats.respawns++
    return this.ensureWorkers(this.workers.length + 1) > 0
  }

  private backoff(attempt: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, RESPAWN_BACKOFF_MS * (attempt + 1)))
  }

  /**
   * Send one batch, retrying on a freshly respawned worker after a timeout or a
   * worker-level error. Returns the successful response, or throws once retries (and
   * the respawn cap) are exhausted so decrypt() rejects into the caller's sync
   * fallback — the batch is never silently dropped.
   */
  private async sendWithRetry(
    jobs: PooledDecryptionJob[],
  ): Promise<Extract<DecryptionWorkerResponse, { type: 'decrypted' }>> {
    let lastError: Error | null = null

    for (let attempt = 0; attempt <= MAX_BATCH_RETRIES; attempt++) {
      // Share the in-flight limit across overlapping decrypt calls and retries.
      // Only start the response deadline when a worker is actually free.
      let worker: PoolWorker | undefined
      while (!worker) {
        if (!this.isAvailable) {
          this.waiting.shift()?.()
          throw lastError ?? new Error('decryption pool unavailable')
        }
        for (let i = 0; i < this.workers.length; i++) {
          const candidate = this.workers[this.nextWorker++ % this.workers.length]
          if (candidate.pending.size === 0) {
            worker = candidate
            break
          }
        }
        if (!worker) {
          await new Promise<void>((resolve) => this.waiting.push(resolve))
        }
      }
      try {
        const response = await this.send(worker, jobs)
        if (
          response.type === 'decrypted' &&
          Array.isArray(response.results) &&
          response.results.length === jobs.length
        ) {
          return response
        }
        // Worker-level error response (e.g. libsodium failed to init): the worker is
        // effectively dead for this work, so drop it before retrying on a fresh one.
        lastError = new Error(response.type === 'error' ? response.message : 'decryption worker result count mismatch')
        this.dropWorker(worker, lastError)
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))
      } finally {
        this.waiting.shift()?.()
      }

      if (attempt === MAX_BATCH_RETRIES || this.destroyed) {
        break
      }
      await this.backoff(attempt)
      if (!this.respawn()) {
        break
      }
      this.stats.batchRetries++
    }

    throw lastError ?? new Error('decryption batch failed after retries')
  }

  async decrypt<C extends ItemContent = ItemContent>(
    jobs: PooledDecryptionJob[],
  ): Promise<(DecryptedParameters<C> | ErrorDecryptingParameters)[]> {
    if (!this.isAvailable) {
      throw new Error('decryption pool unavailable')
    }
    if (jobs.length === 0) {
      return []
    }

    // Decide how wide to grow the pool BEFORE dispatch.
    //  - Bulk cold-load (>= SATURATE_THRESHOLD jobs): use every core up to
    //    maxWorkers, targeting at least MIN_BATCH_SIZE jobs per worker.
    //  - Small/medium: original conservative ramp — one worker per BATCH_SIZE jobs
    //    — so a couple-batch load never spawns more than the initial workers.
    const workerTarget =
      jobs.length >= SATURATE_THRESHOLD
        ? Math.min(this.maxWorkers, Math.max(1, Math.ceil(jobs.length / MIN_BATCH_SIZE)))
        : Math.ceil(jobs.length / BATCH_SIZE)
    const workerCount = this.ensureWorkers(workerTarget)

    if (workerCount === 0) {
      throw new Error('decryption pool unavailable')
    }

    // Balance whole waves: 5000 small jobs on 8 workers take two waves of
    // ~313 each instead of ten batches of 500 with six workers idle at the end.
    const waves = Math.ceil(jobs.length / (workerCount * BATCH_SIZE))
    const batchSize = Math.max(MIN_BATCH_SIZE, Math.ceil(jobs.length / (workerCount * waves)))
    const results: (DecryptedParameters<C> | ErrorDecryptingParameters)[] = new Array(jobs.length)
    let cursor = 0
    let failed = false

    // Claim ranges synchronously before awaiting. Faster workers pull more
    // ranges, while each result still lands at its original input offset.
    const drain = async () => {
      while (!failed && cursor < jobs.length) {
        const start = cursor
        let chars = 0
        while (cursor < jobs.length && cursor - start < batchSize) {
          chars += jobs[cursor].encrypted.content.length
          if (cursor > start && chars > MAX_BATCH_CONTENT_CHARS) {
            break
          }
          cursor++
        }
        let response: Extract<DecryptionWorkerResponse, { type: 'decrypted' }>
        try {
          response = await this.sendWithRetry(jobs.slice(start, cursor))
        } catch (error) {
          failed = true
          this.stats.batchesFailed++
          // Surface so the service-level fallback re-runs the whole call sync —
          // items are never dropped, they are re-decrypted on the main thread.
          throw error instanceof Error ? error : new Error(String(error))
        }
        this.stats.batchesOk++
        for (let i = 0; i < response.results.length; i++) {
          results[start + i] = response.results[i] as DecryptedParameters<C> | ErrorDecryptingParameters
        }
      }
    }

    await Promise.all(Array.from({ length: workerCount }, drain))

    return results
  }

  destroy(): void {
    this.destroyed = true
    for (const entry of [...this.workers]) {
      this.dropWorker(entry, new Error('decryption pool destroyed'))
    }
    this.workers = []
    this.stats.spawned = 0
    this.stats.workers = 0
  }
}
