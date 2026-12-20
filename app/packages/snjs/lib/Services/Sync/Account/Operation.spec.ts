import { HttpResponse, RawSyncResponse } from '@standardrednotes/responses'
import { ApiVersion, HttpService } from '@standardrednotes/api'
import { Environment } from '@standardrednotes/models'
import type { AccountSyncHttpFallback } from '@standardrednotes/services'
import { LegacyApiService } from '../../Api/ApiService'
import { AccountSyncOperation, AccountSyncPaginationGuardError, AccountSyncPaginationMetric } from './Operation'
import { ServerSyncResponse } from './Response'
import { SyncSignal } from '../Signals'

/**
 * Standard Red Notes RELIABILITY regression: AccountSyncOperation must NOT swallow
 * a receiver (response-handling) error and keep paginating.
 *
 * Background: each page's receiver persists that page's retrieved payloads AND, on
 * success, advances the PERSISTED sync token (SyncService.handleSuccessServerResponse).
 * Only the persisted token gates what a future sync re-pulls. The old code caught a
 * receiver throw, logged it, and CONTINUED to the next page. A later page's success
 * could then advance the persisted token PAST the items the failed page never
 * persisted — a silent drop with no way to re-pull.
 *
 * Fix: the operation propagates the receiver error and stops paginating. The caller
 * (SyncService.performSync) treats it as a failed sync and lets the failure-backoff
 * retry re-pull from the un-advanced persisted token.
 */

const rawResponse = (paginationToken?: string): { status: number; data: RawSyncResponse } => ({
  status: 200,
  data: {
    retrieved_items: [],
    saved_items: [],
    conflicts: [],
    sync_token: 'tok',
    cursor_token: paginationToken,
  } as unknown as RawSyncResponse,
})

describe('AccountSyncOperation receiver-error handling', () => {
  it('propagates a receiver error instead of swallowing it', async () => {
    const apiService = {
      sync: jest.fn().mockResolvedValue(rawResponse(undefined)),
    }

    const boom = new Error('persist failed')
    const receiver = jest.fn(async (type: SyncSignal) => {
      if (type === SyncSignal.Response) {
        throw boom
      }
    })

    const operation = new AccountSyncOperation([], receiver as never, apiService as never, {})

    await expect(operation.run()).rejects.toBe(boom)
  })

  it('does NOT request the next page after a receiver error (no token-advancing drop)', async () => {
    // Server indicates MORE pages via a cursor token; if the operation kept
    // paginating after the first page's receiver threw, sync() would be called twice.
    const apiService = {
      sync: jest.fn().mockResolvedValue(rawResponse('more-pages-cursor')),
    }

    const receiver = jest.fn(async (type: SyncSignal) => {
      if (type === SyncSignal.Response) {
        throw new Error('persist failed on page 1')
      }
    })

    const operation = new AccountSyncOperation([], receiver as never, apiService as never, {})

    await expect(operation.run()).rejects.toThrow('persist failed on page 1')
    // Exactly ONE network call: pagination must stop at the failed page.
    expect(apiService.sync).toHaveBeenCalledTimes(1)
  })

  it('still paginates normally when the receiver succeeds', async () => {
    let call = 0
    const apiService = {
      // First page returns a cursor (more pages), second page returns none (done).
      sync: jest.fn(async () => {
        call += 1
        return rawResponse(call === 1 ? 'cursor' : undefined)
      }),
    }
    const receiver = jest.fn(async () => undefined)

    const operation = new AccountSyncOperation([], receiver as never, apiService as never, {})

    await expect(operation.run()).resolves.toBeUndefined()
    expect(apiService.sync).toHaveBeenCalledTimes(2)
  })
})

