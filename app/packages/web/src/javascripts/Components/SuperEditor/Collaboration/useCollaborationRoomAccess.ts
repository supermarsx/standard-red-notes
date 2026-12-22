import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import {
  ApplicationEvent,
  ContentType,
  isLitePayload,
  SNNote,
  VaultLockServiceEvent,
  WebSocketsServiceEvent,
  VaultUserServiceEvent,
} from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import {
  collabSessionDenials,
  collabSessionReconnectReasons,
  collabSessionSetupReasons,
} from '@/Internationalization/Resources/en/collabSession'
import {
  PreparedCollaborationAccess,
  prepareCollaborationAccess,
  resolveCollaborationKeySource,
} from './CollaborationKeyDerivation'
import {
  COLLABORATION_MAX_TRANSFER_BYTES,
  COLLABORATION_PROTOCOL_VERSION,
  createCollaborationRequestId,
  resolveRoomDeniedReason,
  type CollabFrame,
  type RoomDeniedReason,
} from './CollabChannel'
import { createGatewayCollabChannel } from './GatewayCollabChannel'
import {
  COLLABORATION_AUTO_RETRY_SUFFIX,
  COLLABORATION_NOTE_MISSING,
  COLLABORATION_SECURE_ROOM_FAILED,
  COLLABORATION_UNCONFIRMED_REVISION,
  COLLABORATION_UNSTABLE_REVISION,
  COLLABORATION_WAITING_FOR_NOTE_BODY,
  SUPER_COLLABORATION_NO_GATEWAY_REASON,
  SUPER_COLLABORATION_TRANSPORT_REASON,
} from './CollaborationAvailability'
import { isValidCollaborationRoomEpoch } from './RoomCrypto'
import { showCollaborationThrottle } from './CollaborationThrottle'
import { CollaborativeDocumentRegistry, type LiveCollaborativeDocument } from './CollaborativeDocumentRegistry'
import { readCollaborationRevisionStamp } from './CollaborationRevisionStamp'

/** A gateway `room-denied` as the client read it (contract C1). */
export type RoomDenial = { reason: RoomDeniedReason; roomEpoch?: string; retryAfterMs?: number }

type LeaseFailure = { reason: string; requiresRemount?: true; denial?: RoomDenial; recovery?: 'terminal' | 'transient' }

/**
 * What the user is told for each gateway denial reason. The wording is the chip
 * detail, so it must say what happened AND whether anything will retry.
 */
export function describeRoomDenial(reason: RoomDeniedReason): string {
  return collabSessionDenials[`collabSessionDenial-${reason}`]
}

function readRoomDenial(frame: Extract<CollabFrame, { t: 'room-denied' }>): RoomDenial {
  const reason = resolveRoomDeniedReason(frame.reason)
  return reason === 'epoch-mismatch' && isValidCollaborationRoomEpoch(frame.roomEpoch)
    ? { reason, roomEpoch: frame.roomEpoch }
    : { reason }
}

export type ActiveEditorCollaborationLease = {
  requestId: string
  /** Local deadline of the capability that activated this membership. */
  expiresAt?: number
  shouldBootstrap: boolean
  protocolVersion: typeof COLLABORATION_PROTOCOL_VERSION
  maxTransferBytes: number
  roomEpoch: string
  release(): void
}

export type EditorCollaborationLease = ActiveEditorCollaborationLease & {
  /** Final synchronous durable-revision guard run before the provider can relay. */
  validateAttachment(): boolean
  /** True after the exact pre-attachment revision barrier has been consumed. */
  isAttached(): boolean
  /** Provider transport currently owns an established canonical Y.Doc. */
  setProviderCanonicalOwnership?(active: boolean, document?: LiveCollaborativeDocument): void
  /** Activate a fresh lease before expiry or after the shared socket reconnects. */
  reactivate(): Promise<ActiveEditorCollaborationLease | LeaseFailure>
  /** Drop back to ordinary encrypted persistence after a fatal transport limit. */
  fail(reason: string): void
  /** Release this lease and repeat canonical reserve/activate for bootstrap failover. */
  retryBootstrap(): void
}

type AvailablePreparedRoomAccess = Extract<PreparedCollaborationAccess, { available: true }> & {
  editorLease?: EditorCollaborationLease
  /** Exact clean persisted body whose server revision was authorized. */
  initialEditorState?: string
}

type UnavailableRoomAccess = Exclude<PreparedCollaborationAccess, { available: true }> & {
  /** A terminal denial stopped automatic retries until the identity or access changes. */
  retriesExhausted?: true
  denial?: RoomDenial
}

type PreparedRoomAccess = UnavailableRoomAccess | AvailablePreparedRoomAccess

type AvailableSynchronizedEditorAccess = AvailablePreparedRoomAccess & {
  noteUuid: string
  initialEditorState: string
}

type SynchronizedEditorAccess =
  Exclude<PreparedCollaborationAccess, { available: true }> | AvailableSynchronizedEditorAccess

export type CollaborationRoomAccessState =
  | {
      status: 'disabled'
      reason: string
      recovery?: 'transient' | 'terminal'
      /** True when a terminal denial stopped automatic recovery. */
      retriesExhausted?: true
    }
  | { status: 'preparing' }
  | ({
      status: 'ready'
      /**
       * True only while the mounted provider is joined and owns canonical state, i.e. the room
       * is genuinely live. A newcomer waiting for a peer's copy, or a provider riding out a
       * socket loss, has a ready lease but no canonical ownership. Optional only so
       * consumers that fabricate a ready state (comment relay specs) keep compiling.
       */
      providerOwnsCanonicalState?: boolean
    } & AvailablePreparedRoomAccess)

const EDITOR_LEASE_TIMEOUT_MS = 10_000
const MAX_BOOTSTRAP_REVISION_ATTEMPTS = 3

/**
 * Contract C3: the gateway holds a reservation open for `activationTtlMs`; everything the
 * client still has to do before `room-join` is bounded by that minus this margin, so the
 * activation frame is on the wire while the reservation is provably still alive.
 */
export const EDITOR_ACTIVATION_SAFETY_MARGIN_MS = 1_000

/**
 * How many times a completed sync alone may re-drive room preparation before it stands down and
 * waits for a real change. Enough to ride out an ordinary revision race, far short of a loop.
 */
const MAX_SYNC_DRIVEN_PREPARATION_RETRIES = 3

/**
 * A stood-down room re-arms on user activity (tab visible, window focus, a durable revision of
 * the note advancing). One refill per this window bounds the authorize/sync traffic a room that
 * keeps failing can generate while the user keeps typing.
 */
export const ACTIVITY_RETRY_THROTTLE_MS = 30_000

/**
 * Mirrors the gateway's CONTROL_FRAME_WINDOW_MS. A `rate-limited` denial means every retry
 * inside the same window is denied too, so those retries wait the window out instead of burning
 * the sync-driven budget.
 */
export const RATE_LIMITED_RETRY_DELAY_MS = 10_000
const MAX_RATE_LIMITED_RETRIES = 3
export const ROOM_RECOVERY_INITIAL_DELAY_MS = 2_000
export const ROOM_RECOVERY_MAX_DELAY_MS = 30_000

function isRecoverableRoomDenial(denial?: RoomDenial): boolean {
  return !denial || !['security-revoked', 'capability-invalid', 'policy'].includes(denial.reason)
}

type CanonicalEditorSnapshot = {
  noteUuid: string
  sourceId: string
  userUuid: string
  sessionUser: object
  serverUpdatedAtTimestamp: number
  roomEpoch: string
  initialEditorState: string
  observeCleanRevision?(note: SNNote): void
  invalidate(): void
}

type RetainedEditorBase = (
  note: SNNote,
) => Pick<CanonicalEditorSnapshot, 'serverUpdatedAtTimestamp' | 'roomEpoch' | 'initialEditorState'> | undefined

