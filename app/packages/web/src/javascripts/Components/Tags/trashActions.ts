import type { WebApplication } from '@/Application/WebApplication'
import { ContentType, FileItem, SNNote } from '@standardrednotes/snjs'
import { ToastType } from '@standardrednotes/toast'
import { runInAction } from 'mobx'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import type { SidebarAction } from './SidebarButton'

const pending = new WeakSet<WebApplication>()

export function trashActions(
  app: WebApplication,
  labels: { restore: string; empty: string; failed: () => string },
): SidebarAction[] {
  const unavailable = (item: SNNote | FileItem) => {
    const vault = app.vaults.getItemVault(item)
    return (
      !item.trashed ||
      ('locked' in item && item.locked) ||
      !app.isAuthorizedToRenderItem(item) ||
      (vault?.isSharedVaultListing() && app.vaultUsers.isCurrentUserReadonlyVaultMember(vault))
    )
  }
  const files = () => app.items.getItems<FileItem>(ContentType.TYPES.File).filter((file) => file.trashed)
  const notes = app.items.trashedItems
  const canEmpty = (current: SNNote[]) => {
    const trashedFiles = files()
    return (current.length || trashedFiles.length) && !current.some(unavailable) && !trashedFiles.some(unavailable)
  }
  const ids = new Set(notes.map((note) => note.uuid))
  const canRestore = (current: SNNote[]) =>
    ids.size > 0 && current.length === ids.size && current.every((note) => ids.has(note.uuid) && !unavailable(note))

  const perform = async (restore: boolean) => {
    if (pending.has(app)) {
      return
    }
    pending.add(app)
    try {
      const current = app.items.trashedItems
      if (!restore) {
        if (canEmpty(current)) {
          await app.notesController.emptyTrash()
        }
        return
      }
      if (!canRestore(current)) {
        return
      }
      // The controller snapshots its targets synchronously before hydration. Keep
      // the temporary selection inside one transaction, never across an await.
      const list = app.itemListController
      await runInAction(() => {
        const original = list.selectedUuids
        try {
          list.setSelectedUuids(ids)
          if (canRestore(app.notesController.selectedNotes)) {
            return app.notesController.setTrashSelectedNotes(false)
          }
        } finally {
          list.setSelectedUuids(original)
        }
      })
    } catch {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: labels.failed() }))
    } finally {
      pending.delete(app)
    }
  }

  return [
    {
      label: labels.restore + ' (' + notes.length + ')',
      disabled: pending.has(app) || !canRestore(notes),
      run: () => perform(true),
    },
    { label: labels.empty, disabled: pending.has(app) || !canEmpty(notes), danger: true, run: () => perform(false) },
  ]
}