describe('AccountSyncOperation transport durability seam', () => {
  it('recovers a journaled socket command over HTTP without restamping its API version', async () => {
    const host = 'https://sync.example.test'
    const httpService = new HttpService(Environment.Web, '1.2.3', '4.5.6', ApiVersion.v0, {
      error: jest.fn(),
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      setLevel: jest.fn(),
    })
    httpService.setHost(host)
    const apiService = Object.create(LegacyApiService.prototype) as LegacyApiService
    Object.assign(apiService, { host, session: { accessToken: 'test-token' }, httpService })
    const request = { api: ApiVersion.v1, items: [], limit: 150, cursor_token: 'journaled-cursor' }
    const command = { id: 'command-1', digest: 'a'.repeat(64), sequence: 1 }
    const checkpoint = jest.fn(async () => undefined)
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(JSON.stringify(rawResponse().data), { headers: { 'content-type': 'application/json' } }),
      )
    try {
      const operation = new AccountSyncOperation([], async () => undefined, apiService, {
        transport: {
          execute: jest.fn(),
          recoverPending: jest
            .fn()
            .mockImplementationOnce(async (fallback: AccountSyncHttpFallback<HttpResponse<RawSyncResponse>>) => ({
              request,
              response: await fallback(request, command),
              markCheckpointDurable: checkpoint,
            })),
        },
      })
      await expect(operation.recoverPending()).resolves.toEqual({ recoveredCount: 1, hasError: false })
      const [input, init] = fetch.mock.calls[0]
      expect(init?.body).toBe(JSON.stringify(request))
      expect((input as Request).headers.get('x-sync-command-id')).toBe(command.id)
      expect((input as Request).headers.get('x-sync-command-digest')).toBe(command.digest)
      expect(checkpoint).toHaveBeenCalledTimes(1)
    } finally {
      fetch.mockRestore()
    }
  })

  it('applies recovered A and its checkpoint before constructing fresh B with the post-A token', async () => {
    const ordering: string[] = []
    let persistedToken = 'before-a'
    const requestA = {
      api: '20240226',
      items: [{ uuid: 'a' }],
      sync_token: 'before-a',
      limit: 150,
    }
    const transport = {
      recoverPending: jest
        .fn()
        .mockResolvedValueOnce({
          request: requestA,
          response: rawResponse(),
          markCheckpointDurable: async () => {
            ordering.push('checkpoint-a')
          },
        })
        .mockResolvedValueOnce(undefined),
      execute: jest.fn(async () => {
        ordering.push('execute-b')
        return { response: rawResponse() }
      }),
    }
    let recoveryOperation: AccountSyncOperation
    recoveryOperation = new AccountSyncOperation(
      [],
      (async (type: SyncSignal, response) => {
        if (type === SyncSignal.Response && response) {
          ordering.push('apply-a')
          persistedToken = response.lastSyncToken as string
          expect(recoveryOperation.payloads).toEqual(requestA.items)
          expect(recoveryOperation.payloadsSavedOrSaving).toEqual(requestA.items)
          expect(recoveryOperation.uploadsForAcknowledgement).toEqual(requestA.items)
        }
      }) as never,
      { apiVersion: '20240226' } as never,
      { transport },
    )

    await expect(recoveryOperation.recoverPending()).resolves.toEqual({ recoveredCount: 1, hasError: false })

    const operationB = new AccountSyncOperation(
      [{ uuid: 'b' }] as never,
      jest.fn(async () => undefined) as never,
      { apiVersion: '20240226' } as never,
      { transport, syncToken: persistedToken },
    )
    await operationB.run()

    expect(ordering).toEqual(['apply-a', 'checkpoint-a', 'execute-b'])
    expect(transport.execute).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ uuid: 'b' }], sync_token: 'tok' }),
      expect.any(Function),
      { operationId: operationB.id, operationIndex: 0 },
    )
  })

  it('uses the optional transport and clears its outbox only after the local response checkpoint', async () => {
    let locallyDurable = false
    const markCheckpointDurable = jest.fn(async () => {
      expect(locallyDurable).toBe(true)
    })
    const transport = {
      execute: jest.fn(async () => ({ response: rawResponse(), markCheckpointDurable })),
    }
    const apiService = { apiVersion: '20240226', sync: jest.fn() }
    const receiver = jest.fn(async (type: SyncSignal) => {
      if (type === SyncSignal.Response) {
        locallyDurable = true
      }
    })
    const operation = new AccountSyncOperation([], receiver as never, apiService as never, { transport })

    await operation.run()

    expect(transport.execute).toHaveBeenCalledWith({ api: '20240226', items: [], limit: 150 }, expect.any(Function), {
      operationId: operation.id,
      operationIndex: 0,
    })
    expect(markCheckpointDurable).toHaveBeenCalledTimes(1)
    expect(apiService.sync).not.toHaveBeenCalled()
  })

  it('forwards one stable action id with a deterministic index for every transport page', async () => {
    const transport = {
      execute: jest
        .fn()
        .mockResolvedValueOnce({ response: rawResponse('next-page') })
        .mockResolvedValueOnce({ response: rawResponse() }),
    }
    const operation = new AccountSyncOperation(
      [],
      jest.fn(async () => undefined) as never,
      { apiVersion: '20240226' } as never,
      { transport, operationId: 'folder-action-1' },
    )

    await operation.run()

    expect(transport.execute).toHaveBeenCalledTimes(2)
    expect(transport.execute.mock.calls[0][2]).toEqual({ operationId: 'folder-action-1', operationIndex: 0 })
    expect(transport.execute.mock.calls[1][2]).toEqual({ operationId: 'folder-action-1', operationIndex: 1 })
  })

  it('uses the operation identity by default for every transport page', async () => {
    const transport = {
      execute: jest
        .fn()
        .mockResolvedValueOnce({ response: rawResponse('next-page') })
        .mockResolvedValueOnce({ response: rawResponse() }),
    }
    const operation = new AccountSyncOperation(
      [],
      jest.fn(async () => undefined) as never,
      { apiVersion: '20240226' } as never,
      { transport },
    )

    await operation.run()

    expect(transport.execute.mock.calls[0][2]).toEqual({ operationId: operation.id, operationIndex: 0 })
    expect(transport.execute.mock.calls[1][2]).toEqual({ operationId: operation.id, operationIndex: 1 })
  })

  it('retains the transport outbox when local response persistence fails', async () => {
    const markCheckpointDurable = jest.fn()
    const transport = {
      execute: jest.fn(async () => ({ response: rawResponse(), markCheckpointDurable })),
    }
    const persistenceError = new Error('local checkpoint failed')
    const receiver = jest.fn(async (type: SyncSignal) => {
      if (type === SyncSignal.Response) {
        throw persistenceError
      }
    })
    const operation = new AccountSyncOperation([], receiver as never, { apiVersion: '20240226' } as never, {
      transport,
    })

    await expect(operation.run()).rejects.toBe(persistenceError)
    expect(markCheckpointDurable).not.toHaveBeenCalled()
  })
})

