import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { observer } from 'mobx-react-lite'
import { PrefKey } from '@standardnotes/snjs'
import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Switch from '@/Components/Switch/Switch'
import Checkbox from '@/Components/Checkbox/Checkbox'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import usePreference from '@/Hooks/usePreference'
import { isDesktopApplication } from '@/Utils'
import {
  asSpellcheckerDevice,
  SpellcheckerDevice,
  SpellcheckerLanguageDescriptor,
} from '@/Application/Device/SpellcheckerDevice'

type Props = {
  application: WebApplication
}

function displayLanguageName(names: Intl.DisplayNames | undefined, language: SpellcheckerLanguageDescriptor): string {
  try {
    return names?.of(language.code) ?? language.name
  } catch {
    return language.name
  }
}

const Spellcheck: FunctionComponent<Props> = ({ application }) => {
  const { t, i18n } = useTranslation('settings')
  const spellcheck = usePreference(PrefKey.EditorSpellcheck)
  const locale = i18n.resolvedLanguage
  const languageNames = useMemo(() => {
    return typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames(locale, { type: 'language', fallback: 'none' })
      : undefined
  }, [locale])

  const toggleSpellcheck = useCallback(() => {
    application.toggleGlobalSpellcheck().catch(console.error)
  }, [application])

  const spellcheckerDevice: SpellcheckerDevice | undefined = useMemo(() => {
    if (!isDesktopApplication()) {
      return undefined
    }
    return asSpellcheckerDevice(application.desktopDevice)
  }, [application])

  const managerAvailable = useMemo(
    () => spellcheckerDevice?.isSpellCheckerManagerAvailable() ?? false,
    [spellcheckerDevice],
  )

  const [languages, setLanguages] = useState<SpellcheckerLanguageDescriptor[]>([])

  useEffect(() => {
    if (spellcheckerDevice && managerAvailable) {
      setLanguages(spellcheckerDevice.getSpellCheckerLanguages())
    }
  }, [spellcheckerDevice, managerAvailable])

  const toggleLanguage = useCallback(
    (code: string) => {
      if (!spellcheckerDevice) {
        return
      }
      const updated = languages.map((language) => {
        return language.code === code ? { ...language, enabled: !language.enabled } : language
      })
      const enabledCodes = updated.filter((language) => language.enabled).map((language) => language.code)
      spellcheckerDevice.setSpellCheckerLanguages(enabledCodes)
      // Re-read from the device so the displayed state reflects what was
      // actually persisted/applied (e.g. unsupported codes dropped).
      setLanguages(spellcheckerDevice.getSpellCheckerLanguages())
    },
    [languages, spellcheckerDevice],
  )

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('spellcheckSettingsTitle')}</Title>
        <div className="flex justify-between gap-2 md:items-center">
          <div className="flex flex-col">
            <Subtitle>{t('spellcheckSettingsDefault')}</Subtitle>
            <Text>{t('spellcheckSettingsDefaultDescription')}</Text>
          </div>
          <Switch aria-label={t('spellcheckSettingsDefault')} onChange={toggleSpellcheck} checked={spellcheck} />
        </div>
        <HorizontalSeparator classes="my-4" />

        {!isDesktopApplication() && (
          <div>
            <Subtitle>{t('spellcheckSettingsLanguages')}</Subtitle>
            <Text>{t('spellcheckSettingsBrowser')}</Text>
          </div>
        )}

        {isDesktopApplication() && !managerAvailable && (
          <div>
            <Subtitle>{t('spellcheckSettingsLanguages')}</Subtitle>
            <Text>{t('spellcheckSettingsMac')}</Text>
          </div>
        )}

        {isDesktopApplication() && managerAvailable && (
          <div>
            <Subtitle>{t('spellcheckSettingsLanguages')}</Subtitle>
            <Text>{t('spellcheckSettingsDesktop')}</Text>
            {languages.length === 0 ? (
              <Text className="mt-2">{t('spellcheckSettingsNoLanguages')}</Text>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-x-4 md:grid-cols-2">
                {languages.map((language) => (
                  <Checkbox
                    key={language.code}
                    name={`spellcheck-language-${language.code}`}
                    label={displayLanguageName(languageNames, language)}
                    checked={language.enabled}
                    onChange={() => toggleLanguage(language.code)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default observer(Spellcheck)
