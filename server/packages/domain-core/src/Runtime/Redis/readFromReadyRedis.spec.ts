import { EventEmitter } from 'node:events'
import { readFromReadyRedis } from './readFromReadyRedis'

describe('latency-sensitive Redis reads', () => {
  it('interrupts current reads at disconnect and does not enqueue work while reconnecting', async () => {
    const client = Object.assign(new EventEmitter(), { status: 'ready' })
    const pending = jest.fn(() => new Promise<void>(() => undefined))
    const reads = Array.from({ length: 30 }, () =>
      expect(readFromReadyRedis(client, pending)).rejects.toMatchObject({ code: 'ECONNRESET' }),
    )
    expect(client.listenerCount('close')).toBe(1)
    client.status = 'reconnecting'
    client.emit('close')
    await Promise.all(reads)
    await expect(readFromReadyRedis(client, pending)).rejects.toMatchObject({ code: 'ECONNRESET' })
    expect(pending).toHaveBeenCalledTimes(30)
    client.status = 'ready'
    client.emit('ready')
    await expect(readFromReadyRedis(client, async () => 'current')).resolves.toBe('current')
  })

  it('bounds a silent stall, suppresses subsequent reads, and recovers when the command settles', async () => {
    jest.useFakeTimers()
    try {
      const client = Object.assign(new EventEmitter(), { status: 'ready' })
      let finish!: () => void
      const pending = jest.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve
          }),
      )
      const first = expect(readFromReadyRedis(client, pending)).rejects.toMatchObject({ code: 'ETIMEDOUT' })
      jest.advanceTimersByTime(2_000)
      await first
      const retries = Array.from({ length: 100 }, () =>
        expect(readFromReadyRedis(client, pending)).rejects.toMatchObject({ code: 'ETIMEDOUT' }),
      )
      await Promise.all(retries)
      expect(pending).toHaveBeenCalledTimes(1)
      finish()
      await Promise.resolve()
      await expect(readFromReadyRedis(client, async () => 'current')).resolves.toBe('current')
    } finally {
      jest.useRealTimers()
    }
  })
})