function matchesCanonicalEditorSnapshot(
  application: WebApplication,
  snapshot: Omit<CanonicalEditorSnapshot, 'invalidate'>,
  candidate = application.items.findItem<SNNote>(snapshot.noteUuid),
): boolean {
  if (
    !candidate ||
    isLitePayload(candidate.payload) ||
    candidate.dirty === true ||
    candidate.serverUpdatedAtTimestamp !== snapshot.serverUpdatedAtTimestamp ||
    candidate.text !== snapshot.initialEditorState
  ) {
    return false
  }
  const source = resolveCollaborationKeySource(application, candidate)
  return (
    candidate.uuid === snapshot.noteUuid &&
    source.available &&
    source.noteUuid === snapshot.noteUuid &&
    source.sourceId === snapshot.sourceId &&
    source.userUuid === snapshot.userUuid &&
    source.sessionUser === snapshot.sessionUser
  )
}

type CollaborationAuthorizationContext = {
  leaseRequestId?: string
  bootstrapChallenge?: string
  expectedRoomEpoch?: string
}

function awaitingVaultCreation(note: SNNote): boolean {
  return (
    Boolean(note.key_system_identifier || note.shared_vault_uuid) &&
    (note.neverSynced === true || (note.serverUpdatedAtTimestamp ?? 0) <= 0)
  )
}

/**
 * Establish a freshness barrier before an editor lease can become authoritative.
 * A fresh request-bound authorization returns the server's canonical encrypted-item
 * revision. A clean, full live item that already matches it needs no account-wide
 * sync. Otherwise await ordinary encrypted sync and require the same exact match.
 * A revision race retries only after that completed sync.
 */
export async function prepareSynchronizedEditorAccess(
  application: WebApplication,
  initialNote: SNNote,
  authorizationContext?: CollaborationAuthorizationContext,
  retainedBase?: RetainedEditorBase,
): Promise<SynchronizedEditorAccess> {
  if (isLitePayload(initialNote.payload)) {
    return {
      available: false,
      reason: COLLABORATION_WAITING_FOR_NOTE_BODY,
    }
  }
  let candidate = initialNote
  if (awaitingVaultCreation(candidate)) {
    return {
      available: false,
      reason: collabSessionSetupReasons.collabSessionSetupVaultIdentitySyncing,
      recovery: 'transient',
    }
  }
  // A vault move changes local key scope before encrypted sync acknowledges it.
  // Do not request a capability for that new scope while the server still owns the old one.
  if (
    candidate.dirty === true &&
    (candidate.key_system_identifier || candidate.shared_vault_uuid) &&
    !retainedBase?.(candidate)
  ) {
    const source = resolveCollaborationKeySource(application, candidate)
    if (!source.available) {
      return source
    }
    await application.sync.sync({
      awaitAll: true,
      sourceDescription: 'Saving the note vault identity before live collaboration',
    })
    const current = application.items.findItem<SNNote>(initialNote.uuid)
    if (!current || current.dirty === true || awaitingVaultCreation(current) || isLitePayload(current.payload)) {
      return {
        available: false,
        reason: collabSessionSetupReasons.collabSessionSetupVaultIdentitySyncing,
        recovery: 'transient',
      }
    }
    candidate = current
  }
  for (let attempt = 0; attempt < MAX_BOOTSTRAP_REVISION_ATTEMPTS; attempt += 1) {
    const result = await prepareCollaborationAccess(application, candidate, authorizationContext)
    if (!result.available) {
      return result
    }
    if (result.noteUuid !== initialNote.uuid) {
      return {
        available: false,
        sourceId: result.sourceId,
        reason: collabSessionSetupReasons.collabSessionSetupNoteChangedDuringSync,
      }
    }
    // Lease-bound grants are fetched afresh (not served from the authorization
    // cache). Reuse the same live identity/body/revision check as activation;
    // opening a current note must not wait for an unrelated account-wide sync.
    if (authorizationContext?.leaseRequestId) {
      const currentRevision = confirmCanonicalRevision(application, result, retainedBase)
      if (currentRevision.confirmed) {
        return { ...result, initialEditorState: currentRevision.initialEditorState }
      }
    }
    await application.sync.sync({
      awaitAll: true,
      sourceDescription: 'Confirming the canonical encrypted note revision before live collaboration',
    })
    const current = application.items.findItem<SNNote>(initialNote.uuid)
    if (!current || isLitePayload(current.payload)) {
      return {
        available: false,
        sourceId: result.sourceId,
        reason: current ? COLLABORATION_WAITING_FOR_NOTE_BODY : COLLABORATION_NOTE_MISSING,
      }
    }

    const currentSource = resolveCollaborationKeySource(application, current)
    if (
      !currentSource.available ||
      current.uuid !== initialNote.uuid ||
      currentSource.noteUuid !== initialNote.uuid ||
      currentSource.sourceId !== result.sourceId ||
      currentSource.userUuid !== result.userUuid ||
      currentSource.sessionUser !== result.sessionUser
    ) {
      return {
        available: false,
        sourceId: result.sourceId,
        reason: currentSource.available
          ? collabSessionSetupReasons.collabSessionSetupKeyChangedDuringSync
          : currentSource.reason,
      }
    }

    if (current.dirty !== true && current.serverUpdatedAtTimestamp === result.serverUpdatedAtTimestamp) {
      return {
        ...result,
        noteUuid: current.uuid,
        initialEditorState: current.text,
      }
    }

    candidate = current
  }

  return {
    available: false,
    reason: COLLABORATION_UNCONFIRMED_REVISION,
  }
}

type ConfirmedCanonicalRevision =
  { confirmed: true; initialEditorState: string } | { confirmed: false; reason: string; staleRevision?: true }

/**
 * The cheap half of the freshness barrier (R30): one `findItem` and a comparison, with no
 * sync at all. The expensive awaited barrier runs once, before the reservation exists; once
 * the gateway is holding a reservation under a bounded activation TTL, re-running it is what
 * spends the TTL. A revision that moved under us is reported as stale so the caller can drop
 * the reservation and repeat the whole barrier from the top instead of seeding stale text.
 */
function confirmCanonicalRevision(
  application: WebApplication,
  expected: {
    noteUuid: string
    sourceId: string
    userUuid: string
    sessionUser: object
    serverUpdatedAtTimestamp: number
    roomEpoch: string
  },
  retainedBase?: RetainedEditorBase,
): ConfirmedCanonicalRevision {
  const current = application.items.findItem<SNNote>(expected.noteUuid)
  if (!current) {
    return { confirmed: false, reason: COLLABORATION_NOTE_MISSING }
  }
  if (isLitePayload(current.payload)) {
    return { confirmed: false, reason: COLLABORATION_WAITING_FOR_NOTE_BODY }
  }
  const source = resolveCollaborationKeySource(application, current)
  if (
    !source.available ||
    current.uuid !== expected.noteUuid ||
    source.noteUuid !== expected.noteUuid ||
    source.sourceId !== expected.sourceId ||
    source.userUuid !== expected.userUuid ||
    source.sessionUser !== expected.sessionUser
  ) {
    return {
      confirmed: false,
      reason: source.available
        ? collabSessionSetupReasons.collabSessionSetupKeyChangedDuringReservation
        : source.reason,
    }
  }
  if (current.dirty === true && current.serverUpdatedAtTimestamp === expected.serverUpdatedAtTimestamp) {
    const retained = retainedBase?.(current)
    if (
      retained &&
      retained.roomEpoch === expected.roomEpoch &&
      retained.serverUpdatedAtTimestamp === expected.serverUpdatedAtTimestamp
    ) {
      return { confirmed: true, initialEditorState: retained.initialEditorState }
    }
  }
  if (current.dirty === true || current.serverUpdatedAtTimestamp !== expected.serverUpdatedAtTimestamp) {
    return {
      confirmed: false,
      reason: COLLABORATION_UNCONFIRMED_REVISION,
      staleRevision: true,
    }
  }
  return { confirmed: true, initialEditorState: current.text }
}

