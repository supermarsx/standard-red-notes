import type { WebApplication } from '@/Application/WebApplication'
import { canChangeTrashItem, trashSelection } from './trashSelection'
import { ContentType, FileItem } from '@standardrednotes/snjs'
import { observer } from 'mobx-react-lite'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../Button/Button'

const TrashActionsBar = ({ application }: { application: WebApplication }) => {
  const { t } = useTranslation(['notes', 'editor'])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const selectable = application.itemListController.items.filter(
    (item) => item.trashed && !item.protected && !application.protections.requiresPasscode(item),
  )
  const selection = trashSelection(application)
  const allTrash = [
    ...application.items.trashedItems,
    ...application.items.getItems<FileItem>(ContentType.TYPES.File).filter((file) => file.trashed),
  ]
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
      <span className="text-passive-1 text-xs">{t('selectedCount', { count: selection.count })}</span>
      <Button
        small
        label={t('editor:selectAll')}
        disabled={busy || !selectable.length}
        onClick={() => {
          application.itemListController.setSelectedUuids(new Set(selectable.map((item) => item.uuid)))
          application.itemListController.enableMultipleSelectionMode()
        }}
      />
      <Button
        small
        label={t('trashActionRestoreSelected')}
        disabled={busy || selection.disabled}
        onClick={() => void perform(selection.restore)}
      />
      <Button
        small
        label={t('trashActionDeleteSelected')}
        disabled={busy || selection.disabled}
        onClick={() => void perform(selection.deletePermanently)}
      />
      <Button
        small
        label={t('emptyTrash')}
        disabled={busy || !allTrash.length || allTrash.some((item) => !canChangeTrashItem(application, item))}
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
