import { useTranslation } from 'react-i18next'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Switch from '@/Components/Switch/Switch'
import { WebApplication } from '@/Application/WebApplication'
import { LocalPrefKey, PrefKey } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import type { FunctionComponent } from 'react'
import { Subtitle, Title, Text } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesPane from '../PreferencesComponents/PreferencesPane'
import PreferencesGroup from '../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../PreferencesComponents/PreferencesSegment'
import PreferencesSubtabs, { PreferencesSubtab } from '../PreferencesComponents/PreferencesSubtabs'
import EditorAppearance from './Appearance/EditorAppearance'
import ColorSchemeModeControl from './Appearance/ColorSchemeModeControl'
import BaseThemePalette from './Appearance/BaseThemePalette'
import CustomThemesSection from './Appearance/CustomThemes/CustomThemesSection'
import StyleProfiles from './Appearance/StyleProfiles/StyleProfiles'
import NoteCovers from './Appearance/NoteCovers'
import SidebarMini from './Appearance/SidebarMini'
import InterfaceScale from './Appearance/InterfaceScale'
import LoadingPreferences from './Appearance/LoadingPreferences'
import { useTabState } from '@/Components/Tabs/useTabState'
import usePreference, { useLocalPreference } from '@/Hooks/usePreference'
import { achievements, METRICS } from '@/Achievements'

type Props = {
  application: WebApplication
}

const Appearance: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation('settings')
  const [useTranslucentUI, setUseTranslucentUI] = useLocalPreference(LocalPrefKey.UseTranslucentUI)
  const showBranding = usePreference(PrefKey.ShowInAppBranding) === true
  const toggleTranslucentUI = () => {
    setUseTranslucentUI(!useTranslucentUI)
    achievements.markEvent(METRICS.appearanceCustomized)
  }

  const tabState = useTabState({ defaultTab: 'appearance' })

  const appearanceTab = (
    <>
      <PreferencesGroup>
        <PreferencesSegment>
          <Title>{t('appearanceThemes')}</Title>
          <div className="mt-2">
            <ColorSchemeModeControl />
            <BaseThemePalette application={application} />
            <HorizontalSeparator classes="my-4" />
            <div className="flex justify-between gap-2 md:items-center">
              <div className="flex flex-col">
                <Subtitle>{t('appearanceDisableTranslucency')}</Subtitle>
                <Text>{t('appearanceDisableTranslucencyHelp')}</Text>
              </div>
              <Switch
                aria-label={t('appearanceDisableTranslucency')}
                onChange={toggleTranslucentUI}
                checked={!useTranslucentUI}
              />
            </div>
            <CustomThemesSection />
          </div>
        </PreferencesSegment>
      </PreferencesGroup>
      <div className="grid grid-cols-1 items-start gap-x-6 @min-[64rem]/settings-pane:grid-cols-2">
        <InterfaceScale />
        <LoadingPreferences />
        <NoteCovers application={application} />
        <SidebarMini />
        <PreferencesGroup>
          <PreferencesSegment>
            <div className="flex justify-between gap-2 md:items-center">
              <div className="flex flex-col">
                <Subtitle>{t('appearanceShowBranding')}</Subtitle>
                <Text>{t('appearanceShowBrandingHelp')}</Text>
              </div>
              <Switch
                aria-label={t('appearanceShowBranding')}
                checked={showBranding}
                onChange={(checked) => void application.setPreference(PrefKey.ShowInAppBranding, checked)}
              />
            </div>
          </PreferencesSegment>
        </PreferencesGroup>
      </div>
      <EditorAppearance application={application} />
    </>
  )

  const tabs: PreferencesSubtab[] = [
    {
      id: 'appearance',
      title: t('preferences:appearance'),
      icon: 'themes',
      content: appearanceTab,
    },
    {
      id: 'style-profiles',
      title: t('styleProfiles'),
      icon: 'tune',
      content: <StyleProfiles />,
    },
  ]

  return (
    <PreferencesPane twoColumnLayout={tabState.activeTab === 'appearance'}>
      <PreferencesSubtabs state={tabState} tabs={tabs} />
    </PreferencesPane>
  )
}

export default observer(Appearance)
