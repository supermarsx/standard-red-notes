// Lazy-spawn policy tests for the off-main-thread decryption worker pool.
//
// Each pool worker compiles its OWN libsodium WASM on first use, so the pool must
// spawn workers LAZILY: a small decrypt (a batch or two) must spin only the tiny
// initial set (no 40x WASM init), while a big cold-load grows the pool up to the
// configured ceiling or bounded automatic cap. These tests assert that growth policy
// against a fake Worker (jsdom has no real Worker), without touching real crypto.

// A controllable fake Worker. Each instance echoes back a `decrypted` response for
// every batch it receives, so decrypt() resolves and we can count how many distinct
// workers were ever constructed.
let constructedWorkers = 0
// Workers whose construction ordinal (1-based) is <= this value HANG: they accept a
// batch but never post back and never fire onerror — exactly the pathological case the
// timeout/respawn hardening must survive. Default 0 (all workers respond normally), so
// the existing lazy-spawn tests are unaffected.
let hangFirstN = 0
let throwFirstN = 0
let truncateFirstN = 0
let hold = false
const batches: { worker: number; count: number; chars: number; finish: () => void }[] = []

class FakeWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  private readonly ordinal: number

  constructor() {
    constructedWorkers++
    this.ordinal = constructedWorkers
  }

  postMessage(message: { requestId: number; jobs: { encrypted: { uuid: string; content: string } }[] }): void {
    if (this.ordinal <= throwFirstN) {
      throw new DOMException('Cannot clone batch', 'DataCloneError')
    }
    if (this.ordinal <= hangFirstN) {
      // Hung worker: swallow the batch, never respond.
      return
    }
    const finish = () => {
      this.onmessage?.({
        data: {
          type: 'decrypted',
          requestId: message.requestId,
          results:
            this.ordinal <= truncateFirstN ? [] : message.jobs.map(({ encrypted }) => ({ uuid: encrypted.uuid })),
        },
      })
    }
    if (hold) {
      batches.push({
        worker: this.ordinal,
        count: message.jobs.length,
        chars: message.jobs.reduce((total, job) => total + job.encrypted.content.length, 0),
        finish,
      })
    } else {
      setTimeout(finish, 0)
    }
  }

  terminate(): void {
    /* no-op */
  }
}

// worker-loader emits the Worker constructor as the module default export; the pool
// reads `.default ?? namespace`. Mirror that so the interop fix stays exercised.
jest.mock('./decryption.worker', () => ({ __esModule: true, default: FakeWorker }))

// BATCH_SIZE inside the pool — one batch per 500 jobs.
const BATCH_SIZE = 500

const makeJobs = (count: number, content = '004:encrypted') =>
  Array.from({ length: count }, (_, i) => ({
    encrypted: { uuid: String(i), content },
    itemsKey: 'deadbeef',
  })) as never[]

