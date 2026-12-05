import { STRING_E2E_ENABLED, STRING_ENC_NOT_ENABLED, STRING_LOCAL_ENC_ENABLED } from '@/Constants/Strings'
import { WebApplication } from '@/Application/WebApplication'
import { getPlatform, isDesktopApplication, preventRefreshing } from '@/Utils'
import { achievements, METRICS } from '@/Achievements'
import { alertDialog, LockInterval } from '@standardnotes/ui-services'
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApplicationEvent, MobileUnlockTiming, Platform } from '@standardnotes/snjs'
import { observer } from 'mobx-react-lite'
import { removeAppLockPasskey } from '@/AppLockPasskey/appLockPasskeyService'
import { Title, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import Button from '@/Components/Button/Button'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import DecoratedPasswordInput from '@/Components/Input/DecoratedPasswordInput'
import { classNames } from '@standardnotes/utils'

type Props = {
  application: WebApplication
}

const PasscodeLock = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'auth', 'common'])
  const isNativeMobileWeb = application.isNativeMobileWeb()
  let keyStorageInfo: string | undefined
  if (isDesktopApplication() && application.hasAccount()) {
    const platform = getPlatform(application.device)
    keyStorageInfo = t(
      platform === Platform.WindowsDesktop
        ? 'passcodeLockKeyStorageWindows'
        : platform === Platform.MacDesktop
          ? 'passcodeLockKeyStorageMac'
          : 'passcodeLockKeyStorageOther',
    )
  }

  const { setIsEncryptionEnabled, setIsBackupEncrypted, setEncryptionStatusString } = application.accountMenuController

  const passcodeInputRef = useRef<HTMLInputElement>(null)

  const [passcode, setPasscode] = useState<string>()
  const [passcodeConfirmation, setPasscodeConfirmation] = useState<string>()
  const [selectedAutoLockInterval, setSelectedAutoLockInterval] = useState<unknown>(null)
  const [isPasscodeFocused, setIsPasscodeFocused] = useState(false)
  const [showPasscodeForm, setShowPasscodeForm] = useState(false)
  const [canAddPasscode, setCanAddPasscode] = useState(!application.isEphemeralSession())
  const [hasPasscode, setHasPasscode] = useState(application.hasPasscode())

  const [mobilePasscodeTimingOptions, setMobilePasscodeTimingOptions] = useState(() =>
    application.protections.getMobilePasscodeTimingOptions(),
  )

  const handleAddPassCode = () => {
    setShowPasscodeForm(true)
    setIsPasscodeFocused(true)
  }

  const changePasscodePressed = () => {
    handleAddPassCode()
  }

  const reloadDesktopAutoLockInterval = useCallback(async () => {
    const interval = await application.autolockService?.getAutoLockInterval()
    setSelectedAutoLockInterval(interval)
  }, [application])

  const refreshEncryptionStatus = useCallback(() => {
    const hasUser = application.hasAccount()
    const hasPasscode = application.hasPasscode()

    setHasPasscode(hasPasscode)

    const encryptionEnabled = hasUser || hasPasscode

    const encryptionStatusString = hasUser
      ? STRING_E2E_ENABLED
      : hasPasscode
        ? STRING_LOCAL_ENC_ENABLED
        : STRING_ENC_NOT_ENABLED

    setEncryptionStatusString(encryptionStatusString)
    setIsEncryptionEnabled(encryptionEnabled)
    setIsBackupEncrypted(encryptionEnabled)
  }, [application, setEncryptionStatusString, setIsBackupEncrypted, setIsEncryptionEnabled])

  const selectDesktopAutoLockInterval = async (interval: number) => {
    if (!(await application.authorizeAutolockIntervalChange())) {
      return
    }

    await application.autolockService?.setAutoLockInterval(interval)
    reloadDesktopAutoLockInterval().catch(console.error)
  }

  const setMobilePasscodeTiming = (timing: MobileUnlockTiming) => {
    application.protections.setMobilePasscodeTiming(timing)
    setMobilePasscodeTimingOptions(application.protections.getMobilePasscodeTimingOptions())
  }

  const removePasscodePressed = async () => {
    await preventRefreshing(t('passcodeLockRemoving'), async () => {
      if (await application.removePasscode()) {
        await removeAppLockPasskey(application).catch((error) => {
          console.error('Unable to remove the now-inactive app-lock passkey', error)
        })
        if (!isNativeMobileWeb) {
          await application.autolockService?.deleteAutolockPreference()
          await reloadDesktopAutoLockInterval()
        }
        refreshEncryptionStatus()
      }
    })
  }

  const handlePasscodeChange = (value: string) => {
    setPasscode(value)
  }

  const handleConfirmPasscodeChange = (value: string) => {
    setPasscodeConfirmation(value)
  }

  const submitPasscodeForm = async (event: MouseEvent | FormEvent) => {
    event.preventDefault()

    if (!passcode || passcode.length === 0) {
      await alertDialog({
        text: t('passcodeLockEnter'),
      })
    }

    if (passcode !== passcodeConfirmation) {
      await alertDialog({
        text: t('passcodeLockMismatch'),
      })
      setIsPasscodeFocused(true)
      return
    }

    await preventRefreshing(t('passcodeLockChanging'), async () => {
      const isNewPasscode = !application.hasPasscode()
      const successful = isNewPasscode
        ? await application.addPasscode(passcode as string)
        : await application.changePasscode(passcode as string)

      if (!successful) {
        setIsPasscodeFocused(true)
      } else if (isNewPasscode) {
        achievements.markEvent(METRICS.passcodeLockAdded)
      }
    })

    setPasscode(undefined)
    setPasscodeConfirmation(undefined)
    setShowPasscodeForm(false)

    refreshEncryptionStatus()
  }

  useEffect(() => {
    refreshEncryptionStatus()
  }, [refreshEncryptionStatus])

  useEffect(() => {
    if (!isNativeMobileWeb) {
      reloadDesktopAutoLockInterval().catch(console.error)
    }
  }, [reloadDesktopAutoLockInterval, isNativeMobileWeb])

  useEffect(() => {
    if (isPasscodeFocused) {
      passcodeInputRef.current?.focus()
      setIsPasscodeFocused(false)
    }
  }, [isPasscodeFocused])

  useEffect(() => {
    const removeKeyStatusChangedObserver = application.addEventObserver(async () => {
      setCanAddPasscode(!application.isEphemeralSession())
      setHasPasscode(application.hasPasscode())
      setShowPasscodeForm(false)
    }, ApplicationEvent.KeyStatusChanged)

    return () => {
      removeKeyStatusChangedObserver()
    }
  }, [application])

  const cancelPasscodeForm = () => {
    setShowPasscodeForm(false)
    setPasscode(undefined)
    setPasscodeConfirmation(undefined)
  }

  const autolockService = application.autolockService
  const desktopIntervalLabel = (interval: number): string => {
    if (interval === LockInterval.None) {
      return t('passcodeLockOff')
    }
    if (interval === LockInterval.Immediate) {
      return t('passcodeLockImmediate')
    }
    const hour = interval >= LockInterval.OneHour && interval % LockInterval.OneHour === 0
    return new Intl.NumberFormat(i18n.resolvedLanguage, {
      style: 'unit',
      unit: hour ? 'hour' : 'minute',
      unitDisplay: 'short',
    }).format(interval / (hour ? LockInterval.OneHour : LockInterval.OneMinute))
  }

  return (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('passcodeLockTitle')}</Title>

          {!hasPasscode && canAddPasscode && (
            <>
              <Text className="mb-3">{t('passcodeLockHelp')}</Text>

              {keyStorageInfo && <Text className="mb-3">{keyStorageInfo}</Text>}

              {!showPasscodeForm && <Button label={t('passcodeLockAdd')} onClick={handleAddPassCode} primary />}
            </>
          )}

          {!hasPasscode && !canAddPasscode && (
            <Text>{t('passcodeLockTemporary', { staySignedIn: t('staySignedIn', { ns: 'auth' }) })}</Text>
          )}

          {showPasscodeForm && (
            <form className="sk-panel-form" onSubmit={submitPasscodeForm}>
              <DecoratedPasswordInput
                type="password"
                ref={passcodeInputRef}
                value={passcode ? passcode : ''}
                onChange={handlePasscodeChange}
                placeholder={t('passcodeLockField')}
                aria-label={t('passcodeLockField')}
              />
              <DecoratedPasswordInput
                className={{ container: 'mt-2' }}
                type="password"
                value={passcodeConfirmation ? passcodeConfirmation : ''}
                onChange={handleConfirmPasscodeChange}
                placeholder={t('passcodeLockConfirm')}
                aria-label={t('passcodeLockConfirm')}
              />
              <Button primary onClick={submitPasscodeForm} label={t('passcodeLockSet')} className="me-3 mt-3" />
              <Button onClick={cancelPasscodeForm} label={t('cancel', { ns: 'common' })} />
            </form>
          )}

          {hasPasscode && !showPasscodeForm && (
            <>
              <Text>{t('passcodeLockEnabled')}</Text>
              <div className="mt-3 flex flex-wrap gap-3">
                <Button label={t('passcodeLockChange')} onClick={changePasscodePressed} />
                <Button colorStyle="danger" label={t('passcodeLockRemove')} onClick={removePasscodePressed} />
              </div>
            </>
          )}
        </PreferencesSegment>
      </PreferencesGroup>

      {hasPasscode && autolockService && (
        <>
          <div className="min-h-3" />
          <PreferencesGroup>
            <PreferencesSegment>
              <Title>{t('passcodeLockAutoTitle')}</Title>
              <Text className="mb-3">{t('passcodeLockAutoHelp')}</Text>
              <div className="flex flex-wrap items-center gap-3">
                {autolockService.getAutoLockIntervalOptions().map((option) => {
                  return (
                    <button
                      type="button"
                      key={option.value}
                      aria-pressed={option.value === selectedAutoLockInterval}
                      className={classNames(
                        'cursor-pointer rounded',
                        option.value === selectedAutoLockInterval
                          ? 'bg-info text-info-contrast px-1.5 py-0.5'
                          : 'text-info',
                      )}
                      onClick={() => selectDesktopAutoLockInterval(option.value)}
                    >
                      {desktopIntervalLabel(option.value)}
                    </button>
                  )
                })}
              </div>
            </PreferencesSegment>
          </PreferencesGroup>
        </>
      )}

      {hasPasscode && isNativeMobileWeb && (
        <>
          <div className="min-h-3" />
          <PreferencesGroup>
            <PreferencesSegment>
              <Title>{t('passcodeLockAutoTitle')}</Title>
              <div className="flex flex-wrap items-center gap-3">
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <div>{t('passcodeLockRequire')}</div>
                  {mobilePasscodeTimingOptions.map((option) => {
                    return (
                      <button
                        type="button"
                        key={option.key}
                        aria-pressed={option.selected}
                        className={classNames(
                          'cursor-pointer rounded px-1.5 py-0.5',
                          option.selected ? 'bg-info text-info-contrast' : 'text-info',
                        )}
                        onClick={() => {
                          void setMobilePasscodeTiming(option.key as MobileUnlockTiming)
                        }}
                      >
                        {t(
                          option.key === MobileUnlockTiming.Immediately
                            ? 'passcodeLockImmediate'
                            : 'passcodeLockOnQuit',
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            </PreferencesSegment>
          </PreferencesGroup>
        </>
      )}
    </>
  )
}

export default observer(PasscodeLock)
