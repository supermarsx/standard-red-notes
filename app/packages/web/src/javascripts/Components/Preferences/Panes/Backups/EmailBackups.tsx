import { isDesktopApplication } from '@/Utils'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { alertDialog } from '@standardrednotes/ui-services'
import { WebApplication } from '@/Application/WebApplication'
import { observer } from 'mobx-react-lite'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import Dropdown from '@/Components/Dropdown/Dropdown'
import { EmailBackupFrequency, SettingName } from '@standardrednotes/snjs'
import { detectInterfaceLanguage } from '@/Internationalization/Locales'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import Spinner from '@/Components/Spinner/Spinner'

type Props = {
  application: WebApplication
}

// Older clients use the published SettingName enum, which predates this server setting.
const emailBackupLocaleSetting = { value: 'EMAIL_BACKUP_LOCALE' } as unknown as SettingName

const EmailBackups = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'editor', 'common'])
  const [isLoading, setIsLoading] = useState(false)
  const [emailFrequency, setEmailFrequency] = useState<EmailBackupFrequency>(EmailBackupFrequency.Disabled)
  const frequencyLabels = {
    [EmailBackupFrequency.Disabled]: t('emailBackupsOff'),
    [EmailBackupFrequency.Daily]: t('editor:scheduleRepeat_daily'),
    [EmailBackupFrequency.Weekly]: t('editor:scheduleRepeat_weekly'),
  }
  const emailFrequencyOptions = Object.values(EmailBackupFrequency).map((value) => ({
    value,
    label: frequencyLabels[value],
  }))
  const hasAccount = application.hasAccount()

  const loadEmailFrequencySetting = useCallback(async () => {
    if (!application.sessions.getUser()) {
      return
    }
    setIsLoading(true)

    try {
      const userSettings = await application.settings.listSettings()
      setEmailFrequency(
        userSettings.getSettingValue<EmailBackupFrequency>(
          SettingName.create(SettingName.NAMES.EmailBackupFrequency).getValue(),
          EmailBackupFrequency.Disabled,
        ),
      )
    } catch (error) {
      console.error(error)
    } finally {
      setIsLoading(false)
    }
  }, [application])

  useEffect(() => {
    loadEmailFrequencySetting().catch(console.error)
  }, [loadEmailFrequencySetting])

  const updateSetting = async (settingName: SettingName, payload: string): Promise<boolean> => {
    try {
      await application.settings.updateSetting(settingName, payload, false)
      return true
    } catch {
      alertDialog({ text: () => i18n.t('settings:accountSettingSaveFailed') }).catch(console.error)
      return false
    }
  }

  const updateEmailFrequency = async (frequency: EmailBackupFrequency) => {
    const previousFrequency = emailFrequency
    setEmailFrequency(frequency)
    setIsLoading(true)

    try {
      if (frequency !== EmailBackupFrequency.Disabled) {
        const locale = detectInterfaceLanguage([i18n.language])
        // Saving the frequency can trigger a backup immediately, so write its language first.
        await application.settings.updateSetting(emailBackupLocaleSetting, locale, false).catch(() => undefined)
      }

      const updateResult = await updateSetting(
        SettingName.create(SettingName.NAMES.EmailBackupFrequency).getValue(),
        frequency,
      )
      if (!updateResult) {
        setEmailFrequency(previousFrequency)
      }
    } finally {
      setIsLoading(false)
    }
  }

  const handleEmailFrequencyChange = (item: string) => {
    updateEmailFrequency(item as EmailBackupFrequency).catch(console.error)
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('emailBackupsTitle')}</Title>
        {!isDesktopApplication() && <Text className="mb-3">{t('emailBackupsIntro')}</Text>}

        <Text className="mb-3">{t('emailBackupsEncryption')}</Text>

        <div className={`${!hasAccount ? 'pointer-events-none cursor-default opacity-50' : ''}`}>
          <Subtitle>{t('emailBackupsFrequency')}</Subtitle>
          <div className="mt-2">
            {isLoading ? (
              <Spinner className="h-5 w-5 flex-shrink-0" label={t('common:loading')} />
            ) : (
              <Dropdown
                label={t('emailBackupsFrequency')}
                disabled={!hasAccount}
                items={emailFrequencyOptions}
                value={emailFrequency}
                onChange={handleEmailFrequencyChange}
              />
            )}
          </div>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(EmailBackups)
