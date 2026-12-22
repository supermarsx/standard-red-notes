import SidebarButton from './SidebarButton'
import { useTranslation } from 'react-i18next'
import { FunctionComponent, useCallback } from 'react'
import { observer } from 'mobx-react-lite'
import { classNames } from '@standardrednotes/utils'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { navigationEntryProjection, useNavigationMini } from './navigationMini'

type Props = {
  application: WebApplication
}

const NotesSectionButton: FunctionComponent<Props> = ({ application }) => {
  const { t } = useTranslation('navigation')
  const label = t('notes')
  const activeViewTab = application.paneController.activeViewTab
  const isOpen = activeViewTab?.kind === 'pane' && activeViewTab.paneId === AppPaneId.NotesExplorer

  const handleClick = useCallback(() => {
    application.paneController.openPaneTab(AppPaneId.NotesExplorer)
  }, [application])

  const isMini = useNavigationMini()
  const entry = navigationEntryProjection({ mini: isMini, isActive: isOpen, label })

  return (
    <SidebarButton
      menuTitle={label}
      pane={{ controller: application.paneController, id: AppPaneId.NotesExplorer }}
      className={entry.className}
      {...entry.labelProps}
      onClick={handleClick}
      aria-pressed={isOpen}
    >
      <Icon type="notes" className={classNames('flex-shrink-0', isOpen ? 'text-info' : 'text-neutral')} />
      {entry.showLabel && <span className={entry.labelClassName}>{label}</span>}
    </SidebarButton>
  )
}

export default observer(NotesSectionButton)