type EditorLeaseReservation = {
  requestId: string
  shouldBootstrap: boolean
  bootstrapChallenge?: string
  protocolVersion: typeof COLLABORATION_PROTOCOL_VERSION
  maxTransferBytes: number
  roomEpoch: string
  /** Contract C3: relative activation budget the gateway advertised, when it advertised one. */
  activationTtlMs?: number
}

/**
 * Reserve, then activate, one request-bound editor lease on the existing socket.
 * A reservation is deliberately not a room member and cannot relay content.
 * The returned active lease is already acknowledged by the gateway; the Lexical
 * provider must attach to it and must not replay `room-join`.
 */
export function beginEditorLeaseReservation(
  application: WebApplication,
  room: string,
  capability: string,
  expectedRoomEpoch: string,
  timeoutMs = EDITOR_LEASE_TIMEOUT_MS,
  requestId = createCollaborationRequestId(),
): {
  requestId: string
  promise: Promise<EditorLeaseReservation | LeaseFailure>
  /** Contract C3: true once the gateway's advertised activation budget is spent. */
  isActivationBudgetSpent(): boolean
  activate(capability: string, expiresAt?: number): Promise<ActiveEditorCollaborationLease | LeaseFailure>
  cancel(): void
} {
  const channel = createGatewayCollabChannel(application)
  let phase: 'reserving' | 'reserved' | 'activating' | 'active' | 'failed' | 'released' = 'reserving'
  let leaveSent = false
  let reserveSent = false
  let activationSent = false
  let capabilityExpiresAt: number | undefined
  let reservation: EditorLeaseReservation | undefined
  /** Absolute moment by which `room-join` must be sent (contract C3); undefined = no budget advertised. */
  let activationDeadlineAt: number | undefined
  let timeout: ReturnType<typeof setTimeout> | undefined
  let unsubscribe: (() => void) | undefined
  let resolveReservation!: (value: EditorLeaseReservation | LeaseFailure) => void
  let resolveActivation: ((value: ActiveEditorCollaborationLease | LeaseFailure) => void) | undefined
  const promise = new Promise<EditorLeaseReservation | LeaseFailure>((resolve) => {
    resolveReservation = resolve
  })

  const clearPhaseTimeout = (): void => {
    if (timeout !== undefined) {
      clearTimeout(timeout)
      timeout = undefined
    }
  }
  const cleanupListener = (): void => {
    clearPhaseTimeout()
    try {
      unsubscribe?.()
    } catch {
      // Listener cleanup cannot weaken the request-bound gateway lease.
    }
    unsubscribe = undefined
  }
  const release = (): void => {
    if (leaveSent) {
      return
    }
    leaveSent = true
    try {
      channel.send({ t: 'room-leave', room, requestId })
    } catch {
      // Socket cleanup is best-effort; connection cleanup/lease expiry backstop it.
    }
  }
  const fail = (reason: string, denial?: RoomDenial): void => {
    if (phase === 'failed' || phase === 'released') {
      return
    }
    const previousPhase = phase
    phase = 'failed'
    cleanupListener()
    release()
    const failure: LeaseFailure = denial ? { reason, denial } : { reason }
    if (previousPhase === 'reserving') {
      resolveReservation(failure)
    }
    resolveActivation?.(failure)
  }
  const armTimeout = (reason: string): void => {
    clearPhaseTimeout()
    timeout = setTimeout(() => fail(reason), timeoutMs)
  }
  const activationBudgetRemainingMs = (): number | undefined => {
    return activationDeadlineAt === undefined ? undefined : activationDeadlineAt - Date.now()
  }

  unsubscribe = channel.subscribe((frame) => {
    if (frame.room !== room || !('requestId' in frame) || frame.requestId !== requestId) {
      return
    }
    if (frame.t === 'room-denied') {
      const denial = readRoomDenial(frame)
      fail(describeRoomDenial(denial.reason), denial)
      return
    }
    if (frame.t === 'room-reserved' && phase === 'reserving' && reserveSent) {
      const challengeIsValid = frame.bootstrap
        ? typeof frame.bootstrapChallenge === 'string' && frame.bootstrapChallenge.length > 0
        : frame.bootstrapChallenge === undefined
      if (
        frame.protocolVersion !== COLLABORATION_PROTOCOL_VERSION ||
        frame.maxTransferBytes !== COLLABORATION_MAX_TRANSFER_BYTES ||
        !isValidCollaborationRoomEpoch(frame.roomEpoch) ||
        frame.roomEpoch !== expectedRoomEpoch ||
        !challengeIsValid
      ) {
        fail(collabSessionSetupReasons.collabSessionSetupProtocolIncompatible)
        return
      }
      clearPhaseTimeout()
      phase = 'reserved'
      // Contract C3. The budget is relative to receipt, so it is anchored here rather than
      // where the reservation is consumed; an absent or nonsensical value leaves the client
      // on its own activation timeout exactly as before.
      const activationTtlMs =
        Number.isSafeInteger(frame.activationTtlMs) &&
        Number(frame.activationTtlMs) > EDITOR_ACTIVATION_SAFETY_MARGIN_MS
          ? Number(frame.activationTtlMs)
          : undefined
      activationDeadlineAt =
        activationTtlMs === undefined ? undefined : Date.now() + activationTtlMs - EDITOR_ACTIVATION_SAFETY_MARGIN_MS
      reservation = {
        requestId,
        shouldBootstrap: frame.bootstrap,
        ...(frame.bootstrapChallenge ? { bootstrapChallenge: frame.bootstrapChallenge } : {}),
        protocolVersion: frame.protocolVersion,
        maxTransferBytes: frame.maxTransferBytes,
        roomEpoch: frame.roomEpoch,
        ...(activationTtlMs === undefined ? {} : { activationTtlMs }),
      }
      resolveReservation(reservation)
      return
    }
    if (frame.t === 'room-joined' && phase === 'activating' && activationSent) {
      if (
        !reservation ||
        frame.protocolVersion !== COLLABORATION_PROTOCOL_VERSION ||
        frame.maxTransferBytes !== COLLABORATION_MAX_TRANSFER_BYTES ||
        frame.roomEpoch !== reservation.roomEpoch ||
        frame.bootstrap !== reservation.shouldBootstrap
      ) {
        fail(collabSessionSetupReasons.collabSessionSetupActivationMismatch)
        return
      }
      clearPhaseTimeout()
      phase = 'active'
      cleanupListener()
      resolveActivation?.({
        requestId,
        ...(capabilityExpiresAt === undefined ? {} : { expiresAt: capabilityExpiresAt }),
        shouldBootstrap: reservation.shouldBootstrap,
        protocolVersion: COLLABORATION_PROTOCOL_VERSION,
        maxTransferBytes: COLLABORATION_MAX_TRANSFER_BYTES,
        roomEpoch: reservation.roomEpoch,
        release,
      })
    }
  })

  armTimeout(collabSessionSetupReasons.collabSessionSetupReservationTimeout)
  try {
    reserveSent = true
    channel.send({
      t: 'room-reserve',
      room,
      cap: capability,
      requestId,
      role: 'editor',
      protocolVersion: COLLABORATION_PROTOCOL_VERSION,
      expectedRoomEpoch,
    })
  } catch {
    fail(collabSessionSetupReasons.collabSessionSetupReservationFailed)
  }

  return {
    requestId,
    promise,
    isActivationBudgetSpent: () => {
      const remaining = activationBudgetRemainingMs()
      return remaining !== undefined && remaining <= 0
    },
    activate: (activationCapability: string, expiresAt?: number) => {
      if (phase !== 'reserved') {
        return Promise.resolve({ reason: collabSessionSetupReasons.collabSessionSetupReservationUnavailable })
      }
      const remainingBudgetMs = activationBudgetRemainingMs()
      if (remainingBudgetMs !== undefined && remainingBudgetMs <= 0) {
        const reason = collabSessionSetupReasons.collabSessionSetupReservationExpired
        fail(reason)
        return Promise.resolve({ reason })
      }
      phase = 'activating'
      capabilityExpiresAt = expiresAt
      const activation = new Promise<ActiveEditorCollaborationLease | LeaseFailure>((resolve) => {
        resolveActivation = resolve
      })
      // The budget bounds when `room-join` may be SENT, not how long the gateway may take
      // to acknowledge one it has already accepted; the ack keeps the ordinary timeout.
      armTimeout(collabSessionSetupReasons.collabSessionSetupActivationTimeout)
      try {
        activationSent = true
        channel.send({
          t: 'room-join',
          room,
          cap: activationCapability,
          requestId,
          role: 'editor',
          protocolVersion: COLLABORATION_PROTOCOL_VERSION,
          expectedRoomEpoch,
        })
      } catch {
        fail(collabSessionSetupReasons.collabSessionSetupActivationFailed)
      }
      return activation
    },
    cancel: () => {
      const wasActive = phase === 'active'
      cleanupListener()
      release()
      if (!wasActive) {
        fail(collabSessionSetupReasons.collabSessionSetupEditorLeaseCanceled)
      } else {
        phase = 'released'
      }
    },
  }
}

