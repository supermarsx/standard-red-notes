import { SNNote } from '@standardrednotes/snjs'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import Modal, { ModalAction } from '../../Modal/Modal'
import NoteConflictResolutionView from './NoteConflictResolutionView'

const NoteConflictResolutionModal = ({
  currentNote,
  conflictedNotes,
  close,
}: {
  currentNote: SNNote
  conflictedNotes: SNNote[]
  close: () => void
}) => {
  const { t } = useTranslation(['settings', 'common'])
  const actions = useMemo(
    (): ModalAction[] => [
      {
        label: t('common:cancel'),
        onClick: close,
        type: 'cancel',
        mobileSlot: 'left',
      },
    ],
    [close, t],
  )

  return (
    <Modal title={t('conflictResolveTitle')} className="flex flex-col overflow-hidden" actions={actions} close={close}>
      <NoteConflictResolutionView
        currentNote={currentNote}
        conflictedNotes={conflictedNotes}
        onClose={close}
        className="min-h-0 flex-grow"
      />
    </Modal>
  )
}

export default NoteConflictResolutionModal
