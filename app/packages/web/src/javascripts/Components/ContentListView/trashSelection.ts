import type { WebApplication } from '@/Application/WebApplication'
import type { FileItem, SNNote } from '@standardrednotes/snjs'

export function canChangeTrashItem(application: WebApplication, item: SNNote | FileItem) {
  if (!item.trashed || item.locked || !application.isAuthorizedToRenderItem(item)) {
    return false
  }
  const vault = application.vaults.getItemVault(item)
  return !vault?.isSharedVaultListing() || !application.vaultUsers.isCurrentUserReadonlyVaultMember(vault)
}

export function hasTrashedSelection(application: WebApplication) {
  return (
    application.notesController.selectedNotes.some((note) => note.trashed) ||
    application.itemListController.selectedFiles.some((file) => file.trashed)
  )
}

export function trashSelection(application: WebApplication) {
  const { notesController, itemListController } = application
  const notes = notesController.selectedNotes
  const files = itemListController.selectedFiles
  const items = [...notes, ...files]
  const available = () =>
    items.length > 0 &&
    items.length === itemListController.selectedUuids.size &&
    items.every((item) => itemListController.selectedUuids.has(item.uuid) && canChangeTrashItem(application, item))

  return {
    count: items.length,
    disabled: !available(),
    restore: async () => {
      if (!available()) {
        return
      }
      // Start both before either mutation can move the selection.
      await Promise.all([
        notes.length && notesController.setTrashSelectedNotes(false),
        files.length &&
          application.mutator
            .changeItems(files, (mutator) => {
              mutator.trashed = false
            })
            .then(() => application.sync.sync()),
      ])
    },
    deletePermanently: async () => {
      if (!available()) {
        return
      }
      if (files.length) {
        const result = await application.filesController.deleteFilesPermanently(files)
        if (!result) {
          return
        }
        if (result.failed.length) {
          throw new Error('Failed to delete trashed files')
        }
      }
      // File confirmation can outlive the selection. Never redirect the note dialog.
      const originalNotes = new Set(notes)
      const current = notesController.selectedNotes
      if (
        notes.length &&
        current.length === notes.length &&
        current.every((note) => originalNotes.has(note) && canChangeTrashItem(application, note))
      ) {
        await notesController.deleteNotesPermanently()
      }
    },
  }
}
