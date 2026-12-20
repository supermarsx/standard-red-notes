import { useCallback, useEffect, useState } from 'react'
import { isErrorResponse, SessionListEntry } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import Button from '@/Components/Button/Button'
import Spinner from '@/Components/Spinner/Spinner'
import { Text, Title } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { countSessionDevices, presentSessionActivity } from '@/Components/SessionsModal/sessionPresentation'
import { useSessionCopy } from '@/Components/SessionsModal/useSessionCopy'

export default function SessionsAndDevices({ application }: { application: WebApplication }) {
  const { t, formatActivity, deviceLabel } = useSessionCopy()
  const [sessions, setSessions] = useState<SessionListEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [receivedAt, setReceivedAt] = useState(Date.now())
  const [now, setNow] = useState(Date.now())
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await application.getSessions()
      if (isErrorResponse(response) || !Array.isArray(response.data)) {
        setError(true)
      } else {
        setSessions(response.data)
        setReceivedAt(Date.now())
        setNow(Date.now())
        setError(false)
      }
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [application])
  useEffect(() => {
    void load()
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [load])
  const devicesKnown = sessions.every((session) => Array.isArray(session.devices))
  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('sessionTitle')}</Title>
        <Text>{t('sessionAccountHelp')}</Text>
        {loading && (
          <div role="status" className="mt-3 flex items-center gap-2">
            <Spinner className="h-3 w-3" />
            {t('sessionLoading')}
          </div>
        )}
        {error && (
          <p role="alert" className="text-danger mt-3">
            {t('sessionLoadError')}
          </p>
        )}
        {!loading && !error && (
          <>
            <p className="mt-3 font-semibold">
              {t('sessionCount', { count: sessions.length })} ·{' '}
              {devicesKnown
                ? t('sessionDeviceCount', { count: countSessionDevices(sessions) })
                : t('sessionDeviceInfoMissing')}
            </p>
            {sessions.length === 0 && <p>{t('sessionEmpty')}</p>}
            <ul className="divide-border mt-2 divide-y">
              {sessions.map((session) => {
                const activity = formatActivity(presentSessionActivity(session, now, receivedAt))
                return (
                  <li key={session.uuid} className="py-2">
                    <p className="font-semibold">
                      {deviceLabel(session)}
                      {session.current && <> · {t('sessionCurrent')}</>}
                    </p>
                    <p>
                      {activity.status} · {activity.lastSeen}
                    </p>
                  </li>
                )
              })}
            </ul>
          </>
        )}
        <div className="mt-3 flex flex-wrap gap-3">
          <Button label={t('sessionManage')} onClick={() => application.openSessionsModal()} />
          <Button label={t('sessionRefresh')} disabled={loading} onClick={() => void load()} />
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
