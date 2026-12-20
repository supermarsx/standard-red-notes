import { ServerSyncPushContextualPayload } from '@standardrednotes/models'
import { authoredLogMessage, nonSecureRandomIdentifier } from '@standardrednotes/utils'
import { ServerSyncResponse } from '@Lib/Services/Sync/Account/Response'
import { ResponseSignalReceiver, SyncSignal } from '@Lib/Services/Sync/Signals'
import { LegacyApiService } from '../../Api/ApiService'
import {
  AccountSyncTransportInterface,
  AccountSyncTransportRequest,
  AccountSyncCommandMetadata,
} from '@standardrednotes/services'
import { HttpResponse, RawSyncResponse } from '@standardrednotes/responses'

export const SyncUpDownLimit = 150
const MaxPendingTransportRecoveries = 8

export type AccountSyncPaginationGuard = {
  maxPages: number
  maxResponseBytes: number
  maxElapsedMs: number
}

export const DefaultAccountSyncPaginationGuard: Readonly<AccountSyncPaginationGuard> = Object.freeze({
  /** 15 million items at the normal 150-item page size. */
  maxPages: 100_000,
  /** Large enough for legitimate multi-hundred-gigabyte encrypted vault catch-up. */
  maxResponseBytes: 256 * 1024 * 1024 * 1024,
  /** A single foreground operation should never own the sync lock indefinitely. */
  maxElapsedMs: 12 * 60 * 60 * 1_000,
})

export type AccountSyncPaginationGuardReason =
  'repeated-cursor' | 'maximum-pages' | 'maximum-response-bytes' | 'maximum-elapsed-time'

export type AccountSyncPaginationMetric =
  | {
      type: 'page'
      page: number
      uploadedItems: number
      retrievedItems: number
      responseBytes: number
      cumulativeResponseBytes: number
      requestLatencyMs: number
      elapsedMs: number
      hasMore: boolean
      /** Redacted deterministic fingerprint; the cursor itself is never exposed. */
      cursorHash?: string
      guardReason?: 'repeated-cursor'
    }
  | {
      type: 'guard'
      reason: Exclude<AccountSyncPaginationGuardReason, 'repeated-cursor'>
      pages: number
      cumulativeResponseBytes: number
      elapsedMs: number
    }

export type AccountSyncOperationOptions = {
  syncToken?: string
  paginationToken?: string
  sharedVaultUuids?: string[]
  paginationGuard?: Partial<AccountSyncPaginationGuard> & {
    /** Test seam for elapsed-time guards. */
    now?: () => number
  }
  /** Receives redacted counters only; callback failures never affect sync. */
  onPaginationMetric?: (metric: AccountSyncPaginationMetric) => void
  /** Optional websocket-preferred transport; it must retain an HTTP fallback. */
  transport?: AccountSyncTransportInterface<HttpResponse<RawSyncResponse>>
  /** Stable opaque identifier for the explicit user action that spawned this sync. */
  operationId?: string
}

/**
 * Controlled failure signal consumed by SyncService's normal failure/backoff
 * path. It contains no cursor, UUID, payload, ciphertext, or token material.
 */
export class AccountSyncPaginationGuardError extends Error {
  override readonly name = 'AccountSyncPaginationGuardError'
  readonly controlledSyncFailure = true

  constructor(
    readonly reason: AccountSyncPaginationGuardReason,
    readonly pages: number,
    readonly cumulativeResponseBytes: number,
    readonly elapsedMs: number,
  ) {
    super(
      `Account sync pagination stopped safely (${reason}; pages=${pages}; ` +
        `responseBytes=${cumulativeResponseBytes}; elapsedMs=${elapsedMs}).`,
    )
  }
}

/**
 * A long running operation that handles multiple roundtrips from a server,
 * emitting a stream of values that should be acted upon in real time.
 */
export class AccountSyncOperation {
  public readonly id = nonSecureRandomIdentifier()

  private uploadSnapshot: ServerSyncPushContextualPayload[]
  private uploadOffset = 0
  private activeUploads: ServerSyncPushContextualPayload[] = []

