// Actions for the "Largest items" list in the Storage pane: open/navigate to an
// item, delete it (with confirmation), and export a selection as their native
// format in a zip. These wrap the app's EXISTING infrastructure rather than
// hand-rolling navigation/export/delete:
//
//   - open   -> LinkingController.activateItem (the same path used to open a linked
//               note/file; opens a File's preview), after closing Preferences.
//   - delete -> files.deleteFile (files) or mutator.deleteItems + sync (everything
//               else), matching how the app deletes items elsewhere. The Storage pane
//               confirms first (naming the item + warning for system items), so this
//               performs the deletion without prompting again.
//   - export -> createNoteExport (NoteExportUtils) for notes' native format, plus
//               decrypted file bytes, zipped via archiveService.zipData/downloadData.

import { WebApplication } from '@/Application/WebApplication'
import i18n from '@/Internationalization/i18n'
import { createNoteExport } from '@/Utils/NoteExportUtils'
import { localizedArchiveFileName } from '@/Utils/localizedExportFileNames'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { formatBytes } from '@/Utils/StorageQuota'
import { confirmDialog } from '@standardrednotes/ui-services'
import {
  DecryptedItemInterface,
  FileItem,
  isDecryptedItem,
  isFile,
  isItemExportable,
  isNote,
  SNNote,
} from '@standardrednotes/snjs'
import { sanitizeFileName } from '@standardrednotes/utils'
import { dismissToast, ToastType } from '@standardrednotes/toast'
import { LinkableItem } from '@/Utils/Items/Search/LinkableItem'
import { StorageLargestItem } from '@/Utils/Storage/storageUsageWorkerProtocol'
import { isDeletableStorageItem } from './storageItemLabel'

/** Open / navigate to the item referenced by a largest-list row, closing Preferences. */
export async function openLargestItem(application: WebApplication, uuid: string): Promise<boolean> {
  const item = application.items.findItem(uuid)
  if (!item) {
    addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:deviceStorageActionUnavailable') }))
    return false
  }

  application.preferencesController.closePreferences()
  // activateItem opens a note in the editor, selects a tag, or previews a File.
  await application.linkingController.activateItem(item as LinkableItem)
  return true
}

/**
 * Delete the item behind a largest-list row. The Storage pane already confirmed
 * (naming the item and warning for system items), so this just performs the delete:
 * files via the file service (with delete toasts), notes and everything else via the
 * mutator, then a sync. Returns true when the deletion was issued.
 */
export async function deleteLargestItem(application: WebApplication, row: StorageLargestItem): Promise<boolean> {
  const item = application.items.findItem(row.uuid)
  if (!item) {
    addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:deviceStorageActionUnavailable') }))
    return false
  }

  if (!isDeletableStorageItem(row.contentType) || !isDeletableStorageItem(item.content_type)) {
    addLocalizedToast({ type: ToastType.Error }, () => ({
      message: i18n.t('settings:deviceStorageActionRecordProtected'),
    }))
    return false
  }

  if (isFile(item)) {
    const toastId = addLocalizedToast({ type: ToastType.Loading }, () => ({
      message: i18n.t('settings:deviceStorageActionDeletingFile', { name: item.name }),
    }))
    try {
      await application.files.deleteFile(item)
      addLocalizedToast({ type: ToastType.Success }, () => ({
        message: i18n.t('settings:deviceStorageActionDeletedFile', { name: item.name }),
      }))
    } finally {
      dismissToast(toastId)
    }
    return true
  }

  await application.mutator.deleteItems([item])
  void application.sync.sync()
  return true
}

/**
 * Standard Red Notes (FIX 2 — OOM guard): the export decrypts every selected
 * file to an in-memory Blob and holds them ALL in `data[]` before zip.js writes
 * the (also in-memory) zip. A handful of large local files therefore pins
 * multiple GB of resident memory and OOMs the tab. We bound the export by the
 * total RAW (encrypted) bytes of the selected rows — a close proxy for the
 * decrypted size — and require an explicit confirm above this threshold so a
 * runaway selection can't silently blow up the tab.
 */
const ExportTotalBytesWarnThreshold = 1.5 * 1024 * 1024 * 1024

/**
 * A generic exportable item (anything that isn't a Note or File but is still allowed to be
 * exported — tags, components, themes, smart views, etc.). We can't render these in a "native"
 * editor format, so they're exported as their DECRYPTED content in JSON.
 */
function serializeItemToJsonBlob(item: DecryptedItemInterface): Blob {
  const serialized = {
    uuid: item.uuid,
    content_type: item.content_type,
    created_at: item.created_at,
    updated_at: item.serverUpdatedAt,
    content: item.content,
  }
  return new Blob([JSON.stringify(serialized, null, 2)], { type: 'application/json' })
}

