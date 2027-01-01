import type {
  AccountSyncCommandMetadata,
  AccountSyncTransportContext,
  AccountSyncTransportRequest,
  InviteRealtimeBatch,
} from '@standardrednotes/services'

export const SYNC_PROTOCOL_VERSION = 1 as const
export const SYNC_CHANNEL = 'sync' as const
export const MAX_SYNC_FRAME_BYTES = 512 * 1024
export const MAX_SYNC_RESULT_FRAME_BYTES = 1024 * 1024
export const MAX_SYNC_RESULT_BYTES = 16 * 1024 * 1024
export const MAX_SYNC_RESULT_CHUNK_BYTES = 192 * 1024
export const MAX_SYNC_BUFFERED_BYTES = 256 * 1024
export const DEFAULT_RPC_DEADLINE_MS = 30_000
export const MIN_RPC_DEADLINE_MS = 1_000
export const MAX_RPC_DEADLINE_MS = 120_000
export const MAX_ASSISTANT_STREAM_DEADLINE_MS = 330_000

type RpcRoute = { method: string; path: string; stream?: boolean }

export function isAssistantStream(request: RpcRoute): boolean {
  return (
    request.method === 'POST' &&
    request.stream === true &&
    typeof request.path === 'string' &&
    ['/v1/assistant/stream', '/v1/assistant/personal/stream'].includes(request.path.split('?')[0])
  )
}

/** Only model streams need to outlive the server's five-minute generation limit. */
export function maximumRpcDeadlineMs(request: RpcRoute): number {
  return isAssistantStream(request) ? MAX_ASSISTANT_STREAM_DEADLINE_MS : MAX_RPC_DEADLINE_MS
}
export const DEFAULT_RPC_CREDIT_BYTES = 256 * 1024
export const MAX_RPC_CREDIT_BYTES = 4 * 1024 * 1024

/**
 * FILES_V1 bounds. Every value here mirrors `websocket-gateway/src/filesProtocol.ts`
 * exactly and exists so the client can reject an oversized or out-of-range frame
 * without waiting for the server to. They are ceilings to respect, never budgets
 * to raise: the gateway enforces the same numbers and will close or error on a
 * client that exceeds them.
 */
export const FILES_PROTOCOL_VERSION = 1 as const
export const MAX_FILE_CHUNK_BYTES = 256 * 1024
export const MAX_FILE_BINARY_HEADER_BYTES = 4 * 1024
export const MAX_FILE_BINARY_FRAME_BYTES = MAX_FILE_CHUNK_BYTES + MAX_FILE_BINARY_HEADER_BYTES + 8
export const MAX_FILE_TRANSFER_BYTES = 5 * 1024 * 1024 * 1024
export const MAX_FILE_TRANSFER_CREDIT_BYTES = 4 * 1024 * 1024
export const DEFAULT_FILE_TRANSFER_CREDIT_BYTES = 512 * 1024
export const MIN_FILE_TRANSFER_DEADLINE_MS = 1_000
export const MAX_FILE_TRANSFER_DEADLINE_MS = 120_000
export const DEFAULT_FILE_TRANSFER_DEADLINE_MS = 30_000

export const MAX_FILE_MIME_TYPE_BYTES = 255

/**
 * C0 controls plus DEL, matching the gateway's `isFileMimeType` rejection set.
 * Written as a code-point scan rather than a regex so the control characters
 * never appear literally in this source file.
 */
function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    if (code <= 0x1f || code === 0x7f) {
      return true
    }
  }
  return false
}

const FILE_BINARY_MAGIC = [0x53, 0x52, 0x4e, 0x46] as const
const FILE_BINARY_PREFIX_BYTES = 8
/**
 * The gateway's envelope rule for every identifier a client may put on the wire
 * (`wg/syncProtocol.ts` IDENTIFIER_PATTERN). Anything this rejects cannot be
 * echoed back: the gateway fails envelope validation and closes the whole sync
 * socket, so a value the server hands us that does not satisfy it has to be
 * refused here, where the cost is one clean HTTP fallback.
 */
export const SYNC_IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u

export function isSyncIdentifier(value: unknown): value is string {
  return typeof value === 'string' && SYNC_IDENTIFIER_PATTERN.test(value)
}

const FILE_IDENTIFIER_PATTERN = SYNC_IDENTIFIER_PATTERN
const FILE_SHA256_PATTERN = /^[a-f0-9]{64}$/u

/**
 * The server's view of which stored object a transfer refers to.
 *
 * `remoteIdentifier` is the whole identity and must reach the wire byte-identical
 * to `FileContent['remoteIdentifier']`. It is not merely a lookup key: the same
 * string is the xchacha20 AAD in both the encryptor and the decryptor, so any
 * derivation, normalization or re-generation applied on the way out would break
 * decryption authentication rather than produce a clean not-found.
 */
export type SocketFileResourceReference =
  | {
      ownershipType: 'user'
      remoteIdentifier: string
      fileUuid: string
    }
  | {
      ownershipType: 'shared-vault'
      remoteIdentifier: string
      fileUuid: string
      sharedVaultUuid: string
      /**
       * Not a capability, and not the client asserting anything. The gateway
       * checks `sharedVaultUuid` against the authenticated session's own
       * membership list, and cross-checks this value against the claims of the
       * credential it mints itself — so a wrong or invented owner fails closed
       * rather than granting anything. It must still come from the vault listing
       * that genuinely records it, never from inference or a default.
       */
      sharedVaultOwnerUuid: string
    }

export type SocketFileBinaryHeader = {
  kind: 'UPLOAD_CHUNK' | 'DOWNLOAD_CHUNK'
  requestId: string
  transferId: string
  generation: number
  index: number
  offset: number
  declaredSize: number
  byteLength: number
  sha256: string
  final: boolean
}

export function isFileIdentifier(value: unknown): value is string {
  return typeof value === 'string' && FILE_IDENTIFIER_PATTERN.test(value)
}

export function isFileSha256(value: unknown): value is string {
  return typeof value === 'string' && FILE_SHA256_PATTERN.test(value)
}

export function isFileTransferSize(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 1 && Number(value) <= MAX_FILE_TRANSFER_BYTES
}

/**
 * Mirrors the gateway's `validateFileBinaryHeader`. The exact-key check matters:
 * an extra field would mean the peer is describing something this build does not
 * model, and silently ignoring it is how a transfer ends up applied under
 * assumptions the client never verified.
 */
export function isFileBinaryHeader(value: unknown, actualByteLength: number): value is SocketFileBinaryHeader {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const expectedKeys = [
    'byteLength',
    'declaredSize',
    'final',
    'generation',
    'index',
    'kind',
    'offset',
    'requestId',
    'sha256',
    'transferId',
  ]
  const actualKeys = Object.keys(value).sort()
  const header = value as Partial<SocketFileBinaryHeader>
  return (
    actualKeys.length === expectedKeys.length &&
    actualKeys.every((key, index) => key === expectedKeys[index]) &&
    (header.kind === 'UPLOAD_CHUNK' || header.kind === 'DOWNLOAD_CHUNK') &&
    isFileIdentifier(header.requestId) &&
    isFileIdentifier(header.transferId) &&
    Number.isSafeInteger(header.generation) &&
    Number(header.generation) >= 1 &&
    Number.isSafeInteger(header.index) &&
    Number(header.index) >= 0 &&
    Number.isSafeInteger(header.offset) &&
    Number(header.offset) >= 0 &&
    isFileTransferSize(header.declaredSize) &&
    Number.isSafeInteger(header.byteLength) &&
    Number(header.byteLength) >= 1 &&
    Number(header.byteLength) <= MAX_FILE_CHUNK_BYTES &&
    Number(header.byteLength) === actualByteLength &&
    Number(header.offset) + Number(header.byteLength) <= Number(header.declaredSize) &&
    isFileSha256(header.sha256) &&
    typeof header.final === 'boolean' &&
    header.final === (Number(header.offset) + Number(header.byteLength) === Number(header.declaredSize))
  )
}

export type SocketFileBinaryFrame = { header: SocketFileBinaryHeader; bytes: Uint8Array }

export class FileBinaryFrameError extends Error {
  override readonly name = 'FileBinaryFrameError'

