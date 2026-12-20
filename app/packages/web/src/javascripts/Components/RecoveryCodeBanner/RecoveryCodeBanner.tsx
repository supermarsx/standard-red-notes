import { WebApplication } from '@/Application/WebApplication'
import { ToastType } from '@standardrednotes/toast'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

import Button from '../Button/Button'
import Icon from '../Icon/Icon'
import StyledTooltip from '../StyledTooltip/StyledTooltip'

const RecoveryCodeBanner = ({ application }: { application: WebApplication }) => {
  const { t, i18n } = useTranslation(['auth', 'settings'])
  const [recoveryCode, setRecoveryCode] = useState<string>()
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)

  const onClickShow = async () => {
    if (loading) {
      return
    }
    setLoading(true)
    setFailed(false)
    try {
      const password = await application.challenges.promptForAccountPassword()
      if (!password) {
        return
      }
      const recoveryCodeOrError = await application.getRecoveryCodes.execute({ password })
      if (recoveryCodeOrError.isFailed()) {
        setFailed(true)
        return
      }
      setRecoveryCode(recoveryCodeOrError.getValue())
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="border-border grid grid-cols-1 rounded-md border p-4">
      <div className="flex items-center">
        <Icon className="text-info group-disabled:text-passive-2 -ms-1 me-1 h-5 w-5" type="asterisk" />
        <h1 className="sk-h3 m-0 text-sm font-semibold">{t('mfaRecoveryTitle')}</h1>
      </div>
      <p className="col-start-1 col-end-3 m-0 mt-1 text-sm">{t('mfaRecoveryHelp')}</p>
      {failed && <div role="alert">{t('mfaRecoveryRetrieveFailed')}</div>}
      {!recoveryCode && (
        <Button
          primary
          small
          disabled={loading}
          className="col-start-1 col-end-3 mt-3 justify-self-start"
          onClick={() => void onClickShow()}
        >
          {t(loading ? 'mfaRecoveryLoading' : 'mfaRecoveryShow')}
        </Button>
      )}
      {recoveryCode && (
        <div className="group border-border relative mt-2 rounded border px-3 py-2 text-sm font-semibold">
          <StyledTooltip label={t('settings:accountRecoveryCopyCode')} className="!z-modal">
            <button
              type="button"
              aria-label={t('settings:accountRecoveryCopyCode')}
              className="border-border bg-default hover:bg-contrast absolute end-2 top-2 flex rounded border p-1 opacity-0 group-hover:opacity-100 focus:opacity-100"
              onClick={() => {
                navigator.clipboard.writeText(recoveryCode).then(
                  () => {
                    addLocalizedToast({ type: ToastType.Success }, () => ({
                      message: i18n.t('auth:mfaRecoveryCopied'),
                    }))
                  },
                  (error) => {
                    console.error(error)
                    addLocalizedToast({ type: ToastType.Error }, () => ({
                      message: i18n.t('settings:accountRecoveryCopyFailed'),
                    }))
                  },
                )
              }}
            >
              <Icon type="copy" size="small" />
            </button>
          </StyledTooltip>
          <bdi dir="ltr">{recoveryCode}</bdi>
        </div>
      )}
    </div>
  )
}

export default RecoveryCodeBanner
