import { PaneLayout } from '@/Controllers/PaneController/PaneLayout'
import useIsTabletOrMobileScreen from '@/Hooks/useIsTabletOrMobileScreen'
import { StatusServiceEvent, classNames } from '@standardrednotes/snjs'
import RoundIconButton from '../Button/RoundIconButton'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { useState, useEffect } from 'react'
import { useApplication } from '../ApplicationProvider'
import CountBubble from '../Preferences/PreferencesComponents/CountBubble'
import { useTranslation } from 'react-i18next'

/** This button is displayed in the items list header */
export const NavigationMenuButton = ({ isVisible }: { isVisible: boolean }) => {
  const { t, i18n } = useTranslation('settings')
  const application = useApplication()
  const { setPaneLayout } = useResponsiveAppPane()
  const { isMobile } = useIsTabletOrMobileScreen()

  const [bubbleCount, setBubbleCount] = useState<string | undefined>(() => {
    return application.status.totalPreferencesBubbleCount
      ? application.status.totalPreferencesBubbleCount.toString()
      : undefined
  })
  useEffect(() => {
    return application.status.addEventObserver((event, message) => {
      if (event !== StatusServiceEvent.PreferencesBubbleCountChanged) {
        return
      }
      setBubbleCount(message)
    })
  }, [application.status])

  return (
    <div className={classNames(isVisible ? 'flex' : 'hidden', 'relative h-10 w-10', 'me-3')}>
      <RoundIconButton
        onClick={() => {
          setPaneLayout(PaneLayout.TagSelection)
        }}
        label={t('workspaceOpenNavigationMenu')}
        icon="menu-variant"
      />
      {isMobile && bubbleCount && (
        <CountBubble
          position={i18n.dir() === 'rtl' ? 'left' : 'right'}
          count={new Intl.NumberFormat(i18n.resolvedLanguage).format(Number(bubbleCount))}
        />
      )}
    </div>
  )
}
