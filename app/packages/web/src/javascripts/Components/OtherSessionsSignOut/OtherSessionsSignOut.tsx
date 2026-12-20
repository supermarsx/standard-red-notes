import { useCallback, useRef, useState } from 'react'
import { DialogDescription, DialogHeading } from '@ariakit/react'
import { useTranslation } from 'react-i18next'
import {
  API_MESSAGE_GENERIC_SYNC_FAIL,
  API_MESSAGE_INVALID_SESSION,
  API_MESSAGE_RATE_LIMITED,
} from '@standardrednotes/services'
import { ApiCallError, HttpStatusCode } from '@standardrednotes/snjs'
import { alertDialog } from '@standardrednotes/ui-services'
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
  | { kind: 'http'; status: number }
  | { kind: 'message'; key: string }

function describeSessionListFailure(error: unknown): SignOutError {
  const message = error instanceof Error ? error.message : undefined
  const status = error instanceof ApiCallError ? error.status : undefined
  if (
    status === HttpStatusCode.Unauthorized ||
    status === HttpStatusCode.ExpiredAccessToken ||
    message === API_MESSAGE_INVALID_SESSION
  ) {
    return { kind: 'message', key: 'otherSessionsSignInRequired' }
  }
  if (status === 429 || message === API_MESSAGE_RATE_LIMITED) {
    return { kind: 'message', key: 'auth:signInRateLimited' }
  }
  if (
    message === API_MESSAGE_GENERIC_SYNC_FAIL ||
    message === 'Network request failed' ||
    message === 'Request timed out'
  ) {
    return { kind: 'message', key: 'otherSessionsUnreachable' }
  }
  return status && status >= 400 ? { kind: 'http', status } : { kind: 'message', key: 'otherSessionsFailed' }
}

const ConfirmOtherSessionsSignOut = observer(({ application }: Props) => {
  const { t } = useTranslation(['settings', 'common', 'auth'])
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
      const key =
        result.requestedSessionIds.length === 0 ? 'settings:otherSessionsEmpty' : 'settings:otherSessionsSuccess'
      alertDialog({ text: () => i18n.t(key), closeButtonText: () => i18n.t('settings:accountRecoveryFinish') }).catch(
        console.error,
      )
    } catch (error) {
      setSignOutError(describeSessionListFailure(error))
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
  } else if (signOutError?.kind === 'http') {
    errorMessage = t('otherSessionsFailedDetail', { detail: `HTTP ${signOutError.status}` })
  } else if (signOutError) {
    errorMessage = t(signOutError.key)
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
