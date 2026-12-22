import { useEffect } from 'react'
import { consumeExplorerSearch } from './useExplorerShortcuts'
import { observer } from 'mobx-react-lite'
import { ElementIds } from '@/Constants/ElementIDs'
import ContentListView from '../ContentListView/ContentListView'
import type { PaneViewTabProps } from '../NoteGroupView/PaneViewTabRoutes'

export default observer(function NotesExplorerView({ application }: PaneViewTabProps) {
  const enabled = !application.paneController.notesPanelEnabled
  useEffect(() => {
    if (enabled && consumeExplorerSearch(application)) {
      document.getElementById(ElementIds.SearchBar)?.focus()
    }
  }, [application, enabled])
  if (!enabled) {
    return null
  }
  return <ContentListView explorer id={ElementIds.ItemsColumn} application={application} />
})
