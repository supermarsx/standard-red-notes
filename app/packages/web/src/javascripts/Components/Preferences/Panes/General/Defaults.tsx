import { PrefKey, Platform, PrefValue } from '@standardrednotes/snjs'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import { WebApplication } from '@/Application/WebApplication'
import { FunctionComponent, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Switch from '@/Components/Switch/Switch'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import usePreference from '@/Hooks/usePreference'
import Dropdown from '@/Components/Dropdown/Dropdown'
import { DropdownItem } from '@/Components/Dropdown/DropdownItem'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import {
  SUPER_TOOLBAR_AUTO_HIDE_PREF_KEY,
  normalizeSuperToolbarAutoHide,
} from '@/Components/SuperEditor/Plugins/ToolbarPlugin/ToolbarAutoHidePreference'

type Props = {
  application: WebApplication
}

export const AndroidConfirmBeforeExitKey = 'ConfirmBeforeExit'

const Defaults: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation(['settings', 'editor'])
  const [androidConfirmBeforeExit, setAndroidConfirmBeforeExit] = useState(
    () => (application.getValue(AndroidConfirmBeforeExitKey) as boolean) ?? true,
  )

  const isMobile = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)

  const addNoteToParentFolders = usePreference(PrefKey.NoteAddToParentFolders)

  const alwaysShowSuperToolbar = usePreference(PrefKey.AlwaysShowSuperToolbar)
  // The key and what an unset value means both come from
  // `ToolbarAutoHidePreference.ts`, which is also what the toolbar reads, so this
  // switch and the toolbar cannot disagree. Only an explicit `true` is on.
  const superToolbarAutoHide = normalizeSuperToolbarAutoHide(usePreference(SUPER_TOOLBAR_AUTO_HIDE_PREF_KEY))
  const defaultSuperImageAlignment = usePreference(PrefKey.SuperNoteImageAlignment)
  const imageAlignmentOptions = useMemo(
    (): DropdownItem[] => [
      {
        icon: 'format-align-left',
        label: t('editor:leftAlign'),
        value: 'left',
      },
      {
        icon: 'format-align-center',
        label: t('editor:centerAlign'),
        value: 'center',
      },
      {
        icon: 'format-align-right',
        label: t('editor:rightAlign'),
        value: 'right',
      },
    ],
    [t],
  )

  const toggleAndroidConfirmBeforeExit = () => {
    const newValue = !androidConfirmBeforeExit
    setAndroidConfirmBeforeExit(newValue)
    application.setValue(AndroidConfirmBeforeExitKey, newValue)
  }

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title>{t('noteDefaultsTitle')}</Title>
        {application.platform === Platform.Android && (
          <>
            <div className="flex justify-between gap-2 md:items-center">
              <div className="flex flex-col">
                <Subtitle>{t('noteDefaultsAndroidConfirm')}</Subtitle>
                <Text>{t('noteDefaultsAndroidConfirmDescription')}</Text>
              </div>
              <Switch
                aria-label={t('noteDefaultsAndroidConfirm')}
                onChange={toggleAndroidConfirmBeforeExit}
                checked={androidConfirmBeforeExit}
              />
            </div>
            <HorizontalSeparator classes="my-4" />
          </>
        )}
        <div className="flex justify-between gap-2 md:items-center">
          <div className="flex flex-col">
            <Subtitle>{t('noteDefaultsParentTags')}</Subtitle>
            <Text>{t('noteDefaultsParentTagsDescription')}</Text>
          </div>
          <Switch
            aria-label={t('noteDefaultsParentTags')}
            onChange={() => {
              application.setPreference(PrefKey.NoteAddToParentFolders, !addNoteToParentFolders).catch(console.error)
            }}
            checked={addNoteToParentFolders}
          />
        </div>
        <HorizontalSeparator classes="my-4" />
        {!isMobile && (
          <>
            <div className="flex justify-between gap-2 md:items-center">
              <div className="flex flex-col">
                <Subtitle>{t('noteDefaultsAlwaysVisibleToolbar')}</Subtitle>
                <Text>{t('noteDefaultsAlwaysVisibleToolbarDescription')}</Text>
              </div>
              <Switch
                aria-label={t('noteDefaultsAlwaysVisibleToolbar')}
                onChange={() => {
                  application
                    .setPreference(PrefKey.AlwaysShowSuperToolbar, !alwaysShowSuperToolbar)
                    .catch(console.error)
                }}
                checked={alwaysShowSuperToolbar}
              />
            </div>
            <HorizontalSeparator classes="my-4" />
            {/* Collapsing belongs to the always-visible toolbar above: the floating
                toolbar already shows only while text is selected, so with that
                setting off there is nothing here to hide. The switch is disabled
                then, and says why, rather than being a control that silently does
                nothing. It still shows what was chosen, so turning the toolbar
                back on brings the choice back with it. */}
            <div className="flex justify-between gap-2 md:items-center" data-test="super-toolbar-auto-hide-setting">
              <div className="flex flex-col">
                <Subtitle>{t('noteDefaultsCollapseToolbar')}</Subtitle>
                <Text>{t('noteDefaultsCollapseToolbarDescription')}</Text>
                {!alwaysShowSuperToolbar && (
                  <div data-test="super-toolbar-auto-hide-unavailable">
                    <Text className="text-passive-0 mt-1">{t('noteDefaultsCollapseToolbarUnavailable')}</Text>
                  </div>
                )}
              </div>
              <Switch
                aria-label={t('noteDefaultsCollapseToolbar')}
                onChange={(enabled) => {
                  application.setPreference(SUPER_TOOLBAR_AUTO_HIDE_PREF_KEY, enabled).catch(console.error)
                }}
                checked={superToolbarAutoHide}
                disabled={!alwaysShowSuperToolbar}
              />
            </div>
            <HorizontalSeparator classes="my-4" />
          </>
        )}
        <div>
          <Subtitle>{t('noteDefaultsImageAlignment')}</Subtitle>
          <div className="mt-2">
            <Dropdown
              label={t('noteDefaultsImageAlignment')}
              items={imageAlignmentOptions}
              value={defaultSuperImageAlignment}
              onChange={(alignment) => {
                application
                  .setPreference(
                    PrefKey.SuperNoteImageAlignment,
                    alignment as PrefValue[PrefKey.SuperNoteImageAlignment],
                  )
                  .catch(console.error)
              }}
            />
          </div>
        </div>
      </PreferencesSegment>
    </PreferencesGroup>
  )
}

export default Defaults
