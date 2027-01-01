import { indexTerms, IndexableNote } from './SearchIndex'
// Hardening tests for ThreadedSearchIndex: a HUNG search-index worker (one that
// accepts a rebuild but never posts back, and never fires onerror) must never leave
// rebuild() awaiting forever. The threaded index must time the worker out, settle the
// in-flight send, and transparently build on the main thread instead — so search keeps
// working and the UI never freezes. jsdom has no real Worker, so we install a
// controllable fake and drive the timeout with fake timers.

// The fake worker is defined INSIDE the mock factory (jest hoists jest.mock above the
// imports, so a top-level class wouldn't exist yet when the factory runs). It responds
// to `configure` so the worker stays "alive", but HANGS on `rebuild` when the global
// flag is set — exactly the freeze scenario. worker-loader emits the Worker constructor
// as the module's DEFAULT export, so we return it as `{ __esModule: true, default: Ctor }`
// — the real shape. ThreadedSearchIndex must unwrap `.default` to construct it; the
// "offloads to a real worker" test below fails if it casts the namespace directly.
jest.mock('./searchIndex.worker', () => {
  class MockSearchIndexWorker {
    public onmessage: ((event: { data: unknown }) => void) | null = null
    public onerror: (() => void) | null = null
    public messages: Array<{ type: string; requestId: number }> = []
    constructor() {
      const globals = globalThis as { __searchWorkers?: MockSearchIndexWorker[] }
      ;(globals.__searchWorkers ??= []).push(this)
    }

    postMessage(message: { type: string; requestId: number; notes?: IndexableNote[] }): void {
      this.messages.push(message)
      const globals = globalThis as { __throwSearchPost?: string }
      if (globals.__throwSearchPost === message.type) {
        globals.__throwSearchPost = undefined
        throw new Error('postMessage failed')
      }
      const respond = (data: Record<string, unknown>) =>
        setTimeout(() => this.onmessage?.({ data: { requestId: message.requestId, ...data } }), 0)

      if (message.type === 'configure') {
        respond({ type: 'configured' })
        return
      }
      if (message.type === 'rebuild') {
        if ((globalThis as { __hangRebuild?: boolean }).__hangRebuild) {
          // Hang: accept the batch, never respond, never error.
          return
        }
        respond({ type: 'rebuilt', terms: message.notes?.map((note) => Array.from(indexTerms(note, 50000))) })
        return
      }
    }

    terminate(): void {
      ;(globalThis as { __terminateCount?: number }).__terminateCount =
        ((globalThis as { __terminateCount?: number }).__terminateCount ?? 0) + 1
    }
  }

  return { __esModule: true, default: MockSearchIndexWorker }
})