  get uploadsForAcknowledgement() {
    return this.activeUploads
  }
  private sentByUuid?: Map<string, number>
  private hasRepeatedReferences?: boolean
  private involvedCount = 0
  private acknowledged = false
  private readonly seenPaginationTokens = new Set<string>()
  private readonly paginationGuard: AccountSyncPaginationGuard
  private readonly now: () => number
  private readonly startedAt: number
  private pageCount = 0
  private cumulativeResponseBytes = 0

  /**
   * @param payloads   An array of payloads to send to the server
   * @param receiver   A function that receives callback multiple times during the operation
   */
  constructor(
    public payloads: ServerSyncPushContextualPayload[],
    private receiver: ResponseSignalReceiver<ServerSyncResponse>,
    private apiService: LegacyApiService,
    public readonly options: AccountSyncOperationOptions,
  ) {
    this.uploadSnapshot = payloads.slice()
    this.paginationGuard = {
      maxPages: positiveFiniteIntegerOrDefault(
        options.paginationGuard?.maxPages,
        DefaultAccountSyncPaginationGuard.maxPages,
      ),
      maxResponseBytes: positiveFiniteIntegerOrDefault(
        options.paginationGuard?.maxResponseBytes,
        DefaultAccountSyncPaginationGuard.maxResponseBytes,
      ),
      maxElapsedMs: positiveFiniteIntegerOrDefault(
        options.paginationGuard?.maxElapsedMs,
        DefaultAccountSyncPaginationGuard.maxElapsedMs,
      ),
    }
    this.now = options.paginationGuard?.now ?? Date.now
    this.startedAt = this.now()
    if (options.paginationToken) {
      this.seenPaginationTokens.add(options.paginationToken)
    }
  }

  /**
   * Read the payloads that have been saved, or are currently in flight.
   */
  public sentForRetrievals(rows: readonly { uuid: string }[]): ServerSyncPushContextualPayload[] {
    if (!rows.length || !this.uploadOffset) {
      return []
    }
    // The resolver only needs membership. A repeated object becomes visible at
    // its last occurrence, and any visible object with the UUID is sufficient.
    if (!this.sentByUuid) {
      this.sentByUuid = new Map()
      const seen = new Set<ServerSyncPushContextualPayload>()
      for (let index = this.uploadSnapshot.length - 1; index >= 0; index--) {
        const payload = this.uploadSnapshot[index]
        if (!seen.has(payload)) {
          seen.add(payload)
          this.sentByUuid.set(payload.uuid, index)
        }
      }
    }
    const matches: ServerSyncPushContextualPayload[] = []
    for (const row of rows) {
      const match = this.sentByUuid.get(row.uuid)
      if (match !== undefined && match < this.uploadOffset) {
        matches.push(this.uploadSnapshot[match])
      }
    }
    return matches
  }

  get payloadsSavedOrSaving(): ServerSyncPushContextualPayload[] {
    const sent = this.uploadSnapshot.slice(0, this.uploadOffset)
    if (!sent.length || !this.pendingUploadCount) {
      return sent
    }

    // The old identity difference excluded even sent entries while the same
    // object was still pending. Check uniqueness once, only for split uploads.
    this.hasRepeatedReferences ??= new Set(this.uploadSnapshot).size !== this.uploadSnapshot.length
    if (this.hasRepeatedReferences) {
      const pending = new Set(this.uploadSnapshot.slice(this.uploadOffset))
      return sent.filter((payload) => !pending.has(payload))
    }
    return sent
  }

  /**
   * Standard Red Notes (t97 hot-loop fix): true if ANY response page this operation has
   * received so far actually acknowledged something -- saved at least one item, reported at
   * least one conflict (of any type), or returned at least one retrieved item. False only when
   * every page received so far came back completely blank relative to what was uploaded.
   *
   * Exists so a caller can tell "the server is genuinely idle, nothing to do" apart from "we
   * uploaded a batch and the server silently accepted none of it" -- the latter is exactly the
   * shape SaveItems.ts's t97 fix produces for a sustained transient failure (the item is left
   * unacknowledged rather than force-resolved), and a caller that cannot distinguish the two
   * would otherwise retry an all-or-nothing failure immediately and indefinitely.
   */
  get madeProgress(): boolean {
    return this.acknowledged
  }

