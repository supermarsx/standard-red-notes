import { describe, expect, it, vi } from 'vitest'

import {
  InProcessCollaborationLifecycle,
  IN_PROCESS_ROOM_EPOCH_TOMBSTONE_TTL_MS,
} from '../src/inProcessCollaborationLifecycle.js'
import {
  CollaborationRoomSecurityRevokedError,
  COLLABORATION_PRESENCE_REANNOUNCE_INTERVAL_MS,
  COLLABORATION_PRESENCE_TTL_MS,
  YJS_RESPONSE_CLAIM_TTL_MS,
} from '../src/collaborationRedisBridge.js'
import { CollaborationRoomEpochMismatchError, RoomRegistry, type RoomRelayLifecycle } from '../src/rooms.js'
import type { Conn, SendableSocket } from '../src/registry.js'

const ROOM = 'note-uuid-1'
const EPOCH = 'room_epoch_00000001'
const OTHER_EPOCH = 'room_epoch_00000002'
const SECURITY_EPOCH = 'security_epoch_0001'
const NEXT_SECURITY_EPOCH = 'security_epoch_0002'
const HOUR_MS = 60 * 60 * 1_000

type FakeSocket = SendableSocket & { sent: string[] }

function socket(): FakeSocket {
  const sent: string[] = []
  return { sent, send: (data: string) => sent.push(data) }
}

function connection(id: string): Conn<FakeSocket> {
  return { socket: socket(), userUuid: `user-${id}`, sessionUuid: `session-${id}`, connectionId: id }
}

function makeLogger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}

/**
 * The `room-presence` lifecycle a connection's socket actually observed, as
 * action plus (for a terminal event) its reason. Anything else the room
 * broadcast is ignored.
 */
function presenceEvents(conn: Conn<FakeSocket>): Array<{ action: unknown; reason?: unknown }> {
  return conn.socket.sent
    .map((raw) => JSON.parse(raw) as Record<string, unknown>)
    .filter((frame) => frame.t === 'room-presence')
    .map((frame) =>
      frame.reason === undefined ? { action: frame.action } : { action: frame.action, reason: frame.reason },
    )
}

function setup(startAt = 1_700_000_000_000) {
  let current = startAt
  const now = (): number => current
  const advance = (milliseconds: number): void => {
    current += milliseconds
  }
  const rooms = new RoomRegistry<FakeSocket>(now)
  const logger = makeLogger()
  const lifecycle = new InProcessCollaborationLifecycle<FakeSocket>(rooms, logger, { now })
  return { lifecycle, rooms, logger, now, advance }
}

/** The normal, successful entry into a room: reserve then activate. */
async function enterRoom(
  lifecycle: InProcessCollaborationLifecycle<FakeSocket>,
  conn: Conn<FakeSocket>,
  now: () => number,
  requestId: string,
  roomEpoch = EPOCH,
  room = ROOM,
): Promise<{ shouldBootstrap: boolean }> {
  const reservation = await lifecycle.reserveEditorLease(
    conn,
    room,
    requestId,
    now() + 60_000,
    3,
    1,
    roomEpoch,
    SECURITY_EPOCH,
    now(),
  )
  return lifecycle.activateEditorLease(
    conn,
    room,
    requestId,
    now() + 60_000,
    3,
    1,
    reservation.bootstrapChallenge,
    roomEpoch,
    SECURITY_EPOCH,
    now(),
  )
}

