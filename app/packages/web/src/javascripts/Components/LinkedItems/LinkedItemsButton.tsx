import { LinkingController } from '@/Controllers/LinkingController'
import { observer } from 'mobx-react-lite'
import { useRef, useCallback, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import RoundIconButton from '../Button/RoundIconButton'
import Popover from '../Popover/Popover'
import LinkedItemsPanel from './LinkedItemsPanel'
import { useApplication } from '../ApplicationProvider'

type Props = {
  linkingController: LinkingController
  onClick?: () => void
  onClickPreprocessing?: () => Promise<void>
}

const LinkedItemsButton = ({ linkingController, onClick, onClickPreprocessing }: Props) => {
  const application = useApplication()
  const { t } = useTranslation('notes')
  const { activeItem, isLinkingPanelOpen, setIsLinkingPanelOpen } = linkingController
  const buttonRef = useRef<HTMLButtonElement>(null)

  const toggleMenu = useCallback(async () => {
    const willMenuOpen = !isLinkingPanelOpen
    if (willMenuOpen && onClickPreprocessing) {
      await onClickPreprocessing()
    }
    setIsLinkingPanelOpen(willMenuOpen)
    if (onClick) {
      onClick()
    }
  }, [isLinkingPanelOpen, onClick, onClickPreprocessing, setIsLinkingPanelOpen])

  useEffect(
    () => application.commands.add('open-linked-items-panel', t('linkedItemsOpenPanel'), toggleMenu, 'link'),
    [application.commands, t, toggleMenu],
  )

  if (!activeItem) {
    return null
  }

  return (
    <>
      <RoundIconButton label={t('linkedItemsOpenPanel')} onClick={toggleMenu} ref={buttonRef} icon="link" />
      <Popover
        title={t('linkedItemsTitle')}
        togglePopover={toggleMenu}
        anchorElement={buttonRef}
        open={isLinkingPanelOpen}
        className="pb-2"
        forceFullHeightOnMobile
      >
        <LinkedItemsPanel item={activeItem} />
      </Popover>
    </>
  )
}

export default observer(LinkedItemsButton)