describe('AccountSyncOperation pagination circuit breakers', () => {
  it('stops on a repeated cursor without exposing the cursor through metrics or the error', async () => {
    const metrics: AccountSyncPaginationMetric[] = []
    const apiService = {
      sync: jest.fn().mockResolvedValue(rawResponse('sensitive-cursor')),
    }
    const receiver = jest.fn(async () => undefined)
    const operation = new AccountSyncOperation([], receiver as never, apiService as never, {
      onPaginationMetric: (metric) => metrics.push(metric),
    })

    await expect(operation.run()).rejects.toMatchObject<AccountSyncPaginationGuardError>({
      reason: 'repeated-cursor',
      controlledSyncFailure: true,
    })
    expect(apiService.sync).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(metrics)).not.toContain('sensitive-cursor')
    expect(metrics).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'page', page: 2, guardReason: 'repeated-cursor' })]),
    )
  })

  it('allows a normal changing-cursor backlog to finish', async () => {
    const cursors = ['cursor-a', 'cursor-b', 'cursor-c', undefined]
    const apiService = {
      sync: jest.fn(async () => rawResponse(cursors.shift())),
    }
    const operation = new AccountSyncOperation([], jest.fn(async () => undefined) as never, apiService as never, {})

    await expect(operation.run()).resolves.toBeUndefined()
    expect(apiService.sync).toHaveBeenCalledTimes(4)
  })

  it('stops before requesting beyond a configured maximum page count', async () => {
    let page = 0
    const apiService = {
      sync: jest.fn(async () => rawResponse(`cursor-${++page}`)),
    }
    const operation = new AccountSyncOperation([], jest.fn(async () => undefined) as never, apiService as never, {
      paginationGuard: { maxPages: 2 },
    })

    await expect(operation.run()).rejects.toMatchObject({ reason: 'maximum-pages', pages: 2 })
    expect(apiService.sync).toHaveBeenCalledTimes(2)
  })

  it('stops after safely applying a page that crosses the configured response-byte budget', async () => {
    const apiService = {
      sync: jest.fn().mockResolvedValue(rawResponse('next-page')),
    }
    const receiver = jest.fn(async () => undefined)
    const operation = new AccountSyncOperation([], receiver as never, apiService as never, {
      paginationGuard: { maxResponseBytes: 1 },
    })

    await expect(operation.run()).rejects.toMatchObject({ reason: 'maximum-response-bytes', pages: 1 })
    expect(apiService.sync).toHaveBeenCalledTimes(1)
    expect(receiver).toHaveBeenCalledWith(SyncSignal.Response, expect.anything())
  })

  it('stops when a continuing operation crosses its configured elapsed-time budget', async () => {
    let clock = 0
    const apiService = {
      sync: jest.fn().mockResolvedValue(rawResponse('next-page')),
    }
    const receiver = jest.fn(async (type: SyncSignal) => {
      if (type === SyncSignal.Response) {
        clock = 200
      }
    })
    const operation = new AccountSyncOperation([], receiver as never, apiService as never, {
      paginationGuard: { maxElapsedMs: 100, now: () => clock },
    })

    await expect(operation.run()).rejects.toMatchObject({ reason: 'maximum-elapsed-time', pages: 1 })
    expect(apiService.sync).toHaveBeenCalledTimes(1)
  })
})

