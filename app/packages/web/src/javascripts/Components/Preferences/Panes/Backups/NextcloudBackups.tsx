import i18n from '@/Internationalization/i18n'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { alertDialog } from '@standardrednotes/ui-services'
import { WebApplication } from '@/Application/WebApplication'
import { observer } from 'mobx-react-lite'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import Dropdown from '@/Components/Dropdown/Dropdown'
import { DropdownItem } from '@/Components/Dropdown/DropdownItem'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import Spinner from '@/Components/Spinner/Spinner'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import DecoratedPasswordInput from '@/Components/Input/DecoratedPasswordInput'
import Button from '@/Components/Button/Button'
import {
  getNextcloudBackupValidationError,
  NextcloudBackupFrequency,
  NextcloudBackupSettingName,
  NextcloudFrequency,
  saveNextcloudBackupSettings,
} from './NextcloudBackupSettings'

type Props = {
  application: WebApplication
}

const frequencyLabels = {
  disabled: 'nextcloudBackupDisabled',
  daily: 'editor:scheduleRepeat_daily',
  weekly: 'editor:scheduleRepeat_weekly',
  monthly: 'editor:scheduleRepeat_monthly',
} as const satisfies Record<NextcloudFrequency, string>

const nextcloudUrlExample = 'https://cloud.example.com'
const nextcloudFolderExample = 'Backups/StandardRedNotes'

type LoadError = 'nextcloudBackupSignIn' | 'nextcloudBackupLoadFailed'

type SaveStatus =
  | { type: 'success'; message: 'nextcloudBackupSavedDisabled' | 'nextcloudBackupSavedEnabled' }
  | { type: 'error'; message: 'nextcloudBackupSaveFailedDisabled' | 'nextcloudBackupSaveFailedActive' }

