import { confirmDialog } from '@standardrednotes/ui-services'
import { observer } from 'mobx-react-lite'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { WebApplication } from '@/Application/WebApplication'
import { Title, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import Button from '@/Components/Button/Button'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { ApplicationEvent } from '@standardrednotes/snjs'
import {
  getAppLockPasskeyCredential,
  getAppLockPasskeyUnavailableReason,
  hasAppLockPasscodeFallback,
  registerAppLockPasskey,
  removeAppLockPasskey,
} from '@/AppLockPasskey/appLockPasskeyService'

type Props = {
  application: WebApplication
}

/**
 * Security → "Unlock with passkey".
 *
 * Registers / removes a *local* platform passkey that gates UNLOCK of the app on
 * this device, in addition to the passcode lock. This is a LOCAL ACCESS GATE: a
 * successful passkey assertion grants local UI unlock, exactly like entering the
 * passcode does. It does NOT change the end-to-end encryption keys (those still
 * derive from the account password / local passcode) and it does not, on its own,
 * decrypt any data. Removing it simply disables passkey unlock; the passcode (if
 * set) remains in force as the fallback.
 */
const PasskeyLock = ({ application }: Props) => {
  const { t, i18n } = useTranslation('settings')
  const unavailableReason = getAppLockPasskeyUnavailableReason(application)
  const [hasPasskey, setHasPasskey] = useState(() => getAppLockPasskeyCredential(application) !== null)
  const [hasPasscodeFallback, setHasPasscodeFallback] = useState(() => hasAppLockPasscodeFallback(application))
  const [isRegistering, setIsRegistering] = useState(false)

  const refresh = useCallback(() => {
    setHasPasskey(getAppLockPasskeyCredential(application) !== null)
    setHasPasscodeFallback(hasAppLockPasscodeFallback(application))
  }, [application])

  useEffect(() => {
    refresh()
    return application.addEventObserver(async () => refresh(), ApplicationEvent.KeyStatusChanged)
  }, [application, refresh])

  const onRegister = useCallback(async () => {
    if (!hasAppLockPasscodeFallback(application)) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:passkeyPasscodeRequired') }))
      return
    }

    setIsRegistering(true)
    try {
      const credential = await registerAppLockPasskey(application)
      if (credential) {
        refresh()
        addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('settings:passkeyRegistered') }))
      } else {
        addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:passkeyRegistrationFailed') }))
      }
    } finally {
      setIsRegistering(false)
    }
  }, [application, refresh, i18n])

  const onRemove = useCallback(async () => {
    const confirmed = await confirmDialog({
      text: () => i18n.t('settings:passkeyRemoveConfirm'),
      title: () => i18n.t('settings:passkeyRemoveTitle'),
      confirmButtonText: () => i18n.t('settings:passkeyRemove'),
    })
    if (!confirmed) {
      return
    }
    await removeAppLockPasskey(application)
    refresh()
    addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('settings:passkeyRemoved') }))
  }, [application, refresh, i18n])

  const registrationDisabledReason = unavailableReason ?? (!hasPasscodeFallback ? 'passkeyPasscodeRequired' : undefined)

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('passkeyUnlock')}</Title>
        <Text className="mb-3">{t('passkeyLocalHelp')}</Text>

        {!hasPasskey && (
          <>
            {registrationDisabledReason && <Text className="text-warning mb-3">{t(registrationDisabledReason)}</Text>}
            <Button
              label={t(isRegistering ? 'passkeyWaiting' : 'passkeyRegister')}
              disabled={isRegistering || Boolean(registrationDisabledReason)}
              disabledReason={registrationDisabledReason && t(registrationDisabledReason)}
              onClick={onRegister}
              primary
            />
          </>
        )}

        {hasPasskey && (
          <>
            <Text className="mb-3">{t(hasPasscodeFallback ? 'passkeyRegistered' : 'passkeyInactive')}</Text>
            <Button colorStyle="danger" label={t('passkeyRemove')} onClick={onRemove} />
          </>
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(PasskeyLock)