  constructor(readonly code: 'FILE_FRAME_TOO_LARGE' | 'FILE_FRAME_MALFORMED' | 'FILE_FRAME_UNSUPPORTED') {
    super(`File binary frame rejected: ${code}`)
  }
}

/**
 * Structural half of the gateway's `decodeFileBinaryFrame`. The payload digest is
 * verified separately by {@link fileBinaryPayloadMatchesDigest} because
 * SHA-256 in a browser worker is only available asynchronously — splitting the
 * two keeps this function usable from synchronous frame routing while making the
 * digest check impossible to skip, since the bytes are useless until it passes.
 */
export function decodeFileBinaryFrame(raw: Uint8Array): SocketFileBinaryFrame {
  if (raw.byteLength > MAX_FILE_BINARY_FRAME_BYTES) {
    throw new FileBinaryFrameError('FILE_FRAME_TOO_LARGE')
  }
  if (raw.byteLength < FILE_BINARY_PREFIX_BYTES) {
    throw new FileBinaryFrameError('FILE_FRAME_MALFORMED')
  }
  if (FILE_BINARY_MAGIC.some((byte, index) => raw[index] !== byte)) {
    throw new FileBinaryFrameError('FILE_FRAME_MALFORMED')
  }
  if (raw[4] !== FILES_PROTOCOL_VERSION) {
    throw new FileBinaryFrameError('FILE_FRAME_UNSUPPORTED')
  }
  const kindByte = raw[5]
  const headerLength = (raw[6] << 8) | raw[7]
  if (
    (kindByte !== 1 && kindByte !== 2) ||
    headerLength < 2 ||
    headerLength > MAX_FILE_BINARY_HEADER_BYTES ||
    FILE_BINARY_PREFIX_BYTES + headerLength > raw.byteLength
  ) {
    throw new FileBinaryFrameError('FILE_FRAME_MALFORMED')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(utf8Decode(raw.subarray(FILE_BINARY_PREFIX_BYTES, FILE_BINARY_PREFIX_BYTES + headerLength)))
  } catch {
    throw new FileBinaryFrameError('FILE_FRAME_MALFORMED')
  }
  const bytes = raw.subarray(FILE_BINARY_PREFIX_BYTES + headerLength)
  if (!isFileBinaryHeader(parsed, bytes.byteLength)) {
    throw new FileBinaryFrameError('FILE_FRAME_MALFORMED')
  }
  if (parsed.kind !== (kindByte === 1 ? 'UPLOAD_CHUNK' : 'DOWNLOAD_CHUNK')) {
    throw new FileBinaryFrameError('FILE_FRAME_MALFORMED')
  }
  return { header: parsed, bytes }
}

/** Digest half of frame decoding; see {@link decodeFileBinaryFrame}. */
export async function fileBinaryPayloadMatchesDigest(
  frame: SocketFileBinaryFrame,
  subtle: SubtleCrypto = crypto.subtle,
): Promise<boolean> {
  const digest = new Uint8Array(await subtle.digest('SHA-256', frame.bytes as unknown as BufferSource))
  if (digest.byteLength !== 32) {
    return false
  }
  let difference = 0
  for (let index = 0; index < 32; index++) {
    difference |= digest[index] ^ Number.parseInt(frame.header.sha256.slice(index * 2, index * 2 + 2), 16)
  }
  return difference === 0
}

/** Hex digest of one chunk payload, for a binary frame header. */
export async function fileBinaryPayloadDigest(
  bytes: Uint8Array,
  subtle: SubtleCrypto = crypto.subtle,
): Promise<string> {
  const digest = new Uint8Array(await subtle.digest('SHA-256', bytes as unknown as BufferSource))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Inverse of {@link decodeFileBinaryFrame}, byte-for-byte identical to the
 * gateway's `encodeFileBinaryFrame`: 4-byte `SRNF` magic, version, kind, a
 * big-endian uint16 header length, the JSON header, then the payload.
 *
 * Validates before emitting rather than after. A frame the gateway would reject
 * costs a round trip and, on an upload, leaves the transfer in a state the client
 * then has to resolve — so anything checkable locally is checked locally.
 */
export function encodeFileBinaryFrame(header: SocketFileBinaryHeader, bytes: Uint8Array): Uint8Array {
  if (!isFileBinaryHeader(header, bytes.byteLength)) {
    throw new FileBinaryFrameError('FILE_FRAME_MALFORMED')
  }
  const headerBytes = utf8Bytes(JSON.stringify(header))
  if (headerBytes.byteLength > MAX_FILE_BINARY_HEADER_BYTES) {
    throw new FileBinaryFrameError('FILE_FRAME_TOO_LARGE')
  }
  const frame = new Uint8Array(FILE_BINARY_PREFIX_BYTES + headerBytes.byteLength + bytes.byteLength)
  frame.set(FILE_BINARY_MAGIC, 0)
  frame[4] = FILES_PROTOCOL_VERSION
  frame[5] = header.kind === 'UPLOAD_CHUNK' ? 1 : 2
  frame[6] = (headerBytes.byteLength >> 8) & 0xff
  frame[7] = headerBytes.byteLength & 0xff
  frame.set(headerBytes, FILE_BINARY_PREFIX_BYTES)
  frame.set(bytes, FILE_BINARY_PREFIX_BYTES + headerBytes.byteLength)
  if (frame.byteLength > MAX_FILE_BINARY_FRAME_BYTES) {
    throw new FileBinaryFrameError('FILE_FRAME_TOO_LARGE')
  }
  return frame
}

/**
 * Must stay a superset of every operation the gateway can advertise
 * (`websocket-gateway/src/syncProtocol.ts`). The worker rejects an
 * `AUTHENTICATED` frame carrying an operation outside this set, so an operation
 * missing here does not merely disable its own lane — it fails the handshake and
 * drops the whole socket, sync included, to HTTP.
 */
export type SyncNegotiatedOperation =
  'SYNC_ITEMS' | 'AUTHORIZE_COLLABORATION' | 'API_RPC' | 'STREAM_ASSISTANT' | 'INVITE_EVENTS' | 'FILES_V1'

export type SyncTransportState =
  'HTTP_ONLY' | 'CONNECTING' | 'AUTHENTICATING' | 'READY' | 'DEGRADED' | 'HTTP_FALLBACK' | 'HALF_OPEN'

export type SyncCommandPayload = {
  command: 'SYNC_ITEMS'
  body: AccountSyncTransportRequest
}

export type CollaborationAuthorizationTransportRequest = {
  noteUuid: string
  collaborationProtocolVersion: 3
  leaseRequestId?: string
  bootstrapChallenge?: string
  /**
   * Pins the request to a room epoch the caller already holds. When set, the worker
   * aborts with COLLABORATION_DENIED if discovery reports a different epoch, rather
   * than proceeding to the grant leg. Absent, the worker adopts whatever epoch it
   * discovers.
   */
  expectedRoomEpoch?: string
}

export type CollaborationAuthorizationTransportResult = {
  epochDiscovery: false
  capability: string
  room: string
  expiresIn: number
  serverUpdatedAtTimestamp: number
  collaborationProtocolVersion: 3
  roomEpoch: string
  collaborationSecurityEpoch: string
  leaseRequestId?: string
  bootstrapChallenge?: string
}

export type AuthenticatedRpcMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type AuthenticatedRpcRequest = {
  method: AuthenticatedRpcMethod
  /** Same-origin relative `/v1/` path; absolute targets are rejected. */
  path: string
  headers?: Record<string, string>
  body?: unknown
  idempotencyKey?: string
  deadlineMs?: number
  initialCreditBytes?: number
  stream?: boolean
}

export type WorkerAuthenticatedRpcRequest = Omit<
  AuthenticatedRpcRequest,
  'deadlineMs' | 'initialCreditBytes' | 'stream'
> & {
  deadlineMs: number
  initialCreditBytes: number
  stream: boolean
}

/**
 * A download the worker may open on the socket.
 *
 * `declaredSize` is the client's own authenticated total (the sum of
 * `encryptedChunkSizes` from the decrypted file item), not something learned from
 * the server. The worker requires the server's accepted `declaredSize` to equal
 * it, so a server that reports a different length is refused rather than
 * followed — the file metadata the user's key authenticated is the authority on
 * how many bytes this file has.
 */
export type WorkerFileDownloadRequest = {
  resource: SocketFileResourceReference
  declaredSize: number
  initialCreditBytes: number
  deadlineMs: number
}

/**
 * Mirrors the gateway's `isFileResourceReference`. The exact-key counts matter as
 * much as the field checks: a `user` reference carrying shared-vault fields, or a
 * shared-vault reference missing them, is rejected here rather than sent for the
 * server to refuse.
 */
export function isSocketFileResourceReference(value: unknown): value is SocketFileResourceReference {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const resource = value as Partial<
    Omit<Extract<SocketFileResourceReference, { ownershipType: 'shared-vault' }>, 'ownershipType'>
  > & { ownershipType?: unknown }
  if (!isFileIdentifier(resource.remoteIdentifier) || !isFileIdentifier(resource.fileUuid)) {
    return false
  }
  if (resource.ownershipType === 'user') {
    return Object.keys(resource).length === 3
  }
  return (
    resource.ownershipType === 'shared-vault' &&
    Object.keys(resource).length === 5 &&
    isFileIdentifier(resource.sharedVaultUuid) &&
    isFileIdentifier(resource.sharedVaultOwnerUuid)
  )
}

/**
 * An upload the worker may open on the socket.
 *
 * `declaredSize` is the total ENCRYPTED size and must be exact — the gateway
 * validates it at open, on every chunk, and again at finish, where a mismatch is
 * `FILE_INCOMPLETE` after the whole file has already crossed the wire. The
 * transport therefore takes it as a given from a caller that knows it; deriving
 * it here from a decrypted size would mean assuming a chunking contract this
 * layer cannot see.
 */
export type WorkerFileUploadRequest = {
  resource: SocketFileResourceReference
  decryptedSize: number
  declaredSize: number
  mimeType: string
  deadlineMs: number
  /** Present to resume an interrupted transfer rather than start a second one. */
  resumeId?: string
}

export function isWorkerFileUploadRequest(value: unknown): value is WorkerFileUploadRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const request = value as Partial<WorkerFileUploadRequest>
  return (
    isSocketFileResourceReference(request.resource) &&
    isFileTransferSize(request.decryptedSize) &&
    isFileTransferSize(request.declaredSize) &&
    typeof request.mimeType === 'string' &&
    request.mimeType.length > 0 &&
    utf8Bytes(request.mimeType).byteLength <= MAX_FILE_MIME_TYPE_BYTES &&
    // Mirrors the gateway's isFileMimeType: control characters never reach the wire.
    !hasControlCharacters(request.mimeType) &&
    Number.isSafeInteger(request.deadlineMs) &&
    Number(request.deadlineMs) >= MIN_FILE_TRANSFER_DEADLINE_MS &&
    Number(request.deadlineMs) <= MAX_FILE_TRANSFER_DEADLINE_MS &&
    (request.resumeId === undefined || isFileIdentifier(request.resumeId))
  )
}

