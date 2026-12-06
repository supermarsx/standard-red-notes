import type { WebApplication } from '@/Application/WebApplication'
import { isNote } from '@standardnotes/snjs'
import { observer } from 'mobx-react-lite'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../Button/Button'

const TrashActionsBar = ({ application }: { application: WebApplication }) => {
  const { t } = useTranslation(['notes', 'editor'])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const notes = application.itemListController.items.filter((item) => isNote(item) && item.trashed)
  const selected = application.notesController.selectedNotes.filter((note) => note.trashed)
  const allTrash = application.items.trashedItems
  const unavailable = (note: (typeof allTrash)[number]) => {
    const vault = application.vaults.getItemVault(note)
    return (
      note.locked ||
      !application.isAuthorizedToRenderItem(note) ||
      (vault?.isSharedVaultListing() && application.vaultUsers.isCurrentUserReadonlyVaultMember(vault))
    )
  }
  const perform = async (action: () => Promise<void>) => {
    setBusy(true)
    setFailed(false)
    try {
      await action()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div
      role="group"
      aria-label={t('trashActionBar')}
      className="border-border flex flex-wrap items-center gap-2 border-b px-3 py-2"
    >
      <span className="text-passive-1 text-xs">{t('selectedCount', { count: selected.length })}</span>
      <Button
        small
        label={t('editor:selectAll')}
        disabled={busy || !notes.length}
        onClick={() => {
          void application.itemListController.selectUuids(
            notes.filter((note) => !note.protected).map((note) => note.uuid),
            true,
          )
        }}
      />
      <Button
        small
        label={t('trashActionRestoreSelected')}
        disabled={busy || !selected.length || selected.some(unavailable)}
        onClick={() => void perform(() => application.notesController.setTrashSelectedNotes(false))}
      />
      <Button
        small
        label={t('trashActionDeleteSelected')}
        disabled={busy || !selected.length || selected.some(unavailable)}
        onClick={() => void perform(() => application.notesController.deleteNotesPermanently())}
      />
      <Button
        small
        label={t('emptyTrash')}
        disabled={busy || !allTrash.length || allTrash.some(unavailable)}
        onClick={() => void perform(() => application.notesController.emptyTrash())}
      />
      {failed && (
        <p role="alert" className="text-danger text-xs">
          {t('trashActionFailed')}
        </p>
      )}
    </div>
  )
}

export default observer(TrashActionsBar)
