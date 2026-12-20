import { AppPaneId } from '../Panes/AppPaneMetadata'
import { useResponsiveAppPane } from '../Panes/ResponsivePaneProvider'
import { classNames, IconType } from '@standardrednotes/snjs'
import RoundIconButton from '../Button/RoundIconButton'
import useIsTabletOrMobileScreen from '@/Hooks/useIsTabletOrMobileScreen'
import { PaneLayout } from '@/Controllers/PaneController/PaneLayout'
import { useTranslation } from 'react-i18next'

const MobileItemsListButton = () => {
  const { t } = useTranslation(['settings', 'navigation'])
  const { panes, replacePanes, setPaneLayout } = useResponsiveAppPane()

  const { isTablet, isTabletOrMobile, isMobile } = useIsTabletOrMobileScreen()

  const itemsShown = panes.includes(AppPaneId.Items)

  const iconType: IconType = isTablet && !itemsShown ? 'chevron-right' : 'chevron-left'

  const label = isTablet
    ? t(itemsShown ? 'workspaceHideItemsList' : 'workspaceShowItemsList')
    : t('navigation:goToItemsList')

  return (
    <RoundIconButton
      className={classNames(isTabletOrMobile ? 'flex' : 'hidden', 'me-3')}
      onClick={() => {
        if (isMobile) {
          void setPaneLayout(PaneLayout.ItemSelection)
        } else {
          if (itemsShown) {
            void replacePanes([AppPaneId.Editor])
          } else {
            void setPaneLayout(PaneLayout.ItemSelection)
          }
        }
      }}
      label={label}
      icon={iconType}
      iconClassName="h-6 w-6 rtl:-scale-x-100"
    />
  )
}

export default MobileItemsListButton