describe('InProcessCollaborationLifecycle', () => {
  it('validates only the exact activated, unexpired saver editor identity', async () => {
    const { lifecycle, now, advance } = setup()
    const conn = connection('saver')
    const identity = {
      room: ROOM,
      roomEpoch: EPOCH,
      leaseId: 'lease-saver',
      userUuid: conn.userUuid,
      sessionUuid: conn.sessionUuid,
    }
    const pending = await lifecycle.reserveEditorLease(
      conn,
      ROOM,
      identity.leaseId,
      now() + 60_000,
      3,
      1,
      EPOCH,
      SECURITY_EPOCH,
      now(),
    )
    expect(await lifecycle.validateSaverEditor(identity)).toBe(false)
    await lifecycle.activateEditorLease(
      conn,
      ROOM,
      identity.leaseId,
      now() + 60_000,
      3,
      1,
      pending.bootstrapChallenge,
      EPOCH,
      SECURITY_EPOCH,
      now(),
    )
    expect(await lifecycle.validateSaverEditor(identity)).toBe(true)
    for (const wrong of [
      { userUuid: 'other' },
      { sessionUuid: 'other' },
      { leaseId: 'other' },
      { roomEpoch: OTHER_EPOCH },
    ]) {
      expect(await lifecycle.validateSaverEditor({ ...identity, ...wrong })).toBe(false)
    }
    advance(60_001)
    expect(await lifecycle.validateSaverEditor(identity)).toBe(false)
    await lifecycle.stop()
  })

  it('satisfies the RoomRelayLifecycle contract the relay handler drives', () => {
    const { lifecycle } = setup()
    const asLifecycle: RoomRelayLifecycle<FakeSocket> = lifecycle

    expect(typeof asLifecycle.reserveEditorLease).toBe('function')
    expect(typeof asLifecycle.activateEditorLease).toBe('function')
    expect(typeof asLifecycle.releaseLease).toBe('function')
    expect(typeof asLifecycle.claimYjsResponse).toBe('function')
    expect(typeof asLifecycle.publish).toBe('function')
    expect(lifecycle.isRelayHealthy()).toBe(true)
  })

  it('elects exactly one bootstrapper per room and rejects a replay under another epoch', async () => {
    const { lifecycle, now } = setup()
    const first = connection('conn-1')
    const second = connection('conn-2')

    const firstReservation = await lifecycle.reserveEditorLease(
      first,
      ROOM,
      'lease-1',
      now() + 60_000,
      3,
      1,
      EPOCH,
      SECURITY_EPOCH,
      now(),
    )
    expect(firstReservation.shouldBootstrap).toBe(true)
    expect(firstReservation.bootstrapChallenge).toEqual(expect.any(String))

    const secondReservation = await lifecycle.reserveEditorLease(
      second,
      ROOM,
      'lease-2',
      now() + 60_000,
      3,
      1,
      EPOCH,
      SECURITY_EPOCH,
      now(),
    )
    expect(secondReservation.shouldBootstrap).toBe(false)
    expect(secondReservation.bootstrapChallenge).toBeUndefined()

    // A replay of the same logical lease is idempotent...
    await expect(
      lifecycle.reserveEditorLease(first, ROOM, 'lease-1', now() + 60_000, 3, 1, EPOCH, SECURITY_EPOCH, now()),
    ).resolves.toMatchObject({ shouldBootstrap: true })
    // ...but the same lease under a different epoch is a mismatch, not a grant.
    await expect(
      lifecycle.reserveEditorLease(first, ROOM, 'lease-1', now() + 60_000, 3, 1, OTHER_EPOCH, SECURITY_EPOCH, now()),
    ).rejects.toBeInstanceOf(CollaborationRoomEpochMismatchError)
  })

  it('activates only against the exact bootstrap challenge', async () => {
    const { lifecycle, now } = setup()
    const conn = connection('conn-1')
    const reservation = await lifecycle.reserveEditorLease(
      conn,
      ROOM,
      'lease-1',
      now() + 60_000,
      3,
      1,
      EPOCH,
      SECURITY_EPOCH,
      now(),
    )

    await expect(
      lifecycle.activateEditorLease(
        conn,
        ROOM,
        'lease-1',
        now() + 60_000,
        3,
        1,
        'not-the-challenge',
        EPOCH,
        SECURITY_EPOCH,
        now(),
      ),
    ).rejects.toMatchObject({ code: 'incompatible-protocol' })

    await expect(
      lifecycle.activateEditorLease(
        conn,
        ROOM,
        'lease-1',
        now() + 60_000,
        3,
        1,
        reservation.bootstrapChallenge,
        EPOCH,
        SECURITY_EPOCH,
        now(),
      ),
    ).resolves.toEqual({ shouldBootstrap: true })
  })

  it('rotates the epoch when the last editor releases and answers discovery with it (C4)', async () => {
    const { lifecycle, now } = setup()
    const first = connection('conn-1')
    const second = connection('conn-2')

    await enterRoom(lifecycle, first, now, 'lease-1')
    await enterRoom(lifecycle, second, now, 'lease-2')

    // While another editor still holds the room, nothing rotates.
    await lifecycle.releaseLease(first, ROOM, 'lease-1', 'clean-leave')
    await expect(lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)).resolves.toBe(EPOCH)

    await lifecycle.releaseLease(second, ROOM, 'lease-2', 'clean-leave')
    const rotated = await lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)
    expect(rotated).toEqual(expect.any(String))
    expect(rotated).not.toBe(EPOCH)

    // A grant bound to the old epoch is refused, and the refusal carries the
    // current one so sync-lane discovery can substitute it.
    await expect(
      lifecycle.reserveEditorLease(first, ROOM, 'lease-3', now() + 60_000, 3, 1, EPOCH, SECURITY_EPOCH, now()),
    ).rejects.toMatchObject({ code: 'epoch-mismatch', currentRoomEpoch: rotated })

    // The rotated epoch re-opens the room, and its holder bootstraps again.
    await expect(
      lifecycle.reserveEditorLease(first, ROOM, 'lease-4', now() + 60_000, 3, 1, rotated!, SECURITY_EPOCH, now()),
    ).resolves.toMatchObject({ shouldBootstrap: true })

    // Another security generation does not read this one's epoch.
    await expect(lifecycle.currentRoomEpoch(ROOM, NEXT_SECURITY_EPOCH)).resolves.toBeUndefined()
    await expect(lifecycle.currentRoomEpoch('', SECURITY_EPOCH)).resolves.toBeUndefined()
    await expect(lifecycle.currentRoomEpoch(ROOM, 'short')).resolves.toBeUndefined()
  })

  it('M1: a denied reserve does not extend the room-epoch tombstone (epoch mismatch)', async () => {
    const { lifecycle, now, advance } = setup()
    const conn = connection('conn-1')

    await enterRoom(lifecycle, conn, now, 'lease-1')
    await lifecycle.releaseLease(conn, ROOM, 'lease-1', 'clean-leave')
    const rotated = await lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)
    expect(rotated).not.toBe(EPOCH)

    // A client that still holds the old grant retries for most of the day.
    // Every one of these is denied; NONE of them may re-arm the tombstone.
    let elapsed = 0
    for (const hour of [1, 6, 12, 23]) {
      advance(hour * HOUR_MS - elapsed)
      elapsed = hour * HOUR_MS
      await expect(
        lifecycle.reserveEditorLease(conn, ROOM, `retry-${hour}`, now() + 60_000, 3, 1, EPOCH, SECURITY_EPOCH, now()),
      ).rejects.toMatchObject({ code: 'epoch-mismatch' })
    }

    // Just before the tombstone elapses it is still in force...
    advance(IN_PROCESS_ROOM_EPOCH_TOMBSTONE_TTL_MS - elapsed - 1)
    await expect(lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)).resolves.toBe(rotated)

    // ...and one millisecond later the room is free again, 24 h after the
    // RELEASE rather than 24 h after the last denial.
    advance(2)
    await expect(lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)).resolves.toBeUndefined()
    await expect(
      lifecycle.reserveEditorLease(conn, ROOM, 'lease-after', now() + 60_000, 3, 1, EPOCH, SECURITY_EPOCH, now()),
    ).resolves.toMatchObject({ shouldBootstrap: true })
  })

  /**
   * The SECOND denial return, which the epoch-mismatch test above cannot reach.
   * A reserve carrying another security generation with an authorization no
   * NEWER than the room's is refused rather than allowed to rotate the room --
   * and that refusal, like the other one, must leave the tombstone's expiry
   * exactly where the release put it. Without this case the security branch is
   * unguarded: the code is right, but a future edit could re-arm the tombstone
   * there and every other test would stay green.
   */
  it('M1: a denied reserve does not extend the room-epoch tombstone (stale security generation)', async () => {
    const { lifecycle, now, advance } = setup()
    const conn = connection('conn-1')
    const authorizedAt = now()

    await enterRoom(lifecycle, conn, now, 'lease-1')
    await lifecycle.releaseLease(conn, ROOM, 'lease-1', 'clean-leave')
    const rotated = await lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)
    expect(rotated).not.toBe(EPOCH)

    // A client holding a grant from ANOTHER security generation, issued no
    // later than the one the room recorded, retries for most of the day. Every
    // one of these is refused without rotating; NONE may re-arm the tombstone.
    let elapsed = 0
    for (const hour of [1, 6, 12, 23]) {
      advance(hour * HOUR_MS - elapsed)
      elapsed = hour * HOUR_MS
      await expect(
        lifecycle.reserveEditorLease(
          conn,
          ROOM,
          `stale-security-${hour}`,
          now() + 60_000,
          3,
          1,
          EPOCH,
          NEXT_SECURITY_EPOCH,
          authorizedAt,
        ),
      ).rejects.toMatchObject({ code: 'epoch-mismatch', currentRoomEpoch: rotated })
      // Nothing rotated: a refused reserve leaves the room's generation alone.
      await expect(lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)).resolves.toBe(rotated)
    }

    // Just before the tombstone elapses it is still in force...
    advance(IN_PROCESS_ROOM_EPOCH_TOMBSTONE_TTL_MS - elapsed - 1)
    await expect(lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)).resolves.toBe(rotated)

    // ...and one millisecond later the room is free again, 24 h after the
    // RELEASE rather than 24 h after the last denial.
    advance(2)
    await expect(lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)).resolves.toBeUndefined()
    await expect(
      lifecycle.reserveEditorLease(conn, ROOM, 'lease-after', now() + 60_000, 3, 1, EPOCH, SECURITY_EPOCH, now()),
    ).resolves.toMatchObject({ shouldBootstrap: true })
  })

  it('rotates for a newer security generation and refuses an older one', async () => {
    const { lifecycle, rooms, now } = setup()
    const denyRoom = vi.spyOn(rooms, 'denyRoom')
    const holder = connection('conn-1')
    await enterRoom(lifecycle, holder, now, 'lease-1')

    // An older authorization under a different security epoch proves nothing.
    await expect(
      lifecycle.reserveEditorLease(
        connection('conn-2'),
        ROOM,
        'stale-security',
        now() + 60_000,
        3,
        1,
        EPOCH,
        NEXT_SECURITY_EPOCH,
        now() - 1,
      ),
    ).rejects.toBeInstanceOf(CollaborationRoomEpochMismatchError)
    expect(denyRoom).not.toHaveBeenCalled()

    // A NEWER one revokes the room: every holder is evicted and the epoch
    // rotates to a value no existing grant names.
    await expect(
      lifecycle.reserveEditorLease(
        connection('conn-3'),
        ROOM,
        'fresh-security',
        now() + 60_000,
        3,
        1,
        EPOCH,
        NEXT_SECURITY_EPOCH,
        now() + 1,
      ),
    ).rejects.toBeInstanceOf(CollaborationRoomSecurityRevokedError)
    expect(denyRoom).toHaveBeenCalledWith(ROOM, 'security-revoked')
    await expect(lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)).resolves.toBeUndefined()
    await expect(lifecycle.currentRoomEpoch(ROOM, NEXT_SECURITY_EPOCH)).resolves.toEqual(expect.any(String))
  })

  it('refuses reservations with invalid or elapsed inputs', async () => {
    const { lifecycle, now } = setup()
    const conn = connection('conn-1')

    for (const invalid of [
      [now() - 1, 3, 1, EPOCH, SECURITY_EPOCH, now()],
      [now() + 60_000, 3, -1, EPOCH, SECURITY_EPOCH, now()],
      [now() + 60_000, 3, 1, 'no', SECURITY_EPOCH, now()],
      [now() + 60_000, 3, 1, EPOCH, 'no', now()],
      [now() + 60_000, 3, 1, EPOCH, SECURITY_EPOCH, 0],
    ] as const) {
      await expect(
        lifecycle.reserveEditorLease(
          conn,
          ROOM,
          'lease-invalid',
          invalid[0] as number,
          invalid[1] as 3,
          invalid[2] as number,
          invalid[3] as string,
          invalid[4] as string,
          invalid[5] as number,
        ),
      ).rejects.toMatchObject({ code: 'reservation-expired' })
    }
  })

  it('caps the editor leases one room may hold', async () => {
    const { lifecycle, now } = setup()
    for (let index = 0; index < 64; index += 1) {
      await lifecycle.reserveEditorLease(
        connection(`conn-${index}`),
        ROOM,
        `lease-${index}`,
        now() + 60_000,
        3,
        1,
        EPOCH,
        SECURITY_EPOCH,
        now(),
      )
    }

    await expect(
      lifecycle.reserveEditorLease(
        connection('conn-overflow'),
        ROOM,
        'lease-overflow',
        now() + 60_000,
        3,
        1,
        EPOCH,
        SECURITY_EPOCH,
        now(),
      ),
    ).rejects.toMatchObject({ code: 'room-limit' })
  })

  it('answers the C2 responder question from local leases alone', async () => {
    const { lifecycle, now } = setup()
    const first = connection('conn-1')
    const second = connection('conn-2')

    await enterRoom(lifecycle, first, now, 'lease-1')
    // Its own activated lease is not another responder.
    await expect(lifecycle.hasOtherActivatedEditorLease(first, ROOM)).resolves.toBe(false)

    // A merely RESERVED peer cannot answer a full-state retry either.
    await lifecycle.reserveEditorLease(second, ROOM, 'lease-2', now() + 60_000, 3, 1, EPOCH, SECURITY_EPOCH, now())
    await expect(lifecycle.hasOtherActivatedEditorLease(first, ROOM)).resolves.toBe(false)

    await lifecycle.activateEditorLease(
      second,
      ROOM,
      'lease-2',
      now() + 60_000,
      3,
      1,
      undefined,
      EPOCH,
      SECURITY_EPOCH,
      now(),
    )
    await expect(lifecycle.hasOtherActivatedEditorLease(first, ROOM)).resolves.toBe(true)
    await expect(lifecycle.hasOtherActivatedEditorLease(second, 'another-room')).resolves.toBe(false)
  })

  it('grants one Yjs responder per state request until the claim expires', async () => {
    const { lifecycle, now, advance } = setup()
    const first = connection('conn-1')
    const second = connection('conn-2')
    await enterRoom(lifecycle, first, now, 'lease-1')
    await enterRoom(lifecycle, second, now, 'lease-2')

    const granted = await lifecycle.claimYjsResponse(first, ROOM, 'state-request-1', 'lease-1')
    expect(granted).toBe(now() + YJS_RESPONSE_CLAIM_TTL_MS)
    await expect(lifecycle.claimYjsResponse(second, ROOM, 'state-request-1', 'lease-2')).resolves.toBeUndefined()
    // A different request is a different claim.
    await expect(lifecycle.claimYjsResponse(second, ROOM, 'state-request-2', 'lease-2')).resolves.toEqual(
      expect.any(Number),
    )

    advance(YJS_RESPONSE_CLAIM_TTL_MS + 1)
    await expect(lifecycle.claimYjsResponse(second, ROOM, 'state-request-1', 'lease-2')).resolves.toEqual(
      expect.any(Number),
    )

    // An unknown or unactivated lease never claims.
    await expect(lifecycle.claimYjsResponse(first, ROOM, 'state-request-3', 'no-such-lease')).resolves.toBeUndefined()
  })

  it('broadcasts presence join and leave to the room without a relay', async () => {
    const { lifecycle, rooms, now, advance } = setup()
    const broadcast = vi.spyOn(rooms, 'broadcastAll').mockReturnValue(1)
    const conn = connection('conn-1')
    await enterRoom(lifecycle, conn, now, 'lease-1')

    await lifecycle.heartbeatPresence(conn, ROOM, 'lease-1', EPOCH, 42)
    expect(JSON.parse(broadcast.mock.calls.at(-1)![1])).toMatchObject({
      t: 'room-presence',
      room: ROOM,
      action: 'joined',
      clientId: 42,
      userUuid: 'user-conn-1',
    })

    // A beat that arrives at once is not an amplifier: it refreshes without re-announcing.
    const announced = JSON.parse(broadcast.mock.calls.at(-1)![1]) as { presenceId: string }
    await lifecycle.heartbeatPresence(conn, ROOM, 'lease-1', EPOCH, 42)
    expect(broadcast).toHaveBeenCalledTimes(1)

    // A client keeps a peer only for the TTL of the last `joined` frame it saw, so a beat
    // that told the room nothing let every client time every peer out one TTL after it
    // joined. A later beat therefore re-announces the SAME presence, with the TTL.
    advance(COLLABORATION_PRESENCE_REANNOUNCE_INTERVAL_MS)
    await lifecycle.heartbeatPresence(conn, ROOM, 'lease-1', EPOCH, 42)
    expect(broadcast).toHaveBeenCalledTimes(2)
    expect(JSON.parse(broadcast.mock.calls.at(-1)![1])).toEqual({
      t: 'room-presence',
      room: ROOM,
      roomEpoch: EPOCH,
      protocolVersion: 3,
      action: 'joined',
      presenceId: announced.presenceId,
      userUuid: 'user-conn-1',
      clientId: 42,
      ttlMilliseconds: COLLABORATION_PRESENCE_TTL_MS,
    })
    // Three announcements must fit inside every TTL window, or one late beat expires a live peer.
    expect(COLLABORATION_PRESENCE_REANNOUNCE_INTERVAL_MS * 3).toBeLessThan(COLLABORATION_PRESENCE_TTL_MS)

    // The same lease may not change its client identity mid-flight.
    await expect(lifecycle.heartbeatPresence(conn, ROOM, 'lease-1', EPOCH, 43)).rejects.toMatchObject({
      code: 'incompatible-protocol',
    })

    await lifecycle.releaseLease(conn, ROOM, 'lease-1', 'clean-leave')
    expect(JSON.parse(broadcast.mock.calls.at(-1)![1])).toMatchObject({
      t: 'room-presence',
      action: 'left',
      reason: 'clean-leave',
    })

    // Presence requires a live activated lease under the room's epoch.
    await expect(lifecycle.heartbeatPresence(conn, ROOM, 'lease-1', EPOCH, 42)).rejects.toBeInstanceOf(
      CollaborationRoomEpochMismatchError,
    )
  })

  it('evicts elapsed leases on the heartbeat sweep and rotates the room', async () => {
    const { lifecycle, now, advance } = setup()
    const conn = connection('conn-1')
    await enterRoom(lifecycle, conn, now, 'lease-1')

    advance(120_000)
    await lifecycle.refreshLeases()

    const rotated = await lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)
    expect(rotated).not.toBe(EPOCH)
    // The lease is gone, so a claim against it no longer answers.
    await expect(lifecycle.claimYjsResponse(conn, ROOM, 'state-request-1', 'lease-1')).resolves.toBeUndefined()
  })

  it('keeps a live lease across the heartbeat sweep', async () => {
    const { lifecycle, now, advance } = setup()
    const conn = connection('conn-1')
    await enterRoom(lifecycle, conn, now, 'lease-1')

    advance(1_000)
    await lifecycle.refreshLeases()

    await expect(lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)).resolves.toBe(EPOCH)
    await expect(lifecycle.hasOtherActivatedEditorLease(connection('conn-2'), ROOM)).resolves.toBe(true)
  })

  it('releases every lease a closing connection holds', async () => {
    const { lifecycle, now } = setup()
    const conn = connection('conn-1')
    await enterRoom(lifecycle, conn, now, 'lease-1')
    await enterRoom(lifecycle, conn, now, 'lease-2', EPOCH, 'second-room')

    await lifecycle.releaseAll(conn)

    expect(await lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)).not.toBe(EPOCH)
    expect(await lifecycle.currentRoomEpoch('second-room', SECURITY_EPOCH)).not.toBe(EPOCH)
    // Releasing an unknown lease is a no-op, not a throw.
    await expect(lifecycle.releaseLease(conn, ROOM, 'never-reserved')).resolves.toBeUndefined()
  })

  it('publishes nothing while attached and denies everything once stopped', async () => {
    const { lifecycle, rooms, now } = setup()
    const denyAll = vi.spyOn(rooms, 'denyAllRooms')
    const conn = connection('conn-1')
    await enterRoom(lifecycle, conn, now, 'lease-1')

    // The local broadcast already happened in handleRelayFrame; there is
    // nothing to relay, and the caller's ordered chain must not see an error.
    await expect(lifecycle.publish({ t: 'room-sync', room: ROOM })).resolves.toBeUndefined()

    await lifecycle.stop()
    expect(lifecycle.isRelayHealthy()).toBe(false)
    expect(denyAll).toHaveBeenCalledWith('relay-unhealthy')
    await expect(lifecycle.publish({ t: 'room-sync', room: ROOM })).rejects.toMatchObject({ code: 'relay-unhealthy' })
    await expect(
      lifecycle.reserveEditorLease(conn, ROOM, 'lease-2', now() + 60_000, 3, 1, EPOCH, SECURITY_EPOCH, now()),
    ).rejects.toMatchObject({ code: 'relay-unhealthy' })
    await expect(
      lifecycle.activateEditorLease(conn, ROOM, 'lease-1', now() + 60_000, 3, 1, undefined, EPOCH, SECURITY_EPOCH),
    ).rejects.toMatchObject({ code: 'relay-unhealthy' })
    await expect(lifecycle.heartbeatPresence(conn, ROOM, 'lease-1', EPOCH, 1)).rejects.toMatchObject({
      code: 'relay-unhealthy',
    })
    await expect(lifecycle.claimYjsResponse(conn, ROOM, 'state-request-1', 'lease-1')).rejects.toMatchObject({
      code: 'relay-unhealthy',
    })
    // Stopping twice is idempotent.
    await expect(lifecycle.stop()).resolves.toBeUndefined()
  })

  it('logs a denial with its cause code and nothing else', async () => {
    const { lifecycle, logger, now } = setup()
    const conn = connection('conn-1')
    await enterRoom(lifecycle, conn, now, 'lease-1')
    await lifecycle.releaseLease(conn, ROOM, 'lease-1', 'clean-leave')

    await expect(
      lifecycle.reserveEditorLease(conn, ROOM, 'lease-2', now() + 60_000, 3, 1, EPOCH, SECURITY_EPOCH, now()),
    ).rejects.toBeInstanceOf(CollaborationRoomEpochMismatchError)

    expect(logger.warn).toHaveBeenCalledWith('[collab-local] lease reservation denied {"cause":"epoch-mismatch"}', {
      cause: 'epoch-mismatch',
    })
  })

  /**
   * The revocation window for an ALREADY-JOINED member who loses access is the
   * lease's own expiry -- the collaboration capability `exp`, 300 s by default
   * and at most 900 s. Nothing revokes proactively: a `collaborationSecurityEpoch`
   * change is only noticed at the next reserve. That bound is only hard because a
   * presence heartbeat refreshes PRESENCE and not the lease. Were that ever to
   * change, the window would become unbounded for as long as a removed member
   * keeps heartbeating, and every other test here would still pass.
   */
  it('refreshes presence without extending the editor lease, so the revocation window stays bounded', async () => {
    vi.useFakeTimers()
    try {
      const rooms = new RoomRegistry<FakeSocket>()
      const logger = makeLogger()
      // The default clock is Date.now, which vitest's fake timers mock, so the
      // lifecycle's clock and its presence-expiry timer advance together.
      const lifecycle = new InProcessCollaborationLifecycle<FakeSocket>(rooms, logger)
      const holder = connection('revoked-member')
      const bystander = connection('bystander')
      // Membership is how `broadcastAll` reaches a socket. It is joined with no
      // expiry of its own so the socket stays observable past the lease deadline.
      expect(rooms.join(ROOM, holder).joined).toBe(true)

      // A capability lifetime, kept under the 300 s default so the test need not
      // sit through one. Presence TTL is 45 s, so heartbeats land every 40 s.
      const leaseWindowMs = 120_000
      const heartbeatIntervalMs = 40_000
      const leaseExpiresAt = Date.now() + leaseWindowMs
      const reservation = await lifecycle.reserveEditorLease(
        holder,
        ROOM,
        'revoked-lease',
        leaseExpiresAt,
        3,
        1,
        EPOCH,
        SECURITY_EPOCH,
        Date.now(),
      )
      await lifecycle.activateEditorLease(
        holder,
        ROOM,
        'revoked-lease',
        leaseExpiresAt,
        3,
        1,
        reservation.bootstrapChallenge,
        EPOCH,
        SECURITY_EPOCH,
        Date.now(),
      )
      // Precondition: an activated lease exists, so "no lease" cannot be what
      // the expiry assertions below are observing.
      await expect(lifecycle.hasOtherActivatedEditorLease(bystander, ROOM)).resolves.toBe(true)

      await lifecycle.heartbeatPresence(holder, ROOM, 'revoked-lease', EPOCH, 7)
      expect(presenceEvents(holder)).toEqual([{ action: 'joined' }])

      await vi.advanceTimersByTimeAsync(heartbeatIntervalMs)
      await lifecycle.heartbeatPresence(holder, ROOM, 'revoked-lease', EPOCH, 7)
      // Each later beat re-announces the presence (a `joined`), which is what keeps a
      // peer's client from timing it out; what must never appear here is a `left`.
      // Precondition: the heartbeat did something OBSERVABLE. Presence would have
      // expired 45 s after the first one, and the reaper has now run past that
      // deadline; no `heartbeat-timeout` means the presence TTL really moved, so
      // this is not a test passing against a heartbeat that no-ops.
      await vi.advanceTimersByTimeAsync(10_000)
      expect(presenceEvents(holder)).toEqual([{ action: 'joined' }, { action: 'joined' }])

      await vi.advanceTimersByTimeAsync(heartbeatIntervalMs - 10_000)
      await lifecycle.heartbeatPresence(holder, ROOM, 'revoked-lease', EPOCH, 7)
      expect(presenceEvents(holder)).toEqual([{ action: 'joined' }, { action: 'joined' }, { action: 'joined' }])

      // One millisecond before the lease's ORIGINAL deadline it is still live --
      // three heartbeats in, the expiry has not moved backwards either.
      await vi.advanceTimersByTimeAsync(leaseExpiresAt - 1 - Date.now())
      expect(Date.now()).toBe(leaseExpiresAt - 1)
      await expect(lifecycle.hasOtherActivatedEditorLease(bystander, ROOM)).resolves.toBe(true)

      // At that exact deadline it is gone. The three heartbeats bought the lease
      // nothing: the window a removed member keeps relaying in is the capability
      // `exp` and no longer.
      await vi.advanceTimersByTimeAsync(1)
      expect(Date.now()).toBe(leaseExpiresAt)
      await expect(lifecycle.hasOtherActivatedEditorLease(bystander, ROOM)).resolves.toBe(false)
      // And the sweep really evicts it rather than merely reporting it dead --
      // presence is still live (its own deadline is 125 s), so the terminal
      // event names the eviction.
      await lifecycle.refreshLeases()
      expect(presenceEvents(holder)).toEqual([
        { action: 'joined' },
        { action: 'joined' },
        { action: 'joined' },
        { action: 'left', reason: 'revoked' },
      ])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('unexpected disconnect grace', () => {
  it('guards the lineage without retaining authority, and accepts the returning document as a follower', async () => {
    const { lifecycle, now } = setup()
    const owner = connection('grace-owner')
    const peer = connection('new-peer')
    await enterRoom(lifecycle, owner, now, 'initial')
    await lifecycle.releaseAll(owner, true)
    await expect(lifecycle.hasOtherActivatedEditorLease(peer, ROOM)).resolves.toBe(false)
    await expect(enterRoom(lifecycle, peer, now, 'new-peer')).resolves.toEqual({ shouldBootstrap: false })
    await lifecycle.releaseAll(peer)
    await expect(enterRoom(lifecycle, connection('returning-owner'), now, 'resume')).resolves.toEqual({
      shouldBootstrap: false,
    })
    await lifecycle.stop()
  })

  it('explicit eviction cancels disconnect grace immediately', async () => {
    const { lifecycle, now } = setup()
    const owner = connection('grace-evicted')
    await enterRoom(lifecycle, owner, now, 'initial')
    await lifecycle.releaseAll(owner, true)
    await lifecycle.releaseAll(owner)
    expect(await lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)).not.toBe(EPOCH)
    await lifecycle.stop()
  })

  it('rotates before fresh text bootstrap once disconnected grace expires', async () => {
    const { lifecycle, now, advance } = setup()
    const owner = connection('grace-expiry')
    await enterRoom(lifecycle, owner, now, 'initial')
    await lifecycle.releaseAll(owner, true)
    advance(30_001)
    await expect(enterRoom(lifecycle, connection('fresh'), now, 'fresh')).rejects.toBeInstanceOf(
      CollaborationRoomEpochMismatchError,
    )
    const epoch = await lifecycle.currentRoomEpoch(ROOM, SECURITY_EPOCH)
    await expect(enterRoom(lifecycle, connection('fresh'), now, 'fresh', epoch)).resolves.toEqual({
      shouldBootstrap: true,
    })
    await lifecycle.stop()
  })
})

it('bounds heartbeat work across 1024 independent editors and preserves staggered presence deadlines', async () => {
  vi.useFakeTimers()
  const { lifecycle, rooms, advance, now } = setup()
  const count = 1024
  const editors = Array.from({ length: count }, (_, i) => connection(String(i)))
  const beat = (i: number) => lifecycle.heartbeatPresence(editors[i], String(i), 'lease', EPOCH, i)
  try {
    for (const [i, conn] of editors.entries()) {
      await enterRoom(lifecycle, conn, now, 'lease', EPOCH, String(i))
      await beat(i)
    }
    const leases = lifecycle['leases']
    const scans = vi.spyOn(leases, 'entries')
    const scoped = vi.spyOn(leases, 'inRoom')
    await lifecycle.refreshLeases()
    // One outer pass plus one lease per room, formerly count + count ** 2.
    expect(scans).toHaveBeenCalledTimes(1)
    expect(scoped.mock.results.reduce((n, result) => n + result.value.length, 0)).toBe(count)
    const presenceScans = vi.spyOn(lifecycle['presences'], 'values')
    const timer = vi.spyOn(globalThis, 'setTimeout')
    advance(1000)
    await vi.advanceTimersByTimeAsync(1000)
    for (let i = 1; i < count; i++) {
      await beat(i)
    }
    expect(presenceScans).not.toHaveBeenCalled()
    expect(timer).not.toHaveBeenCalled()
    const broadcast = vi.spyOn(rooms, 'broadcastAll')
    advance(COLLABORATION_PRESENCE_TTL_MS - 1000)
    await vi.advanceTimersByTimeAsync(COLLABORATION_PRESENCE_TTL_MS - 1000)
    expect(broadcast).toHaveBeenCalledTimes(1)
    expect(broadcast.mock.calls[0][0]).toBe('0')
    advance(1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(broadcast).toHaveBeenCalledTimes(count)
    expect(lifecycle['presences'].size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.restoreAllMocks()
    await lifecycle.stop()
    vi.useRealTimers()
  }
})
