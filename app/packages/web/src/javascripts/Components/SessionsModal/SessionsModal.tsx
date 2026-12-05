import {
  SNApplication,
  UuidString,
  SessionListEntry,
  isErrorResponse,
  getErrorFromErrorResponse,
} from '@standardnotes/snjs'
import { FunctionComponent, useState, useEffect, useRef, useMemo } from 'react'
import { WebApplication } from '@/Application/WebApplication'
import { observer } from 'mobx-react-lite'
import Spinner from '@/Components/Spinner/Spinner'
import Button from '@/Components/Button/Button'
import Icon from '../Icon/Icon'
import Modal, { ModalAction } from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import AlertDialog from '../AlertDialog/AlertDialog'
import { countSessionDevices, presentActivity, presentSessionActivity } from './sessionPresentation'
import { useSessionCopy } from './useSessionCopy'

type Session = SessionListEntry & {
  revoking?: true
}

type SessionError = { detail: string } | { key: 'sessionLoadError' | 'sessionRevokeError' }

function useSessions(
  application: SNApplication,
): [Session[], () => void, boolean, (uuid: UuidString) => Promise<void>, SessionError | undefined, number] {
  const [sessions, setSessions] = useState<Session[]>([])
  const [lastRefreshDate, setLastRefreshDate] = useState(Date.now())
  const [refreshing, setRefreshing] = useState(true)
  const [error, setError] = useState<SessionError>()
  const [receivedAt, setReceivedAt] = useState(Date.now())

  useEffect(() => {
    ;(async () => {
      setRefreshing(true)

      const response = await application.getSessions()
      if (isErrorResponse(response)) {
        const detail = response.data?.error?.message
        setError(detail ? { detail } : { key: 'sessionLoadError' })
      } else {
        const sessions = response.data as SessionListEntry[]
        setSessions(sessions)
        setReceivedAt(Date.now())
        setError(undefined)
      }

      setRefreshing(false)
    })().catch(() => {
      setError({ key: 'sessionLoadError' })
      setRefreshing(false)
    })
  }, [application, lastRefreshDate])

  function refresh() {
    setLastRefreshDate((previous) => previous + 1)
  }

  async function revokeSession(uuid: UuidString) {
    const sessionsBeforeRevoke = sessions

    const responsePromise = Promise.resolve()
      .then(() => application.revokeSession(uuid))
      .catch(() => {
        setError({ key: 'sessionRevokeError' })
        return undefined
      })

    const sessionsDuringRevoke = sessions.slice()
    const toRemoveIndex = sessions.findIndex((session) => session.uuid === uuid)
    sessionsDuringRevoke[toRemoveIndex] = {
      ...sessionsDuringRevoke[toRemoveIndex],
      revoking: true,
    }
    setSessions(sessionsDuringRevoke)

    const response = await responsePromise
    if (!response) {
      setSessions(sessionsBeforeRevoke)
    } else if (isErrorResponse(response)) {
      const detail = getErrorFromErrorResponse(response).message
      setError(detail ? { detail } : { key: 'sessionRevokeError' })

      setSessions(sessionsBeforeRevoke)
    } else {
      setSessions(response.data)
      setReceivedAt(Date.now())
    }
  }

  return [sessions, refresh, refreshing, revokeSession, error, receivedAt]
}