export function isWorkerFileDownloadRequest(value: unknown): value is WorkerFileDownloadRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const request = value as Partial<WorkerFileDownloadRequest>
  return (
    isSocketFileResourceReference(request.resource) &&
    isFileTransferSize(request.declaredSize) &&
    Number.isSafeInteger(request.initialCreditBytes) &&
    Number(request.initialCreditBytes) > 0 &&
    Number(request.initialCreditBytes) <= MAX_FILE_TRANSFER_CREDIT_BYTES &&
    Number.isSafeInteger(request.deadlineMs) &&
    Number(request.deadlineMs) >= MIN_FILE_TRANSFER_DEADLINE_MS &&
    Number(request.deadlineMs) <= MAX_FILE_TRANSFER_DEADLINE_MS
  )
}

export type SyncClientFrame = {
  version: typeof SYNC_PROTOCOL_VERSION
  channel: typeof SYNC_CHANNEL
  type:
    | 'AUTH'
    /**
     * Standard Red Notes: in-place session-credential refresh on a LIVE socket.
     *
     * Payload is exactly `{ ticket, deviceId }` — an OPAQUE one-use ticket minted
     * over authenticated HTTP, never credential material, which the gateway looks
     * up in its own ticket store. Deliberately NOT `AUTH`: the gateway closes a
     * socket that authenticates twice (`ALREADY_AUTHENTICATED`) and pins `AUTH` to
     * sequence 0, while a REAUTH is an ordinary mid-stream frame and must carry the
     * socket's next sequence (the gateway refuses sequence 0 for it), so the two
     * frames are structurally distinct and a REAUTH can never stand in for
     * admission.
     */
    | 'REAUTH'
    | 'COMMAND'
    | 'STATUS'
    | 'PING'
    | 'COLLABORATION_AUTHORIZE'
    | 'RPC_REQUEST'
    | 'RPC_CANCEL'
    | 'RPC_CREDIT'
    | 'INVITE_SUBSCRIBE'
    | 'INVITE_ACK'
    | 'FILES_DOWNLOAD_OPEN'
    | 'FILES_UPLOAD_OPEN'
    | 'FILES_UPLOAD_FINISH'
    | 'FILES_CREDIT'
    | 'FILES_CANCEL'
    | 'SYNC_COMMAND_PART'
    | 'SYNC_RESULT_CONFIG'
    | 'SYNC_RESULT_CREDIT'
  requestId: string
  commandId: string
  sequence: number
  payloadLength: number
  payload: Record<string, unknown>
  digest?: string
}

export type SyncServerFrame = {
  version: typeof SYNC_PROTOCOL_VERSION
  channel: typeof SYNC_CHANNEL
  type:
    | 'AUTHENTICATED'
    /**
     * The gateway adopted the credential a REAUTH frame presented. Carries no
     * payload worth reading: the operation set is a property of the deployment's
     * adapters rather than of the credential, so a refresh is not a second
     * handshake and never re-negotiates.
     */
    | 'REAUTHENTICATED'
    | 'ACCEPTED'
    | 'COMMITTED'
    | 'STATUS'
    | 'ERROR'
    | 'PONG'
    | 'COLLABORATION_AUTHORIZED'
    | 'RPC_ACCEPTED'
    | 'RPC_RESPONSE'
    | 'RPC_CHUNK'
    | 'RPC_END'
    | 'INVITE_READY'
    | 'INVITE_BATCH'
    | 'INVITE_RECONCILE'
    | 'FILES_METADATA'
    | 'FILES_ACCEPTED'
    | 'FILES_CHUNK_ACK'
    | 'FILES_COMPLETE'
    | 'SYNC_RESULT_START'
    | 'SYNC_RESULT_CHUNK'
    | 'SYNC_RESULT_END'
  requestId: string
  commandId: string
  sequence: number
  payloadLength: number
  payload: Record<string, unknown>
  digest?: string
}

export type SyncTicket = {
  endpoint: string
  ticket: string
  /** The server's absolute expiry, on the server's clock. Never compared to the local clock. */
  expiresAt: number
  deviceId: string
  /**
   * Expiry on the LOCAL clock, derived by the main thread from the server's own
   * `expiresAt - issuedAt` span and the instant the ticket arrived. Absent when the
   * server did not report `issuedAt`; the worker then dials without a pre-check and
   * lets the gateway judge expiry, because comparing a server timestamp against a
   * browser clock that runs ≥ 29 s ahead silently kept every ticket out of the lane.
   */
  localExpiresAt?: number
}