type EstablishedEditorAccess = {
  access: AvailableSynchronizedEditorAccess
  lease: ActiveEditorCollaborationLease
}

type ExpectedEditorIdentity = Pick<
  AvailableSynchronizedEditorAccess,
  'noteUuid' | 'sourceId' | 'userUuid' | 'sessionUser'
> &
  Partial<Pick<AvailableSynchronizedEditorAccess, 'roomEpoch'>>

function matchesExpectedEditorIdentity(
  access: Extract<PreparedRoomAccess, { available: true }>,
  noteUuid: string,
  expected: ExpectedEditorIdentity,
): boolean {
  return (
    noteUuid === expected.noteUuid &&
    access.sourceId === expected.sourceId &&
    access.userUuid === expected.userUuid &&
    access.sessionUser === expected.sessionUser &&
    (expected.roomEpoch === undefined || access.roomEpoch === expected.roomEpoch)
  )
}

/**
 * One full reserve/activate pass, plus the contract-C1 answer to an `epoch-mismatch` denial:
 * the room rotated (its last editor left, or a failover released the last lease) between
 * discovery and the reserve. The denial names the room's current epoch, and the fresh pass
 * pins it: on the sync lane discovery returns that same current epoch (C4) so the pin matches,
 * and on the HTTP fallback lane, where REST discovery has no Redis view and would repeat the
 * initial epoch, the pin is what makes the grant sign the current one. A reconnecting provider
 * cannot take that path (its cipher is bound to the epoch it mounted with), so it is told to
 * remount instead.
 */
async function establishEditorAccess(
  application: WebApplication,
  initialNote: SNNote,
  expectedIdentity?: ExpectedEditorIdentity,
  signal?: AbortSignal,
  retainedBase?: RetainedEditorBase,
  firstVaultSync = false,
): Promise<EstablishedEditorAccess | LeaseFailure> {
  const first = await attemptEditorAccess(
    application,
    initialNote,
    expectedIdentity,
    signal,
    retainedBase,
    firstVaultSync,
  )
  if (!('reason' in first) || first.denial?.reason !== 'epoch-mismatch') {
    return first
  }
  if (expectedIdentity?.roomEpoch !== undefined) {
    return {
      reason: collabSessionReconnectReasons.collabSessionRoomChangedDuringReconnect,
      requiresRemount: true,
      denial: first.denial,
    }
  }
  const adoptedRoomEpoch = first.denial.roomEpoch
  const second = await attemptEditorAccess(
    application,
    initialNote,
    expectedIdentity && adoptedRoomEpoch !== undefined
      ? { ...expectedIdentity, roomEpoch: adoptedRoomEpoch }
      : expectedIdentity,
    signal,
  )
  if ('reason' in second && second.denial?.reason === 'epoch-mismatch') {
    return {
      ...second,
      reason: collabSessionReconnectReasons.collabSessionRoomResetAgain,
    }
  }
  return second
}