/**
 * DATA-LOSS regression: a paginated UPLOAD that fails on batch 1 must NOT proceed
 * to batch 2. popPayloads() removes each batch before its request; on a RETURNED
 * error response the failed batch's items stay pending (dirty preserved). The
 * upload must stop on the first failed batch so those items re-upload cleanly next
 * sync, instead of advancing to a later batch against a now-stale syncToken (which
 * can let a later batch commit while the earlier one is clobbered on re-pull).
 */
describe('AccountSyncOperation paginated-upload error handling', () => {
  const errorResponse = (): { status: number; data: unknown } => ({
    // status >= 400 => isErrorResponse => ServerSyncResponse.hasError === true
    status: 500,
    data: { error: { message: 'server unavailable' } },
  })

  const makeUploadPayloads = (count: number) => Array.from({ length: count }, (_, i) => ({ uuid: `u${i}` })) as never[]

  it('does NOT proceed to batch 2 after batch 1 returns an error response, and preserves dirty items', async () => {
    // 200 dirty items => two upload batches (150 + 50).
    const payloads = makeUploadPayloads(200)

    const apiService = {
      sync: jest.fn().mockResolvedValue(errorResponse()),
    }
    const receiver = jest.fn(async () => undefined)

    const operation = new AccountSyncOperation(payloads, receiver as never, apiService as never, {})

    await expect(operation.run()).resolves.toBeUndefined()

    // Exactly ONE network call: pagination stops at the failed batch.
    expect(apiService.sync).toHaveBeenCalledTimes(1)

    // The not-yet-uploaded batch (the 50 remaining) plus the failed batch's items
    // were never marked saved: payloadsSavedOrSaving excludes the still-pending
    // remainder, proving the second batch was never sent.
    expect(operation.payloadsSavedOrSaving.length).toBe(150)
  })

  it('still completes a multi-batch upload when every batch succeeds', async () => {
    const payloads = makeUploadPayloads(200)

    let call = 0
    const apiService = {
      sync: jest.fn(async () => {
        call += 1
        // success on every batch; no pagination token => done once pending empties
        return { status: 200, data: { saved_items: [], retrieved_items: [], conflicts: [] } }
      }),
    }
    const receiver = jest.fn(async () => undefined)

    const operation = new AccountSyncOperation(payloads, receiver as never, apiService as never, {})

    await expect(operation.run()).resolves.toBeUndefined()

    // 150 + 50 => two upload batches, both sent because none errored.
    expect(apiService.sync).toHaveBeenCalledTimes(2)
    expect(call).toBe(2)
  })
})

/**
 * t97 hot-loop fix: SaveItems.ts (03f4090c) stopped force-resolving a transient per-item save
 * failure as a destructive UuidConflict -- the item is now simply left unacknowledged (absent
 * from BOTH saved_items and conflicts) so it stays dirty and retries. That is correct for a
 * single item, but SyncService's immediate re-chain (potentiallySyncAgainAfterSyncCompletion)
 * needs a way to tell "the server genuinely had nothing to do" apart from "we uploaded a batch
 * and it silently accepted none of it" -- otherwise a sustained fault turns into an immediate,
 * back-to-back retry loop against a server that is already struggling. madeProgress is that
 * signal: true the moment ANY page's response acknowledges anything at all.
 */
