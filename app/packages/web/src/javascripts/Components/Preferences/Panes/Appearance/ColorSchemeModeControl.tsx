import { FunctionComponent } from 'react'
import { useTranslation } from 'react-i18next'
import { ColorSchemeMode, LocalPrefKey } from '@standardrednotes/snjs'
import RadioButtonGroup from '@/Components/RadioButtonGroup/RadioButtonGroup'
import { Subtitle, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import { useLocalPreference } from '@/Hooks/usePreference'
import { useApplication } from '@/Components/ApplicationProvider'
import { selectColorSchemeMode } from './ThemeSelection'

const COLOR_SCHEME_MODES = [
  { label: 'appearanceModeManual', value: 'manual' },
  { label: 'appearanceModeAuto', value: 'auto' },
  { label: 'appearanceModeLight', value: 'light' },
  { label: 'appearanceModeDark', value: 'dark' },
] as const satisfies readonly { label: string; value: ColorSchemeMode }[]

const ColorSchemeModeControl: FunctionComponent = () => {
  const { t } = useTranslation('settings')
  const application = useApplication()
  const [colorSchemeMode] = useLocalPreference(LocalPrefKey.ColorSchemeMode)

  return (
    <div>
      <Subtitle>{t('appearanceColorScheme')}</Subtitle>
      <Text>{t('appearanceColorSchemeHelp')}</Text>
      <div className="mt-2">
        <RadioButtonGroup
          items={COLOR_SCHEME_MODES.map(({ label, value }) => ({ label: t(label), value }))}
          value={colorSchemeMode}
          onChange={(value) => selectColorSchemeMode(application, value)}
        />
      </div>
    </div>
  )
}

export default ColorSchemeModeControl
