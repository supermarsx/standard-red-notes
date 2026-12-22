import { DatabaseLoadPacer } from './DatabaseLoadPacer'

describe('DatabaseLoadPacer', () => {
  it('amortizes yields over fast batches and grows up to the device limit', () => {
    const pacer = new DatabaseLoadPacer(5000)
    expect(pacer.batchSize).toBe(512)
    expect(pacer.record(512, 4, false)).toBe(false)
    expect(pacer.record(1024, 4, false)).toBe(false)
    expect(pacer.record(2048, 4, false)).toBe(true)
    expect(pacer.record(4096, 4, false)).toBe(false)
    expect(pacer.batchSize).toBe(5000)
  })

  it('backs off for slow work or queued input without growing on short tails', () => {
    const pacer = new DatabaseLoadPacer(700)
    expect(pacer.record(512, 30, false)).toBe(true)
    expect(pacer.batchSize).toBe(256)
    expect(pacer.record(12, 1, false)).toBe(false)
    expect(pacer.batchSize).toBe(256)
    expect(pacer.record(256, 1, true)).toBe(true)
    expect(pacer.record(128, 40, false)).toBe(true)
    expect(pacer.batchSize).toBe(128)
    const small = new DatabaseLoadPacer(2)
    small.record(2, 50, true)
    expect(small.batchSize).toBe(2)
  })
})