async function attemptEditorAccess(
  application: WebApplication,
  initialNote: SNNote,
  expectedIdentity?: ExpectedEditorIdentity,
  signal?: AbortSignal,
  retainedBase?: RetainedEditorBase,
  firstVaultSync = false,
): Promise<EstablishedEditorAccess | LeaseFailure> {
  let rotated: { failure: LeaseFailure; previous: AvailableSynchronizedEditorAccess; requestId: string } | undefined
  for (let attempt = 0; attempt < MAX_BOOTSTRAP_REVISION_ATTEMPTS; attempt += 1) {
    if (signal?.aborted) {
      return { reason: collabSessionSetupReasons.collabSessionSetupEditorLeaseCanceled }
    }
    const requestId = createCollaborationRequestId()
    let beforeReservation: SynchronizedEditorAccess
    if (rotated) {
      // Exactly one discovery, never the sync/revision retry loop or a retained
      // provider's document. The gateway does not disclose an epoch on revocation.
      const { previous, failure } = rotated
      const current = application.items.findItem<SNNote>(previous.noteUuid)
      if (
        attempt !== 1 ||
        requestId === rotated.requestId ||
        !current ||
        !matchesCanonicalEditorSnapshot(application, previous, current)
      ) {
        return failure
      }
      const fresh = await prepareCollaborationAccess(application, current, { leaseRequestId: requestId })
      if (
        !fresh.available ||
        fresh.roomEpoch === previous.roomEpoch ||
        fresh.capability === previous.capability ||
        fresh.serverUpdatedAtTimestamp !== previous.serverUpdatedAtTimestamp ||
        CollaborativeDocumentRegistry.get(previous.noteUuid) ||
        !matchesCanonicalEditorSnapshot(application, previous) ||
        !matchesExpectedEditorIdentity(fresh, fresh.noteUuid, { ...previous, roomEpoch: undefined })
      ) {
        return failure
      }
      beforeReservation = { ...fresh, initialEditorState: previous.initialEditorState }
    } else {
      beforeReservation = await prepareSynchronizedEditorAccess(
        application,
        initialNote,
        {
          leaseRequestId: requestId,
          expectedRoomEpoch: expectedIdentity?.roomEpoch,
        },
        retainedBase,
      )
    }
    if (signal?.aborted) {
      return { reason: collabSessionSetupReasons.collabSessionSetupEditorLeaseCanceled }
    }
    if (!beforeReservation.available) {
      return {
        reason: beforeReservation.reason,
        recovery: beforeReservation.recovery,
        ...(beforeReservation.authorizationFailure === 'rate-limited'
          ? { denial: { reason: 'rate-limited' as const, retryAfterMs: beforeReservation.retryAfterMs } }
          : {}),
        ...(beforeReservation.authorizationFailure === 'epoch-mismatch' ? { requiresRemount: true as const } : {}),
      }
    }
    if (
      expectedIdentity &&
      !matchesExpectedEditorIdentity(beforeReservation, beforeReservation.noteUuid, expectedIdentity)
    ) {
      return expectedIdentity.roomEpoch !== undefined && beforeReservation.roomEpoch !== expectedIdentity.roomEpoch
        ? {
            reason: collabSessionReconnectReasons.collabSessionRoomChangedDuringReconnect,
            requiresRemount: true,
          }
        : { reason: collabSessionReconnectReasons.collabSessionIdentityChangedDuringReconnect }
    }

    const transaction = beginEditorLeaseReservation(
      application,
      initialNote.uuid,
      beforeReservation.capability,
      beforeReservation.roomEpoch,
      EDITOR_LEASE_TIMEOUT_MS,
      requestId,
    )
    // A reservation participates in bootstrap election before it becomes an active
    // tracked lease. Release it immediately when its editor is abandoned, including
    // while activation authorization is still pending.
    const cancelReservation = (): void => transaction.cancel()
    signal?.addEventListener('abort', cancelReservation, { once: true })
    if (signal?.aborted) {
      cancelReservation()
    }
    let handedOff = false
    try {
      const reservation = await transaction.promise
      if (signal?.aborted) {
        return { reason: collabSessionSetupReasons.collabSessionSetupEditorLeaseCanceled }
      }
      if ('reason' in reservation) {
        // A newly persisted vault scope can rotate a provisional room on its first
        // reserve. Never reuse that grant. Only a fresh authorization for a different
        // epoch and the same clean snapshot can proceed, once, before any lease exists.
        if (
          firstVaultSync &&
          attempt === 0 &&
          !retainedBase &&
          expectedIdentity?.roomEpoch === undefined &&
          reservation.denial?.reason === 'security-revoked' &&
          !CollaborativeDocumentRegistry.get(initialNote.uuid)
        ) {
          rotated = { failure: reservation, previous: beforeReservation, requestId }
          continue
        }
        return rotated?.failure ?? reservation
      }
      if (reservation.roomEpoch !== beforeReservation.roomEpoch) {
        transaction.cancel()
        return { reason: collabSessionSetupReasons.collabSessionSetupRoomChangedDuringReservation }
      }

      const liveAfterReservation = application.items.findItem<SNNote>(initialNote.uuid)
      if (!liveAfterReservation) {
        transaction.cancel()
        return { reason: COLLABORATION_NOTE_MISSING }
      }

      // The challenge-bound authorization happens while the unique Redis reservation is held:
      // it is the bootstrap election linearization point, so no elected client can seed from a
      // pre-election revision. R30/C3: only this one round trip and a synchronous revision
      // check run here — the awaited multi-sync barrier already ran above, before the gateway
      // started counting down the reservation's activation TTL.
      const activationAccess = await prepareCollaborationAccess(application, liveAfterReservation, {
        leaseRequestId: requestId,
        bootstrapChallenge: reservation.bootstrapChallenge,
        expectedRoomEpoch: reservation.roomEpoch,
      })
      if (
        rotated &&
        (!activationAccess.available ||
          activationAccess.capability === rotated.previous.capability ||
          activationAccess.serverUpdatedAtTimestamp !== rotated.previous.serverUpdatedAtTimestamp ||
          !matchesCanonicalEditorSnapshot(application, rotated.previous))
      ) {
        return rotated.failure
      }
      if (signal?.aborted) {
        return { reason: collabSessionSetupReasons.collabSessionSetupEditorLeaseCanceled }
      }
      if (
        !activationAccess.available ||
        !matchesExpectedEditorIdentity(activationAccess, activationAccess.noteUuid, beforeReservation)
      ) {
        transaction.cancel()
        return {
          reason: activationAccess.available
            ? collabSessionSetupReasons.collabSessionSetupKeyChangedBeforeActivation
            : activationAccess.reason,
          ...(!activationAccess.available ? { recovery: activationAccess.recovery } : {}),
          ...(!activationAccess.available && activationAccess.authorizationFailure === 'rate-limited'
            ? { denial: { reason: 'rate-limited' as const, retryAfterMs: activationAccess.retryAfterMs } }
            : {}),
          ...(!activationAccess.available && activationAccess.authorizationFailure === 'epoch-mismatch'
            ? { requiresRemount: true as const }
            : {}),
        }
      }
      const preActivationRevision = confirmCanonicalRevision(application, activationAccess, retainedBase)
      if (!preActivationRevision.confirmed) {
        transaction.cancel()
        if (!preActivationRevision.staleRevision) {
          return { reason: preActivationRevision.reason }
        }
        // A durable revision landed between the barrier and the reservation. Give the
        // reservation back and repeat the whole barrier rather than syncing under the TTL.
        continue
      }
      if (transaction.isActivationBudgetSpent()) {
        transaction.cancel()
        continue
      }

      const lease = await transaction.activate(activationAccess.capability, activationAccess.capabilityExpiresAt)
      if ('reason' in lease) {
        return lease
      }
      if (lease.roomEpoch !== activationAccess.roomEpoch) {
        lease.release()
        return { reason: collabSessionSetupReasons.collabSessionSetupRoomChangedDuringActivation }
      }

      // The gateway activation is acknowledged before Lexical mounts. Re-run the exact revision
      // check while the active lease is silent; if a durable R+1 landed during activation,
      // release and retry instead of seeding stale text. This one is synchronous by
      // construction (R30): an authorize or a sync here would reopen the window it closes.
      const postAckRevision = confirmCanonicalRevision(application, activationAccess, retainedBase)
      if (!postAckRevision.confirmed) {
        lease.release()
        if (!postAckRevision.staleRevision) {
          return { reason: postAckRevision.reason }
        }
        continue
      }

      handedOff = true
      return {
        access: { ...activationAccess, initialEditorState: postAckRevision.initialEditorState },
        lease,
      }
    } finally {
      signal?.removeEventListener('abort', cancelReservation)
      if (!handedOff) {
        transaction.cancel()
      }
    }
  }

  return { reason: COLLABORATION_UNSTABLE_REVISION }
}

