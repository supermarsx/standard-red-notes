/** @jest-environment jsdom */
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { ContentType } from '@standardrednotes/snjs'
import { toastStore, ToastType } from '@standardrednotes/toast'

import { deleteLargestItem, exportLargestItems } from './storageItemActions'

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/toast/src/index'),
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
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

it('updates the displayed size of an open large-export warning and cancels without reading the file', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  const { application } = applicationWithItem(ContentType.TYPES.File)
  const getFileBlob = jest.fn()
  Object.assign(application, { filesController: { getFileBlob } })
  const exportResult = exportLargestItems(application, [
    { ...row(ContentType.TYPES.File), bytes: 2.5 * 1024 * 1024 * 1024 },
  ])
  const dialog = document.querySelector('.sk-modal')!
  const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
  try {
    expect(dialog.textContent).toContain('2.5 GB')
    await changeLanguage('pt-PT')
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent?.replace(/\u00a0/g, ' ')).toContain('2,5 GB')
    expect(cancel.textContent?.trim()).toBe('Cancelar')
  } finally {
    cancel.click()
    await changeLanguage('en-US')
  }
  await expect(exportResult).resolves.toBe(0)
  expect(getFileBlob).not.toHaveBeenCalled()
})

it('uses the language selected at the start of a storage export after reading a file', async () => {
  initializeI18n()
  await changeLanguage('pt-PT')
  const { application } = applicationWithItem(ContentType.TYPES.File)
  const file = new Blob(['file content'])
  const archive = new Blob(['archive'])
  const downloadData = jest.fn()
  const zipData = jest.fn().mockResolvedValue(archive)
  Object.assign(application, {
    filesController: {
      getFileBlob: async () => {
        await changeLanguage('ru')
        return file
      },
    },
    archiveService: { zipData, downloadData },
  })

  try {
    await expect(exportLargestItems(application, [row(ContentType.TYPES.File)])).resolves.toBe(1)
    expect(zipData).toHaveBeenCalledWith([expect.objectContaining({ content: file })])
    expect(downloadData).toHaveBeenCalledWith(
      archive,
      expect.stringMatching(/^Exportação do armazenamento do Standard Red Notes .+\.zip$/),
    )
  } finally {
    toastStore.set([])
    await changeLanguage('en-US')
  }
})

describe('deleteLargestItem', () => {
  beforeAll(async () => {
    initializeI18n()
    await changeLanguage('en-US')
  })

  afterEach(() => {
    toastStore.set([])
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

    jest.useFakeTimers()
    const deletion = deleteLargestItem(application, row(ContentType.TYPES.File))
    try {
      const [loading] = toastStore.get()
      expect(loading).toMatchObject({ type: ToastType.Loading, message: 'Deleting file “draft.pdf”…' })
      await changeLanguage('pt-PT')
      expect(toastStore.get()).toEqual([
        expect.objectContaining({ id: loading.id, message: 'A eliminar o ficheiro «draft.pdf»…' }),
      ])
      finish()

      await expect(deletion).resolves.toBe(true)
      expect(toastStore.get()).toEqual([
        expect.objectContaining({ id: loading.id, dismissed: true }),
        expect.objectContaining({ type: ToastType.Success, message: 'Ficheiro «draft.pdf» eliminado.' }),
      ])
    } finally {
      finish()
      await deletion
      jest.runOnlyPendingTimers()
      jest.useRealTimers()
    }
  })
})