export type MainToSyncWorkerMessage =
  | { type: 'SET_COLLABORATION_SAVER'; room: string; canSave: boolean }
  | { type: 'KEEP_SOCKET_READY'; clientRequestId: string; sessionScope: string }
  | { type: 'RELEASE_SOCKET_READY'; clientRequestId: string }
  | {
      type: 'EXECUTE'
      clientRequestId: string
      body: AccountSyncTransportRequest
      sessionScope: string
      context?: AccountSyncTransportContext
    }
  | {
      type: 'RECOVER'
      clientRequestId: string
      sessionScope: string
      /**
       * Set when the main thread has already ruled the socket out for this session
       * (http-only switch, no configured URL, non-http page origin). The worker
       * must then replay the persisted record over HTTP with its command identity
       * instead of asking for a ticket it can never get — otherwise the kill switch
       * turned a dispatched record into RECOVERY_REQUIRED on every sync.
       */
      replayOverHttp?: SyncFallbackReason
    }
  | {
      type: 'AUTHORIZE_COLLABORATION'
      clientRequestId: string
      sessionScope: string
      request: CollaborationAuthorizationTransportRequest
    }
  | {
      type: 'OPEN_RPC'
      clientRequestId: string
      sessionScope: string
      request: WorkerAuthenticatedRpcRequest
    }
  | { type: 'CANCEL_RPC'; clientRequestId: string }
  | { type: 'RPC_CREDIT'; clientRequestId: string; creditBytes: number }
  | {
      type: 'SUBSCRIBE_INVITE_EVENTS'
      clientRequestId: string
      sessionScope: string
      cursor?: string
      limit: number
    }
  | { type: 'ACK_INVITE_EVENTS'; clientRequestId: string; cursor: string }
  | { type: 'UNSUBSCRIBE_INVITE_EVENTS'; clientRequestId: string }
  | {
      type: 'OPEN_FILE_DOWNLOAD'
      clientRequestId: string
      sessionScope: string
      request: WorkerFileDownloadRequest
    }
  | { type: 'FILE_DOWNLOAD_CREDIT'; clientRequestId: string; creditBytes: number }
  | { type: 'CANCEL_FILE_DOWNLOAD'; clientRequestId: string }
  | {
      type: 'OPEN_FILE_UPLOAD'
      clientRequestId: string
      sessionScope: string
      request: WorkerFileUploadRequest
    }
  /**
   * One binary chunk to write. The bytes come from the main thread because that
   * is where the encryptor produces them; the worker holds no keys and only
   * frames and forwards what it is handed.
   */
  | {
      type: 'SEND_FILE_CHUNK'
      clientRequestId: string
      index: number
      offset: number
      bytes: Uint8Array
    }
  | {
      type: 'FINISH_FILE_UPLOAD'
      clientRequestId: string
      transferId: string
      generation: number
      declaredSize: number
      sha256: string
    }
  | { type: 'CANCEL_FILE_UPLOAD'; clientRequestId: string }
  | { type: 'CONNECT'; clientRequestId: string; sessionScope: string; authorization: SyncTicket }
  | { type: 'TICKET_UNAVAILABLE'; clientRequestId: string; reason: SyncFallbackReason }
  /**
   * A freshly minted ticket for the in-place credential refresh the worker asked
   * for with `NEED_SESSION_REFRESH`. Answered with the SAME `refreshId`, so a
   * ticket that arrives after its refresh was abandoned is discarded instead of
   * being spent on the wire.
   *
   * No endpoint: this ticket is never dialled. It is presented on the socket the
   * worker already holds, which is the whole point — a reconnect would discard
   * that socket's collaboration rooms, invite subscription, command lease, socket
   * budget and in-flight file transfers to fix one credential field.
   */
  | { type: 'SESSION_REFRESH_TICKET'; refreshId: string; ticket: string; deviceId: string }
  /**
   * No ticket could be minted for this refresh. Deliberately carries no verdict
   * about the session: a failed mint (network error, 5xx, a 401 during an auth
   * blip) proves nothing, and the client never fabricates a revocation — only the
   * gateway closing the socket does that.
   */
  | { type: 'SESSION_REFRESH_UNAVAILABLE'; refreshId: string }
  | { type: 'CHECKPOINT_DURABLE'; requestId: string; sessionScope: string; commandId: string }
  | { type: 'SESSION_REVOKED'; requestId: string; sessionScope: string }
  /**
   * The page is going away (`pagehide`). Hand the multi-tab owner lease back now
   * so the next tab takes over immediately instead of waiting out the TTL. The
   * worker ignores it while anything is in flight.
   */
  | { type: 'RELEASE_OWNER' }
  | { type: 'SHUTDOWN' }

export type SyncFallbackReason =
  | 'http-only'
  | 'unsupported-browser'
  | 'capability-unavailable'
  | 'ticket-unavailable'
  | 'ticket-expired'
  | 'auth-failed'
  | 'proxy-failed'
  | 'frame-too-large'
  | 'result-too-large'
  | 'ack-timeout'
  | 'server-kill'
  | 'reconnect-gap'
  | 'backpressure'
  | 'outbox-unavailable'
  | 'multi-tab-not-owner'
  | 'worker-error'
  | 'operation-unavailable'
  /**
   * The server answered `LIVE_SYNC_DISABLED`: this account may not sync items over
   * the socket for the rest of the session. Deliberately NOT permanent — the other
   * lanes (invites, RPC, collaboration, files) stay up on the same socket.
   */
  | 'live-sync-disabled'
  /**
   * The gateway closed the socket because this client exceeded an ingress rate
   * limit (`1008 sync rate limit exceeded`, and its file and message siblings).
   *
   * *** THE REASON THIS WHOLE GROUP EXISTS. *** Before it, the close code was the
   * only thing read and the only code it tested for was `>= 4000` — which no
   * server close in the repo uses — so a rate limit reached the user as a bare
   * `SOCKET_CLOSED` with no cause at all, and so did every other server close.
   */
  | 'rate-limited'
  /**
   * The gateway refused the socket on policy grounds and named the cause in the
   * close reason: a disallowed origin, a repeated or out-of-order frame, an
   * exhausted response sequence, an invite acknowledgement that did not match.
   * Distinct from `auth-failed`, which is the credential being rejected.
   */
  | 'server-policy'
  | 'frame-out-of-order'
  | 'invalid-envelope'
  | 'sequence-exhausted'
  | 'invite-ack-invalid'
  /**
   * The gateway is restarting, draining, or one of the stores it needs to admit a
   * socket was not ready (`1012`/`1013`). Retryable and usually short-lived — the
   * close reason names which, and the gateway's own metrics carry the detail.
   */
  | 'server-unavailable'
  /**
   * This account already holds as many sync sockets as the deployment allows, or
   * this socket's own reservation was lost to another claimant. Distinct from
   * `multi-tab-not-owner`, which is this client standing down for a sibling TAB:
   * here the limit is the server's and other devices count toward it.
   */
  | 'socket-limit'
  /**
   * The gateway refused ONE save command before executing it — an authorization,
   * read-only, content-limit or readiness refusal (see
   * `SYNC_COMMAND_REFUSAL_CODES`). That save went over HTTP at once, the socket
   * stayed up, and later saves use HTTP for a backoff window. A per-request
   * outcome, never a transport state: no STATE message carries it.
   */
  | 'save-refused'

/**
 * Standard Red Notes: the gateway's ERROR codes that prove a SYNC_ITEMS COMMAND was
 * NOT executed, so its save may go over HTTP at once with no STATUS round trip.
 *
 * Read off `server/packages/websocket-gateway/src/syncCommandHandler.ts`
 * (`handleCommand`), and admitted ONLY when the ERROR answers the COMMAND frame
 * itself (its request id), never a STATUS:
 *
 *   - `OPERATION_UNAVAILABLE` — sent before a command lease is even taken.
 *   - `NOT_AUTHORIZED`, `READ_ONLY`, `CONTENT_LIMIT`, `SESSION_STALE` — the
 *     `publicAuthorizationCode` of the first (pre-ACCEPTED) or second
 *     (post-ACCEPTED, pre-execute) `authorizeCommand`; both run before
 *     `backend.execute`. `NOT_AUTHORIZED` also stands for the private
 *     `SHARED_VAULT_FORBIDDEN`, `SESSION_REVOKED` and `SHADOW_BANNED` verdicts —
 *     e.g. a shared vault missing from auth's replicated membership copy.
 *
 * Deliberately NOT here, because the gateway sends them from a point where the
 * durable write may already have happened: `BACKEND_ERROR` (the `catch` around the
 * whole lease body, `backend.execute` included), `LEASE_LOST` (renewal can fail mid
 * execute), `COMMAND_ID_CONFLICT` (also sent after `execute` on a digest mismatch)
 * and `BACKEND_TIMEOUT` (asked about with STATUS instead). `BUSY` and
 * `LIVE_SYNC_DISABLED` have handling of their own.
 *
 * Mirrored rather than imported: the worker bundle takes no server dependency.
 */
export const SYNC_COMMAND_REFUSAL_CODES = [
  'NOT_AUTHORIZED',
  'READ_ONLY',
  'CONTENT_LIMIT',
  'SESSION_STALE',
  'OPERATION_UNAVAILABLE',
] as const

export type SyncCommandRefusalCode = (typeof SYNC_COMMAND_REFUSAL_CODES)[number]

