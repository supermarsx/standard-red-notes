import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import Spinner from '../Spinner/Spinner'
import Button from '../Button/Button'

export const PreprocessingStep = ({
  application,
  onReady,
}: {
  application: WebApplication
  onReady: (needsConfirmation: boolean) => void
}) => {
  const { t } = useTranslation('settings')
  const [status, setStatus] = useState<'checking' | 'failed' | 'pending-invites'>('checking')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    const check = async () => {
      try {
        const checks = await Promise.allSettled([
          application.sync.sync().then((result) => {
            if (result && (result as { error?: unknown }).error) {
              throw new Error('Password change preflight sync failed')
            }
          }),
          application.asymmetric.downloadAndProcessInboundMessages(),
          application.vaultInvites.downloadInboundInvites(),
        ])
        const failure = checks.find((result) => result.status === 'rejected')
        if (failure) {
          throw failure.reason
        }
        if (active) {
          const pendingInvites = application.vaultInvites.getCachedPendingInviteRecords().length > 0
          if (pendingInvites) {
            setStatus('pending-invites')
          }
          onReady(pendingInvites)
        }
      } catch (error) {
        console.error(error)
        if (active) {
          setStatus('failed')
        }
      }
    }
    void check()
    return () => {
      active = false
    }
  }, [application, attempt, onReady])

  if (status === 'failed') {
    return (
      <div className="flex flex-col gap-3">
        <p role="alert">{t('passwordChangeCheckFailed')}</p>
        <Button
          label={t('brandingRetry')}
          onClick={() => {
            setStatus('checking')
            setAttempt((value) => value + 1)
          }}
        />
      </div>
    )
  }

  if (status === 'pending-invites') {
    return <p>{t('passwordChangePendingInvites')}</p>
  }

  return (
    <div className="flex flex-row items-center gap-3" role="status">
      <Spinner className="h-3 w-3" />
      <p>{t('passwordChangeChecking')}</p>
    </div>
  )
}
