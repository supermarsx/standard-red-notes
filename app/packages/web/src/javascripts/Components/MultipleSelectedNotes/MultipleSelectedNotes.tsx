import { IlNotesIcon } from '@standardrednotes/icons'
import { observer } from 'mobx-react-lite'
import NotesOptionsPanel from '@/Components/NotesOptions/NotesOptionsPanel'
import { WebApplication } from '@/Application/WebApplication'
import PinNoteButton from '@/Components/PinNoteButton/PinNoteButton'
import Button from '../Button/Button'
import { useCallback } from 'react'
import ChangeMultipleButton from '../ChangeEditor/ChangeMultipleButton'
import { useTranslation } from 'react-i18next'

type Props = {
  application: WebApplication
}

const MultipleSelectedNotes = ({ application }: Props) => {
  const { t } = useTranslation(['settings', 'notes'])
  const { notesController, itemListController } = application
  const count = notesController.selectedNotesCount
  const title = t('workspaceSelectedNotesCount', { count })

  const cancelMultipleSelection = useCallback(() => {
    itemListController.cancelMultipleSelection()
  }, [itemListController])

  return (
    <div className="flex h-full flex-col items-center">
      <div className="flex w-full items-center justify-between p-4">
        <h1 className="m-0 text-lg font-bold">{title}</h1>
        <div className="flex">
          <div className="me-3">
            <ChangeMultipleButton application={application} notesController={notesController} />
          </div>
          <div className="me-3">
            <PinNoteButton notesController={notesController} />
          </div>
          <NotesOptionsPanel notesController={notesController} />
        </div>
      </div>
      <div className="flex min-h-full w-full max-w-md flex-grow flex-col items-center justify-center md:min-h-0">
        <IlNotesIcon className="block" />
        <h2 className="m-0 mt-4 text-center text-lg font-bold">{title}</h2>
        <p className="mt-2 max-w-60 text-center text-sm">{t('workspaceSelectedNotesActions')}</p>
        <Button className="mt-2.5" onClick={cancelMultipleSelection}>
          {t('notes:cancelMultipleSelection')}
        </Button>
      </div>
    </div>
  )
}

export default observer(MultipleSelectedNotes)
