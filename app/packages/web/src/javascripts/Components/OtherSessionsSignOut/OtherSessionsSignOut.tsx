import { useCallback, useRef, useState } from 'react'
import { DialogDescription, DialogHeading } from '@ariakit/react'
import { useTranslation } from 'react-i18next'
import { API_MESSAGE_GENERIC_SYNC_FAIL } from '@standardnotes/services'
import { WebApplication } from '@/Application/WebApplication'
import i18n from '@/Internationalization/i18n'
import { observer } from 'mobx-react-lite'
import Button from '@/Components/Button/Button'
import Icon from '../Icon/Icon'
import AlertDialog from '../AlertDialog/AlertDialog'

type Props = {
  application: WebApplication
}

type SignOutError =
  | { kind: 'incomplete'; revoked: number; requested: number; failed: number }
  | { kind: 'rejected'; detail: string }
  | { kind: 'unreachable' }
  | { kind: 'failed' }

const ConfirmOtherSessionsSignOut = observer(({ application }: Props) => {
  const { t } = useTranslation(['settings', 'common'])
  const cancelRef = useRef<HTMLButtonElement>(null)
  const [isRevoking, setIsRevoking] = useState(false)
  const [signOutError, setSignOutError] = useState<SignOutError>()

  const closeDialog = useCallback(() => {
    application.accountMenuController.setOtherSessionsSignOut(false)
  }, [application])

  const dismissDialog = useCallback(() => {
    if (!isRevoking) {
      closeDialog()
    }
  }, [closeDialog, isRevoking])

  const confirm = useCallback(async () => {
    setSignOutError(undefined)
    setIsRevoking(true)

    try {
      const result = await application.revokeAllOtherSessions()

      if (result.failures.length > 0) {
        setSignOutError({
          kind: 'incomplete',
          requested: result.requestedSessionIds.length,
          revoked: result.revokedSessionIds.length,
          failed: result.failures.length,
        })
        setIsRevoking(false)
        return
      }

      setIsRevoking(false)
      closeDialog()
      const message = i18n.t(
        result.requestedSessionIds.length === 0 ? 'settings:otherSessionsEmpty' : 'settings:otherSessionsSuccess',
      )
      application.alerts.alert(message, undefined, i18n.t('settings:accountRecoveryFinish')).catch(console.error)
    } catch (error) {
      if (error instanceof Error && error.message) {
        setSignOutError(
          error.message === API_MESSAGE_GENERIC_SYNC_FAIL
            ? { kind: 'unreachable' }
            : { kind: 'rejected', detail: error.message },
        )
      } else {
        setSignOutError({ kind: 'failed' })
      }
      setIsRevoking(false)
    }
  }, [application, closeDialog])

  let errorMessage: string | undefined
  if (signOutError?.kind === 'incomplete') {
    errorMessage = t(signOutError.revoked === 0 ? 'otherSessionsNoneEnded' : 'otherSessionsPartial', {
      requested: signOutError.requested,
      revoked: signOutError.revoked,
      failed: signOutError.failed,
    })
  } else if (signOutError?.kind === 'rejected') {
    errorMessage = t('otherSessionsFailedDetail', { detail: signOutError.detail })
  } else if (signOutError) {
    errorMessage = t(signOutError.kind === 'unreachable' ? 'otherSessionsUnreachable' : 'otherSessionsFailed')
  }

  return (
    <AlertDialog closeDialog={dismissDialog}>
      <div className="flex items-center justify-between gap-3 text-lg font-bold">
        <DialogHeading>{t('otherSessionsTitle')}</DialogHeading>
        <button
          aria-label={t('common:close')}
          className="hover:bg-contrast rounded p-1 font-bold"
          disabled={isRevoking}
          onClick={dismissDialog}
        >
          <Icon type="close" />
        </button>
      </div>
      <div className="sk-panel-row">
        <DialogDescription className="text-foreground text-base lg:text-sm">{t('otherSessionsHelp')}</DialogDescription>
      </div>
      {errorMessage && (
        <p className="text-danger mt-3 text-sm" role="alert">
          {errorMessage}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button ref={cancelRef} disabled={isRevoking} onClick={dismissDialog}>
          {t('common:cancel')}
        </Button>
        <Button primary colorStyle="danger" disabled={isRevoking} onClick={confirm}>
          <span aria-live="polite">{t(isRevoking ? 'otherSessionsEnding' : 'otherSessionsEnd')}</span>
        </Button>
      </div>
    </AlertDialog>
  )
})

ConfirmOtherSessionsSignOut.displayName = 'ConfirmOtherSessionsSignOut'

const OtherSessionsSignOutContainer = (props: Props) => {
  if (!props.application.accountMenuController.otherSessionsSignOut) {
    return null
  }
  return <ConfirmOtherSessionsSignOut {...props} />
}

export default observer(OtherSessionsSignOutContainer)