/** Admits a value off the wire by enum membership only; anything else is "not a refusal". */
export function isSyncCommandRefusalCode(code: unknown): code is SyncCommandRefusalCode {
  return typeof code === 'string' && (SYNC_COMMAND_REFUSAL_CODES as readonly string[]).includes(code)
}

/**
 * One plain-language sentence per fallback reason, in terms of what the reader can
 * do about it. Canonical here, beside the type it keys, because two consumers need
 * the same wording: the admin Diagnostics tab renders it, and the transport logs it
 * to the console when saves leave the socket (the only signal a non-admin gets).
 *
 * SECURITY: wording only. Nothing here may name a configured VALUE — an environment
 * variable's name is fine, its contents never are.
 */
export const SYNC_FALLBACK_REASON_EXPLANATIONS: Record<SyncFallbackReason, string> = {
  'http-only': 'This client is configured never to use the socket.',
  'unsupported-browser': 'This browser has no worker or WebSocket support the transport can use.',
  'capability-unavailable': 'The server ANSWERED that it does not advertise the socket sync capability.',
  'ticket-unavailable': 'A ticket could not be obtained. Retryable — a network error or a restarting gateway.',
  'ticket-expired': 'The ticket aged out before it was redeemed.',
  'auth-failed': 'The gateway rejected the ticket at the handshake.',
  'proxy-failed': 'The socket was refused or cut before it authenticated — commonly a proxy that does not upgrade.',
  'frame-too-large': 'A request exceeded the socket frame limit and was replayed over HTTP.',
  'result-too-large': 'The committed result exceeded the frame limit, so it was collected over HTTP instead.',
  'ack-timeout': 'The gateway did not acknowledge in time.',
  'server-kill': 'The gateway closed the socket deliberately.',
  'reconnect-gap': 'The sync connection was interrupted and needs to reconnect.',
  backpressure: 'A socket send buffer or gateway queue reached its limit.',
  'outbox-unavailable':
    'The browser could not open or use the local sync journal. Pending saves are kept for recovery.',
  'multi-tab-not-owner': 'Another tab of this account holds the socket. Expected, and not a fault.',
  'worker-error': 'The sync worker itself failed.',
  'operation-unavailable': 'The socket is up but did not negotiate the operation this request needed.',
  // Not a fault and not a misconfiguration: an administrator turned this
  // account's switch off. Named with the flag so the reader can find it.
  'live-sync-disabled':
    'An administrator turned Live sync (LIVE_SYNC_ENABLED) off for this account, so note syncing stays on HTTP. Invites, API RPC, collaboration and files are unaffected.',
  'rate-limited':
    'The gateway closed the socket because this client sent frames faster than its ingress rate limit allows. Retryable after a backoff.',
  'server-policy':
    'The gateway refused the socket on policy grounds without a more specific recognised cause. Check gateway diagnostics before changing origin settings.',
  'frame-out-of-order':
    'The gateway rejected an out-of-order socket frame. The connection will recover before retrying pending saves.',
  'invalid-envelope':
    'The gateway rejected an invalid socket protocol frame. Check that the client and server builds match.',
  'sequence-exhausted': 'The socket reached its protocol sequence limit and needs a fresh connection.',
  'invite-ack-invalid': 'The gateway rejected an invitation acknowledgement that did not match its pending batch.',
  'server-unavailable':
    'The gateway is restarting, draining, or a store it needs to admit a socket was not ready. Retryable, and usually short-lived.',
  'socket-limit':
    'This account already holds as many sync sockets as the deployment allows, counting its other devices, or this socket lost its reservation.',
  'save-refused':
    'The gateway refused a save before executing it (not authorized, read-only, content limit or not ready). That save went over HTTP and the socket stayed up; saves use HTTP for a backoff window before the socket is tried again.',
}

/**
 * Standard Red Notes: what the gateway's close actually MEANT.
 *
 * -------------------------------------------------------------------------------
 * WHY THIS IS A FUNCTION AND NOT AN `if` AT THE CLOSE SITE
 * -------------------------------------------------------------------------------
 *
 * The close site used to answer the question with `code >= 4000 ? 'server-kill' :
 * undefined`, and that expression is wrong in both arms:
 *
 *   - NO server close code in the repo is >= 4000. All three 4000-closes are this
 *     client's own (`ack-timeout`, `pong-timeout`, a failed invite acknowledgement),
 *     so `server-kill` was reported EXACTLY when the server had not killed anything.
 *   - every genuine server close — 1008, 1009, 1012, 1013, 1001 — fell into the
 *     `undefined` arm, and the ledger only counts a transition that carries a
 *     reason. So "degradations with cause X" sat at zero through every flap, and
 *     a `1008 'sync rate limit exceeded'` reached the user as a bare
 *     `SOCKET_CLOSED`.
 *
 * Pure and exported so the mapping is tested against the codes and reason strings
 * the gateway actually writes, rather than only through a socket double.
 *
 * -------------------------------------------------------------------------------
 * SECURITY: THE REASON STRING IS CLASSIFIED, NEVER CARRIED
 * -------------------------------------------------------------------------------
 *
 * A close reason is bytes from the network. It is read here ONLY to choose one
 * member of a closed enum; the string itself never reaches the ledger, the
 * diagnostics report or a log line. That is the same rule the ledger states for
 * itself — the report it feeds is written to be pasted in public.
 */
export function syncCloseFallbackReason(close: {
  /** The WebSocket close code. 0 when the transport supplied none. */
  readonly code: number
  /** The server's stated cause, if a close frame carried one. */
  readonly reason?: string
  /** False when no close frame arrived at all, so no server statement exists. */
  readonly wasClean?: boolean
  /**
   * The `code` of the gateway's protocol-addressed ERROR frame, if one arrived on
   * this socket. `failAndClose` sends exactly one and then closes, so a recorded
   * code always belongs to the close that follows — and it is far more specific
   * than the close code, which collapses eleven distinct causes onto 1008.
   */
  readonly protocolErrorCode?: string
}): SyncFallbackReason | undefined {
  const named =
    close.protocolErrorCode === undefined ? undefined : SERVER_PROTOCOL_ERROR_REASONS[close.protocolErrorCode]
  if (named !== undefined) {
    return named
  }
  // The client's own closes, and the only codes >= 4000 anywhere in this stack.
  if (close.code >= 4000) {
    return 'ack-timeout'
  }
  // No close frame arrived, so there is no server statement to classify and any
  // reason text is not the server's word. In a browser this coincides with 1006;
  // the clause is written against `wasClean` rather than the code so a transport
  // that reports an unclean close with some other code cannot have it attributed
  // to a server policy it never stated.
  if (close.wasClean === false) {
    return 'reconnect-gap'
  }
  switch (close.code) {
    case 1008:
      return statedCloseReason(close.reason) ?? 'server-policy'
    case 1009:
      return 'frame-too-large'
    case 1012:
    case 1013:
      // The reason is consulted for 1013 as well as 1008, because the gateway sends
      // FOUR different things as 1013 and a live probe caught every one of them:
      // `Per-user sync socket limit exceeded.`, `Sync socket reservation was lost.`,
      // `File transfer queue is full.` and `draining`. Only the last is actually
      // "come back later", and the protocol ERROR frame that names the other three
      // can be lost — dropped by an ingress limiter, or simply never read because the
      // close won the race.
      return statedCloseReason(close.reason) ?? 'server-unavailable'
    case 1001:
    case 1006:
      return 'reconnect-gap'
    default:
      // 1000 included: a normal close is this client's own teardown, and inventing
      // a degradation for it would report one on every clean sign-out.
      return undefined
  }
}

/**
 * The gateway's protocol-addressed ERROR codes, which are the specific half of a
 * close. Every one of these is sent by `failAndClose`, which then closes the
 * socket — and every one of them used to be dropped on the floor by the client's
 * frame router, so the cause was lost even though the server had just named it.
 *
 * Mirrored rather than imported: the worker bundle takes no server dependency.
 * An unlisted code falls through to the close code, which is always present.
 */
