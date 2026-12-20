import { alertDialog } from '@standardrednotes/ui-services'
import Switch from '@/Components/Switch/Switch'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import { WebApplication } from '@/Application/WebApplication'
import { LogSessionUserAgentOption, SettingName } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import Spinner from '@/Components/Spinner/Spinner'
import { achievements, METRICS } from '@/Achievements'

type Props = {
  application: WebApplication
}

const Privacy: FunctionComponent<Props> = ({ application }: Props) => {
  const { t, i18n } = useTranslation(['settings', 'common'])
  const hasUser = !!application.sessions.getUser()
  const [sessionUaLoggingValue, setSessionUaLoggingValue] = useState<LogSessionUserAgentOption>(
    LogSessionUserAgentOption.Enabled,
  )
  const [isLoading, setIsLoading] = useState(hasUser)

  const updateSetting = async (settingName: SettingName, payload: string): Promise<boolean> => {
    try {
      await application.settings.updateSetting(settingName, payload, false)
      return true
    } catch {
      alertDialog({ text: () => i18n.t('settings:accountSettingSaveFailed') }).catch(console.error)
      return false
    }
  }

  const loadSettings = useCallback(async () => {
    if (!application.sessions.getUser()) {
      return
    }
    setIsLoading(true)

    try {
      const userSettings = await application.settings.listSettings()
      setSessionUaLoggingValue(
        userSettings.getSettingValue<LogSessionUserAgentOption>(
          SettingName.create(SettingName.NAMES.LogSessionUserAgent).getValue(),
          LogSessionUserAgentOption.Enabled,
        ),
      )
    } catch (error) {
      console.error(error)
    } finally {
      setIsLoading(false)
    }
  }, [application])

  useEffect(() => {
    loadSettings().catch(console.error)
  }, [loadSettings])

  const toggleSessionLogging = async () => {
    const previousValue = sessionUaLoggingValue
    const newValue =
      previousValue === LogSessionUserAgentOption.Enabled
        ? LogSessionUserAgentOption.Disabled
        : LogSessionUserAgentOption.Enabled
    setSessionUaLoggingValue(newValue)

    const updateResult = await updateSetting(
      SettingName.create(SettingName.NAMES.LogSessionUserAgent).getValue(),
      newValue,
    )

    if (!updateResult) {
      setSessionUaLoggingValue(previousValue)
    } else if (newValue === LogSessionUserAgentOption.Disabled) {
      // Achievements: maximizing privacy by disabling session user-agent logging.
      achievements.markEvent(METRICS.maxPrivacyEnabled)
    }
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('sessionPrivacyTitle')}</Title>
        <div>
          <div className="flex justify-between gap-2 md:items-center">
            <div className="flex flex-col">
              <Subtitle>{t('sessionPrivacyUserAgents')}</Subtitle>
              <Text>{t('sessionPrivacyUserAgentsHelp')}</Text>
            </div>
            {isLoading ? (
              <Spinner className="h-5 w-5 flex-shrink-0" label={t('common:loading')} />
            ) : (
              <Switch
                onChange={toggleSessionLogging}
                checked={sessionUaLoggingValue === LogSessionUserAgentOption.Enabled}
                disabled={!hasUser}
                aria-label={t('sessionPrivacyUserAgents')}
              />
            )}
          </div>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(Privacy)
