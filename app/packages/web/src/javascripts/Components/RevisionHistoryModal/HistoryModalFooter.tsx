import { NoteHistoryController } from '@/Controllers/NoteHistory/NoteHistoryController'
import { RevisionMetadata } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '@/Components/Button/Button'
import Spinner from '@/Components/Spinner/Spinner'

type Props = {
  dismissModal: () => void
  noteHistoryController: NoteHistoryController
  readonly?: boolean
}

const HistoryModalFooter = ({ dismissModal, noteHistoryController, readonly = false }: Props) => {
  const { t } = useTranslation(['notes', 'common'])
  const { selectedRevision, restoreRevision, restoreRevisionAsCopy, selectedEntry, deleteRemoteRevision } =
    noteHistoryController

  const [isDeletingRevision, setIsDeletingRevision] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)

  const restoreSelectedRevision = useCallback(() => {
    if (selectedRevision) {
      void restoreRevision(selectedRevision)
      dismissModal()
    }
  }, [dismissModal, restoreRevision, selectedRevision])

  const restoreAsCopy = useCallback(async () => {
    if (selectedRevision) {
      void restoreRevisionAsCopy(selectedRevision)
      dismissModal()
    }
  }, [dismissModal, restoreRevisionAsCopy, selectedRevision])

  const deleteSelectedRevision = useCallback(async () => {
    if (!selectedEntry) {
      return
    }

    setIsDeletingRevision(true)
    setDeleteFailed(false)
    try {
      await deleteRemoteRevision(selectedEntry as RevisionMetadata)
    } catch {
      setDeleteFailed(true)
    } finally {
      setIsDeletingRevision(false)
    }
  }, [deleteRemoteRevision, selectedEntry])

  return (
    <div className="border-border flex min-h-6 flex-shrink-0 flex-wrap items-center gap-2.5 border-t border-solid px-2.5 py-2 md:justify-between">
      <Button className="py-1.35" label={t('common:close')} onClick={dismissModal} />
      {selectedRevision && selectedEntry && !readonly && (
        <>
          {(selectedEntry as RevisionMetadata).uuid && (
            <Button
              className="md:ms-auto"
              onClick={deleteSelectedRevision}
              disabled={isDeletingRevision}
              aria-busy={isDeletingRevision}
              aria-label={t('reviewHistoryDeleteRevision')}
            >
              {isDeletingRevision ? <Spinner className="my-1 h-3 w-3" /> : t('reviewHistoryDeleteRevision')}
            </Button>
          )}
          <Button
            className={!(selectedEntry as RevisionMetadata).uuid ? 'md:ms-auto' : ''}
            label={t('reviewHistoryRestoreCopy')}
            onClick={restoreAsCopy}
          />
          <Button className="" label={t('reviewHistoryRestore')} onClick={restoreSelectedRevision} primary />
        </>
      )}
      {deleteFailed && (
        <p role="alert" className="text-danger w-full text-sm">
          {t('reviewHistoryDeleteFailed')}
        </p>
      )}
    </div>
  )
}

export default observer(HistoryModalFooter)