/**
 * Resolve largest-list rows to live items, dropping anything no longer present OR not permitted
 * in a decrypted export (items key / user preferences — `isItemExportable`). Notes and files get
 * their native-format export; every other exportable decrypted item is bucketed into `others`
 * for a JSON export so the Storage pane can offer Export for non-openable items too.
 */
function resolveExportableItems(
  application: WebApplication,
  rows: StorageLargestItem[],
): { notes: SNNote[]; files: FileItem[]; others: DecryptedItemInterface[]; totalBytes: number } {
  const notes: SNNote[] = []
  const files: FileItem[] = []
  const others: DecryptedItemInterface[] = []
  let totalBytes = 0
  for (const row of rows) {
    const item = application.items.findItem(row.uuid)
    if (!item || !isItemExportable(item)) {
      continue
    }
    if (isNote(item)) {
      notes.push(item)
      totalBytes += row.bytes
    } else if (isFile(item)) {
      files.push(item)
      totalBytes += row.bytes
    } else if (isDecryptedItem(item)) {
      others.push(item)
      totalBytes += row.bytes
    }
  }
  return { notes, files, others, totalBytes }
}

/**
 * Export the given largest-list rows (notes + files) as their NATIVE format in a
 * single zip. Notes are converted via the app's existing createNoteExport (honoring
 * the user's export-format prefs); files are decrypted to their raw bytes via
 * FilesController.getFileBlob. The zip is assembled and downloaded with the shared
 * archiveService.zipData/downloadData so we reuse the established export path.
 *
 * Returns the number of entries exported (0 = nothing exportable, nothing
 * downloaded).
 */
export async function exportLargestItems(application: WebApplication, rows: StorageLargestItem[]): Promise<number> {
  const locale = i18n.resolvedLanguage ?? i18n.language
  const { notes, files, others, totalBytes } = resolveExportableItems(application, rows)
  if (notes.length === 0 && files.length === 0 && others.length === 0) {
    // Everything selected was unavailable or non-exportable (an items key / user preferences).
    addLocalizedToast({ type: ToastType.Regular }, () => ({
      message: i18n.t('settings:deviceStorageActionSelectionUnavailable'),
    }))
    return 0
  }

  // OOM guard: a large selection decrypts every file fully into memory (and the
  // zip is assembled in memory too), so warn + require confirmation before a
  // selection big enough to crash the tab proceeds.
  if (totalBytes > ExportTotalBytesWarnThreshold) {
    const proceed = await confirmDialog({
      title: () => i18n.t('settings:deviceStorageActionLargeExport'),
      text: () =>
        i18n.t('settings:deviceStorageActionLargeExportHelp', {
          size: formatBytes(totalBytes, i18n.resolvedLanguage),
        }),
      confirmButtonStyle: 'danger',
      confirmButtonText: () => i18n.t('settings:deviceStorageActionExportAnyway'),
    })
    if (!proceed) {
      return 0
    }
  }

  const toastId = addLocalizedToast({ type: ToastType.Loading }, () => ({
    message: i18n.t('settings:deviceStorageActionPreparing'),
  }))
  try {
    const data: { name: string; content: Blob }[] = []

    // Notes: native format (reuses NoteExportUtils' converter + super handling).
    if (notes.length > 0) {
      const noteExport = await createNoteExport(application, notes, locale)
      if (noteExport) {
        data.push({ name: noteExport.fileName, content: noteExport.blob })
      }
    }

    // Files: the decrypted file bytes under their original name.
    for (const file of files) {
      const blob = await application.filesController.getFileBlob(file)
      if (blob) {
        data.push({ name: sanitizeFileName(file.name) || file.uuid, content: blob })
      }
    }

    // Other exportable items (tags, components, themes, smart views, …): their decrypted
    // content as JSON. Named by title when present, else the uuid; the uuid keeps entries unique.
    for (const item of others) {
      const rawTitle = (item as { title?: unknown }).title
      const baseName = typeof rawTitle === 'string' && rawTitle.trim().length > 0 ? rawTitle.trim() : item.uuid
      const name = `${sanitizeFileName(baseName) || item.uuid}-${item.uuid}.json`
      data.push({ name, content: serializeItemToJsonBlob(item) })
    }

    if (data.length === 0) {
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:deviceStorageActionNothing') }))
      return 0
    }

    const zipBlob = await application.archiveService.zipData(data)
    application.archiveService.downloadData(
      zipBlob,
      localizedArchiveFileName('exportStorageArchiveName', undefined, locale),
    )
    addLocalizedToast({ type: ToastType.Success }, () => ({
      message: i18n.t('settings:deviceStorageActionExported', { count: data.length }),
    }))
    return data.length
  } catch (error) {
    console.error(error)
    addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:deviceStorageActionFailed') }))
    return 0
  } finally {
    dismissToast(toastId)
  }
}
