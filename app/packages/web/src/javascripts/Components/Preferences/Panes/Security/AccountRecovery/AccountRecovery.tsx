import { confirmDialog } from '@standardrednotes/ui-services'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { ToastType } from '@standardrednotes/toast'
import { AccountRecoveryStatus } from '@standardrednotes/snjs'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Spinner from '@/Components/Spinner/Spinner'
import DecoratedPasswordInput from '@/Components/Input/DecoratedPasswordInput'
import Checkbox from '@/Components/Checkbox/Checkbox'
import i18n from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

type Props = {
  application: WebApplication
}

const AccountRecovery: FunctionComponent<Props> = ({ application }: Props) => {
  const { t } = useTranslation('settings')
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<AccountRecoveryStatus>('disabled')
  const [busy, setBusy] = useState(false)
  const [password, setPassword] = useState('')
  const [oneTimeCode, setOneTimeCode] = useState('')
  const [confirmedSaved, setConfirmedSaved] = useState(false)

  const refreshStatus = useCallback(async () => {
    setLoading(true)
    try {
      const result = await application.getAccountRecoveryStatus.execute()
      if (result.isFailed()) {
        recoveryToast(ToastType.Error, 'accountRecoveryStatusFailed')
      } else {
        setStatus(result.getValue())
      }
    } catch {
      recoveryToast(ToastType.Error, 'accountRecoveryStatusFailed')
    } finally {
      setLoading(false)
    }
  }, [application])

  useEffect(() => {
    void refreshStatus()
  }, [refreshStatus])

  const handleEnableOrRotate = useCallback(async () => {
    if (!password) {
      recoveryToast(ToastType.Error, 'accountRecoveryPasswordRequired')
      return
    }

    setBusy(true)
    try {
      const result = await application.enableAccountRecovery.execute({ password })
      if (result.isFailed()) {
        showOperationError(result.getError(), 'accountRecoveryEnableFailed')
        return
      }
      setStatus('enabled')
      setPassword('')
      setConfirmedSaved(false)
      setOneTimeCode(result.getValue())
    } catch {
      showOperationError(undefined, 'accountRecoveryEnableFailed')
    } finally {
      setBusy(false)
    }
  }, [application, password])

  const handleDisable = useCallback(async () => {
    if (!password) {
      recoveryToast(ToastType.Error, 'accountRecoveryPasswordRequired')
      return
    }
    const confirmed = await confirmDialog({
      text: () => i18n.t('settings:accountRecoveryDeleteWarning'),
      title: () =>
        i18n.t(
          status === 'legacy' ? 'settings:accountRecoveryDeleteLegacyTitle' : 'settings:accountRecoveryDisableTitle',
        ),
      confirmButtonText: () =>
        i18n.t(status === 'legacy' ? 'settings:accountRecoveryDeleteLegacy' : 'settings:accountRecoveryDisable'),
    })
    if (!confirmed) {
      return
    }

    setBusy(true)
    try {
      const result = await application.disableAccountRecovery.execute({ password })
      if (result.isFailed()) {
        showOperationError(result.getError(), 'accountRecoveryDisableFailed')
        return
      }
      setStatus('disabled')
      setPassword('')
      setOneTimeCode('')
      recoveryToast(ToastType.Success, 'accountRecoveryDisabled')
    } catch {
      showOperationError(undefined, 'accountRecoveryDisableFailed')
    } finally {
      setBusy(false)
    }
  }, [application, password, status])

  const copyCode = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(oneTimeCode)
      recoveryToast(ToastType.Success, 'accountRecoveryCodeCopied')
    } catch {
      recoveryToast(ToastType.Error, 'accountRecoveryCopyFailed')
    }
  }, [oneTimeCode])

  if (oneTimeCode) {
    return (
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('accountRecoverySaveCode')}</Title>
          <div className="border-warning bg-warning-faded mt-3 rounded border border-solid p-3">
            <Subtitle className="text-warning">{t('accountRecoveryCodeShownOnce')}</Subtitle>
            <Text className="mt-1">{t('accountRecoveryCodeWarning')}</Text>
          </div>
          <textarea
            className="border-border bg-default mt-3 min-h-24 w-full resize-y rounded border border-solid p-3 font-mono text-sm"
            readOnly
            value={oneTimeCode}
            dir="ltr"
            aria-label={t('accountRecoveryNewCode')}
          />
          <Button className="mt-2" label={t('accountRecoveryCopyCode')} onClick={() => void copyCode()} />
          <div className="mt-3">
            <Checkbox
              name="account-recovery-code-saved"
              label={t('accountRecoveryCodeSaved')}
              checked={confirmedSaved}
              onChange={() => setConfirmedSaved((value) => !value)}
            />
          </div>
          <Button
            className="mt-3"
            primary
            label={t('accountRecoveryFinish')}
            disabled={!confirmedSaved}
            onClick={() => setOneTimeCode('')}
          />
        </PreferencesSegment>
      </PreferencesGroup>
    )
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('accountRecoveryTitle')}</Title>
        <Text>{t('accountRecoveryDescription')}</Text>
        <div className="border-warning bg-warning-faded mt-4 rounded border border-solid p-3">
          <Subtitle className="text-warning">{t('accountRecoveryRiskTitle')}</Subtitle>
          <Text className="mt-1">{t('accountRecoveryRiskDescription')}</Text>
        </div>
      </PreferencesSegment>

      <HorizontalSeparator classes="my-4" />

      <PreferencesSegment>
        {loading && (
          <div role="status" aria-label={t('common:loading')}>
            <Spinner className="mt-2 h-4 w-4" />
          </div>
        )}

        {!loading && status === 'legacy' && (
          <>
            <Subtitle className="text-warning">{t('accountRecoveryLegacyTitle')}</Subtitle>
            <Text className="mb-3">{t('accountRecoveryLegacyDescription')}</Text>
            <DecoratedPasswordInput
              className={{ container: 'mb-3' }}
              value={password}
              onChange={setPassword}
              placeholder={t('accountRecoveryPassword')}
              aria-label={t('accountRecoveryPassword')}
              disabled={busy}
            />
            <Button
              label={t('accountRecoveryDeleteLegacy')}
              disabled={busy || !password}
              onClick={() => void handleDisable()}
            />
          </>
        )}

        {!loading && status !== 'legacy' && (
          <>
            <Subtitle>{t(status === 'enabled' ? 'accountRecoveryEnabled' : 'accountRecoveryDisabled')}</Subtitle>
            <Text className="mb-3">
              {t(status === 'enabled' ? 'accountRecoveryReplaceWarning' : 'accountRecoveryEnableInstructions')}
            </Text>
            <DecoratedPasswordInput
              className={{ container: 'mb-3' }}
              value={password}
              onChange={setPassword}
              placeholder={t('accountRecoveryPassword')}
              aria-label={t('accountRecoveryPassword')}
              disabled={busy}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                primary
                label={t(status === 'enabled' ? 'accountRecoveryReplaceCode' : 'accountRecoveryEnable')}
                disabled={busy || !password}
                onClick={() => void handleEnableOrRotate()}
              />
              {status === 'enabled' && (
                <Button label={t('accountRecoveryDisable')} disabled={busy} onClick={() => void handleDisable()} />
              )}
            </div>
          </>
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

function recoveryToast(type: ToastType, key: string): void {
  addLocalizedToast({ type }, () => ({ message: i18n.t(`settings:${key}`) }))
}

function showOperationError(
  error: string | undefined,
  fallback: 'accountRecoveryEnableFailed' | 'accountRecoveryDisableFailed',
): void {
  const keys: Record<string, string> = {
    'Your current account password is required.': 'accountRecoveryPasswordRequired',
    'The account password is incorrect.': 'accountRecoveryIncorrectPassword',
    'The active account keys cannot be safely escrowed.': 'accountRecoveryUnsafeKeys',
  }
  const key = error && Object.hasOwn(keys, error) ? keys[error] : fallback
  recoveryToast(ToastType.Error, key)
}

export default observer(AccountRecovery)