const NextcloudBackups = ({ application }: Props) => {
  const { t } = useTranslation(['settings', 'common', 'editor'])
  const hasAccount = application.hasAccount()
  const [isLoading, setIsLoading] = useState(hasAccount)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadError, setLoadError] = useState<LoadError>()
  const [isSaving, setIsSaving] = useState(false)
  const [frequency, setFrequency] = useState<NextcloudFrequency>(NextcloudBackupFrequency.Disabled)
  const [persistedFrequency, setPersistedFrequency] = useState<NextcloudFrequency>(NextcloudBackupFrequency.Disabled)
  const [url, setUrl] = useState('')
  const [folder, setFolder] = useState('')
  const [appPassword, setAppPassword] = useState('')
  const [appPasswordIsSet, setAppPasswordIsSet] = useState(false)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>()
  const frequencyOptions: DropdownItem[] = Object.values(NextcloudBackupFrequency).map((value) => ({
    value,
    label: t(frequencyLabels[value]),
  }))
  const validationError = getNextcloudBackupValidationError({
    frequency,
    persistedFrequency,
    url,
    folder,
    appPassword,
    appPasswordIsSet,
  })

  const load = useCallback(async () => {
    if (!application.sessions.getUser()) {
      setLoadError('nextcloudBackupSignIn')
      setHasLoaded(true)
      setIsLoading(false)
      return
    }
    setIsLoading(true)
    setLoadError(undefined)
    try {
      const userSettings = await application.settings.listSettings()
      const loadedFrequency = userSettings.getRawSettingValue<NextcloudFrequency, NextcloudFrequency>(
        NextcloudBackupSettingName.Frequency,
        NextcloudBackupFrequency.Disabled,
      )
      setFrequency(loadedFrequency)
      setPersistedFrequency(loadedFrequency)
      setUrl(userSettings.getRawSettingValue<string, string>(NextcloudBackupSettingName.Url, ''))
      setFolder(userSettings.getRawSettingValue<string, string>(NextcloudBackupSettingName.Folder, ''))
      // The app password is SENSITIVE: the server never returns its value. We can
      // only learn whether one is stored, and let the user replace it.
      const appPasswordExists = await application.settings.getDoesRawSensitiveSettingExist(
        NextcloudBackupSettingName.AppPassword,
      )
      setAppPasswordIsSet(appPasswordExists)
      setHasLoaded(true)
    } catch (error) {
      console.error(error)
      setLoadError('nextcloudBackupLoadFailed')
    } finally {
      setIsLoading(false)
    }
  }, [application])

  useEffect(() => {
    load().catch(console.error)
  }, [load])

  const updateSetting = async (settingName: string, payload: string, sensitive = false): Promise<boolean> => {
    try {
      await application.settings.updateRawSetting(settingName, payload, sensitive)
      return true
    } catch {
      alertDialog({ text: () => i18n.t('settings:nextcloudBackupUpdateFailed') }).catch(console.error)
      return false
    }
  }

  const handleSave = useCallback(async () => {
    setIsSaving(true)
    setSaveStatus(undefined)
    try {
      const result = await saveNextcloudBackupSettings(
        { frequency, persistedFrequency, url, folder, appPassword, appPasswordIsSet },
        updateSetting,
      )
      setPersistedFrequency(result.effectiveFrequency)
      // Reflect the server's effective state, not an unsaved requested cadence.
      // This is especially important when fail-closed pre-disable succeeded but
      // a later destination write or final reactivation did not.
      setFrequency(result.effectiveFrequency)
      if (result.appPasswordSaved) {
        setAppPassword('')
        setAppPasswordIsSet(true)
      }
      if (result.success) {
        setSaveStatus({
          type: 'success',
          message:
            result.effectiveFrequency === NextcloudBackupFrequency.Disabled
              ? 'nextcloudBackupSavedDisabled'
              : 'nextcloudBackupSavedEnabled',
        })
      } else {
        setSaveStatus({
          type: 'error',
          message:
            result.effectiveFrequency === NextcloudBackupFrequency.Disabled
              ? 'nextcloudBackupSaveFailedDisabled'
              : 'nextcloudBackupSaveFailedActive',
        })
      }
    } finally {
      setIsSaving(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [application, url, folder, frequency, persistedFrequency, appPassword, appPasswordIsSet])

  if (!hasAccount) {
    return null
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('adminServerNextcloudBackups')}</Title>

        <Text className="mb-3">{t('nextcloudBackupDescription')}</Text>

        <div className="border-danger bg-danger-faded my-3 rounded border p-3" role="alert">
          <span className="border-danger text-danger mb-2 inline-flex rounded-full border px-2 py-0.5 text-xs font-bold tracking-wide uppercase">
            {t('nextcloudBackupSecurity')}
          </span>
          <Subtitle className="text-danger">{t('nextcloudBackupSecurityTitle')}</Subtitle>
          <Text className="mt-1">{t('nextcloudBackupSecurityDescription')}</Text>
        </div>

        {isLoading || (!hasLoaded && !loadError) ? (
          <Spinner className="h-5 w-5 flex-shrink-0" label={t('common:loading')} />
        ) : loadError ? (
          <div className="border-danger bg-danger-faded text-danger rounded border p-3" role="alert">
            <Text>{t(loadError)}</Text>
            <Button className="mt-3" label={t('nextcloudBackupRetry')} onClick={() => void load()} />
          </div>
        ) : (
          <>
            <div className="mb-3">
              <Subtitle>{t('nextcloudBackupUrl')}</Subtitle>
              <Text>{t('nextcloudBackupUrlHelp', { example: nextcloudUrlExample })}</Text>
              <div className="mt-2">
                <DecoratedInput
                  aria-label={t('nextcloudBackupUrl')}
                  dir="ltr"
                  placeholder={nextcloudUrlExample}
                  value={url}
                  onChange={(value) => {
                    setSaveStatus(undefined)
                    setUrl(value)
                  }}
                  autocomplete={false}
                />
              </div>
            </div>

            <div className="mb-3">
              <Subtitle>{t('nextcloudBackupAppPassword')}</Subtitle>
              <Text>
                {t('nextcloudBackupAppPasswordHelp')}{' '}
                {t(appPasswordIsSet ? 'nextcloudBackupAppPasswordStored' : 'nextcloudBackupAppPasswordMissing')}
              </Text>
              <div className="mt-2">
                <DecoratedPasswordInput
                  aria-label={t('nextcloudBackupAppPassword')}
                  placeholder={t(
                    appPasswordIsSet ? 'nextcloudBackupAppPasswordKeep' : 'nextcloudBackupAppPasswordEnter',
                  )}
                  value={appPassword}
                  onChange={(value) => {
                    setSaveStatus(undefined)
                    setAppPassword(value)
                  }}
                />
              </div>
            </div>

            <div className="mb-3">
              <Subtitle>{t('nextcloudBackupFolder')}</Subtitle>
              <Text>{t('nextcloudBackupFolderHelp', { example: nextcloudFolderExample })}</Text>
              <div className="mt-2">
                <DecoratedInput
                  aria-label={t('nextcloudBackupFolder')}
                  dir="auto"
                  placeholder={nextcloudFolderExample}
                  value={folder}
                  onChange={(value) => {
                    setSaveStatus(undefined)
                    setFolder(value)
                  }}
                  autocomplete={false}
                />
              </div>
            </div>

            <div className="mb-3">
              <Subtitle>{t('nextcloudBackupFrequency')}</Subtitle>
              <Text>{t('nextcloudBackupFrequencyHelp')}</Text>
              <div className="mt-2">
                <Dropdown
                  label={t('nextcloudBackupFrequencySelect')}
                  items={frequencyOptions}
                  value={frequency}
                  onChange={(item) => {
                    setSaveStatus(undefined)
                    setFrequency(item as NextcloudFrequency)
                  }}
                />
              </div>
            </div>

            {validationError && (
              <div className="border-danger bg-danger-faded text-danger mb-3 rounded border p-3 text-sm" role="alert">
                <strong>{t('nextcloudBackupUnsaved')}</strong> {t(validationError)}
              </div>
            )}

            {saveStatus && (
              <div
                className={`mb-3 rounded border p-3 text-sm ${
                  saveStatus.type === 'error'
                    ? 'border-danger bg-danger-faded text-danger'
                    : 'border-success bg-success-faded text-success'
                }`}
                role={saveStatus.type === 'error' ? 'alert' : 'status'}
              >
                {t(saveStatus.message)}
              </div>
            )}

            <Button
              label={t(isSaving ? 'nextcloudBackupSaving' : 'common:save')}
              disabled={isSaving || validationError !== undefined}
              onClick={() => void handleSave()}
            />
          </>
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(NextcloudBackups)
