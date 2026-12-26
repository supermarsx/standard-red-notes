import { readNoteStats } from './NoteStatsReader'

jest.mock('./noteStats.worker', () => ({
  __esModule: true,
  default: class {
    constructor() {
      ;(globalThis as typeof globalThis & { statsWorker?: unknown }).statsWorker = this
    }
    postMessage = jest.fn()
    terminate = jest.fn()
  },
}))

describe('large Super stats reader', () => {
  const original = globalThis.Worker
  const text = JSON.stringify({ root: { text: 'hello world', padding: 'x'.repeat(300000) } })
  const state = globalThis as typeof globalThis & {
    statsWorker?: { terminate: jest.Mock; onmessage: (e: { data: unknown }) => void; onerror: () => void }
  }
  beforeEach(() => {
    jest.useFakeTimers()
    globalThis.Worker = jest.fn()
  })
  afterEach(() => {
    jest.useRealTimers()
    if (original) globalThis.Worker = original
    else Reflect.deleteProperty(globalThis, 'Worker')
    delete state.statsWorker
  })
  it('keeps plain and small documents synchronous', () => {
    const publish = jest.fn()
    readNoteStats(text, false, publish)
    readNoteStats('{"text":"short note"}', true, publish)
    expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ words: 2 }))
    expect(state.statsWorker).toBeUndefined()
  })
  it('prevents stale results on navigation and releases a completed worker', () => {
    const publish = jest.fn()
    const stop = readNoteStats(text, true, publish)
    const old = state.statsWorker!
    stop()
    readNoteStats(text, true, publish)
    old.onmessage({ data: { words: 0 } })
    expect(publish).not.toHaveBeenCalled()
    const active = state.statsWorker!
    active.onmessage({ data: { words: 2 } })
    expect(publish).toHaveBeenCalledTimes(1)
    expect(publish).toHaveBeenCalledWith({ words: 2 })
    expect(old.terminate).toHaveBeenCalledTimes(1)
    expect(active.terminate).toHaveBeenCalledTimes(1)
    expect(jest.getTimerCount()).toBe(0)
  })
  it.each(['error', 'timeout'])('falls back once on worker %s', (reason) => {
    const publish = jest.fn()
    readNoteStats(text, true, publish)
    if (reason === 'error') state.statsWorker!.onerror()
    jest.advanceTimersByTime(11000)
    expect(publish).toHaveBeenCalledTimes(1)
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ words: 2, characters: 11 }))
  })
})
