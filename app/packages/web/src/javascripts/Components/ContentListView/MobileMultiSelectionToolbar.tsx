import { hasTrashedSelection } from './trashSelection'
import { NotesController } from '@/Controllers/NotesController/NotesController'
import Icon from '../Icon/Icon'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useApplication } from '../ApplicationProvider'
import { SystemViewId, isSmartView } from '@standardrednotes/snjs'

type Props = {
  notesController: NotesController
  navigationController: NavigationController
}

const MobileMultiSelectionToolbar = ({ notesController, navigationController }: Props) => {
  const { t } = useTranslation('common')
  const { selectedNotes } = notesController
  const { selected } = navigationController

  const application = useApplication()
  const files = application.itemListController.selectedFiles
  const trash =
    (selected && isSmartView(selected) && selected.uuid === SystemViewId.TrashedNotes) ||
    hasTrashedSelection(application)
  const archived = selectedNotes.some((note) => note.archived)

  return (
    <div className="bg-contrast pb-safe-bottom flex w-full">
      {!trash && selectedNotes.length > 0 && (
        <>
          <button
            aria-label={t(selectedNotes.some((note) => note.pinned) ? 'unpin' : 'pin')}
            className="active:bg-passive-3 flex-grow px-2 py-3"
            onClick={() => notesController.togglePinSelectedNotes()}
          >
            <Icon type="pin" className="text-info mx-auto" size="large" />
          </button>
          <button
            aria-label={t(archived ? 'unarchive' : 'archive')}
            className="active:bg-passive-3 flex-grow px-2 py-3"
            onClick={() => notesController.toggleArchiveSelectedNotes().catch(console.error)}
          >
            <Icon type={archived ? 'unarchive' : 'archive'} className="text-info mx-auto" size="large" />
          </button>
          <button
            aria-label={t('moveToTrash')}
            className="active:bg-passive-3 flex-grow px-2 py-3"
            onClick={() => notesController.setTrashSelectedNotes(true).catch(console.error)}
          >
            <Icon type="trash" className="text-info mx-auto" size="large" />
          </button>
        </>
      )}
      <button
        aria-label={t('options')}
        disabled={!selectedNotes.length && !files.length}
        className="active:bg-passive-3 flex-grow px-2 py-3"
        onClick={() =>
          !selectedNotes.length && files.length
            ? application.filesController.setShowFileContextMenu(true)
            : notesController.setContextMenuOpen(true)
        }
      >
        <Icon type="more" className="text-info mx-auto" size="large" />
      </button>
    </div>
  )
}

export default observer(MobileMultiSelectionToolbar)