describe('AccountSyncOperation.madeProgress (t97 hot-loop fix)', () => {
  it('is false when every page comes back with nothing saved, no conflicts, and nothing retrieved', async () => {
    const apiService = {
      sync: jest.fn().mockResolvedValue({
        status: 200,
        data: { saved_items: [], retrieved_items: [], conflicts: [] },
      }),
    }
    const receiver = jest.fn(async () => undefined)

    const operation = new AccountSyncOperation(
      [{ uuid: 'stuck-item' }] as never,
      receiver as never,
      apiService as never,
      {},
    )

    await operation.run()

    expect(operation.madeProgress).toBe(false)
  })

  it('is true when at least one item was saved', async () => {
    const apiService = {
      sync: jest.fn().mockResolvedValue({
        status: 200,
        data: {
          saved_items: [{ uuid: 'ok-item', content: '004:...', content_type: 'Note', updated_at_timestamp: 1 }],
          retrieved_items: [],
          conflicts: [],
        },
      }),
    }
    const receiver = jest.fn(async () => undefined)

    const operation = new AccountSyncOperation(
      [{ uuid: 'ok-item' }, { uuid: 'stuck-item' }] as never,
      receiver as never,
      apiService as never,
      {},
    )

    await operation.run()

    expect(operation.madeProgress).toBe(true)
  })

  it('is true when the response reports a conflict (of any type), even with nothing saved', async () => {
    const apiService = {
      sync: jest.fn().mockResolvedValue({
        status: 200,
        data: {
          saved_items: [],
          retrieved_items: [],
          conflicts: [{ type: 'sync_conflict' }],
        },
      }),
    }
    const receiver = jest.fn(async () => undefined)

    const operation = new AccountSyncOperation(
      [{ uuid: 'conflicted-item' }] as never,
      receiver as never,
      apiService as never,
      {},
    )

    await operation.run()

    expect(operation.madeProgress).toBe(true)
  })

  it('is true when the response retrieves items, even with nothing saved or conflicted', async () => {
    const apiService = {
      sync: jest.fn().mockResolvedValue({
        status: 200,
        data: {
          saved_items: [],
          retrieved_items: [
            { uuid: 'from-another-device', content: '004:...', content_type: 'Note', updated_at_timestamp: 1 },
          ],
          conflicts: [],
        },
      }),
    }
    const receiver = jest.fn(async () => undefined)

    const operation = new AccountSyncOperation(
      [{ uuid: 'stuck-item' }] as never,
      receiver as never,
      apiService as never,
      {},
    )

    await operation.run()

    expect(operation.madeProgress).toBe(true)
  })

  it('is false when nothing was ever uploaded and the response is empty (no responses received)', () => {
    const apiService = { sync: jest.fn() }
    const receiver = jest.fn()

    // No .run() call: zero responses accumulated -- must not default to true.
    const operation = new AccountSyncOperation([], receiver as never, apiService as never, {})

    expect(operation.madeProgress).toBe(false)
  })

  it('is true overall if ANY page (not just the last) acknowledged something across a multi-page operation', async () => {
    let call = 0
    const apiService = {
      sync: jest.fn(async () => {
        call += 1
        if (call === 1) {
          // First page: saves one item, more pages to come.
          return {
            status: 200,
            data: {
              saved_items: [{ uuid: 'u0', content: '004:...', content_type: 'Note', updated_at_timestamp: 1 }],
              retrieved_items: [],
              conflicts: [],
              cursor_token: 'more',
            },
          }
        }
        // Second (final) page: nothing acknowledged for its own batch.
        return { status: 200, data: { saved_items: [], retrieved_items: [], conflicts: [] } }
      }),
    }
    const receiver = jest.fn(async () => undefined)
    const payloads = Array.from({ length: 200 }, (_, i) => ({ uuid: `u${i}` })) as never[]

    const operation = new AccountSyncOperation(payloads, receiver as never, apiService as never, {})

    await operation.run()

    expect(apiService.sync).toHaveBeenCalledTimes(2)
    expect(operation.madeProgress).toBe(true)
  })
})

