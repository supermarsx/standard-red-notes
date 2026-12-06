import { FunctionComponent, useCallback } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import Switch from '@/Components/Switch/Switch'
import usePreference from '@/Hooks/usePreference'
import {
  MERMAID_SOURCE_HIGHLIGHT_PREF_KEY,
  normalizeMermaidSourceHighlighting,
} from '@/Components/SuperEditor/Lexical/Nodes/MermaidSourceHighlightPreference'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'

type Props = {
  application: WebApplication
}

/**
 * Standard Red Notes: the global switch for MERMAID SOURCE HIGHLIGHTING.
 *
 * ONE STORED VALUE, and one place that knows its name: the key literal and the
 * default both come from `MermaidSourceHighlightPreference.ts`, which is also
 * what the diagram block itself reads. So this control cannot drift onto a
 * different key, and it cannot disagree with the pane about what "unset" means.
 * See that module for why the key is a pinned literal rather than
 * `PrefKey.SuperMermaidSourceHighlighting` and why the default is applied on
 * read rather than taken from `PrefDefaults`.
 *
 * TAKES EFFECT LIVE. `application.setPreference` emits
 * `ApplicationEvent.PreferencesChanged`, which both `usePreference` here and
 * `useMermaidSourceHighlightingEnabled` in the block subscribe to, so every open
 * diagram re-renders at once with no reload.
 *
 * NOT MIRRORED INTO THE PER-BLOCK MERMAID SETTINGS PANEL, on purpose. That panel
 * (`MermaidSettingsPanel`) configures ONE DIAGRAM's appearance — its mermaid
 * theme, fit mode, background, zoom, size — and every value it holds is stored
 * in that node and travels with the note. This is neither: it is an editor
 * chrome preference, it is account-wide, and it changes nothing a reader of the
 * note would ever see. Putting it there would also invite the obvious confusion
 * with that panel's `theme` control, which selects one of mermaid's OWN diagram
 * themes. The user asked for it "in user settings", and this is where the
 * other Super-editor display preferences already live.
 */
const MermaidSourceHighlighting: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation(['settings', 'editor'])
  const stored = usePreference(MERMAID_SOURCE_HIGHLIGHT_PREF_KEY)
  const enabled = normalizeMermaidSourceHighlighting(stored)

  const toggle = useCallback(
    (next: boolean) => {
      void Promise.resolve(application.setPreference(MERMAID_SOURCE_HIGHLIGHT_PREF_KEY, next)).catch(console.error)
    },
    [application],
  )

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('mermaidHighlightSettingsTitle')}</Title>
        <div className="mt-2" data-test="mermaid-source-highlighting-settings">
          <div className="flex justify-between gap-2 md:items-center">
            <div className="flex flex-col">
              <Subtitle>{t('mermaidHighlightSettingsToggle')}</Subtitle>
              <Text>
                <Trans
                  t={t}
                  i18nKey="mermaidHighlightSettingsHelp"
                  values={{
                    codeView: t('editor:mermaidUiView_code'),
                    splitView: t('editor:mermaidUiView_split'),
                    directive: '%%{init}%%',
                  }}
                  components={{ syntax: <code dir="ltr" /> }}
                />
              </Text>
            </div>
            <Switch
              aria-label={t('mermaidHighlightSettingsToggle')}
              onChange={toggle}
              checked={enabled}
              className="mermaid-source-highlighting-switch"
            />
          </div>
          <Text className="text-passive-0 mt-4">
            {t('mermaidHighlightSettingsDiagramTheme', { theme: t('editor:mermaidUiThemeField') })}
          </Text>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default MermaidSourceHighlighting
