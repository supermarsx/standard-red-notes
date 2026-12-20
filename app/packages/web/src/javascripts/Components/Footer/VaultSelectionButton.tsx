import { classNames } from '@standardrednotes/utils'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '../Icon/Icon'
import Popover from '../Popover/Popover'
import StyledTooltip from '../StyledTooltip/StyledTooltip'
import VaultSelectionMenu from '../VaultSelectionMenu/VaultSelectionMenu'
import { useApplication } from '../ApplicationProvider'
import RoundIconButton from '../Button/RoundIconButton'
import { observer } from 'mobx-react-lite'

const VaultSelectionButton = ({ isMobileNavigation = false }: { isMobileNavigation?: boolean }) => {
  const { t } = useTranslation('sharing')
  const application = useApplication()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const exclusivelyShownVault = application.vaultDisplayService.exclusivelyShownVault

  const [isOpen, setIsOpen] = useState(false)
  const toggleMenu = () => setIsOpen(!isOpen)

  if (!application.featuresController.isVaultsEnabled()) {
    return null
  }

  return (
    <>
      <StyledTooltip label={t('vaultSelectionMenu')} localizeLabel={false}>
        {isMobileNavigation ? (
          <RoundIconButton
            className="bg-default ml-2.5"
            onClick={toggleMenu}
            label={t('vaultSelectionMenu')}
            aria-expanded={isOpen}
            icon="safe-square"
          />
        ) : (
          <button
            onClick={toggleMenu}
            className="flex h-full cursor-pointer items-center justify-center"
            aria-label={t('vaultSelectionMenu')}
            aria-expanded={isOpen}
            ref={buttonRef}
          >
            <div className="flex items-center">
              <Icon
                type="safe-square"
                className={classNames(
                  isOpen ? 'text-info' : exclusivelyShownVault ? 'text-success' : '',
                  'hover:text-info rounded',
                )}
              />
              {exclusivelyShownVault && (
                <div className={classNames('ml-1 text-xs font-bold', isOpen && 'text-info')}>
                  {exclusivelyShownVault.name}
                </div>
              )}
            </div>
          </button>
        )}
      </StyledTooltip>
      <Popover
        title={t('vaultOptions')}
        togglePopover={toggleMenu}
        anchorElement={buttonRef}
        open={isOpen}
        side="top"
        align="start"
        className="py-2"
      >
        <VaultSelectionMenu />
      </Popover>
    </>
  )
}

export default observer(VaultSelectionButton)
