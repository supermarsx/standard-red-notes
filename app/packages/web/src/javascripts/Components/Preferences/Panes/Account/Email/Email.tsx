import { alertDialog } from '@standardrednotes/ui-services'
import {
  NativeFeatureIdentifier,
  FeatureStatus,
  MuteMarketingEmailsOption,
  MuteSignInEmailsOption,
  SettingName,
} from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'

import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Switch from '@/Components/Switch/Switch'
import Dropdown from '@/Components/Dropdown/Dropdown'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import { WebApplication } from '@/Application/WebApplication'
import PreferencesGroup from '@/Components/Preferences/PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import Spinner from '@/Components/Spinner/Spinner'
import { useTranslation } from 'react-i18next'
import i18n from '@/Internationalization/i18n'
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, SUPPORTED_LOCALE_CODES } from '@/Internationalization/Locales'

type Props = {
  application: WebApplication
}

const accountEmailLocaleSetting = { value: 'ACCOUNT_EMAIL_LOCALE' } as unknown as SettingName
const emailLocaleOptions = SUPPORTED_LOCALES.map(({ code: value, nativeName: label }) => ({ value, label }))

const Email: FunctionComponent<Props> = ({ application }: Props) => {
  const { t } = useTranslation('settings')
  const [signInEmailsMutedValue, setSignInEmailsMutedValue] = useState(MuteSignInEmailsOption.NotMuted)
  const [marketingEmailsMutedValue, setMarketingEmailsMutedValue] = useState(MuteMarketingEmailsOption.NotMuted)
  const [isLoading, setIsLoading] = useState(true)
  const [emailLocale, setEmailLocale] = useState(DEFAULT_LOCALE)
  const [isSavingEmailLocale, setIsSavingEmailLocale] = useState(false)

  const isMuteSignInEmailsFeatureAvailable =
    application.features.getFeatureStatus(
      NativeFeatureIdentifier.create(NativeFeatureIdentifier.TYPES.SignInAlerts).getValue(),
    ) === FeatureStatus.Entitled

  const updateSetting = async (settingName: SettingName, payload: string): Promise<boolean> => {
    try {
      await application.settings.updateSetting(settingName, payload, false)
      return true
    } catch {
      alertDialog({ text: () => i18n.t('settings:accountSettingSaveFailed') }).catch(console.error)
      return false
    }
  }

  const updateSubscriptionSetting = async (settingName: SettingName, payload: string): Promise<boolean> => {
    try {
      await application.settings.updateSubscriptionSetting(settingName, payload, false)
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
      const savedLocale = userSettings.getRawSettingValue<string, string>(
        accountEmailLocaleSetting.value,
        DEFAULT_LOCALE,
      )
      setEmailLocale(SUPPORTED_LOCALE_CODES.includes(savedLocale) ? savedLocale : DEFAULT_LOCALE)
      setSignInEmailsMutedValue(
        userSettings.getSettingValue<MuteSignInEmailsOption>(
          SettingName.create(SettingName.NAMES.MuteSignInEmails).getValue(),
          MuteSignInEmailsOption.NotMuted,
        ),
      )
      setMarketingEmailsMutedValue(
        userSettings.getSettingValue<MuteMarketingEmailsOption>(
          SettingName.create(SettingName.NAMES.MuteMarketingEmails).getValue(),
          MuteMarketingEmailsOption.NotMuted,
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

  const toggleMuteSignInEmails = async () => {
    const previousValue = signInEmailsMutedValue
    const newValue =
      previousValue === MuteSignInEmailsOption.Muted ? MuteSignInEmailsOption.NotMuted : MuteSignInEmailsOption.Muted
    setSignInEmailsMutedValue(newValue)

    const updateResult = await updateSubscriptionSetting(
      SettingName.create(SettingName.NAMES.MuteSignInEmails).getValue(),
      newValue,
    )

    if (!updateResult) {
      setSignInEmailsMutedValue(previousValue)
    }
  }

  const updateEmailLocale = async (value: string) => {
    setIsSavingEmailLocale(true)
    if (await updateSetting(accountEmailLocaleSetting, value)) {
      setEmailLocale(value)
    }
    setIsSavingEmailLocale(false)
  }

  const toggleMuteMarketingEmails = async () => {
    const previousValue = marketingEmailsMutedValue
    const newValue =
      previousValue === MuteMarketingEmailsOption.Muted
        ? MuteMarketingEmailsOption.NotMuted
        : MuteMarketingEmailsOption.Muted
    setMarketingEmailsMutedValue(newValue)

    const updateResult = await updateSetting(
      SettingName.create(SettingName.NAMES.MuteMarketingEmails).getValue(),
      newValue,
    )

    if (!updateResult) {
      setMarketingEmailsMutedValue(previousValue)
    }
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('account:email')}</Title>
        <div>
          <div className="flex items-start justify-between gap-2 md:items-center">
            <div className="flex flex-col">
              <Subtitle>{t('emailMuteSignIn')}</Subtitle>
              {isMuteSignInEmailsFeatureAvailable && <Text>{t('emailMuteSignInHelp')}</Text>}
            </div>
            {isLoading ? (
              <Spinner className="h-5 w-5 flex-shrink-0" label={t('common:loading')} />
            ) : (
              isMuteSignInEmailsFeatureAvailable && (
                <Switch
                  aria-label={t('emailMuteSignIn')}
                  onChange={toggleMuteSignInEmails}
                  checked={signInEmailsMutedValue === MuteSignInEmailsOption.Muted}
                />
              )
            )}
          </div>
          {!isLoading && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <Subtitle>{t('accountEmailLanguage')}</Subtitle>
              <Dropdown
                label={t('accountEmailLanguage')}
                items={emailLocaleOptions}
                value={emailLocale}
                disabled={isSavingEmailLocale}
                onChange={(value) => void updateEmailLocale(value)}
              />
            </div>
          )}
          <HorizontalSeparator classes="my-4" />
          <div className="flex items-start justify-between gap-2 md:items-center">
            <div className="flex flex-col">
              <Subtitle>{t('emailMuteMarketing')}</Subtitle>
              <Text>{t('emailMuteMarketingHelp')}</Text>
            </div>
            {isLoading ? (
              <Spinner className="h-5 w-5 flex-shrink-0" label={t('common:loading')} />
            ) : (
              <Switch
                aria-label={t('emailMuteMarketing')}
                onChange={toggleMuteMarketingEmails}
                checked={marketingEmailsMutedValue === MuteMarketingEmailsOption.Muted}
              />
            )}
          </div>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(Email)
