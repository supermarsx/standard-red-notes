import { UIFeature, NativeFeatureIdentifier, FeatureStatus, ThemeFeatureDescription } from '@standardrednotes/snjs'
import { FunctionComponent, MouseEventHandler, useCallback, useMemo } from 'react'
import { usePremiumModal } from '@/Hooks/usePremiumModal'
import { isMobileScreen } from '@/Utils'
import { classNames } from '@standardrednotes/utils'
import MenuSwitchButtonItem from '../Menu/MenuSwitchButtonItem'
import MenuRadioButtonItem from '../Menu/MenuRadioButtonItem'
import { useKeyboardService } from '../KeyboardServiceProvider'
import { TOGGLE_DARK_MODE_COMMAND } from '@standardrednotes/ui-services'
import { KeyboardShortcutIndicator } from '../KeyboardShortcutIndicator/KeyboardShortcutIndicator'
import { useApplication } from '../ApplicationProvider'
import { selectBuiltInTheme } from '../Preferences/Panes/Appearance/ThemeSelection'
import { useTranslation } from 'react-i18next'
import { themeDisplayName } from '../Preferences/Panes/Appearance/themeDisplayName'

type Props = {
  uiFeature: UIFeature<ThemeFeatureDescription>
  customThemeActive?: boolean
}

const ThemesMenuButton: FunctionComponent<Props> = ({ uiFeature, customThemeActive = false }) => {
  const application = useApplication()
  const { t } = useTranslation('settings')
  const keyboardService = useKeyboardService()
  const premiumModal = usePremiumModal()
  const displayName = themeDisplayName(uiFeature, t)

  const isThirdPartyTheme = useMemo(
    () => application.features.isThirdPartyFeature(uiFeature.featureIdentifier),
    [application, uiFeature.featureIdentifier],
  )
  const isEntitledToTheme = useMemo(
    () => application.features.getFeatureStatus(uiFeature.uniqueIdentifier) === FeatureStatus.Entitled,
    [application, uiFeature.uniqueIdentifier],
  )
  const canActivateTheme = useMemo(() => isEntitledToTheme || isThirdPartyTheme, [isEntitledToTheme, isThirdPartyTheme])

  const toggleTheme = useCallback(() => {
    if (!canActivateTheme) {
      premiumModal.activate(t('appearanceNamedTheme', { name: displayName }))
      return
    }

    const isThemeLayerable = uiFeature.layerable

    const themeIsLayerableOrNotActive =
      isThemeLayerable || customThemeActive || !application.componentManager.isThemeActive(uiFeature)

    if (themeIsLayerableOrNotActive) {
      if (isThemeLayerable) {
        void application.themeManager.selectTheme(uiFeature)
      } else {
        void selectBuiltInTheme(application, uiFeature)
      }
    }
  }, [application, canActivateTheme, customThemeActive, displayName, uiFeature, premiumModal, t])

  const onClick: MouseEventHandler<HTMLButtonElement> = useCallback(
    (event) => {
      event.preventDefault()
      toggleTheme()
    },
    [toggleTheme],
  )

  const isMobile = application.isNativeMobileWeb() || isMobileScreen()
  const shouldHideButton = uiFeature.featureIdentifier === NativeFeatureIdentifier.TYPES.DynamicTheme && isMobile

  const darkThemeShortcut = useMemo(() => {
    if (uiFeature.featureIdentifier === NativeFeatureIdentifier.TYPES.DarkTheme) {
      return keyboardService.keyboardShortcutForCommand(TOGGLE_DARK_MODE_COMMAND)
    }
  }, [keyboardService, uiFeature.featureIdentifier])

  if (shouldHideButton) {
    return null
  }

  const themeActive =
    application.componentManager.isThemeActive(uiFeature) && (uiFeature.layerable || !customThemeActive)

  const dockIcon = uiFeature.dockIcon

  return uiFeature.layerable ? (
    <MenuSwitchButtonItem checked={themeActive} onChange={() => toggleTheme()}>
      <bdi>{displayName}</bdi>
    </MenuSwitchButtonItem>
  ) : (
    <MenuRadioButtonItem checked={themeActive} onClick={onClick}>
      <bdi className={classNames('me-auto', themeActive ? 'font-semibold' : undefined)}>{displayName}</bdi>
      {darkThemeShortcut && <KeyboardShortcutIndicator className="me-2" shortcut={darkThemeShortcut} />}
      {uiFeature && (
        <div
          className="h-5 w-5 rounded-full"
          style={{
            backgroundColor: dockIcon?.background_color,
          }}
        ></div>
      )}
    </MenuRadioButtonItem>
  )
}

export default ThemesMenuButton