const SERVER_PROTOCOL_ERROR_REASONS: Readonly<Record<string, SyncFallbackReason>> = {
  AUTH_TIMEOUT: 'auth-failed',
  AUTH_REQUIRED: 'auth-failed',
  AUTH_REJECTED: 'auth-failed',
  ALREADY_AUTHENTICATED: 'auth-failed',
  NOT_AUTHORIZED: 'auth-failed',
  REAUTH_REJECTED: 'auth-failed',
  BACKPRESSURE: 'backpressure',
  SOCKET_LIMIT: 'socket-limit',
  SOCKET_BUDGET_LOST: 'socket-limit',
  SYNC_DISABLED: 'server-unavailable',
  INVALID_ENVELOPE: 'invalid-envelope',
  OUT_OF_ORDER: 'frame-out-of-order',
  SEQUENCE_EXHAUSTED: 'sequence-exhausted',
  INVITE_ACK_INVALID: 'invite-ack-invalid',
}

/**
 * What the close reason itself names, or `undefined` when it names nothing this
 * build recognises — in which case the caller supplies the code's own default.
 *
 * *** THE REASON STRING IS THE ONLY DISCRIMINATOR FOR 1008 AND 1013. *** The gateway
 * sends eleven different things as 1008 and four as 1013; `sync rate limit exceeded`
 * and `invalid authToken` are the same close code and want opposite responses from
 * the client.
 *
 * Matched on SUBSTRINGS of a lowercased reason rather than against an exact table of
 * the server's current sentences: a table of wording copied out of another package
 * goes stale silently, while every clause below is a phrase the cause is named by.
 * Each is a string a live probe actually captured off the wire.
 */
function statedCloseReason(reason: string | undefined): SyncFallbackReason | undefined {
  const text = (reason ?? '').toLowerCase()
  if (text.includes('sequence is out of order')) {
    return 'frame-out-of-order'
  }
  if (text.includes('invalid sync protocol frame')) {
    return 'invalid-envelope'
  }
  if (text.includes('response sequence was exhausted')) {
    return 'sequence-exhausted'
  }
  if (text.includes('invite acknowledgement did not match')) {
    return 'invite-ack-invalid'
  }
  if (text.includes('rate limit')) {
    return 'rate-limited'
  }
  // `per-user connection limit exceeded` (1008), `Per-user sync socket limit
  // exceeded.` and `Sync socket reservation was lost.` (both 1013).
  if (text.includes('connection limit') || text.includes('socket limit') || text.includes('reservation was lost')) {
    return 'socket-limit'
  }
  // `Sync command queue is full.`, `File transfer queue is full.`, `Sync client is
  // not consuming responses.` — the gateway's three BACKPRESSURE closes.
  if (text.includes('queue is full') || text.includes('not consuming')) {
    return 'backpressure'
  }
  if (text.includes('auth')) {
    return 'auth-failed'
  }
  // A query string the client never sent, or a path the gateway does not serve:
  // both describe something between this client and the gateway rewriting the
  // request, which is what `proxy-failed` is for.
  if (text.includes('query-string') || text.includes('unknown path')) {
    return 'proxy-failed'
  }
  return undefined
}

/**
 * Reasons that describe a structural absence rather than a transient fault: this deployment
 * does not advertise the websocket sync capability at all, or this client is configured or
 * built never to use it. Retrying on a timer cannot make any of them succeed, so long-lived
 * consumers must stand down and wait for a lifecycle event (relaunch, sign-in) instead of
 * reconnecting forever.
 *
 * `capability-unavailable` may only be emitted when the server ANSWERED that the capability
 * is absent (a capabilities list without `ws-sync`, 404/410/501, or a non-transient
 * `SYNC_DISABLED`). A network error, timeout or 5xx proves nothing and must map to the
 * retryable `ticket-unavailable`, or one restart of the api-gateway silences the invite
 * stream for the life of the tab.
 */
const PERMANENT_SYNC_FALLBACK_REASONS = new Set<SyncFallbackReason>([
  'http-only',
  'unsupported-browser',
  'capability-unavailable',
])

/**
 * Strictly "never": only a relaunch or sign-in can change the answer. Deliberately
 * NOT widened to cover `deferred` reasons — several callers mean exactly "never" by
 * it. A caller that wants "should I retry?" must ask `syncFallbackDisposition`,
 * because deriving retryability as the negation of this predicate answers
 * "retry forever" for a condition that retrying cannot resolve.
 */
export function isPermanentSyncFallbackReason(reason: SyncFallbackReason): boolean {
  return PERMANENT_SYNC_FALLBACK_REASONS.has(reason)
}

/**
 * How a long-lived consumer must treat a fallback reason over time.
 *
 * The taxonomy used to be a boolean: permanent, or — by negation — retryable. That
 * gave `multi-tab-not-owner` the answer "retryable", and the durable invite stream
 * believed it: it reconnected from its checkpoint for the life of the tab against a
 * condition no reconnect can clear, logging a failure every time. Standing down
 * permanently instead is equally wrong, because the tab holding the lane will close.
 *
 * - `retryable` — retry now; the same attempt may succeed.
 * - `deferred` — do NOT retry: an external condition holds, and it will clear on its
 *   own. Resume then. Not a fault, and must not be reported as one (see the wording
 *   in `SYNC_FALLBACK_REASON_EXPLANATIONS`).
 * - `permanent` — never, until a relaunch or sign-in.
 */
export type SyncFallbackDisposition = 'retryable' | 'deferred' | 'permanent'

/**
 * Reasons that describe an external condition holding right now which clears by
 * itself. Another tab of this account owning the socket is the whole set: that tab
 * hands the lease back when it closes (and it lapses within one lease TTL if it
 * crashes), after which this tab's next dial takes the lane.
 */
const DEFERRED_SYNC_FALLBACK_REASONS = new Set<SyncFallbackReason>(['multi-tab-not-owner'])

export function syncFallbackDisposition(reason: SyncFallbackReason): SyncFallbackDisposition {
  if (PERMANENT_SYNC_FALLBACK_REASONS.has(reason)) {
    return 'permanent'
  }
  return DEFERRED_SYNC_FALLBACK_REASONS.has(reason) ? 'deferred' : 'retryable'
}

export type WebDeploymentAnnouncement = { revision: string; version: string }

export function parseWebDeploymentAnnouncement(value: unknown): WebDeploymentAnnouncement | undefined {
  if (!value || typeof value !== 'object') {
    return undefined
  }
  const { revision, version } = value as Record<string, unknown>
  if (
    typeof revision !== 'string' ||
    !/^[0-9a-f]{40}$/.test(revision) ||
    typeof version !== 'string' ||
    !/^[0-9A-Za-z][0-9A-Za-z._+-]{0,127}$/.test(version)
  ) {
    return undefined
  }
  return { revision, version }
}