describe('DecryptionPool lazy spawn', () => {
  let DecryptionPool: typeof import('./DecryptionPool').DecryptionPool
  const originalWorker = (global as { Worker?: unknown }).Worker
  const originalConcurrency = Object.getOwnPropertyDescriptor(navigator, 'hardwareConcurrency')

  beforeEach(() => {
    constructedWorkers = 0
    hangFirstN = 0
    throwFirstN = 0
    truncateFirstN = 0
    hold = false
    batches.length = 0
    ;(global as { Worker?: unknown }).Worker = FakeWorker as unknown
    // Plenty of cores so the max ceiling is large and growth is observable.
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 40, configurable: true })
    jest.isolateModules(() => {
      DecryptionPool = require('./DecryptionPool').DecryptionPool
    })
  })

  afterEach(() => {
    if (originalWorker === undefined) {
      delete (global as { Worker?: unknown }).Worker
    } else {
      ;(global as { Worker?: unknown }).Worker = originalWorker
    }
    if (originalConcurrency) {
      Object.defineProperty(navigator, 'hardwareConcurrency', originalConcurrency)
    }
  })

  it('only spawns the small initial set at construction', () => {
    const pool = new DecryptionPool()
    // INITIAL_WORKERS is 2 — no eager 39-worker WASM stampede.
    expect(constructedWorkers).toBe(2)
    expect(pool.stats.spawned).toBe(2)
    pool.destroy()
  })

  it('balances waves and lets a fast worker pull more work without reordering results', async () => {
    hold = true
    const pool = new DecryptionPool({ maxWorkers: 2 })
    const result = pool.decrypt(makeJobs(1500))
    expect(batches.map((batch) => batch.count)).toEqual([375, 375])
    const slow = batches.shift()!
    for (let i = 0; i < 3; i++) {
      expect(batches).toHaveLength(1)
      const fast = batches.shift()!
      expect(fast.worker).not.toBe(slow.worker)
      expect(fast.count).toBe(375)
      fast.finish()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    slow.finish()
    expect((await result).map((item) => item.uuid)).toEqual(Array.from({ length: 1500 }, (_, i) => String(i)))
    pool.destroy()
  })

  it('bounds ciphertext per message and sends an oversized item alone across overlapping calls', async () => {
    hold = true
    const pool = new DecryptionPool({ maxWorkers: 1 })
    const mib = 1024 * 1024
    const first = pool.decrypt(makeJobs(5, 'a'.repeat(mib / 2)))
    const second = pool.decrypt(makeJobs(2, 'b'.repeat(mib + 1)))
    const sizes = []
    for (let i = 0; i < 5; i++) {
      expect(batches).toHaveLength(1)
      const batch = batches.shift()!
      sizes.push(batch.chars)
      batch.finish()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    expect(sizes.sort((a, b) => a - b)).toEqual([mib / 2, mib, mib, mib + 1, mib + 1])
    expect((await first).map((item) => item.uuid)).toEqual(['0', '1', '2', '3', '4'])
    expect((await second).map((item) => item.uuid)).toEqual(['0', '1'])
    pool.destroy()
  })

  it('rejects incomplete responses after bounded retries without dispatching the remaining ranges', async () => {
    jest.useFakeTimers()
    truncateFirstN = Infinity
    const pool = new DecryptionPool({ maxWorkers: 1 })
    try {
      const result = expect(pool.decrypt(makeJobs(2000))).rejects.toThrow(/result count mismatch/)
      await jest.advanceTimersByTimeAsync(1000)
      await result
      expect(pool.stats.batchRetries).toBe(2)
      expect(pool.stats.batchesFailed).toBe(1)
      expect(jest.getTimerCount()).toBe(0)
    } finally {
      pool.destroy()
      jest.useRealTimers()
    }
  })

  it('retires a worker whose postMessage throws and clears its abandoned timeout before retrying', async () => {
    jest.useFakeTimers()
    throwFirstN = 1
    const terminate = jest.spyOn(FakeWorker.prototype, 'terminate')
    const pool = new DecryptionPool({ maxWorkers: 1 })
    try {
      const result = pool.decrypt(makeJobs(1))
      // Attach a handler before advancing timers so an original rejection is observable.
      const outcome = result.then(
        (results) => ({ results }),
        (error: Error) => ({ error }),
      )
      await jest.advanceTimersByTimeAsync(1000)
      expect(await outcome).toEqual({ results: [{ uuid: '0' }] })
      expect(terminate).toHaveBeenCalledTimes(1)
      expect(pool.stats.batchTimeouts).toBe(0)
      expect(jest.getTimerCount()).toBe(0)
      await jest.advanceTimersByTimeAsync(30_000)
      expect(pool.stats.batchTimeouts).toBe(0)
      expect(pool.stats.spawned).toBe(1)
    } finally {
      pool.destroy()
      terminate.mockRestore()
      jest.useRealTimers()
    }
  })

  it('keeps a small job count to a few workers (no N×WASM init)', async () => {
    const pool = new DecryptionPool()
    // 2 batches worth of jobs -> needs at most 2 workers.
    await pool.decrypt(makeJobs(BATCH_SIZE * 2))
    expect(constructedWorkers).toBeLessThanOrEqual(2)
    expect(pool.stats.spawned).toBeLessThanOrEqual(2)
    expect(pool.stats.batchesOk).toBe(2)
    pool.destroy()
  })

  it('caps automatic growth at eight workers on a 40-logical-core device', async () => {
    const pool = new DecryptionPool()
    expect(pool.stats.maxWorkers).toBe(8)
    // 100 batches worth of jobs, but growth is capped at maxWorkers (8).
    await pool.decrypt(makeJobs(BATCH_SIZE * 100))
    expect(pool.stats.spawned).toBe(8)
    expect(constructedWorkers).toBe(8)
    pool.destroy()
  })

  it('keeps a 5000-item cold-load within the automatic eight-worker budget', async () => {
    const pool = new DecryptionPool()
    // 5000 jobs = only 10 BATCH_SIZE batches, but it is a bulk cold-load batch:
    // it must stay at the automatic cap instead of starting 39 independent WASM runtimes.
    const results = await pool.decrypt(makeJobs(5000))
    expect(results).toHaveLength(5000)
    expect(pool.stats.spawned).toBe(8)
    expect(constructedWorkers).toBe(8)
    // No item is lost and every batch succeeded.
    expect(pool.stats.batchesFailed).toBe(0)
    expect(pool.stats.batchesOk).toBeGreaterThanOrEqual(8)
    pool.destroy()
  })

  it('respects an explicit maxWorkers ceiling, clamped to hardwareConcurrency', async () => {
    const pool = new DecryptionPool({ maxWorkers: 4 })
    expect(pool.stats.maxWorkers).toBe(4)
    await pool.decrypt(makeJobs(BATCH_SIZE * 100))
    expect(pool.stats.spawned).toBe(4)
    expect(constructedWorkers).toBe(4)
    pool.destroy()
  })

  it('allows an explicitly configured forty-worker bulk load on forty logical cores', async () => {
    const pool = new DecryptionPool({ maxWorkers: 40 })
    expect(constructedWorkers).toBe(2)
    const results = await pool.decrypt(makeJobs(5000))
    expect(results).toHaveLength(5000)
    expect(pool.stats.maxWorkers).toBe(40)
    expect(pool.stats.spawned).toBe(40)
    expect(constructedWorkers).toBe(40)
    pool.destroy()
  })

  it.each([
    [1, 1],
    [2, 1],
    [4, 3],
    [8, 7],
    [40, 8],
  ])('resolves automatic concurrency for %i logical cores to %i workers', (cores, expected) => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: cores, configurable: true })
    const pool = new DecryptionPool({ maxWorkers: 0 })
    expect(pool.stats.maxWorkers).toBe(expected)
    pool.destroy()
  })

  it('clamps an over-large explicit maxWorkers to hardwareConcurrency (full thread count)', () => {
    const pool = new DecryptionPool({ maxWorkers: 1000 })
    expect(pool.stats.maxWorkers).toBe(40)
    pool.destroy()
  })

  it('setMaxWorkers lowers the ceiling and trims surplus workers', async () => {
    const pool = new DecryptionPool()
    await pool.decrypt(makeJobs(BATCH_SIZE * 100))
    expect(pool.stats.spawned).toBe(8)
    pool.setMaxWorkers(3)
    expect(pool.stats.maxWorkers).toBe(3)
    expect(pool.stats.spawned).toBe(3)
    pool.destroy()
  })

  // --- Hung-worker hardening: a worker that never responds must not freeze decrypt(). ---

  it('times out a hung worker, respawns, and still completes the batch on a fresh worker', async () => {
    jest.useFakeTimers()
    try {
      // The first-constructed worker (the one the only batch is dispatched to) hangs;
      // the respawned worker responds — proving self-healing without data loss.
      hangFirstN = 1
      const pool = new DecryptionPool()

      const promise = pool.decrypt(makeJobs(10))
      // Drive the 30s response deadline, the respawn backoff, and the fresh worker's reply.
      await jest.advanceTimersByTimeAsync(31_000)
      await jest.advanceTimersByTimeAsync(1_000)

      const results = await promise
      expect(results).toHaveLength(10)
      expect(pool.stats.batchTimeouts).toBeGreaterThanOrEqual(1)
      expect(pool.stats.respawns).toBeGreaterThanOrEqual(1)
      expect(pool.stats.batchesOk).toBe(1)
      pool.destroy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('rejects (into the caller sync fallback) rather than hanging when a worker always hangs', async () => {
    jest.useFakeTimers()
    try {
      // Every worker — initial and every respawn — hangs forever.
      hangFirstN = Number.POSITIVE_INFINITY
      const pool = new DecryptionPool()

      const promise = pool.decrypt(makeJobs(10))
      const expectation = expect(promise).rejects.toThrow(/timed out/)
      // 3 attempts * 30s + backoffs — bounded, so decrypt() settles instead of hanging.
      await jest.advanceTimersByTimeAsync(120_000)
      await expectation

      // Bounded retries actually happened, and respawns stayed under the lifetime cap.
      expect(pool.stats.batchTimeouts).toBeGreaterThanOrEqual(1)
      expect(pool.stats.batchesFailed).toBe(1)
      expect(pool.stats.respawns).toBeLessThanOrEqual(12)
      pool.destroy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('settles the in-flight batch (rejects, never hangs) when destroyed mid-flight', async () => {
    jest.useFakeTimers()
    try {
      hangFirstN = Number.POSITIVE_INFINITY
      const pool = new DecryptionPool({ maxWorkers: 1 })

      const promise = pool.decrypt(makeJobs(10))
      const expectation = expect(promise).rejects.toBeInstanceOf(Error)
      const queued = expect(pool.decrypt(makeJobs(5000))).rejects.toThrow(/unavailable/)
      // Tear the pool down while the batch is still awaiting a hung worker.
      pool.destroy()
      await jest.advanceTimersByTimeAsync(31_000)
      await Promise.all([expectation, queued])
      expect(pool.stats.batchTimeouts).toBe(0)
      expect(pool.stats.respawns).toBe(0)
      expect(jest.getTimerCount()).toBe(0)
    } finally {
      jest.useRealTimers()
    }
  })
})
