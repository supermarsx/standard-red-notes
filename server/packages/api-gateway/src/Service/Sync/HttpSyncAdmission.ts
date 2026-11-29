import { createHash } from 'crypto'
import type { NextFunction, RequestHandler, Response } from 'express'

const ingressLeases = new WeakMap<Response, { pending: number; closed: boolean; release: () => void }>()

export function withSyncIngress(
  response: Response,
  next: NextFunction,
  work: (forward: NextFunction) => Promise<void>,
): Promise<void> {
  const lease = ingressLeases.get(response)
  if (!lease) {
    return work(next)
  }
  if (lease.closed) {
    return Promise.resolve()
  }

  lease.pending++
  return work((error?: unknown) => {
    if (!lease.closed) {
      next(error)
    }
  }).finally(() => {
    lease.pending--
    if (lease.closed && lease.pending === 0) {
      lease.release()
    }
  })
}

/** One bounded pool for incoming requests, another for dispatched upstream calls. */
export class HttpSyncAdmission {
  private readonly activeByKey = new Map<string, number>()
  private active = 0

  constructor(
    private readonly instanceLimit: number,
    private readonly accountLimit: number,
  ) {}

  acquire(key: string): 429 | 503 | (() => void) {
    const count = this.activeByKey.get(key) ?? 0
    if (count >= this.accountLimit) {
      return 429
    }
    if (this.active >= this.instanceLimit) {
      return 503
    }
    this.active++
    this.activeByKey.set(key, count + 1)
    return () => {
      this.active--
      const remaining = this.activeByKey.get(key)! - 1
      if (remaining === 0) {
        this.activeByKey.delete(key)
      } else {
        this.activeByKey.set(key, remaining)
      }
    }
  }

  /** Mounted before body parsing. A presented credential only selects an ingress
   * bucket. The controller enforces the verified account limit across sessions. */
  ingress(): RequestHandler {
    const pool = new HttpSyncAdmission(this.instanceLimit, this.accountLimit)
    return (req, res, next) => {
      const key = createHash('sha256')
        .update(req.headers.authorization ?? '')
        .digest('base64')
      const slot = pool.acquire(key)
      if (typeof slot === 'number') {
        rejectHttpSync(res, slot)
        return
      }
      // A disconnected caller keeps its slot until active ACL and authentication
      // work settles. The stages can overlap while Express dispatches next().
      const lease = { pending: 0, closed: false, release: slot }
      ingressLeases.set(res, lease)
      res.once('close', () => {
        lease.closed = true
        if (lease.pending === 0) {
          lease.release()
        }
      })
      next()
    }
  }
}

export function rejectHttpSync(response: Response, status: 429 | 503): void {
  response.setHeader('Retry-After', '1')
  response.setHeader('Cache-Control', 'no-store')
  response.status(status).send({ error: { message: 'Too many concurrent sync requests. Try again shortly.' } })
}
