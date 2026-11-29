import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import Dropdown from '@/Components/Dropdown/Dropdown'
import { DropdownItem } from '@/Components/Dropdown/DropdownItem'
import { SUPPORTED_LOCALES } from '@/Internationalization/Locales'
import { useApplication } from '@/Components/ApplicationProvider'
import { saveInterfaceLanguageChoice, useInterfaceLanguageChoice } from '@/Internationalization/useInterfaceLanguage'

/**
 * Language switcher for account or guest preferences, subject to instance policy.
 */
const Language: FunctionComponent = () => {
  const { t } = useTranslation(['preferences', 'settings'])
  const application = useApplication()
  const { choice, policy } = useInterfaceLanguageChoice(application)
  const items: DropdownItem[] = [
    { label: t('settings:detectInterfaceLanguage'), value: 'auto' },
    ...SUPPORTED_LOCALES.map(({ nativeName: label, code: value }) => ({ label, value })),
  ]

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('languageTitle')}</Title>
        <div className="flex flex-col gap-2">
          <Subtitle>{t('language')}</Subtitle>
          <Text>{t('languageDescription')}</Text>
          {policy ? (
            <Text>
              {t('settings:interfaceLanguageManaged', { language: items.find((item) => item.value === policy)?.label })}
            </Text>
          ) : (
            <div className="mt-2">
              <Dropdown
                label={t('language')}
                items={items}
                value={items.some((item) => item.value === choice) ? choice : 'auto'}
                onChange={(value) => void saveInterfaceLanguageChoice(application, value).catch(console.error)}
              />
            </div>
          )}
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default Language
