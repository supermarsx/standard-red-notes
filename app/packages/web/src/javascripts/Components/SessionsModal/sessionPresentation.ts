import type { SessionListEntry } from '@standardrednotes/responses'

export const SESSION_ACTIVITY_WINDOW_MS = 120_000

type Activity = { last_seen_at?: string | null; active?: boolean; activity_checked_at?: string }

type LastSeen =
  | { kind: 'sessionNotObserved' | 'sessionActivityUnavailable' | 'sessionJustNow' }
  | { kind: 'minutes'; value: number }
  | { kind: 'date'; value: number }

/** Age the server snapshot with elapsed local time, never compare two clocks. */
export function presentActivity(activity: Activity, now: number, receivedAt = now) {
  const seen = activity.last_seen_at ? Date.parse(activity.last_seen_at) : NaN
  const checked = activity.activity_checked_at ? Date.parse(activity.activity_checked_at) : NaN
  const available = Number.isFinite(seen) && Number.isFinite(checked)
  const age = available ? Math.max(0, checked - seen) + Math.max(0, now - receivedAt) : undefined
  const active = activity.active === true && age !== undefined && age <= SESSION_ACTIVITY_WINDOW_MS
  const lastSeen: LastSeen =
    activity.last_seen_at === null
      ? { kind: 'sessionNotObserved' }
      : age === undefined
        ? { kind: 'sessionActivityUnavailable' }
        : age < 60_000
          ? { kind: 'sessionJustNow' }
          : age < 3_600_000
            ? { kind: 'minutes', value: Math.floor(age / 60_000) }
            : { kind: 'date', value: seen }
  return {
    active,
    statusKey: !available ? 'sessionActivityUnavailable' : active ? 'sessionActiveRecently' : 'sessionInactive',
    lastSeen,
  } as const
}

export function presentSessionActivity(session: SessionListEntry, now: number, receivedAt = now) {
  return presentActivity(session, now, receivedAt)
}

export function countSessionDevices(sessions: SessionListEntry[]): number {
  return new Set(sessions.flatMap((session) => session.devices?.map((device) => device.device_id) ?? [])).size
}
