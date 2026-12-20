import SidebarButton from '../Tags/SidebarButton'
import { useTranslation } from 'react-i18next'
import { FunctionComponent, useCallback } from 'react'
import { observer } from 'mobx-react-lite'
import { classNames } from '@standardrednotes/utils'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { navigationEntryProjection, useNavigationMini } from '../Tags/navigationMini'

type Props = {
  application: WebApplication
}

/**
 * Standard Red Notes: sidebar entry that opens the Files gallery as a tab in the
 * editor tab bar (mirrors BookmarksSectionButton).
 */
const FilesSectionButton: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation('navigation')
  const label = t('files')
  const activeViewTab = application.paneController.activeViewTab
  const isOpen = activeViewTab?.kind === 'pane' && activeViewTab.paneId === AppPaneId.Files

  const handleClick = useCallback(() => {
    application.paneController.openPaneTab(AppPaneId.Files)
  }, [application])

  const isMini = useNavigationMini()
  const entry = navigationEntryProjection({ mini: isMini, isActive: isOpen, label })

  return (
    <SidebarButton
      menuTitle={label}
      pane={{ controller: application.paneController, id: AppPaneId.Files }}
      className={entry.className}
      {...entry.labelProps}
      onClick={handleClick}
      aria-pressed={isOpen}
    >
      <Icon type="attachment-file" className={classNames('flex-shrink-0', isOpen ? 'text-info' : 'text-neutral')} />
      {entry.showLabel && <span className={entry.labelClassName}>{label}</span>}
    </SidebarButton>
  )
}

export default observer(FilesSectionButton)