describe('ThreadedSearchIndex hung-worker hardening', () => {
  let ThreadedSearchIndex: typeof import('./ThreadedSearchIndex').ThreadedSearchIndex
  const originalWorker = (global as { Worker?: unknown }).Worker

  beforeEach(() => {
    ;(globalThis as { __hangRebuild?: boolean }).__hangRebuild = false
    ;(globalThis as { __terminateCount?: number }).__terminateCount = 0
    ;(globalThis as { __searchWorkers?: unknown[] }).__searchWorkers = []
    ;(globalThis as { __throwSearchPost?: string }).__throwSearchPost = undefined
    // typeof Worker !== 'undefined' gates the worker path; the actual constructor used
    // is the mocked module, not this stub.
    ;(global as { Worker?: unknown }).Worker = function () {} as unknown
    jest.isolateModules(() => {
      ThreadedSearchIndex = require('./ThreadedSearchIndex').ThreadedSearchIndex
    })
  })

  afterEach(() => {
    ;(globalThis as { __hangRebuild?: boolean }).__hangRebuild = false
    if (originalWorker === undefined) {
      delete (global as { Worker?: unknown }).Worker
    } else {
      ;(global as { Worker?: unknown }).Worker = originalWorker
    }
  })

  it('starts one worker lazily on the first rebuild', async () => {
    const index = new ThreadedSearchIndex()
    index.flush()
    expect(workers()).toHaveLength(0)
    await index.rebuild([{ uuid: 'a', title: 'Hello', text: '' }])
    expect(index.isThreaded).toBe(true)
    await index.rebuild([])
    expect(workers()).toHaveLength(1)
    index.destroy()
  })

  it('times out a hung rebuild and completes it on the main thread instead of hanging', async () => {
    jest.useFakeTimers()
    try {
      ;(globalThis as { __hangRebuild?: boolean }).__hangRebuild = true
      const index = new ThreadedSearchIndex()

      const notes = [
        { uuid: 'a', title: 'Hello', text: 'world alpha' },
        { uuid: 'b', title: 'Beta', text: 'gamma delta' },
      ]
      const rebuildPromise = index.rebuild(notes)
      expect(index.isThreaded).toBe(true)
      // Drive past the per-request deadline: the send times out, the worker is torn
      // down, and rebuild() falls back to the synchronous local build.
      await jest.advanceTimersByTimeAsync(31_000)
      await rebuildPromise

      // The batch was NOT lost: the index built locally and serves queries.
      expect(index.isBuilt).toBe(true)
      expect(index.size).toBe(2)
      index.destroy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('keeps building after teardown via the local index (never hangs)', async () => {
    jest.useFakeTimers()
    try {
      ;(globalThis as { __hangRebuild?: boolean }).__hangRebuild = true
      const index = new ThreadedSearchIndex()
      await jest.advanceTimersByTimeAsync(1)

      const first = index.rebuild([{ uuid: 'a', title: 'A', text: 'one two' }])
      await jest.advanceTimersByTimeAsync(31_000)
      await first
      expect(index.isBuilt).toBe(true)
      expect(index.size).toBe(1)

      index.destroy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('killWorker terminates the worker, clears its reference, and does NOT auto-restart', async () => {
    jest.useFakeTimers()
    try {
      const index = new ThreadedSearchIndex()
      const build = index.rebuild([])
      await jest.advanceTimersByTimeAsync(1)
      await build
      expect(index.isThreaded).toBe(true)
      const terminatesBefore = (globalThis as { __terminateCount?: number }).__terminateCount ?? 0

      index.killWorker()

      expect(index.isKilled).toBe(true)
      expect(index.isThreaded).toBe(false)
      expect((globalThis as { __terminateCount?: number }).__terminateCount).toBe(terminatesBefore + 1)

      // Give any (unwanted) restart backoff a chance to fire — it must NOT re-spawn.
      await jest.advanceTimersByTimeAsync(10_000)
      expect(index.isThreaded).toBe(false)

      index.destroy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('restartWorker re-spawns a single fresh worker after a kill (no leak / no double-worker)', async () => {
    jest.useFakeTimers()
    try {
      const index = new ThreadedSearchIndex()
      await jest.advanceTimersByTimeAsync(1)
      index.killWorker()
      expect(index.isThreaded).toBe(false)

      index.restartWorker()
      await jest.advanceTimersByTimeAsync(1)

      expect(index.isKilled).toBe(false)
      expect(index.isThreaded).toBe(true)

      // Idempotent: a second restart while already live must not spawn a second worker.
      const terminatesBefore = (globalThis as { __terminateCount?: number }).__terminateCount ?? 0
      index.restartWorker()
      index.destroy()
      // destroy() terminates exactly the one live worker (no orphaned second one).
      expect((globalThis as { __terminateCount?: number }).__terminateCount).toBe(terminatesBefore + 1)
    } finally {
      jest.useRealTimers()
    }
  })

  it('surfaces rebuild progress heartbeats without settling the rebuild request', async () => {
    jest.useFakeTimers()
    try {
      const index = new ThreadedSearchIndex()
      await jest.advanceTimersByTimeAsync(1)

      const progress: Array<{ processed: number; total: number }> = []
      index.setProgressListener((p) => progress.push(p))

      const notes = Array.from({ length: 1050 }, (_, i) => ({ uuid: String(i), title: 'Title', text: 'indexed' }))
      const rebuildPromise = index.rebuild(notes)
      await jest.advanceTimersByTimeAsync(10)
      await rebuildPromise
      expect(progress).toEqual([
        { processed: 512, total: 1050 },
        { processed: 1024, total: 1050 },
        { processed: 1050, total: 1050 },
      ])
      expect(index.search('indexed')).toHaveLength(1050)
      const posted = workers()[0].messages.length
      index.updateMany([{ uuid: '10', title: 'edited', text: '' }], ['11'])
      expect(index.search('edited')).toEqual(['10'])
      expect(index.search('indexed')).toHaveLength(1048)
      expect(workers()[0].messages).toHaveLength(posted)
      index.destroy()
    } finally {
      jest.useRealTimers()
    }
  })
  const workers = () =>
    (
      globalThis as unknown as {
        __searchWorkers: Array<{
          messages: Array<{ type: string; requestId: number }>
          onmessage: ((event: { data: unknown }) => void) | null
          onerror: (() => void) | null
        }>
      }
    ).__searchWorkers
  const reply = (
    worker: ReturnType<typeof workers>[number],
    notes: Array<{ uuid: string; title: string; text: string }>,
  ) => {
    const request = worker.messages.filter((message) => message.type === 'rebuild').at(-1)!
    worker.onmessage?.({
      data: {
        requestId: request.requestId,
        type: 'rebuilt',
        terms: notes.map((note) => Array.from(indexTerms(note, 50000))),
      },
    })
  }

  it('replays edits and removals that arrive while a worker rebuild is pending', async () => {
    jest.useFakeTimers()
    try {
      ;(globalThis as { __hangRebuild?: boolean }).__hangRebuild = true
      const index = new ThreadedSearchIndex()
      await jest.advanceTimersByTimeAsync(1)
      const original = [
        { uuid: 'a', title: 'obsolete', text: '' },
        { uuid: 'b', title: 'removed', text: '' },
      ]
      const pending = index.rebuild(original)
      index.updateMany([{ uuid: 'a', title: 'latest', text: '' }], ['b'])
      reply(workers()[0], original)
      await pending
      expect(index.search('latest')).toEqual(['a'])
      expect(index.search('obsolete')).toEqual([])
      expect(index.search('removed')).toEqual([])
      index.destroy()
    } finally {
      jest.useRealTimers()
    }
  })

  it.each(['flush', 'killWorker', 'destroy'] as const)(
    'does not refill the index from a pending rebuild after %s',
    async (boundary) => {
      jest.useFakeTimers()
      try {
        ;(globalThis as { __hangRebuild?: boolean }).__hangRebuild = true
        const index = new ThreadedSearchIndex()
        await jest.advanceTimersByTimeAsync(1)
        const notes = [{ uuid: 'a', title: 'old private note', text: '' }]
        const pending = index.rebuild(notes)
        index[boundary]()
        if (boundary === 'flush') reply(workers()[0], notes)
        await pending
        expect(index.isBuilt).toBe(false)
        expect(index.size).toBe(0)
        index.destroy()
      } finally {
        jest.useRealTimers()
      }
    },
  )

  it('keeps the newer rebuild when an older snapshot arrives last', async () => {
    jest.useFakeTimers()
    try {
      ;(globalThis as { __hangRebuild?: boolean }).__hangRebuild = true
      const index = new ThreadedSearchIndex()
      await jest.advanceTimersByTimeAsync(1)
      const old = [{ uuid: 'old', title: 'obsolete', text: '' }]
      const first = index.rebuild(old)
      const firstRequest = workers()[0]
        .messages.filter((message) => message.type === 'rebuild')
        .at(-1)!
      const second = index.rebuild([{ uuid: 'new', title: 'current', text: '' }])
      reply(workers()[0], [{ uuid: 'new', title: 'current', text: '' }])
      await second

      workers()[0].onmessage?.({
        data: { requestId: firstRequest.requestId, type: 'rebuilt', terms: [['obsolete']] },
      })
      await first
      expect(index.search('current')).toEqual(['new'])
      expect(index.search('obsolete')).toEqual([])
      index.destroy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('does not let a late queued error from an old worker tear down its replacement', async () => {
    jest.useFakeTimers()
    try {
      ;(globalThis as { __hangRebuild?: boolean }).__hangRebuild = true
      const index = new ThreadedSearchIndex()
      await jest.advanceTimersByTimeAsync(1)
      const pending = index.rebuild([{ uuid: 'old', title: 'obsolete', text: '' }])
      const staleError = workers()[0].onerror!
      index.killWorker()
      index.restartWorker()
      staleError()
      await pending
      await jest.advanceTimersByTimeAsync(1)
      expect(index.isThreaded).toBe(true)
      expect(index.isBuilt).toBe(false)
      expect((globalThis as { __terminateCount?: number }).__terminateCount).toBe(1)
      index.destroy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('replays changes into the local fallback when the worker fails a pending rebuild', async () => {
    jest.useFakeTimers()
    try {
      ;(globalThis as { __hangRebuild?: boolean }).__hangRebuild = true
      const index = new ThreadedSearchIndex()
      await jest.advanceTimersByTimeAsync(1)
      const pending = index.rebuild([{ uuid: 'a', title: 'obsolete', text: '' }])
      index.updateMany([{ uuid: 'a', title: 'changed', text: '' }], [])
      workers()[0].onerror?.()
      await pending
      expect(index.search('changed')).toEqual(['a'])
      expect(index.search('obsolete')).toEqual([])
      index.destroy()
    } finally {
      jest.useRealTimers()
    }
  })
  it('handles a configure postMessage failure without killing a newer worker or leaving a deadline', async () => {
    jest.useFakeTimers()
    try {
      ;(globalThis as { __throwSearchPost?: string }).__throwSearchPost = 'configure'
      const index = new ThreadedSearchIndex()
      const pending = index.rebuild([])
      index.killWorker()
      await pending
      index.restartWorker()
      await jest.advanceTimersByTimeAsync(31000)
      expect(index.isThreaded).toBe(true)
      expect(workers()).toHaveLength(2)
      expect((globalThis as { __terminateCount?: number }).__terminateCount).toBe(1)
      index.destroy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('keeps queries live and replays intervening edits across batches', async () => {
    const index = new ThreadedSearchIndex()
    await index.rebuild([{ uuid: 'old', title: 'original', text: '' }])
    const input = Array.from({ length: 600 }, (_, i) => ({ uuid: String(i), title: 'batch', text: '' }))
    const seen: number[] = []
    index.setProgressListener(({ processed }) => {
      seen.push(processed)
      expect(index.search('original')).toEqual(['old'])
      expect(index.search('batch')).toEqual([])
      if (processed === 512) index.updateMany([{ uuid: '0', title: 'edited', text: '' }], ['599'])
    })
    await index.rebuild(input)
    expect(seen).toEqual([512, 600])
    expect(index.search('batch')).toHaveLength(598)
    expect(index.search('original')).toEqual([])
    expect(index.search('edited')).toEqual(['0'])
    index.destroy()
  })
  it('prevents a flushed fallback build from adopting a partial index', async () => {
    const index = new ThreadedSearchIndex()
    index.killWorker()
    const listener = jest.fn(() => index.flush())
    index.setProgressListener(listener)
    await index.rebuild(Array.from({ length: 1024 }, (_, i) => ({ uuid: String(i), title: 'batch', text: '' })))
    expect(listener).toHaveBeenCalledTimes(1)
    expect(index.isBuilt).toBe(false)
    expect(index.size).toBe(0)
    index.destroy()
  })
  it('reads only the in-flight batch of a private 100k-note snapshot before cancellation', async () => {
    const index = new ThreadedSearchIndex()
    let reads = 0
    const input = Array.from({ length: 100_000 }, (_, i) => ({
      get uuid() {
        reads++
        return String(i)
      },
      title: 'short',
      text: 'sample',
    }))
    ;(globalThis as { __hangRebuild?: boolean }).__hangRebuild = true
    const pending = index.rebuild(input, { immutableSnapshot: true })
    index.destroy()
    await pending
    expect(reads).toBe(512)
    expect(index.isBuilt).toBe(false)
  })

  it('snapshots ordinary inputs even when later batches change before dispatch', async () => {
    const index = new ThreadedSearchIndex()
    const rows = Array.from({ length: 513 }, (_, i) => ({ uuid: String(i), title: 'original', text: '' }))
    const pending = index.rebuild(rows)
    rows[512].title = 'mutated'
    rows.pop()
    await pending
    expect(index.search('original')).toHaveLength(513)
    expect(index.search('mutated')).toEqual([])
    index.destroy()
  })

  it('bounds each private batch and excludes fields outside the search payload', async () => {
    const index = new ThreadedSearchIndex({ maxTextLengthPerNote: 8 })
    const rows = Array.from({ length: 513 }, (_, i) => ({
      uuid: String(i),
      title: 'abc',
      text: 'word hidden',
      unrelated: 'private',
    }))
    await index.rebuild(rows, { immutableSnapshot: true })
    const request = workers()[0]
      .messages.filter((message) => message.type === 'rebuild')
      .at(-1)
    expect(request).toMatchObject({ notes: [{ uuid: '512', title: 'abc', text: 'word' }] })
    expect(request).not.toHaveProperty('notes.0.unrelated')
    expect(index.search('word')).toHaveLength(513)
    expect(index.search('hidden')).toEqual([])
    index.destroy()
  })

  it('bounds worker input by the configured body limit before cloning', async () => {
    const index = new ThreadedSearchIndex({ maxTextLengthPerNote: 8 })
    await index.rebuild([{ uuid: 'one', title: 'abc', text: 'word hidden' }])
    const request = workers()[0].messages.find((m) => m.type === 'rebuild')
    expect(request).toMatchObject({ notes: [{ text: 'word' }] })
    expect(index.search('word')).toEqual(['one'])
    expect(index.search('hidden')).toEqual([])
    index.destroy()
  })
})
