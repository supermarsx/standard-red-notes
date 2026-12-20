import { useTranslation } from 'react-i18next'
import { WebApplication } from '@/Application/WebApplication'
import { UIFeature, GetDarkThemeFeature } from '@standardrednotes/snjs'
import { TOGGLE_DARK_MODE_COMMAND } from '@standardrednotes/ui-services'
import { classNames } from '@standardrednotes/utils'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useKeyboardService } from '../KeyboardServiceProvider'
import Icon from '../Icon/Icon'
import Popover from '../Popover/Popover'
import QuickSettingsMenu from '../QuickSettingsMenu/QuickSettingsMenu'
import StyledTooltip from '../StyledTooltip/StyledTooltip'
import RoundIconButton from '../Button/RoundIconButton'
import mergeRegister from '../../Hooks/mergeRegister'
import { selectBuiltInTheme } from '../Preferences/Panes/Appearance/ThemeSelection'

type Props = {
  application: WebApplication
  isMobileNavigation?: boolean
}

const QuickSettingsButton = ({ application, isMobileNavigation = false }: Props) => {
  const { t } = useTranslation('settings')
  const buttonRef = useRef<HTMLButtonElement>(null)
  const keyboardService = useKeyboardService()

  const [isOpen, setIsOpen] = useState(false)
  const toggleMenu = useCallback(() => setIsOpen((isOpen) => !isOpen), [])

  useEffect(() => {
    if (isMobileNavigation) {
      return
    }

    const darkThemeFeature = new UIFeature(GetDarkThemeFeature())

    return mergeRegister(
      application.commands.addWithShortcut(TOGGLE_DARK_MODE_COMMAND, 'General', t('toggleDarkMode'), () => {
        void selectBuiltInTheme(application, darkThemeFeature, { toggleActive: true })
        return true
      }),
      application.commands.add('open-quick-settings-menu', t('openQuickSettings'), toggleMenu, 'themes'),
    )
  }, [application, isMobileNavigation, keyboardService, toggleMenu, t])

  return (
    <>
      <StyledTooltip label={t('openQuickSettings')} localizeLabel={false}>
        {isMobileNavigation ? (
          <RoundIconButton
            className="bg-default ms-2.5"
            onClick={toggleMenu}
            label={t('openQuickSettings')}
            icon="themes"
          />
        ) : (
          <button
            type="button"
            aria-label={t('openQuickSettings')}
            aria-expanded={isOpen}
            onClick={toggleMenu}
            className="flex h-full w-8 cursor-pointer items-center justify-center"
            ref={buttonRef}
          >
            <div className="h-5">
              <Icon type="themes" className={classNames(isOpen && 'text-info', 'hover:text-info rounded')} />
            </div>
          </button>
        )}
      </StyledTooltip>
      <Popover
        title={t('quickSettings')}
        togglePopover={toggleMenu}
        anchorElement={buttonRef}
        open={isOpen}
        side="top"
        align="start"
        className="md:py-2"
      >
        <QuickSettingsMenu closeMenu={toggleMenu} />
      </Popover>
    </>
  )
}

export default QuickSettingsButton
