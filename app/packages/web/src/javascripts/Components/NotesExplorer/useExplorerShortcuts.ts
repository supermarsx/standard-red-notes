import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { CREATE_NEW_NOTE_KEYBOARD_COMMAND, SEARCH_KEYBOARD_COMMAND } from '@standardrednotes/ui-services'
import type { WebApplication } from '@/Application/WebApplication'
import { PaneLayout } from '@/Controllers/PaneController/PaneLayout'
import { viewTabOwnsCreateShortcut } from '@/Controllers/PaneController/ViewTab'
import { AppPaneId } from '../Panes/AppPaneMetadata'

const pendingSearch = new WeakSet<WebApplication>()

export function consumeExplorerSearch(application: WebApplication) {
  return pendingSearch.delete(application)
}

// ContentListView owns both shortcuts while mounted. Avoid keeping a second,
// hidden list alive just to handle commands from other tabs.
export function useExplorerShortcuts(application: WebApplication) {
  const { t } = useTranslation('settings')
  const { paneController } = application
  const inactive = !paneController.notesPanelEnabled && paneController.activeViewTabId !== AppPaneId.NotesExplorer
  const canCreate = inactive && !viewTabOwnsCreateShortcut(paneController.activeViewTab)

  useEffect(() => {
    if (!inactive) {
      return
    }
    return application.keyboardService.addCommandHandlers([
      {
        command: SEARCH_KEYBOARD_COMMAND,
        category: 'General',
        description: 'Toggle global search',
        onKeyDown: (event) => {
          event.preventDefault()
          pendingSearch.add(application)
          paneController.openPaneTab(AppPaneId.NotesExplorer)
        },
      },
    ])
  }, [application, paneController, inactive])

  useEffect(() => {
    if (!canCreate) {
      return
    }
    return application.commands.addWithShortcut(
      CREATE_NEW_NOTE_KEYBOARD_COMMAND,
      'General',
      t('commandTitle_global-create-note'),
      async (event) => {
        event?.preventDefault()
        await application.itemListController.createNewNote(undefined, undefined, undefined, true)
        paneController.setPaneLayout(PaneLayout.Editing)
      },
      'add',
      'settings:commandTitle_global-create-note',
    )
  }, [application, paneController, canCreate, t])
}