export type SyncWorkerToMainMessage =
  | { type: 'LOCAL_STORAGE_HEALTH'; code: 'quota-exceeded' | 'database-unavailable' | 'write-ok' }
  /**
   * Standard Red Notes: the commit the WORKER's own bundle was built from, said
   * once when the worker starts.
   *
   * The worker is a separate bundle. An image was found whose entry bundle,
   * deployment marker and readiness route all named one commit while the worker
   * file beside them had been built from an older one (a stale build cache), so
   * a fix that lived in the worker was absent from a deployment every identity
   * check called current. Only the worker can say which build the worker is.
   * Forty lowercase hexadecimal characters, or empty for a build made without a
   * revision; the transport admits it by that shape and nothing else.
   */
  | { type: 'WORKER_BUILD'; revision: string }
  | { type: 'NEED_TICKET'; clientRequestId: string; reconnect: boolean }
  /**
   * Standard Red Notes: re-mint a ticket for a LIVE socket whose frozen credential
   * the server has started refusing.
   *
   * Not keyed to a client request, because it is not one: the credential belongs to
   * the socket and one refresh repairs every lane riding it. The worker correlates
   * the answer by `refreshId` and holds at most one refresh in flight, so a burst
   * of refusals across lanes costs exactly one ticket.
   */
  | { type: 'NEED_SESSION_REFRESH'; refreshId: string; sessionScope: string }
  /**
   * The gateway closed the socket because the session plane says this session does
   * not authenticate at all — signed out, deleted, revoked or banned, as opposed to
   * merely holding an old token. Terminal: the main thread quarantines the scope so
   * nothing re-dials, and the session is re-established by signing in again.
   */
  | { type: 'SESSION_NOT_AUTHORIZED'; sessionScope: string }
  | {
      type: 'COMMAND_PERSISTED'
      clientRequestId: string
      body: AccountSyncTransportRequest
      command: AccountSyncCommandMetadata
    }
  | {
      type: 'HTTP_FALLBACK'
      clientRequestId: string
      reason: SyncFallbackReason
      body: AccountSyncTransportRequest
      command?: AccountSyncCommandMetadata
      /**
       * Present only on the save the gateway refused before executing it
       * (`save-refused`): the refusal's code and how long later saves stay on HTTP.
       * Absent on the saves the backoff itself sends to HTTP.
       */
      refusal?: { code: SyncCommandRefusalCode; holdForMilliseconds: number }
    }
  | {
      type: 'HTTP_COMMITTED_RESULT'
      clientRequestId: string
      body: AccountSyncTransportRequest
      command: AccountSyncCommandMetadata
    }
  | { type: 'RESULT'; clientRequestId: string; commandId: string; result: unknown }
  | { type: 'COMMAND_TOO_LARGE'; clientRequestId: string }
  | { type: 'RECOVERY_EMPTY'; clientRequestId: string }
  | {
      type: 'RECOVERY_REQUIRED'
      clientRequestId: string
      reason?: 'socket-save-refused'
      recoveryCause?: SyncFallbackReason
    }
  /**
   * There IS a durable command in the shared outbox, and it is not this tab's to
   * reconcile: another tab of this account holds the lane, so only that tab can ask
   * STATUS for it. Resolved like `RECOVERY_EMPTY` — this tab recovered nothing and its
   * ordinary sync may proceed — and kept a separate message because the two facts are
   * different ones. Telling them apart is what makes a deferral legible as "waiting for
   * a sibling tab" instead of "the outbox was empty".
   *
   * Deliberately NOT `RECOVERY_REQUIRED`: that rejects the caller, and
   * `SyncService.performSync` abandons the whole sync — uploads included — when the
   * recovery phase throws.
   */
  | { type: 'RECOVERY_DEFERRED'; clientRequestId: string; reason: SyncFallbackReason }
  | {
      type: 'COLLABORATION_RESULT'
      clientRequestId: string
      result?: CollaborationAuthorizationTransportResult
    }
  | {
      type: 'COLLABORATION_DENIED'
      clientRequestId: string
      /** Older workers omit this; absence is never evidence of permission revocation. */
      reason?: 'epoch-mismatch' | 'not-authorized' | 'rate-limited' | 'authorization-unavailable'
      retryAfterMs?: number
    }
  | { type: 'COLLABORATION_FALLBACK'; clientRequestId: string; reason: SyncFallbackReason }
  | { type: 'RPC_ACCEPTED'; clientRequestId: string }
  | {
      type: 'RPC_RESPONSE'
      clientRequestId: string
      status: number
      headers: Record<string, string>
      body?: unknown
      stream: boolean
    }
  | { type: 'RPC_CHUNK'; clientRequestId: string; bytes: string; byteLength: number }
  | { type: 'RPC_END'; clientRequestId: string }
  | {
      type: 'RPC_ERROR'
      clientRequestId: string
      code: string
      retryable: boolean
      /** HTTP fallback is allowed only before a request is written to the socket. */
      safeToFallback: boolean
    }
  | { type: 'INVITE_READY'; clientRequestId: string; cursor: string }
  | { type: 'INVITE_BATCH'; clientRequestId: string; batch: InviteRealtimeBatch }
  | {
      type: 'INVITE_RECONCILE'
      clientRequestId: string
      reason: 'BOOTSTRAP_REQUIRED' | 'CURSOR_EXPIRED' | 'CURSOR_INVALID'
      cursor: string
    }
  | { type: 'INVITE_ERROR'; clientRequestId: string; code: string; retryable: boolean }
  /**
   * The invite lane is not open because a `deferred` fallback reason holds — today
   * only another tab of this account owning the socket. Deliberately NOT an
   * `INVITE_ERROR`: nothing failed, and reporting it as a retryable error is what
   * made the durable coordinator reconnect from its checkpoint forever.
   *
   * The subscription stays registered in the worker and is re-sent on the next
   * authenticated socket, so the lifecycle owner must park on this and wait rather
   * than dispose and re-dial. `resumeAfterMilliseconds` is the owner-lease TTL: the
   * longest the condition can outlive the tab that holds it.
   */
  | {
      type: 'INVITE_DEFERRED'
      clientRequestId: string
      reason: SyncFallbackReason
      resumeAfterMilliseconds: number
    }
  | { type: 'FILE_DOWNLOAD_ACCEPTED'; clientRequestId: string; declaredSize: number }
  | { type: 'FILE_DOWNLOAD_CHUNK'; clientRequestId: string; bytes: Uint8Array; offset: number }
  | { type: 'FILE_DOWNLOAD_COMPLETE'; clientRequestId: string; sha256: string; declaredSize: number }
  | {
      type: 'FILE_DOWNLOAD_ERROR'
      clientRequestId: string
      code: string
      retryable: boolean
      /**
       * True only while no chunk has been forwarded to the main thread. Downloads
       * have no server-side effect, so this is not about the server: once a chunk
       * has crossed to the main thread it may already have been fed to the
       * stateful file decryptor, and restarting the same file over HTTP from byte
       * zero would double-feed it. The worker cannot observe main-thread
       * consumption, so "forwarded" is the conservative stand-in for "consumed".
       */
      safeToFallback: boolean
    }
  | {
      type: 'FILE_UPLOAD_ACCEPTED'
      clientRequestId: string
      transferId: string
      generation: number
      resumeId: string
      nextIndex: number
      nextOffset: number
      declaredSize: number
    }
  | {
      type: 'FILE_UPLOAD_CHUNK_ACK'
      clientRequestId: string
      transferId: string
      generation: number
      index: number
      duplicate: boolean
      nextIndex: number
      nextOffset: number
      resumeId: string
    }
  | { type: 'FILE_UPLOAD_COMPLETE'; clientRequestId: string; sha256: string }
  | {
      type: 'FILE_UPLOAD_ERROR'
      clientRequestId: string
      code: string
      retryable: boolean
      /**
       * Only what the socket itself observed. `SocketUploadTransfer` on the main
       * thread has the final say, because only it knows whether FINISH was ever
       * issued — and after FINISH nothing is safe to replay regardless of what
       * the socket saw.
       */
      safeToFallback: boolean
    }
  | {
      type: 'NEGOTIATED'
      sessionScope: string
      protocolVersion: typeof SYNC_PROTOCOL_VERSION
      endpoint: string
      operations: SyncNegotiatedOperation[]
      webDeployment?: WebDeploymentAnnouncement
    }
  | { type: 'WEB_DEPLOYMENT'; sessionScope: string; webDeployment: WebDeploymentAnnouncement }
  /**
   * `socketPreserved` is true when the worker is reporting a fallback state while
   * DELIBERATELY keeping a healthy socket. Only the worker can say: at the moment
   * it posts the transition its socket reference is still set even when it is
   * about to be closed. The main thread uses it to decide whether the negotiated
   * operation list is stale (socket gone) or still true (socket alive), which
   * gates FILES_V1 and API_RPC as well as the reported status.
   */
  | { type: 'STATE'; state: SyncTransportState; reason?: SyncFallbackReason; socketPreserved?: boolean }
  | { type: 'CHECKPOINT_CLEARED'; requestId: string; sessionScope: string; commandId: string }
  | { type: 'CHECKPOINT_FAILED'; requestId: string; sessionScope: string; commandId: string }
  | { type: 'SESSION_REVOKED_ACK'; requestId: string; sessionScope: string }
  | { type: 'SESSION_REVOKED_FAILED'; requestId: string; sessionScope: string }
  /**
   * *** THIS CLIENT HAS SIDELINED ITSELF, AND NOTHING ELSE WOULD SAY SO. ***
   *
   * The worker stops dialling for a stated span when several handshakes in a row
   * authenticate and then die within seconds — an otherwise unbounded ~1 Hz loop
   * that spends the whole session's ticket allowance. Every refusal while the hold
   * stands is reported as an ordinary `reconnect-gap`, which reads as a transient
   * gap and is exactly right for one request and exactly wrong as the account of a
   * minute-long self-imposed withdrawal.
   *
   * So the hold is announced in its own right. Without this the operator sees a
   * tab on HTTP, a plausible transient reason, and nothing anywhere saying the tab
   * has taken itself out of service or when it will come back.
   *
   * `holdForMilliseconds` is a DURATION, never an instant, for the reason the
   * degradation ledger gives at length: these lines are read and pasted, and an
   * absolute time lines one deployment's logs up against another's for no gain.
   */
  | { type: 'DIAL_HOLD_ARMED'; holdForMilliseconds: number; handshakes: number }
  /**
   * Standard Red Notes: whether saves may currently ride the socket, as far as the
   * WORKER's own holds are concerned. Posted when that changes, never per save.
   *
   * `held: true` with a refusal `code` and `holdForMilliseconds` when the gateway
   * refused a save before executing it and later saves go to HTTP for that window;
   * with `LIVE_SYNC_DISABLED` and no duration when the server switched item sync off
   * for this session. `held: false` when a socket commit or a fresh socket cleared
   * the hold. The socket's state and negotiated operations arrive in their own
   * messages; the main thread combines the three (see
   * `WebSocketSyncTransport.saveLane`). A DURATION, never an instant, for the reason
   * `DIAL_HOLD_ARMED` gives.
   */
  | {
      type: 'SAVE_LANE'
      held: boolean
      code?: SyncCommandRefusalCode | 'LIVE_SYNC_DISABLED'
      holdForMilliseconds?: number
    }
  /** A proven unexecuted collaborative command; unrelated rooms remain usable. */
  | {
      type: 'SAVE_ITEMS_REFUSED'
      items: Array<{ uuid: string; fenceToken?: string }>
      /** The server identified the live-fenced note before this tab opened it. */
      protectItems?: boolean
      holdForMilliseconds: number
    }
  /** The hold elapsed; the next request dials again. The counterpart line. */
  | { type: 'DIAL_HOLD_ENDED' }
  /**
   * SHUTDOWN finished, owner lease included. The main thread waits a bounded
   * moment for this before `terminate()`, because terminating in the same tick
   * killed the release and left the lease to expire on its TTL.
   */
  | { type: 'SHUTDOWN_COMPLETE' }