describe('Account sync pagination work', () => {
  it('reads only the snapshot, batches and sent prefixes, without shifting the pending tail', () => {
    let reads = 0
    let writes = 0
    // slice preserves the array subclass, so this also instruments the private queue.
    class CountedUploads extends Array<never> {
      constructor(length: number) {
        super(length)
        return new Proxy(this, {
          get(target, key, receiver) {
            if (typeof key === 'string' && /^\d+$/.test(key)) {
              reads++
            }
            return Reflect.get(target, key, receiver)
          },
          set(target, key, value, receiver) {
            if (typeof key === 'string' && /^\d+$/.test(key)) {
              writes++
            }
            return Reflect.set(target, key, value, receiver)
          },
        })
      }
    }

    const size = 1500
    const uploads = new CountedUploads(size)
    for (let i = 0; i < size; i++) {
      uploads[i] = { uuid: String(i) } as never
    }
    writes = 0
    const operation = new AccountSyncOperation(uploads, jest.fn(), {} as never, {})
    let prefixReads = 0
    for (let sent = 150; sent <= size; sent += 150) {
      expect(operation.popPayloads(150)).toHaveLength(150)
      expect(operation.payloadsSavedOrSaving).toHaveLength(sent)
      prefixReads += sent
    }
    // Snapshot, one identity check per entry, batch copies, then the requested prefixes.
    expect(reads).toBeLessThanOrEqual(3 * size + prefixReads)
    expect(writes).toBe(0)
    expect(operation.done).toBe(true)
  })

  it('indexes upload membership once across 100 mixed pages', () => {
    let reads = 0
    const uploads = Array.from({ length: 10000 }, (_, index) => ({
      get uuid() {
        reads++
        return String(index)
      },
    }))
    const operation = new AccountSyncOperation(uploads as never, jest.fn(), {} as never, {})
    for (let page = 1; page <= 100; page++) {
      operation.popPayloads(100)
      const boundary = page * 100
      const matches = operation.sentForRetrievals([{ uuid: String(boundary - 1) }, { uuid: String(boundary) }])
      expect(matches).toHaveLength(1)
      expect(matches[0]).toBe(uploads[boundary - 1])
    }
    expect(reads).toBe(uploads.length)
  })

  it('keeps reference-based pending exclusions and independent snapshots across batches', () => {
    const repeated = { uuid: 'same' }
    const distinct = { uuid: 'same' }
    const operation = new AccountSyncOperation([repeated, distinct, repeated] as never, jest.fn(), {} as never, {})
    operation.popPayloads(2)
    expect(operation.sentForRetrievals([repeated])[0]).toBe(distinct)
    const first = operation.payloadsSavedOrSaving
    expect(first).toHaveLength(1)
    expect(first[0]).toBe(distinct)
    operation.popPayloads(1)
    expect(operation.payloadsSavedOrSaving).toEqual([repeated, distinct, repeated])
    expect(first).toHaveLength(1)
  })

  it('counts each response once even when progress is read every page', async () => {
    const count = jest.spyOn(ServerSyncResponse.prototype, 'numberOfItemsInvolved', 'get')
    let page = 0
    const sync = async () => {
      page++
      const result = rawResponse(page < 100 ? String(page) : undefined)
      return { ...result, data: { ...result.data, conflicts: [{ type: 'sync_conflict' }] } }
    }
    const receiver = async (signal: SyncSignal) => {
      if (signal === SyncSignal.Response) {
        expect(operation.numberOfItemsInvolved).toBe(page)
        expect(operation.madeProgress).toBe(true)
      }
    }
    const operation = new AccountSyncOperation([], receiver as never, { sync } as never, {})
    try {
      await operation.run()
      expect(operation.numberOfItemsInvolved).toBe(100)
      expect(count).toHaveBeenCalledTimes(100)
    } finally {
      count.mockRestore()
    }
  })

  it('preserves UTF-8 byte accounting for long ASCII and mixed strings without content-length', async () => {
    const metrics: AccountSyncPaginationMetric[] = []
    const bytesFor = async (token: string) => {
      const sync = async () => {
        const result = rawResponse()
        return { ...result, data: { ...result.data, sync_token: token } }
      }
      await new AccountSyncOperation([], jest.fn(), { sync } as never, {
        onPaginationMetric: (metric) => metrics.push(metric),
      }).run()
      const metric = metrics.pop()
      return metric?.type === 'page' ? metric.responseBytes : NaN
    }
    const base = await bytesFor('')
    const ascii = 'a'.repeat(4096)
    expect(await bytesFor(ascii)).toBe(base + 4096)
    expect(await bytesFor(ascii + 'é水😀')).toBe(base + 4096 + 9)
  })
})