  // Fold each page before notifying observers. Keeping the response itself
  // would pin every downloaded ciphertext until the last checkpoint.
  private recordResponse(response: ServerSyncResponse): void {
    this.involvedCount += response.numberOfItemsInvolved
    this.acknowledged ||=
      response.savedPayloads.length > 0 ||
      response.retrievedPayloads.length > 0 ||
      Object.values(response.conflicts).some((entries) => (entries?.length ?? 0) > 0)
  }

  popPayloads(count: number) {
    const payloads = this.uploadSnapshot.slice(this.uploadOffset, this.uploadOffset + count)
    this.uploadOffset += payloads.length
    return payloads
  }

  async run(): Promise<void> {
    // Even an empty upload needs an initial pull. Await each durable page
    // separately so long downloads do not build a recursive promise chain.
    do {
      if (!(await this.runPage())) {
        return
      }
    } while (!this.done)
  }

  private async runPage(): Promise<boolean> {
    this.assertPaginationWithinLimits()

    await this.receiver(SyncSignal.StatusChanged, undefined, {
      completedUploadCount: this.totalUploadCount - this.pendingUploadCount,
      totalUploadCount: this.totalUploadCount,
    })
    const payloads = this.popPayloads(this.upLimit)
    this.activeUploads = payloads
    const requestStartedAt = this.now()

    const transportRequest: AccountSyncTransportRequest = {
      api: this.apiService.apiVersion,
      items: payloads,
      ...(this.options.syncToken ? { sync_token: this.options.syncToken } : {}),
      ...(this.options.paginationToken ? { cursor_token: this.options.paginationToken } : {}),
      limit: this.downLimit,
      ...(this.options.sharedVaultUuids ? { shared_vault_uuids: this.options.sharedVaultUuids } : {}),
    }
    const transportResult = this.options.transport
      ? await this.options.transport.execute(
          transportRequest,
          (request, command) => this.syncOverHttp(request, command),
          { operationId: this.options.operationId ?? this.id, operationIndex: this.pageCount },
        )
      : { response: await this.syncOverHttp(transportRequest) }
    const rawResponse = transportResult.response
    const requestLatencyMs = Math.max(0, this.now() - requestStartedAt)

    const response = new ServerSyncResponse(rawResponse)
    this.recordResponse(response)
    this.pageCount += 1
    const responseBytes = estimateResponseBytes(rawResponse, this.remainingResponseByteBudget())
    this.cumulativeResponseBytes += responseBytes

    const nextPaginationToken = response.paginationToken
    const repeatedCursor = nextPaginationToken !== undefined && this.seenPaginationTokens.has(nextPaginationToken)
    const pageMetric: AccountSyncPaginationMetric = {
      type: 'page',
      page: this.pageCount,
      uploadedItems: payloads.length,
      retrievedItems: response.retrievedPayloads.length,
      responseBytes,
      cumulativeResponseBytes: this.cumulativeResponseBytes,
      requestLatencyMs,
      elapsedMs: this.elapsedMs(),
      hasMore: nextPaginationToken !== undefined,
      ...(nextPaginationToken ? { cursorHash: hashCursorForMetric(nextPaginationToken) } : {}),
      ...(repeatedCursor ? { guardReason: 'repeated-cursor' as const } : {}),
    }
    this.emitPaginationMetric(pageMetric)

    if (repeatedCursor) {
      throw this.guardError('repeated-cursor')
    }
    if (nextPaginationToken) {
      this.seenPaginationTokens.add(nextPaginationToken)
    }

    this.options.syncToken = response.lastSyncToken as string
    this.options.paginationToken = nextPaginationToken

    /**
     * RELIABILITY (silent-drop fix): the receiver persists this page's retrieved
     * payloads AND advances the PERSISTED sync token (see
     * SyncService.handleSuccessServerResponse) — but only the persisted token
     * gates what a future sync re-pulls. If the receiver throws (e.g. a transient
     * IndexedDB write or decrypt failure on THIS page), we must NOT keep
     * paginating: continuing would run subsequent pages whose success could
     * advance the persisted token PAST the items this page failed to persist,
     * silently dropping them with no way to re-pull. Instead, surface the error so
     * the sync is marked failed; the persisted token is still at the pre-failure
     * position, so the existing failure-backoff retry re-pulls this page cleanly.
     */
    await this.receiver(SyncSignal.Response, response)

    // The worker outbox is intentionally retained until the encrypted response
    // and its sync-token checkpoint have survived the local durability boundary.
    // Receiver failures therefore leave the exact command available for STATUS /
    // idempotent replay after a reload.
    if (!response.hasError) {
      await transportResult.markCheckpointDurable?.()
    }

    /**
     * DATA-LOSS fix (mid-batch upload failure): for a large dirty set the upload
     * paginates, and popPayloads() removes each batch BEFORE its request. A
     * RETURNED error response (network/server failure handled by
     * handleErrorServerResponse) leaves this batch's items dirty — good — but
     * carries no paginationToken, so `done` stays FALSE while later batches remain
     * pending. Continuing here would upload the next batch against a now-stale
     * syncToken; a later batch could commit while this one failed, and the failed
     * batch's items can be re-pulled as the server's older copy and clobber the
     * still-dirty local edit. Stop paginating on the FIRST failed batch; the dirty
     * items remain dirty and re-upload cleanly on the next sync. The normal
     * multi-page SUCCESS path is unaffected (hasError is false there).
     */
    return !response.hasError
  }