/**
 * Materializes the exact value that JSON HTTP serialization puts on the wire.
 * This must happen before hashing so values with JSON projections (for example
 * Date) cannot hash differently on websocket and HTTP replay paths.
 */
export function normalizeSyncRequestForWire(body: AccountSyncTransportRequest): AccountSyncTransportRequest {
  let serialized: string | undefined
  try {
    serialized = JSON.stringify(body)
  } catch {
    throw new Error('Sync request is not JSON serializable.')
  }
  if (serialized === undefined) {
    throw new Error('Sync request has no JSON wire representation.')
  }

  let normalized: unknown
  try {
    normalized = JSON.parse(serialized)
  } catch {
    throw new Error('Sync request has an invalid JSON wire representation.')
  }
  if (!normalized || typeof normalized !== 'object' || Array.isArray(normalized)) {
    throw new Error('Sync request must serialize to a JSON object.')
  }
  return normalized as AccountSyncTransportRequest
}

/**
 * Frozen v1 canonicalization shared with HTTP durable-command replay. Object
 * keys are recursively sorted, undefined object values are omitted, and arrays
 * retain order (undefined slots serialize as null).
 */
export function canonicalSyncJson(value: unknown): string {
  if (value === undefined) {
    return 'null'
  }
  if (value === null || typeof value !== 'object') {
    const encoded = JSON.stringify(value)
    return encoded === undefined ? 'null' : encoded
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalSyncJson(entry)).join(',')}]`
  }
  const object = value as Record<string, unknown>
  return `{${Object.keys(object)
    .filter((key) => object[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalSyncJson(object[key])}`)
    .join(',')}}`
}

export async function digestSyncBody(
  body: AccountSyncTransportRequest,
  subtle: SubtleCrypto = crypto.subtle,
): Promise<string> {
  const digest = await subtle.digest('SHA-256', utf8Bytes(canonicalSyncJson(body)) as unknown as BufferSource)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Count wire bytes without materializing a second copy of large encrypted frames. */
export function utf8ByteLength(value: string): number {
  let length = value.length
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    if (code < 0x80) {
      continue
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        index++
      }
    }
    // A surrogate pair needs two extra bytes beyond its two code units.
    length += code < 0x800 ? 1 : 2
  }
  return length
}

export function payloadByteLength(payload: Record<string, unknown>): number {
  return utf8ByteLength(JSON.stringify(payload))
}

export function frameByteLength(frame: SyncClientFrame): number {
  return utf8ByteLength(JSON.stringify(frame))
}

/** Worker-safe UTF-8 decoder, paired with {@link utf8Bytes}; rejects malformed sequences. */
export function utf8Decode(bytes: Uint8Array): string {
  let result = ''
  for (let index = 0; index < bytes.byteLength;) {
    const first = bytes[index]
    let codePoint: number
    let width: number
    if (first <= 0x7f) {
      codePoint = first
      width = 1
    } else if ((first & 0xe0) === 0xc0) {
      codePoint = first & 0x1f
      width = 2
    } else if ((first & 0xf0) === 0xe0) {
      codePoint = first & 0x0f
      width = 3
    } else if ((first & 0xf8) === 0xf0) {
      codePoint = first & 0x07
      width = 4
    } else {
      throw new Error('Invalid UTF-8 sequence.')
    }
    if (index + width > bytes.byteLength) {
      throw new Error('Truncated UTF-8 sequence.')
    }
    for (let offset = 1; offset < width; offset++) {
      const continuation = bytes[index + offset]
      if ((continuation & 0xc0) !== 0x80) {
        throw new Error('Invalid UTF-8 continuation byte.')
      }
      codePoint = (codePoint << 6) | (continuation & 0x3f)
    }
    if (codePoint > 0x10ffff) {
      throw new Error('UTF-8 code point out of range.')
    }
    result += String.fromCodePoint(codePoint)
    index += width
  }
  return result
}

const wireEncoder = typeof TextEncoder === 'function' ? new TextEncoder() : undefined

export function utf8Bytes(value: string): Uint8Array {
  // Keep the existing wire format for lone surrogates, which TextEncoder replaces.
  if (wireEncoder && !/[\ud800-\udfff]/.test(value)) {
    return wireEncoder.encode(value)
  }
  const bytes = new Uint8Array(utf8ByteLength(value))
  let offset = 0
  for (let index = 0; index < value.length; index++) {
    let codePoint = value.charCodeAt(index)
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && index + 1 < value.length) {
      const next = value.charCodeAt(index + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        codePoint = 0x10000 + ((codePoint - 0xd800) << 10) + (next - 0xdc00)
        index += 1
      }
    }
    if (codePoint <= 0x7f) {
      bytes[offset++] = codePoint
    } else if (codePoint <= 0x7ff) {
      bytes[offset++] = 0xc0 | (codePoint >> 6)
      bytes[offset++] = 0x80 | (codePoint & 0x3f)
    } else if (codePoint <= 0xffff) {
      bytes[offset++] = 0xe0 | (codePoint >> 12)
      bytes[offset++] = 0x80 | ((codePoint >> 6) & 0x3f)
      bytes[offset++] = 0x80 | (codePoint & 0x3f)
    } else {
      bytes[offset++] = 0xf0 | (codePoint >> 18)
      bytes[offset++] = 0x80 | ((codePoint >> 12) & 0x3f)
      bytes[offset++] = 0x80 | ((codePoint >> 6) & 0x3f)
      bytes[offset++] = 0x80 | (codePoint & 0x3f)
    }
  }
  return bytes
}

export function isSyncServerFrame(value: unknown): value is SyncServerFrame {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const frame = value as Partial<SyncServerFrame>
  if (
    frame.version !== SYNC_PROTOCOL_VERSION ||
    frame.channel !== SYNC_CHANNEL ||
    typeof frame.type !== 'string' ||
    typeof frame.requestId !== 'string' ||
    typeof frame.commandId !== 'string' ||
    !Number.isSafeInteger(frame.sequence) ||
    !Number.isSafeInteger(frame.payloadLength) ||
    !frame.payload ||
    typeof frame.payload !== 'object' ||
    Array.isArray(frame.payload)
  ) {
    return false
  }
  return payloadByteLength(frame.payload as Record<string, unknown>) === frame.payloadLength
}