export function useCollaborationRoomAccess(
  application: WebApplication,
  note: SNNote,
  electEditorBootstrap = false,
): CollaborationRoomAccessState {
  const liveNote = application.items.findItem<SNNote>(note.uuid) ?? note
  const waitingForCreation = awaitingVaultCreation(liveNote)
  const pendingVaultCreation = useRef(false)
  const committedNote = useRef<{ noteUuid: string; note: SNNote }>({ noteUuid: note.uuid, note: liveNote })
  const [revision, refresh] = useReducer((value: number) => value + 1, 0)
  const [preparationRetryRevision, retryPreparation] = useReducer((value: number) => value + 1, 0)
  const hasReadyAccess = useRef(false)
  const activePreparations = useRef(0)
  const canonicalEditorSnapshot = useRef<CanonicalEditorSnapshot | undefined>(undefined)
  /**
   * Preparation itself performs an awaited sync, so a completed sync re-triggering preparation is
   * self-sustaining: prepare -> sync -> CompletedFullSync -> prepare. While the room cannot be
   * established at all — a degraded relay, an unavailable transport — that never settles, and it
   * shows up as an endless authorize/sync pair that starves the requests the editor is waiting on.
   * The existing `activePreparations` check only prevents overlapping retries, not repeated ones.
   *
   * Spend a budget instead. It is refilled only by something that genuinely changes the inputs
   * (see resetSyncDrivenRetryBudget), never by the sync that preparation itself caused.
   */
  const syncDrivenRetryBudget = useRef(MAX_SYNC_DRIVEN_PREPARATION_RETRIES)
  /** Durable revision of the note when preparation last failed; an advance means someone edited. */
  const lastFailedRevision = useRef<number | undefined>(undefined)
  const lastActivityRefillAt = useRef(0)
  /** While set, sync-driven retries are held: the gateway's control window is still closed. */
  const rateLimitedUntil = useRef(0)
  const rateLimitedRetries = useRef(0)
  const recoveryDelay = useRef(ROOM_RECOVERY_INITIAL_DELAY_MS)
  const recoveryAllowed = useRef(true)
  const [providerOwnsCanonicalState, setProviderOwnsCanonicalState] = useState(false)

  useLayoutEffect(() => {
    committedNote.current = { noteUuid: note.uuid, note: liveNote }
  }, [note.uuid, liveNote])

  useEffect(() => {
    const invalidateActiveLease = (): void => {
      canonicalEditorSnapshot.current?.invalidate()
    }
    /** Something other than our own sync changed the inputs, so retrying can now succeed. */
    const resetSyncDrivenRetryBudget = (): void => {
      syncDrivenRetryBudget.current = MAX_SYNC_DRIVEN_PREPARATION_RETRIES
      rateLimitedRetries.current = 0
      rateLimitedUntil.current = 0
    }
    const retryAfterAccessChange = (): void => {
      recoveryAllowed.current = true
      recoveryDelay.current = ROOM_RECOVERY_INITIAL_DELAY_MS
      resetSyncDrivenRetryBudget()
      refresh()
      if (!hasReadyAccess.current && activePreparations.current === 0) {
        retryPreparation()
      }
    }
    /**
     * The user came back (tab visible, window focused) or a durable revision of the note
     * advanced: a stood-down room gets its budget back and one immediate retry, at most once
     * per ACTIVITY_RETRY_THROTTLE_MS.
     */
    const refillOnActivity = (): void => {
      if (hasReadyAccess.current || !recoveryAllowed.current) {
        return
      }
      const now = Date.now()
      if (now - lastActivityRefillAt.current < ACTIVITY_RETRY_THROTTLE_MS) {
        return
      }
      lastActivityRefillAt.current = now
      resetSyncDrivenRetryBudget()
      if (activePreparations.current === 0) {
        retryPreparation()
      }
    }
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') {
        refillOnActivity()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', refillOnActivity)
    const disposeItems = application.items.streamItems(
      [ContentType.TYPES.KeySystemRootKey, ContentType.TYPES.VaultListing],
      () => {
        const snapshot = canonicalEditorSnapshot.current
        if (snapshot) {
          let unchanged = false
          try {
            const current = application.items.findItem<SNNote>(snapshot.noteUuid)
            const source = current && resolveCollaborationKeySource(application, current)
            unchanged = Boolean(
              source?.available &&
              source.noteUuid === snapshot.noteUuid &&
              source.sourceId === snapshot.sourceId &&
              source.userUuid === snapshot.userUuid &&
              source.sessionUser === snapshot.sessionUser,
            )
          } catch {
            // Missing/locked keys and failed authorization checks revoke this lease.
          }
          if (!unchanged) {
            invalidateActiveLease()
          }
        }
        refresh()
      },
    )
    const disposeNotes = application.items.streamItems([ContentType.TYPES.Note], () => {
      const current = application.items.findItem<SNNote>(committedNote.current.noteUuid)
      if (current?.trashed) {
        invalidateActiveLease()
      } else if (current && current.dirty === false) {
        canonicalEditorSnapshot.current?.observeCleanRevision?.(current)
      }
      refresh()
    })
    const disposeVaultLocks = application.vaultLocks.addEventObserver((event) => {
      if (event === VaultLockServiceEvent.VaultLocked || event === VaultLockServiceEvent.VaultUnlocked) {
        recoveryAllowed.current = true
        recoveryDelay.current = ROOM_RECOVERY_INITIAL_DELAY_MS
        invalidateActiveLease()
        refresh()
      }
      return Promise.resolve()
    })
    const disposeVaultUsers = application.vaultUsers?.addEventObserver?.((event) => {
      // UsersChanged follows an explicit membership/permission operation, not
      // the repeated cache invalidation caused by ordinary sync.
      if (event === VaultUserServiceEvent.UsersChanged) {
        invalidateActiveLease()
        retryAfterAccessChange()
      }
      return Promise.resolve()
    })
    const disposeSocket = application.sockets.addEventObserver((event) => {
      // A mounted provider retains its Y.Doc and performs a fresh authenticated
      // reserve/activate handshake itself. Only a pre-mount preparation retries.
      if (event === WebSocketsServiceEvent.WebSocketDidOpen && !hasReadyAccess.current && recoveryAllowed.current) {
        resetSyncDrivenRetryBudget()
        retryPreparation()
      }
      return Promise.resolve()
    })
    const disposeApplication = application.addEventObserver((event) => {
      if (event === ApplicationEvent.UserRolesChanged) {
        if (!hasReadyAccess.current) {
          retryAfterAccessChange()
        }
        return Promise.resolve()
      }
      if (event === ApplicationEvent.CompletedFullSync) {
        refresh()
        if (hasReadyAccess.current || activePreparations.current > 0) {
          return Promise.resolve()
        }
        if (!recoveryAllowed.current) {
          return Promise.resolve()
        }
        if (Date.now() < rateLimitedUntil.current) {
          // The deferred rate-limit retry is already scheduled; do not spend the budget on a
          // sync that lands inside the same closed control window.
          return Promise.resolve()
        }
        if (syncDrivenRetryBudget.current > 0) {
          syncDrivenRetryBudget.current -= 1
          retryPreparation()
          return Promise.resolve()
        }
        const current = application.items.findItem<SNNote>(committedNote.current.noteUuid)
        const revision = current?.serverUpdatedAtTimestamp
        if (revision !== undefined && revision !== lastFailedRevision.current) {
          refillOnActivity()
        }
        return Promise.resolve()
      }
      if (
        event === ApplicationEvent.SignedIn ||
        event === ApplicationEvent.SignedOut ||
        event === ApplicationEvent.KeyStatusChanged ||
        event === ApplicationEvent.MajorDataChange ||
        event === ApplicationEvent.UnprotectedSessionBegan ||
        event === ApplicationEvent.UnprotectedSessionExpired
      ) {
        invalidateActiveLease()
        recoveryAllowed.current = true
        recoveryDelay.current = ROOM_RECOVERY_INITIAL_DELAY_MS
        resetSyncDrivenRetryBudget()
        refresh()
      }
      return Promise.resolve()
    })

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', refillOnActivity)
      disposeItems()
      disposeNotes()
      disposeVaultLocks()
      disposeVaultUsers?.()
      disposeSocket()
      disposeApplication()
    }
  }, [application])

  void revision
  const source = resolveCollaborationKeySource(application, liveNote)
  const noteUuid = note.uuid
  const sourceId = source.available ? source.sourceId : `disabled:${source.reason}`
  const sourceUserUuid = source.available ? source.userUuid : undefined
  const sourceSessionUser = source.available ? source.sessionUser : undefined
  const sourceUnavailableReason = source.available ? undefined : source.reason
  const [prepared, setPrepared] = useState<{
    noteUuid: string
    sourceId: string
    userUuid?: string
    sessionUser?: object
    result?: PreparedRoomAccess
  }>(() => ({ noteUuid, sourceId, userUuid: sourceUserUuid, sessionUser: sourceSessionUser }))
  const preparedMatchesSource =
    prepared.noteUuid === noteUuid &&
    prepared.sourceId === sourceId &&
    prepared.userUuid === sourceUserUuid &&
    prepared.sessionUser === sourceSessionUser
  const readyAccessIsCommitted = preparedMatchesSource && prepared.result !== undefined && prepared.result.available

  useLayoutEffect(() => {
    hasReadyAccess.current = readyAccessIsCommitted
    if (readyAccessIsCommitted) {
      syncDrivenRetryBudget.current = MAX_SYNC_DRIVEN_PREPARATION_RETRIES
    }
  }, [readyAccessIsCommitted])

  /**
   * Keyed on the room identity alone, deliberately not on preparationRetryRevision: refilling the
   * budget on each retry would make it unspendable and restore the loop it exists to stop.
   */
  useLayoutEffect(() => {
    syncDrivenRetryBudget.current = MAX_SYNC_DRIVEN_PREPARATION_RETRIES
    pendingVaultCreation.current = false
    recoveryAllowed.current = true
    recoveryDelay.current = ROOM_RECOVERY_INITIAL_DELAY_MS
  }, [noteUuid, sourceId, sourceUserUuid, sourceSessionUser])

  useEffect(() => {
    let cancelled = false
    const preparationController = new AbortController()
    canonicalEditorSnapshot.current = undefined
    const liveLeases = new Set<ActiveEditorCollaborationLease>()
    const trackLease = (lease: ActiveEditorCollaborationLease): ActiveEditorCollaborationLease => {
      let released = false
      const trackedLease: ActiveEditorCollaborationLease = {
        ...lease,
        release: () => {
          if (released) {
            return
          }
          released = true
          liveLeases.delete(trackedLease)
          lease.release()
        },
      }
      liveLeases.add(trackedLease)
      return trackedLease
    }
    const preparedIdentity = {
      noteUuid,
      sourceId,
      userUuid: sourceUserUuid,
      sessionUser: sourceSessionUser,
    }
    setPrepared(preparedIdentity)
    setProviderOwnsCanonicalState(false)
    let rateLimitedRetryTimer: ReturnType<typeof setTimeout> | undefined
    let recoveryTimer: ReturnType<typeof setTimeout> | undefined
    let unsubscribeSavedPayloads: (() => void) | undefined

    if (sourceUnavailableReason) {
      setPrepared({ ...preparedIdentity, result: { available: false, reason: sourceUnavailableReason } })
      return
    }
    if (waitingForCreation) {
      // Templates are not in the item store yet and may not even be dirty.
      // Wait for this note's first receipt without blocking local editing or
      // spending the normal recovery budget on unrelated sync completions.
      pendingVaultCreation.current = true
      setPrepared({
        ...preparedIdentity,
        result: {
          available: false,
          reason: collabSessionSetupReasons.collabSessionSetupVaultIdentitySyncing,
          recovery: 'transient',
        },
      })
      return
    }
    if (application.sockets.isWebSocketConnectionOpen?.() === false) {
      const gatewayConfigured = application.sockets.hasConfiguredWebSocketUrl?.() ?? true
      setPrepared({
        ...preparedIdentity,
        result: {
          available: false,
          reason: gatewayConfigured ? SUPER_COLLABORATION_TRANSPORT_REASON : SUPER_COLLABORATION_NO_GATEWAY_REASON,
          sourceId,
        },
      })
      return
    }

    /**
     * Every failed preparation lands here so the stand-down is visible (retriesExhausted) and
     * a rate-limited denial waits the gateway's control window out instead of spending retries.
     */
    const unavailable = (
      reason: string,
      denial?: RoomDenial,
      recovery?: 'terminal' | 'transient',
    ): UnavailableRoomAccess => {
      lastFailedRevision.current = application.items.findItem<SNNote>(noteUuid)?.serverUpdatedAtTimestamp
      recoveryAllowed.current = recovery !== 'terminal' && isRecoverableRoomDenial(denial)
      if (denial?.reason === 'rate-limited' && !cancelled && rateLimitedRetries.current < MAX_RATE_LIMITED_RETRIES) {
        showCollaborationThrottle()
        const retryDelay = Math.max(
          RATE_LIMITED_RETRY_DELAY_MS,
          Math.min(60_000, denial.retryAfterMs ?? RATE_LIMITED_RETRY_DELAY_MS),
        )
        rateLimitedRetries.current += 1
        rateLimitedUntil.current = Date.now() + retryDelay
        const retryRateLimited = (): void => {
          rateLimitedRetryTimer = undefined
          if (cancelled || hasReadyAccess.current) {
            return
          }
          if (document.visibilityState !== 'visible') {
            rateLimitedUntil.current = Date.now() + retryDelay
            rateLimitedRetryTimer = setTimeout(retryRateLimited, retryDelay)
            return
          }
          rateLimitedUntil.current = 0
          if (activePreparations.current === 0) {
            retryPreparation()
          }
        }
        rateLimitedRetryTimer = setTimeout(retryRateLimited, retryDelay)
      } else if (!cancelled && recoveryAllowed.current) {
        const delay = recoveryDelay.current
        recoveryDelay.current = Math.min(ROOM_RECOVERY_MAX_DELAY_MS, delay * 2)
        const recover = (): void => {
          recoveryTimer = undefined
          if (cancelled || hasReadyAccess.current || !recoveryAllowed.current) {
            return
          }
          // An idle background tab must not authorize repeatedly. Retain the
          // cooldown so becoming visible can recover without a socket reopen.
          if (document.visibilityState !== 'visible' || activePreparations.current > 0) {
            recoveryTimer = setTimeout(recover, delay)
            return
          }
          retryPreparation()
        }
        recoveryTimer = setTimeout(recover, delay)
      }
      return {
        available: false,
        sourceId,
        reason: recoveryAllowed.current && !denial ? `${reason}${COLLABORATION_AUTO_RETRY_SUFFIX}` : reason,
        recovery: recoveryAllowed.current ? 'transient' : 'terminal',
        ...(denial ? { denial } : {}),
        ...(!recoveryAllowed.current ? { retriesExhausted: true } : {}),
      }
    }

    const startPreparation = (): void => {
      if (cancelled) {
        return
      }
      const committed = committedNote.current
      if (committed.noteUuid !== noteUuid) {
        return
      }
      const activeNote = committed.note
      const firstVaultSync = pendingVaultCreation.current
      pendingVaultCreation.current = false
      activePreparations.current += 1
      const preparation = electEditorBootstrap
        ? establishEditorAccess(
            application,
            activeNote,
            {
              noteUuid,
              sourceId,
              userUuid: sourceUserUuid!,
              sessionUser: sourceSessionUser!,
            },
            preparationController.signal,
            undefined,
            firstVaultSync,
          ).then((result) => ({ editor: true as const, result }))
        : prepareCollaborationAccess(application, activeNote).then((result) => ({ editor: false as const, result }))
      void preparation
        .then((preparedResult): void => {
          if (cancelled) {
            if (preparedResult.editor && 'lease' in preparedResult.result) {
              preparedResult.result.lease.release()
            }
            return
          }
          const current = committedNote.current
          if (current.noteUuid !== noteUuid) {
            if (preparedResult.editor && 'lease' in preparedResult.result) {
              preparedResult.result.lease.release()
            }
            return
          }
          const currentNote = current.note
          const currentSource = resolveCollaborationKeySource(application, currentNote)
          if (
            currentNote.uuid !== noteUuid ||
            !currentSource.available ||
            currentSource.noteUuid !== noteUuid ||
            currentSource.sourceId !== sourceId ||
            currentSource.userUuid !== sourceUserUuid ||
            currentSource.sessionUser !== sourceSessionUser
          ) {
            if (preparedResult.editor && 'lease' in preparedResult.result) {
              preparedResult.result.lease.release()
            }
            retryPreparation()
            return
          }
          if (!preparedResult.editor) {
            if (
              preparedResult.result.available &&
              !matchesExpectedEditorIdentity(preparedResult.result, noteUuid, {
                noteUuid,
                sourceId,
                userUuid: sourceUserUuid!,
                sessionUser: sourceSessionUser!,
              })
            ) {
              retryPreparation()
              return
            }
            setPrepared({ ...preparedIdentity, result: preparedResult.result })
            return
          }
          const { result } = preparedResult
          if ('reason' in result) {
            setPrepared({ ...preparedIdentity, result: unavailable(result.reason, result.denial, result.recovery) })
            return
          }

          if (
            typeof result.access.initialEditorState !== 'string' ||
            !matchesCanonicalEditorSnapshot(application, {
              noteUuid,
              sourceId,
              userUuid: result.access.userUuid,
              sessionUser: result.access.sessionUser,
              serverUpdatedAtTimestamp: result.access.serverUpdatedAtTimestamp,
              roomEpoch: result.access.roomEpoch,
              initialEditorState: result.access.initialEditorState,
            })
          ) {
            result.lease.release()
            retryPreparation()
            return
          }

          const initialLease = trackLease(result.lease)
          let invalidated = false
          let attached = false
          let providerOwnsCanonicalState = false
          let establishedDocument: LiveCollaborativeDocument | undefined
          let durableBase = {
            serverUpdatedAtTimestamp: result.access.serverUpdatedAtTimestamp,
            initialEditorState: result.access.initialEditorState,
            roomEpoch: result.access.roomEpoch,
          }
          const ownsRetainedBody = (note: SNNote, content: unknown = note.content): boolean => {
            if (
              !attached ||
              invalidated ||
              cancelled ||
              isLitePayload(note.payload) ||
              canonicalEditorSnapshot.current !== snapshot ||
              note.key_system_identifier !== currentNote.key_system_identifier ||
              note.shared_vault_uuid !== currentNote.shared_vault_uuid ||
              !establishedDocument ||
              CollaborativeDocumentRegistry.get(note.uuid) !== establishedDocument
            ) {
              return false
            }
            const source = resolveCollaborationKeySource(application, note)
            if (
              !source.available ||
              source.noteUuid !== snapshot.noteUuid ||
              source.sourceId !== snapshot.sourceId ||
              source.userUuid !== snapshot.userUuid ||
              source.sessionUser !== snapshot.sessionUser
            ) {
              return false
            }
            const stamp = readCollaborationRevisionStamp(content)
            return stamp?.epoch === snapshot.roomEpoch && CollaborativeDocumentRegistry.retains(note.uuid, stamp)
          }
          const snapshot: CanonicalEditorSnapshot = {
            noteUuid,
            sourceId,
            userUuid: result.access.userUuid,
            sessionUser: result.access.sessionUser,
            serverUpdatedAtTimestamp: result.access.serverUpdatedAtTimestamp,
            roomEpoch: result.access.roomEpoch,
            initialEditorState: result.access.initialEditorState,
            observeCleanRevision: (current) => {
              const revision = current.serverUpdatedAtTimestamp
              if (
                revision !== undefined &&
                revision > durableBase.serverUpdatedAtTimestamp &&
                ownsRetainedBody(current)
              ) {
                durableBase = { ...durableBase, serverUpdatedAtTimestamp: revision, initialEditorState: current.text }
              }
            },
            invalidate: () => {
              if (cancelled || invalidated) {
                return
              }
              invalidated = true
              preparationController.abort()
              providerOwnsCanonicalState = false
              setProviderOwnsCanonicalState(false)
              if (canonicalEditorSnapshot.current === snapshot) {
                canonicalEditorSnapshot.current = undefined
              }
              for (const lease of liveLeases) {
                lease.release()
              }
              setPrepared(preparedIdentity)
              retryPreparation()
            },
          }
          canonicalEditorSnapshot.current = snapshot
          // The next keystroke can keep the live item dirty throughout an acknowledgement.
          // Correlate the exact submitted body with its persisted server receipt.
          unsubscribeSavedPayloads = application.sync.subscribeSavedPayloads?.(noteUuid, (payload, revision) => {
            if (
              revision === undefined ||
              !Number.isSafeInteger(revision) ||
              revision <= durableBase.serverUpdatedAtTimestamp ||
              payload.uuid !== noteUuid ||
              payload.content_type !== ContentType.TYPES.Note ||
              payload.key_system_identifier !== currentNote.key_system_identifier ||
              payload.shared_vault_uuid !== currentNote.shared_vault_uuid
            ) {
              return
            }
            const current = application.items.findItem<SNNote>(noteUuid)
            const content = payload.content as { text?: unknown }
            if (current && typeof content.text === 'string' && ownsRetainedBody(current, content)) {
              durableBase = { ...durableBase, serverUpdatedAtTimestamp: revision, initialEditorState: content.text }
            }
          })
          const editorLease: EditorCollaborationLease = {
            ...initialLease,
            validateAttachment: () => {
              const current = application.items.findItem<SNNote>(noteUuid)
              const currentSource = current ? resolveCollaborationKeySource(application, current) : undefined
              const sourceStillValid =
                currentSource?.available === true &&
                current?.uuid === noteUuid &&
                currentSource.noteUuid === noteUuid &&
                currentSource.sourceId === sourceId &&
                currentSource.userUuid === snapshot.userUuid &&
                currentSource.sessionUser === snapshot.sessionUser
              const valid =
                !cancelled &&
                !invalidated &&
                canonicalEditorSnapshot.current === snapshot &&
                sourceStillValid &&
                (attached || matchesCanonicalEditorSnapshot(application, snapshot, current))
              if (!valid) {
                snapshot.invalidate()
              } else {
                attached = true
              }
              return valid
            },
            isAttached: () => attached && providerOwnsCanonicalState && !cancelled && !invalidated,
            setProviderCanonicalOwnership: (active, document) => {
              providerOwnsCanonicalState = active && attached && !cancelled && !invalidated
              if (!cancelled && canonicalEditorSnapshot.current === snapshot) {
                if (providerOwnsCanonicalState) {
                  establishedDocument = document
                }
                setProviderOwnsCanonicalState(providerOwnsCanonicalState)
              }
            },
            reactivate: async () => {
              if (cancelled || invalidated) {
                return { reason: collabSessionSetupReasons.collabSessionSetupEditorLeaseCanceled }
              }
              const current = application.items.findItem<SNNote>(noteUuid)
              if (!current) {
                return { reason: COLLABORATION_NOTE_MISSING }
              }
              const reactivated = await establishEditorAccess(
                application,
                current,
                snapshot,
                preparationController.signal,
                // A disconnected saver cannot upload until it rejoins. Only this already-attached
                // document can prove coverage of a pending edit against its last verified server base.
                // The dirty body is never consumed as a bootstrap seed or marked saved here.
                (candidate) => {
                  if (
                    candidate.dirty === true &&
                    candidate.serverUpdatedAtTimestamp === durableBase.serverUpdatedAtTimestamp &&
                    ownsRetainedBody(candidate)
                  ) {
                    return durableBase
                  }
                  return undefined
                },
              )
              if ('reason' in reactivated) {
                // Only the provider can decide whether this result still belongs to
                // its current transport generation. A delayed epoch denial from a
                // retired reconnect must not invalidate a newer attached lease.
                // Current results request remount through retryBootstrap instead.
                return reactivated
              }
              if (cancelled || invalidated) {
                reactivated.lease.release()
                return { reason: collabSessionSetupReasons.collabSessionSetupEditorLeaseCanceled }
              }
              return trackLease(reactivated.lease)
            },
            fail: (reason: string) => {
              if (cancelled) {
                return
              }
              providerOwnsCanonicalState = false
              setProviderOwnsCanonicalState(false)
              for (const lease of liveLeases) {
                lease.release()
              }
              if (canonicalEditorSnapshot.current === snapshot) {
                canonicalEditorSnapshot.current = undefined
              }
              setPrepared({ ...preparedIdentity, result: unavailable(reason, undefined, 'terminal') })
            },
            retryBootstrap: () => {
              snapshot.invalidate()
            },
          }
          setPrepared({ ...preparedIdentity, result: { ...result.access, editorLease } })
          recoveryDelay.current = ROOM_RECOVERY_INITIAL_DELAY_MS
        })
        .catch(() => {
          if (!cancelled) {
            setPrepared({
              ...preparedIdentity,
              result: unavailable(COLLABORATION_SECURE_ROOM_FAILED),
            })
          }
        })
        .finally(() => {
          activePreparations.current = Math.max(0, activePreparations.current - 1)
        })
    }
    // React StrictMode performs setup -> cleanup -> setup in one turn. Deferring
    // the distributed reservation by one microtask lets the abandoned setup
    // cancel before it can win the one-bootstrap election.
    queueMicrotask(startPreparation)

    return () => {
      cancelled = true
      unsubscribeSavedPayloads?.()
      preparationController.abort()
      if (rateLimitedRetryTimer !== undefined) {
        clearTimeout(rateLimitedRetryTimer)
        rateLimitedRetryTimer = undefined
      }
      if (recoveryTimer !== undefined) {
        clearTimeout(recoveryTimer)
      }
      const snapshot = canonicalEditorSnapshot.current
      if (snapshot?.noteUuid === noteUuid && snapshot.sourceId === sourceId) {
        canonicalEditorSnapshot.current = undefined
      }
      for (const lease of liveLeases) {
        lease.release()
      }
    }
  }, [
    application,
    electEditorBootstrap,
    noteUuid,
    preparationRetryRevision,
    sourceId,
    sourceSessionUser,
    sourceUnavailableReason,
    sourceUserUuid,
    waitingForCreation,
  ])

  if (!preparedMatchesSource || !prepared.result) {
    return source.available ? { status: 'preparing' } : { status: 'disabled', reason: source.reason }
  }
  if (!prepared.result.available) {
    return {
      status: 'disabled',
      reason: prepared.result.reason,
      ...(prepared.result.recovery ? { recovery: prepared.result.recovery } : {}),
      ...(prepared.result.retriesExhausted ? { retriesExhausted: true } : {}),
    }
  }

  return { status: 'ready', ...prepared.result, providerOwnsCanonicalState }
}