  /**
   * Apply stale durable commands as a distinct phase before a caller snapshots
   * or dequeues any new uploads. Each recovered response is persisted locally
   * before its worker checkpoint is acknowledged, and the bounded extra probe
   * fails closed if a corrupt/legacy outbox somehow contains an endless chain.
   */
  async recoverPending(): Promise<{ recoveredCount: number; hasError: boolean }> {
    const transport = this.options.transport
    if (!transport?.recoverPending) {
      return { recoveredCount: 0, hasError: false }
    }

    let recoveredCount = 0
    for (let attempt = 0; attempt <= MaxPendingTransportRecoveries; attempt += 1) {
      const transportResult = await transport.recoverPending((request, command) => this.syncOverHttp(request, command))
      if (!transportResult) {
        return { recoveredCount, hasError: false }
      }
      if (attempt === MaxPendingTransportRecoveries) {
        // Authored literal, so the message may be logged: a recovery that fails with
        // no message was a production log line that could not be acted on.
        throw authoredLogMessage(new Error('Durable sync recovery exceeded its bounded command limit.'))
      }

      const recoveredPayloads = transportResult.request.items as ServerSyncPushContextualPayload[]
      this.activeUploads = recoveredPayloads
      this.payloads = recoveredPayloads
      this.sentByUuid = undefined
      this.uploadSnapshot = recoveredPayloads
      this.uploadOffset = recoveredPayloads.length
      this.hasRepeatedReferences = undefined
      this.options.sharedVaultUuids = transportResult.request.shared_vault_uuids

      const response = new ServerSyncResponse(transportResult.response)
      this.recordResponse(response)
      this.options.syncToken = response.lastSyncToken as string
      this.options.paginationToken = response.paginationToken

      await this.receiver(SyncSignal.Response, response)
      if (response.hasError) {
        return { recoveredCount: recoveredCount + 1, hasError: true }
      }
      await transportResult.markCheckpointDurable?.()
      recoveredCount += 1
    }

    return { recoveredCount, hasError: false }
  }

  get done() {
    return this.pendingUploadCount === 0 && !this.options.paginationToken
  }

  private get pendingUploadCount() {
    return this.uploadSnapshot.length - this.uploadOffset
  }

  private get totalUploadCount() {
    return this.payloads.length
  }

  private get upLimit() {
    return SyncUpDownLimit
  }

  private get downLimit() {
    return SyncUpDownLimit
  }

  get numberOfItemsInvolved() {
    return this.involvedCount
  }

  private assertPaginationWithinLimits(): void {
    if (this.pageCount >= this.paginationGuard.maxPages) {
      this.stopForGuard('maximum-pages')
    }
    if (this.cumulativeResponseBytes >= this.paginationGuard.maxResponseBytes) {
      this.stopForGuard('maximum-response-bytes')
    }
    if (this.elapsedMs() >= this.paginationGuard.maxElapsedMs) {
      this.stopForGuard('maximum-elapsed-time')
    }
  }

  private remainingResponseByteBudget(): number {
    return Math.max(1, this.paginationGuard.maxResponseBytes - this.cumulativeResponseBytes + 1)
  }