const SessionsModalContent: FunctionComponent<{
  application: WebApplication
}> = ({ application }) => {
  const { t, formatActivity, formatDate, deviceLabel } = useSessionCopy()
  const [sessions, refresh, refreshing, revokeSession, error, receivedAt] = useSessions(application)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  const [confirmRevokingSessionUuid, setRevokingSessionUuid] = useState('')
  const closeRevokeSessionAlert = () => setRevokingSessionUuid('')
  const cancelRevokeRef = useRef<HTMLButtonElement>(null)

  const closeRevokeConfirmationDialog = () => {
    setRevokingSessionUuid('')
  }

  const sessionModalActions = useMemo(
    (): ModalAction[] => [
      {
        label: t('common:close'),
        onClick: application.closeSessionsModal,
        type: 'cancel',
        mobileSlot: 'left',
      },
      {
        label: t('sessionRefresh'),
        onClick: refresh,
        type: 'primary',
        mobileSlot: 'right',
      },
    ],
    [refresh, application.closeSessionsModal, t],
  )

  return (
    <>
      <Modal title={t('sessionTitle')} close={application.closeSessionsModal} actions={sessionModalActions}>
        <div className="px-4 py-4">
          <p>{t('sessionActivityHelp')}</p>
          {refreshing ? (
            <div className="flex items-center gap-2">
              <Spinner className="h-3 w-3" />
              <h2 className="sk-p sessions-modal-refreshing">{t('sessionLoading')}</h2>
            </div>
          ) : (
            <>
              {error && (
                <div role="alert" className="sk-p bold">
                  {'detail' in error ? error.detail : t(error.key)}
                </div>
              )}
              {sessions.length > 0 && (
                <>
                  <p className="my-3 font-semibold">
                    {t('sessionCount', { count: sessions.length })} ·{' '}
                    {sessions.every((session) => Array.isArray(session.devices))
                      ? t('sessionDeviceCount', { count: countSessionDevices(sessions) })
                      : t('sessionDeviceInfoMissing')}
                  </p>
                  <ul className="divide-border divide-y">
                    {sessions.map((session) => {
                      const activity = formatActivity(presentSessionActivity(session, now, receivedAt))
                      return (
                        <li key={session.uuid} className="py-3">
                          <h2 className="text-base font-bold">{deviceLabel(session)}</h2>
                          {session.ip_address && <p>{t('sessionIp', { address: session.ip_address })}</p>}
                          <p>{t('sessionSignedIn', { time: formatDate(session.created_at) })}</p>
                          <p>
                            {activity.status} · {activity.lastSeen}
                          </p>
                          {session.refresh_expiration && (
                            <p>{t('sessionExpires', { time: formatDate(session.refresh_expiration) })}</p>
                          )}
                          {session.devices?.length ? (
                            <ul className="my-2 ps-3">
                              {session.devices.map((device, index) => {
                                const activity = formatActivity(
                                  presentActivity(
                                    { ...device, activity_checked_at: session.activity_checked_at },
                                    now,
                                    receivedAt,
                                  ),
                                )
                                return (
                                  <li key={device.device_id}>
                                    {t('sessionProfile', { index: index + 1 })} · {activity.status} ·{' '}
                                    {activity.lastSeen}
                                  </li>
                                )
                              })}
                            </ul>
                          ) : (
                            <p>{t(session.devices ? 'sessionDeviceInfoEmpty' : 'sessionDeviceInfoMissing')}</p>
                          )}
                          {session.current ? (
                            <span className="text-info font-bold">{t('sessionCurrent')}</span>
                          ) : (
                            <Button
                              primary
                              small
                              colorStyle="danger"
                              disabled={session.revoking}
                              onClick={() => setRevokingSessionUuid(session.uuid)}
                            >
                              <span>{t('sessionRevoke')}</span>
                            </Button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      </Modal>
      {confirmRevokingSessionUuid && (
        <AlertDialog closeDialog={closeRevokeConfirmationDialog}>
          <div className="flex items-center justify-between text-lg font-bold">
            {t('sessionRevokeTitle')}
            <button
              aria-label={t('common:close')}
              className="hover:bg-contrast rounded p-1 font-bold"
              onClick={closeRevokeConfirmationDialog}
            >
              <Icon type="close" />
            </button>
          </div>
          <div className="sk-panel-row">
            <p className="text-foreground text-base lg:text-sm">{t('sessionRevokeHelp')}</p>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button ref={cancelRevokeRef} onClick={closeRevokeSessionAlert}>
              <span>{t('common:cancel')}</span>
            </Button>
            <Button
              primary
              colorStyle="danger"
              onClick={() => {
                closeRevokeSessionAlert()
                revokeSession(confirmRevokingSessionUuid).catch(console.error)
              }}
            >
              <span>{t('sessionRevoke')}</span>
            </Button>
          </div>
        </AlertDialog>
      )}
    </>
  )
}

const SessionsModal: FunctionComponent<{
  application: WebApplication
}> = ({ application }) => {
  return (
    <ModalOverlay
      isOpen={application.isSessionsModalVisible}
      close={application.closeSessionsModal}
      className="sessions-modal"
    >
      <SessionsModalContent application={application} />
    </ModalOverlay>
  )
}

export default observer(SessionsModal)
