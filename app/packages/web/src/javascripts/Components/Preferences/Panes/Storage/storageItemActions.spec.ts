/** @jest-environment jsdom */
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ContentType } from '@standardnotes/snjs'
import { addToast } from '@standardnotes/toast'

import { deleteLargestItem } from './storageItemActions'

jest.mock('@standardnotes/toast', () => ({
  ToastType: {
    Error: 'error',
    Loading: 'loading',
    Success: 'success',
  },
  addToast: jest.fn(),
  dismissToast: jest.fn(),
}))

jest.mock('@/Utils/NoteExportUtils', () => ({
  createNoteExport: jest.fn(),
}))

const row = (contentType: string) => ({
  uuid: 'item-uuid',
  contentType,
  title: 'Item',
  bytes: 1024,
})

const applicationWithItem = (contentType: string) => {
  const deleteItems = jest.fn().mockResolvedValue(undefined)
  const deleteFile = jest.fn().mockResolvedValue(undefined)
  const sync = jest.fn().mockResolvedValue(undefined)

  return {
    application: {
      items: {
        findItem: jest.fn().mockReturnValue({
          uuid: 'item-uuid',
          content_type: contentType,
          name: 'draft.pdf',
        }),
      },
      mutator: { deleteItems },
      files: { deleteFile },
      sync: { sync },
    } as never,
    deleteItems,
    deleteFile,
    sync,
  }
}

describe('deleteLargestItem', () => {
  beforeAll(async () => {
    initializeI18n()
    await changeLanguage('en-US')
  })

  it.each([
    ContentType.TYPES.ItemsKey,
    ContentType.TYPES.KeySystemItemsKey,
    ContentType.TYPES.KeySystemRootKey,
    ContentType.TYPES.UserPrefs,
    ContentType.TYPES.VaultListing,
    ContentType.TYPES.Tag,
  ])('refuses generic deletion of protected app record %s', async (contentType) => {
    const { application, deleteItems, deleteFile, sync } = applicationWithItem(contentType)

    await expect(deleteLargestItem(application, row(contentType))).resolves.toBe(false)
    expect(deleteItems).not.toHaveBeenCalled()
    expect(deleteFile).not.toHaveBeenCalled()
    expect(sync).not.toHaveBeenCalled()
  })

  it('keeps the established note deletion path available', async () => {
    const { application, deleteItems, sync } = applicationWithItem(ContentType.TYPES.Note)

    await expect(deleteLargestItem(application, row(ContentType.TYPES.Note))).resolves.toBe(true)
    expect(deleteItems).toHaveBeenCalledTimes(1)
    expect(sync).toHaveBeenCalledTimes(1)
  })

  it('fails closed when the scanned row type and live item type disagree', async () => {
    const { application, deleteItems, sync } = applicationWithItem(ContentType.TYPES.ItemsKey)

    await expect(deleteLargestItem(application, row(ContentType.TYPES.Note))).resolves.toBe(false)
    expect(deleteItems).not.toHaveBeenCalled()
    expect(sync).not.toHaveBeenCalled()
  })

  it('uses the active language for a pending file deletion result and preserves the file name', async () => {
    const { application, deleteFile } = applicationWithItem(ContentType.TYPES.File)
    let finish!: () => void
    deleteFile.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve
      }),
    )

    const deletion = deleteLargestItem(application, row(ContentType.TYPES.File))
    expect(addToast).toHaveBeenCalledWith({ type: 'loading', message: 'Deleting file “draft.pdf”…' })
    await changeLanguage('pt-PT')
    finish()

    await expect(deletion).resolves.toBe(true)
    expect(addToast).toHaveBeenCalledWith({ type: 'success', message: 'Ficheiro «draft.pdf» eliminado.' })
  })
})
