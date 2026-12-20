import { AdminNotice } from './AdminNotice'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import type { WebApplication } from '@/Application/WebApplication'
import type { SessionListEntry } from '@standardrednotes/responses'
import { isErrorResponse } from '@standardrednotes/snjs'
import { useEffect, useState } from 'react'
import Button from '@/Components/Button/Button'
import {
  countSessionDevices,
  presentActivity,
  presentSessionActivity,
} from '@/Components/SessionsModal/sessionPresentation'
import { useSessionCopy } from '@/Components/SessionsModal/useSessionCopy'

const AdminUserSessions = ({
  application,
  userUuid,
  noteIfForbidden,
  refreshRevision = 0,
}: {
  application: WebApplication
  userUuid: string
  noteIfForbidden: (response: { status?: number }) => void
  refreshRevision?: number
}) => {
  const { t, formatActivity, formatDate, deviceLabel } = useSessionCopy()
  const [snapshot, setSnapshot] = useState<{ userUuid: string; sessions: SessionListEntry[]; receivedAt: number }>()
  const [refresh, setRefresh] = useState(0)
  const [now, setNow] = useState(Date.now())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(false)
    void (async () => {
      try {
        const response = await application.legacyApi.getAdminUserSessions(userUuid)
        if (cancelled) {
          return
        }
        noteIfForbidden(response)
        if (isErrorResponse(response) || !Array.isArray(response.data)) {
          setSnapshot(undefined)
          setError(true)
          return
        }
        const receivedAt = Date.now()
        setSnapshot({ userUuid, sessions: response.data, receivedAt })
        setNow(receivedAt)
      } catch {
        if (!cancelled) {
          setSnapshot(undefined)
          setError(true)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [application, userUuid, refresh, refreshRevision, noteIfForbidden])
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  const sessions = snapshot?.userUuid === userUuid ? snapshot.sessions : undefined
  const receivedAt = snapshot?.receivedAt ?? now
  const activeDevices = new Set(
    (sessions ?? []).flatMap((session) =>
      (session.devices ?? [])
        .filter(
          (device) =>
            presentActivity({ ...device, activity_checked_at: session.activity_checked_at }, now, receivedAt).active,
        )
        .map((device) => device.device_id),
    ),
  ).size
  return (
    <section aria-label={t('sessionTitle')} className="border-border my-4 border-b pb-4">
      <div className="flex items-center justify-between gap-2">
        <h3 data-settings-section="" className="font-semibold">
          {t('sessionTitle')}
        </h3>
        <Button small label={t('sessionRefresh')} disabled={loading} onClick={() => setRefresh((value) => value + 1)} />
      </div>
      <p className="text-passive-1 mt-1 text-xs">{t('sessionActivityHelp')}</p>
      {loading && <SkeletonList count={4} label={t('sessionLoading')} />}
      <AdminNotice message={error ? t('sessionLoadError') : null} />
      {sessions && (
        <>
          <p className="mt-2 text-xs">
            {t('sessionCount', { count: sessions.length })} ·{' '}
            {t('sessionDeviceCount', { count: countSessionDevices(sessions) })} ·{' '}
            {t('sessionActiveCount', { count: activeDevices })}
          </p>
          {!sessions.length && <p>{t('sessionEmpty')}</p>}
          <ul className="divide-border mt-2 divide-y text-xs">
            {sessions.map((session, index) => {
              const activity = presentSessionActivity(session, now, receivedAt)
              const activityCopy = formatActivity(activity)
              const deviceName = deviceLabel(session)
              const devices = session.devices
              const deviceCount =
                devices === undefined
                  ? t('sessionProfilesNotReported')
                  : t('sessionProfileCount', { count: devices.length })
              return (
                <li key={session.uuid} className="py-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <details className="min-w-0 flex-1">
                      <summary
                        className="cursor-pointer list-inside truncate font-medium"
                        aria-label={t('sessionDetailsAria', { index: index + 1, device: deviceName })}
                      >
                        {deviceName}
                        {session.current && <> · {t('sessionCurrent')}</>}
                      </summary>
                      <div className="text-passive-1 mt-2 space-y-1 ps-3">
                        <p>
                          {t('sessionSignedIn', { time: formatDate(session.created_at) })} ·{' '}
                          {t('sessionExpires', { time: formatDate(session.refresh_expiration) })}
                        </p>
                        {session.ip_address && <p>{t('sessionIp', { address: session.ip_address })}</p>}
                        {devices === undefined ? (
                          <p>{t('sessionDeviceInfoMissing')}</p>
                        ) : devices.length === 0 ? (
                          <p>{t('sessionDeviceInfoEmpty')}</p>
                        ) : (
                          <ul aria-label={t('sessionObservedProfiles', { index: index + 1 })}>
                            {devices.map((device, deviceIndex) => {
                              const status = formatActivity(
                                presentActivity(
                                  { ...device, activity_checked_at: session.activity_checked_at },
                                  now,
                                  receivedAt,
                                ),
                              )
                              return (
                                <li key={device.device_id}>
                                  {t('sessionProfile', { index: deviceIndex + 1 })} · {status.status} ·{' '}
                                  {status.lastSeen}
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                    </details>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 ${activity.active ? 'bg-info text-info-contrast' : 'bg-contrast text-passive-1'}`}
                    >
                      {activityCopy.status}
                    </span>
                    <span className="text-passive-1">{activityCopy.lastSeen}</span>
                    <span className="text-passive-1" aria-label={t('sessionObservedProfiles', { index: index + 1 })}>
                      {deviceCount}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}

export default AdminUserSessions