  private stopForGuard(reason: Exclude<AccountSyncPaginationGuardReason, 'repeated-cursor'>): never {
    this.emitPaginationMetric({
      type: 'guard',
      reason,
      pages: this.pageCount,
      cumulativeResponseBytes: this.cumulativeResponseBytes,
      elapsedMs: this.elapsedMs(),
    })
    throw this.guardError(reason)
  }

  private guardError(reason: AccountSyncPaginationGuardReason): AccountSyncPaginationGuardError {
    return new AccountSyncPaginationGuardError(reason, this.pageCount, this.cumulativeResponseBytes, this.elapsedMs())
  }

  private elapsedMs(): number {
    return Math.max(0, this.now() - this.startedAt)
  }

  private emitPaginationMetric(metric: AccountSyncPaginationMetric): void {
    try {
      this.options.onPaginationMetric?.(metric)
    } catch {
      // Observability is best-effort and must never alter sync correctness.
    }
  }

  private syncOverHttp(
    request: AccountSyncTransportRequest,
    command?: AccountSyncCommandMetadata,
  ): Promise<HttpResponse<RawSyncResponse>> {
    if (command) {
      return this.apiService.replaySyncCommand(request, command)
    }
    return this.apiService.sync(
      request.items as ServerSyncPushContextualPayload[],
      request.sync_token,
      request.cursor_token,
      request.limit,
      request.shared_vault_uuids,
    )
  }
}

function positiveFiniteIntegerOrDefault(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isSafeInteger(value) && value > 0 ? value : fallback
}

/** Non-cryptographic redacted fingerprint for correlation only; never log raw cursors. */
function hashCursorForMetric(cursor: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < cursor.length; index++) {
    hash ^= cursor.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function estimateResponseBytes(rawResponse: unknown, stopAfterBytes: number): number {
  const candidate = rawResponse as {
    data?: unknown
    headers?: { get?: (key: string) => string | null | undefined }
  }
  const contentLengthValue = candidate.headers?.get?.('content-length')
  const contentLength =
    contentLengthValue === undefined || contentLengthValue === null ? NaN : Number(contentLengthValue)
  if (Number.isSafeInteger(contentLength) && contentLength >= 0) {
    return contentLength
  }

  return estimateJsonUtf8Bytes(candidate.data, stopAfterBytes)
}

/**
 * Allocation-bounded JSON-size estimate. It scans strings without serializing
 * ciphertext into a second giant buffer and stops once the configured guard is
 * known to have been crossed.
 */
function estimateJsonUtf8Bytes(value: unknown, stopAfterBytes: number): number {
  const seen = new WeakSet<object>()
  let bytes = 0

  const add = (amount: number): boolean => {
    bytes += amount
    return bytes >= stopAfterBytes
  }
  const visit = (candidate: unknown): boolean => {
    if (candidate === null) {
      return add(4)
    }
    switch (typeof candidate) {
      case 'string':
        return add(utf8ByteLength(candidate) + 2)
      case 'number':
        return add(String(candidate).length)
      case 'boolean':
        return add(candidate ? 4 : 5)
      case 'undefined':
        return false
      case 'object': {
        if (seen.has(candidate)) {
          return false
        }
        seen.add(candidate)
        if (Array.isArray(candidate)) {
          if (add(2)) {
            return true
          }
          for (const entry of candidate) {
            if (visit(entry) || add(1)) {
              return true
            }
          }
          return false
        }
        if (add(2)) {
          return true
        }
        for (const [key, entry] of Object.entries(candidate)) {
          if (add(utf8ByteLength(key) + 4) || visit(entry)) {
            return true
          }
        }
        return false
      }
      default:
        return false
    }
  }

  visit(value)
  return bytes
}

function utf8ByteLength(value: string): number {
  // Encrypted content is normally ASCII. Let the engine scan long strings
  // without a JS iteration per byte or allocating an encoded copy.
  if (value.length >= 128 && !/[\u0080-\uffff]/.test(value)) {
    return value.length
  }
  let bytes = 0
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    if (code <= 0x7f) {
      bytes += 1
    } else if (code <= 0x7ff) {
      bytes += 2
    } else if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length) {
      const next = value.charCodeAt(index + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4
        index += 1
      } else {
        bytes += 3
      }
    } else {
      bytes += 3
    }
  }
  return bytes
}
