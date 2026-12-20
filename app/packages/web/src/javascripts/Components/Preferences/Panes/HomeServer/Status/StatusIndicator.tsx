import Spinner from '@/Components/Spinner/Spinner'
import { classNames } from '@standardrednotes/utils'

import Icon from '@/Components/Icon/Icon'
import { Status } from './Status'
import { useApplication } from '@/Components/ApplicationProvider'
import { HOME_SERVER_LOCATION_CANCELLED } from '@standardrednotes/services'
import type { HomeServerServiceInterface } from '@standardrednotes/snjs'
import { useEffect, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

type Props = {
  status: Status | undefined
  homeServerService: HomeServerServiceInterface
  className?: string
}

type AccountStatus =
  | { kind: 'homeServer'; email: string }
  | { kind: 'otherServer'; email: string; url?: string }
  | { kind: 'signedOut'; url?: string }

const homeServerErrorKeys = new Map<string, string>([
  ['Home server data location is not set.', 'homeServerErrorLocationUnset'],
  [HOME_SERVER_LOCATION_CANCELLED, 'homeServerErrorNoLocationSelected'],
])

const StatusIndicator = ({ status, className, homeServerService }: Props) => {
  const { t } = useTranslation(['settings', 'auth', 'files'])
  const application = useApplication()
  const [accountStatus, setAccountStatus] = useState<AccountStatus>()

  let statusClassName: string
  let icon: string
  let statusMessage: string | undefined
  let errorDetails: string | undefined
  let diagnostic: string | undefined

  switch (status?.state) {
    case 'online':
      statusClassName = 'bg-success text-success-contrast'
      icon = 'check'
      statusMessage = t('homeServerOnline')
      break
    case 'error': {
      if (status.operation === 'location' && status.details === HOME_SERVER_LOCATION_CANCELLED) {
        statusClassName = 'bg-contrast'
        icon = 'sync'
        statusMessage = t('homeServerErrorNoLocationSelected')
        break
      }
      statusClassName = 'bg-danger text-danger-contrast'
      icon = 'warning'
      statusMessage = t(status.operation === 'location' ? 'homeServerErrorChangeLocation' : 'homeServerOperationError')
      const key = homeServerErrorKeys.get(status.details)
      errorDetails = key ? t(key) : undefined
      diagnostic = key ? undefined : status.details
      break
    }
    default:
      statusClassName = 'bg-contrast'
      icon = 'sync'
      if (status?.state === 'offline') {
        statusMessage = t('auth:offline')
      } else if (status?.state === 'restarting') {
        statusMessage = t(`homeServerAction_${status.action}`)
      }
      break
  }

  useEffect(() => {
    let active = true
    async function updateSignedInStatus() {
      const signedInUser = application.sessions.getUser()
      if (signedInUser && (await application.isUsingHomeServer())) {
        if (active) {
          setAccountStatus({ kind: 'homeServer', email: signedInUser.email })
        }
        return
      }

      const url = await homeServerService.getHomeServerUrl()
      if (active) {
        setAccountStatus(
          signedInUser ? { kind: 'otherServer', email: signedInUser.email, url } : { kind: 'signedOut', url },
        )
      }
    }

    void updateSignedInStatus()
    return () => {
      active = false
    }
  }, [application, homeServerService])

  const onHomeServer = accountStatus?.kind === 'homeServer'
  const accountMessage =
    accountStatus?.kind === 'homeServer' ? (
      <Trans
        t={t}
        i18nKey="homeServerSignedIn"
        values={{ email: accountStatus.email }}
        components={{ account: <bdi /> }}
      />
    ) : accountStatus?.kind === 'otherServer' ? (
      <Trans
        t={t}
        i18nKey="homeServerSignOut"
        values={{ email: accountStatus.email }}
        components={{ account: <bdi /> }}
      />
    ) : (
      t('homeServerSignedOut')
    )

  return (
    <>
      <div className="mt-2.5 flex flex-row items-center">
        <div className="note-status-tooltip-container relative">
          <div
            className={classNames(
              'peer flex h-5 w-5 items-center justify-center rounded-full',
              statusClassName,
              className,
            )}
            aria-hidden="true"
          >
            {status?.state === 'restarting' ? <Spinner className="h-3 w-3" /> : <Icon type={icon} size="small" />}
          </div>
        </div>
        <div role="status">
          <div className="me-3 font-bold">{statusMessage}</div>
          {status?.state === 'online' && status.url && (
            <div className="me-3">
              <Trans
                t={t}
                i18nKey="homeServerOnlineLocation"
                values={{ url: status.url }}
                components={{
                  address: (
                    <a
                      href={status.url}
                      dir="ltr"
                      className="text-info font-bold"
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  ),
                }}
              />
            </div>
          )}
          {status?.state === 'error' && (
            <div className="me-3">
              {status.restartingAfterLocationChange && <div>{t('homeServerAction_starting')}</div>}
              {errorDetails && <div>{errorDetails}</div>}
            </div>
          )}
        </div>
      </div>
      {diagnostic && (
        <details className="ms-8 mt-1 text-sm">
          <summary className="cursor-pointer">{t('files:fileTechnicalDetails')}</summary>
          <div className="break-all">
            <bdi>{diagnostic}</bdi>
          </div>
        </details>
      )}
      {status?.state !== 'restarting' && accountStatus && (
        <div className="mt-2.5 flex flex-row items-center">
          <div className="note-status-tooltip-container relative">
            <div
              className={classNames(
                'peer flex h-5 w-5 items-center justify-center rounded-full',
                onHomeServer ? 'bg-success text-success-contrast' : 'bg-warning text-warning-contrast',
                className,
              )}
              aria-hidden="true"
            >
              <Icon type={onHomeServer ? 'check' : 'warning'} size="small" />
            </div>
          </div>
          <div>
            <div className="me-3">
              {accountMessage}
              {accountStatus.kind !== 'homeServer' && accountStatus.url && (
                <>
                  {' '}
                  <Trans
                    t={t}
                    i18nKey="homeServerSignInAddress"
                    values={{ url: accountStatus.url }}
                    components={{ address: <bdi /> }}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default StatusIndicator
