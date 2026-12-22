/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { CREATE_NEW_NOTE_KEYBOARD_COMMAND, SEARCH_KEYBOARD_COMMAND } from '@standardrednotes/ui-services'
import type { WebApplication } from '@/Application/WebApplication'
import { ElementIds } from '@/Constants/ElementIDs'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import NotesExplorerView from './NotesExplorerView'
import { useExplorerShortcuts } from './useExplorerShortcuts'

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
jest.mock('../ContentListView/ContentListView', () => {
  const { ElementIds } = jest.requireActual('@/Constants/ElementIDs')
  return ({ explorer, id }: { explorer: boolean; id: string }) =>
    explorer ? (
      <div id={id}>
        <input id={ElementIds.SearchBar} />
      </div>
    ) : null
})

it('hands shortcuts to the mounted list, focuses search and leaves Files in charge of uploads', async () => {
  const target = document.createElement('div')
  document.body.append(target)
  const root = createRoot(target)
  const removeSearch = jest.fn()
  const removeCreate = jest.fn()
  const addCommandHandlers = jest.fn().mockReturnValue(removeSearch)
  const addWithShortcut = jest.fn().mockReturnValue(removeCreate)
  const createNewNote = jest.fn()
  const paneController = {
    notesPanelEnabled: false,
    activeViewTabId: undefined as AppPaneId | undefined,
    get activeViewTab() {
      return { kind: 'pane', paneId: this.activeViewTabId }
    },
    openPaneTab: jest.fn(),
    setPaneLayout: jest.fn(),
  }
  const application = {
    paneController,
    keyboardService: { addCommandHandlers },
    commands: { addWithShortcut },
    itemListController: { createNewNote },
  } as unknown as WebApplication
  function Workspace() {
    useExplorerShortcuts(application)
    return paneController.activeViewTabId === AppPaneId.NotesExplorer ? (
      <NotesExplorerView application={application} id={AppPaneId.NotesExplorer} />
    ) : null
  }
  const render = () => act(async () => root.render(<Workspace />))
  try {
    await render()
    expect(addWithShortcut.mock.calls[0][0]).toBe(CREATE_NEW_NOTE_KEYBOARD_COMMAND)
    await addWithShortcut.mock.calls[0][3]()
    expect(createNewNote).toHaveBeenCalledTimes(1)
    paneController.activeViewTabId = AppPaneId.Files
    await render()
    expect(removeCreate).toHaveBeenCalledTimes(1)
    expect(addWithShortcut).toHaveBeenCalledTimes(1)
    const [search] = addCommandHandlers.mock.calls[0][0]
    expect(search.command).toBe(SEARCH_KEYBOARD_COMMAND)
    search.onKeyDown({ preventDefault: jest.fn() })
    expect(paneController.openPaneTab).toHaveBeenCalledWith(AppPaneId.NotesExplorer)
    paneController.activeViewTabId = AppPaneId.NotesExplorer
    await render()
    expect(removeSearch).toHaveBeenCalledTimes(1)
    expect(document.activeElement?.id).toBe(ElementIds.SearchBar)
    expect(target.querySelectorAll('#' + ElementIds.ItemsColumn)).toHaveLength(1)
    paneController.notesPanelEnabled = true
    paneController.activeViewTabId = undefined
    await render()
    expect(target.childElementCount).toBe(0)
    expect(addCommandHandlers).toHaveBeenCalledTimes(1)
    expect(addWithShortcut).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    target.remove()
  }
})
