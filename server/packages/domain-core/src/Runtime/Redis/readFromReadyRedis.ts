export interface RedisReadConnection {
  readonly status?: string
  on?(event: 'close' | 'ready', listener: () => void): unknown
}

type Interrupt = (error: Error) => void
type ReadState = { active: Set<Interrupt>; stalled: Set<Interrupt> }
const clients = new WeakMap<RedisReadConnection, ReadState>()

function unavailable(code: 'ECONNRESET' | 'ETIMEDOUT'): Error {
  return Object.assign(new Error('Redis read unavailable'), { code })
}

/** Bound latency-sensitive reads without changing retries for writes or background jobs. */
export async function readFromReadyRedis<T>(
  client: RedisReadConnection,
  read: () => Promise<T>,
  timeoutMs = 2_000,
): Promise<T> {
  // The local SQLite adapter has no network connection state or offline queue.
  if (client.status === undefined) {
    return read()
  }
  if (client.status !== 'ready') {
    throw unavailable('ECONNRESET')
  }

  let state = clients.get(client)
  if (!state) {
    const tracked: ReadState = { active: new Set(), stalled: new Set() }
    client.on?.('close', () => {
      const error = unavailable('ECONNRESET')
      for (const interrupt of tracked.active) {
        interrupt(error)
      }
    })
    client.on?.('ready', () => tracked.stalled.clear())
    clients.set(client, tracked)
    state = tracked
  }
  // A silently stalled connection may still report ready. Stop submitting
  // reads until outstanding timed-out commands settle or Redis reconnects.
  if (state.stalled.size > 0) {
    throw unavailable('ETIMEDOUT')
  }
  let interrupt!: Interrupt
  const interrupted = new Promise<never>((_, reject) => {
    interrupt = reject
  })
  state.active.add(interrupt)
  const deadline = setTimeout(() => {
    state.stalled.add(interrupt)
    interrupt(unavailable('ETIMEDOUT'))
  }, timeoutMs)
  try {
    const result = read().finally(() => state.stalled.delete(interrupt))
    return await Promise.race([result, interrupted])
  } finally {
    clearTimeout(deadline)
    state.active.delete(interrupt)
  }
}
