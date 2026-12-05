import { WebApplicationGroup } from '@/Application/WebApplicationGroup'
import { FunctionComponent, useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import WorkspaceSwitcherMenu from '@/Components/AccountMenu/WorkspaceSwitcher/WorkspaceSwitcherMenu'
import Button from '@/Components/Button/Button'
import Icon from '@/Components/Icon/Icon'
import Popover from '../Popover/Popover'

type Props = {
  mainApplicationGroup: WebApplicationGroup
}

const LockscreenWorkspaceSwitcher: FunctionComponent<Props> = ({ mainApplicationGroup }) => {
  const { t } = useTranslation('account')
  const label = t('switchWorkspace')
  const buttonRef = useRef<HTMLButtonElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)

  const toggleMenu = useCallback(() => {
    setIsOpen((isOpen) => !isOpen)
  }, [])

  return (
    <div ref={containerRef}>
      <Button ref={buttonRef} onClick={toggleMenu} className="mt-2 flex min-w-76 items-center justify-center">
        <Icon type="user-switch" className="text-neutral me-2" />
        {label}
      </Button>
      <Popover
        title={label}
        align="center"
        anchorElement={buttonRef}
        open={isOpen}
        overrideZIndex="z-modal"
        side="inline-end"
        togglePopover={toggleMenu}
      >
        <WorkspaceSwitcherMenu mainApplicationGroup={mainApplicationGroup} hideWorkspaceOptions={true} />
      </Popover>
    </div>
  )
}

export default LockscreenWorkspaceSwitcher
