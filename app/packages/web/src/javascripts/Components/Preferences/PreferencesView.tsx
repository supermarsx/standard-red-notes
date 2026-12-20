import { useTranslation } from 'react-i18next'
import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { PreferencesSessionController } from './Controller/PreferencesSessionController'
import PreferencesCanvas from './PreferencesCanvas'
import { PreferencesProps } from './PreferencesProps'
import { useAndroidBackHandler } from '@/NativeMobileWeb/useAndroidBackHandler'
import { classNames } from '@standardrednotes/snjs'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import Icon from '../Icon/Icon'
import RoundIconButton from '../Button/RoundIconButton'
import { useEditorBehavior } from '@/View/editorBehavior'

const PreferencesView: FunctionComponent<PreferencesProps & { active: boolean; onlyTab: boolean }> = ({
  application,
  closePreferences,
  active,
  onlyTab,
}) => {
  const { t } = useTranslation('settings')
  const { hideSingleTab } = useEditorBehavior(onlyTab ? application : undefined)
  const { currentPane, paneRequest } = application.preferencesController
  const menu = useMemo(
    () => new PreferencesSessionController(application, application.enableUnfinishedFeatures),
    [application],
  )
  const [showPane, setShowPane] = useState(false)
  const showContent = useCallback(() => setShowPane(true), [])
  const showMenu = useCallback(() => setShowPane(false), [])

  useEffect(() => menu.observe(), [menu])

  useEffect(() => {
    menu.selectPane(currentPane)
    if (paneRequest > 0) {
      showContent()
    }
  }, [menu, currentPane, paneRequest, showContent])

  const isMobileScreen = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)
  const addAndroidBackHandler = useAndroidBackHandler()

  useEffect(() => {
    if (!active) {
      return
    }
    return (
      addAndroidBackHandler(() => {
        if (isMobileScreen && showPane) {
          showMenu()
        } else {
          closePreferences()
        }
        return true
      }) ?? undefined
    )
  }, [active, addAndroidBackHandler, closePreferences, isMobileScreen, showMenu, showPane])

  const title = t('preferences:title')

  return (
    <section
      id="workspace-settings-panel"
      role="tabpanel"
      aria-label={title}
      hidden={!active}
      className={classNames(
        'bg-default @container/settings min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
        active && 'flex',
      )}
    >
      <header className="border-border flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <div className="@min-[44rem]/settings:hidden">
          <button
            type="button"
            onClick={showPane ? showMenu : closePreferences}
            className="hover:bg-contrast text-passive-0 hover:text-text flex items-center gap-1 rounded px-2 py-1"
          >
            <Icon type="chevron-left" size="small" className="rtl:rotate-180" />
            {showPane ? t('menu') : t('common:back')}
          </button>
        </div>
        <h1 className="text-sm font-semibold">{title}</h1>
        {onlyTab && hideSingleTab && (
          <RoundIconButton
            className="ms-auto hidden @min-[44rem]/settings:flex"
            icon="close"
            label={t('closePreferences')}
            onClick={closePreferences}
          />
        )}
      </header>
      <PreferencesCanvas
        menu={menu}
        application={application}
        closePreferences={closePreferences}
        mobileShowContent={showPane}
        onSelectPane={showContent}
      />
    </section>
  )
}

export default observer(PreferencesView)
