import { sortExplorerRuns } from './ExplorerSortPool'
import { ExplorerSort } from './explorerSort'

jest.mock('./explorerSort.worker', () => {
  class MockSortWorker {
    terminate = jest.fn()
    onmessage?: (event: { data: Uint32Array }) => void
    onerror?: () => void
    constructor() {
      const state = globalThis as typeof globalThis & { sortWorkers: MockSortWorker[] }
      state.sortWorkers.push(this)
    }
    postMessage = jest.fn()
  }
  return { __esModule: true, default: MockSortWorker }
})

type StubWorker = {
  terminate: jest.Mock
  postMessage: jest.Mock
  onmessage: (event: { data: Uint32Array }) => void
  onerror: () => void
}

describe('large title sort worker lifecycle', () => {
  const original = globalThis.Worker
  const state = globalThis as typeof globalThis & { sortWorkers?: StubWorker[] }
  const keys = Array.from({ length: 100000 }, (_, i) => 'Title ' + i)
  const pins = new Uint8Array(keys.length)
  const sort: ExplorerSort = { column: 'title', descending: false, locale: 'en', value: (item) => item.title }
  const workers: StubWorker[] = []
  beforeEach(() => {
    workers.length = 0
    state.sortWorkers = workers
    globalThis.Worker = jest.fn()
  })
  afterEach(() => {
    jest.useRealTimers()
    if (original) globalThis.Worker = original
    else Reflect.deleteProperty(globalThis, 'Worker')
    delete state.sortWorkers
  })
  it('combines out-of-order replies by source range and releases workers', async () => {
    const result = sortExplorerRuns(keys, pins, sort, new AbortController().signal)
    expect(workers.length).toBeGreaterThan(0)
    expect(workers.length).toBeLessThanOrEqual(4)
    for (const worker of [...workers].reverse()) {
      const [{ offset, keys: chunk }] = worker.postMessage.mock.calls[0]
      const data = Uint32Array.from(chunk as string[], (_, i) => offset + i)
      worker.onmessage({ data })
    }
    const runs = await result
    expect(runs?.source.every((value, i) => value === i)).toBe(true)
    for (const worker of workers) expect(worker.terminate).toHaveBeenCalledTimes(1)
  })
  it.each(['abort', 'timeout', 'error', 'invalid'])('settles outstanding work on %s', async (reason) => {
    jest.useFakeTimers()
    const abort = new AbortController()
    const result = sortExplorerRuns(keys, pins, sort, abort.signal)
    if (reason === 'abort') abort.abort()
    if (reason === 'timeout') jest.advanceTimersByTime(10001)
    if (reason === 'error') workers[0].onerror()
    if (reason === 'invalid') workers[0].onmessage({ data: new Uint32Array(0) })
    expect(await result).toBeUndefined()
    expect(workers.length).toBeGreaterThan(0)
    for (const worker of workers) expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(jest.getTimerCount()).toBe(0)
  })
  it('keeps numeric, small, and oversize inputs on the cooperative path', async () => {
    const signal = new AbortController().signal
    await sortExplorerRuns([1, ...keys], pins, sort, signal)
    await sortExplorerRuns(keys.slice(0, 100), pins, sort, signal)
    await sortExplorerRuns(new Array(100000).fill('X'.repeat(48)), pins, sort, signal)
    expect(workers).toHaveLength(0)
  })
})
