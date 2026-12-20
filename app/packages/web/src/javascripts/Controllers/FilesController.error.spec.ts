jest.mock('@standardrednotes/toast', () => {
  let toasts: unknown[] = []
  const listeners = new Set<(value: unknown[]) => void>()
  return {
    ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
    addToast: jest.fn(),
    dismissToast: jest.fn(),
    ToastType: {
      Error: 'error',
      Progress: 'progress',
      Success: 'success',
    },
    updateToast: jest.fn(),
    toastStore: {
      get: () => toasts,
      set: (value: unknown[]) => {
        toasts = value
        listeners.forEach((listen) => listen(value))
      },
      listen: (listener: (value: unknown[]) => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    },
  }
})

const mockZipEntryFailure = jest.fn()

jest.mock('@zip.js/zip.js', () => ({
  ZipWriter: class {
    async add(_name: string, stream: ReadableStream<Uint8Array>) {
      const failure = mockZipEntryFailure()
      if (failure) {
        throw failure
      }
      const reader = stream.getReader()
      while (!(await reader.read()).done) {
        // Consume each entry so the producer can test progress through real stream writes.
      }
    }

    close() {
      return Promise.resolve()
    }
  },
}))

import { TransformStream as NodeTransformStream } from 'node:stream/web'
import {
  FileArchiveDownloadError,
  FileArchiveEntryError,
  FileDownloadStalledError,
  formatFileArchiveDownloadError,
  fileDownloadCopy,
} from '@/Utils/FileErrorMessage'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { BYTES_IN_ONE_MEGABYTE } from '@/Constants/Constants'
import { FileDownloadError, FileUploadError, type FileDownloadProgress } from '@standardrednotes/files'
import { FileStorageError } from '@standardrednotes/services'
import { ClientDisplayableError, ContentType, FileItem, Platform } from '@standardrednotes/snjs'
import { addToast, dismissToast, toastStore, ToastType, updateToast } from '@standardrednotes/toast'
import { Deferred } from '@standardrednotes/utils'
import { BulkFileDownloadError } from '@/Components/FilesView/bulkFileOperation'
import { FILE_DOWNLOAD_IDLE_TIMEOUT_MS, FilesController } from './FilesController'

const mockedAddToast = jest.mocked(addToast)
const mockedDismissToast = jest.mocked(dismissToast)

beforeEach(async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  mockedAddToast.mockImplementation((options) => {
    const id = options.type === ToastType.Progress ? 'download-progress' : `message-${toastStore.get().length}`
    toastStore.set([...toastStore.get(), { ...options, id, dismissed: false }])
    return id
  })
  mockedDismissToast.mockImplementation((id) => {
    toastStore.set(toastStore.get().filter((toast) => toast.id !== id))
  })
  jest.mocked(updateToast).mockImplementation((id, options) => {
    toastStore.set(toastStore.get().map((toast) => (toast.id === id ? { ...toast, ...options } : toast)))
  })
})

afterEach(async () => {
  toastStore.set([])
  await changeLanguage('en-US')
})

function fileFixture(): FileItem {
  return {
    content_type: ContentType.TYPES.File,
    mimeType: 'application/octet-stream',
    name: 'archive.bin',
    protected: false,
    uuid: 'file-uuid',
  } as FileItem
}

function controllerFixture(file: FileItem, downloadFile: jest.Mock): FilesController {
  const controller = Object.create(FilesController.prototype) as FilesController

  Object.assign(controller, {
    _isNativeMobileWeb: {
      execute: () => ({ getValue: () => false }),
    },
    archiveService: { downloadData: jest.fn() },
    files: { downloadFile },
    isAuthorizedToRenderItem: () => true,
    items: { findItem: () => file },
    mobileDevice: undefined,
    platform: Platform.LinuxWeb,
    shouldUseStreamingAPI: false,
  })

  return controller
}

function invokeExplicitDownload(
  controller: FilesController,
  file: FileItem,
): Promise<BulkFileDownloadError | undefined> {
  const downloadFile = (
    FilesController.prototype as unknown as {
      downloadFile: (this: FilesController, file: FileItem) => Promise<BulkFileDownloadError | undefined>
    }
  ).downloadFile

  return downloadFile.call(controller, file)
}

function batchControllerFixture(downloadFile: jest.Mock, files: FileItem[]): FilesController {
  const controller = new FilesController(
    { selectedNotes: [] } as never,
    {} as never,
    { downloadData: jest.fn() } as never,
    {} as never,
    {} as never,
    {
      streamItems: () => () => undefined,
      findItem: (uuid: string) => files.find((file) => file.uuid === uuid),
    } as never,
    { downloadFile } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    Platform.LinuxWeb,
    undefined,
    { execute: () => ({ getValue: () => false }) } as never,
    {} as never,
    () => true,
    {} as never,
  )
  controller.shouldUseStreamingAPI = false
  return controller
}

it('retranslates an open bulk deletion confirmation and keeps the original file selection', async () => {
  const first = fileFixture()
  const second = { ...fileFixture(), uuid: 'second-file' } as FileItem
  const selection = [first, second]
  const deleteFile = jest.fn().mockResolvedValue(undefined)
  const controller = batchControllerFixture(jest.fn(), selection)
  Object.assign(controller, { files: { deleteFile }, sync: { sync: jest.fn().mockResolvedValue(undefined) } })

  const completion = controller.deleteFilesPermanently(selection)
  const dialog = document.querySelector('.sk-modal')!
  const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
  const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
  try {
    expect(confirm.textContent?.trim()).toBe('Delete 2 files')
    selection.push({ ...fileFixture(), uuid: 'later-file' } as FileItem)
    await changeLanguage('pt-PT')
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Eliminar permanentemente os ficheiros selecionados (2)?')
    expect(confirm.textContent?.trim()).toBe('Eliminar 2 ficheiros')
    expect(document.activeElement).toBe(cancel)
    expect(deleteFile).not.toHaveBeenCalled()
    confirm.click()
    await completion
    expect(deleteFile.mock.calls).toEqual([[first], [second]])
  } finally {
    cancel.click()
    await completion
    controller.deinit()
  }
})

it('updates the local-only upload prompt while keeping the filename and pending choice', async () => {
  const controller = batchControllerFixture(jest.fn(), [])
  const beginNewFileUpload = jest.fn()
  Object.assign(controller, { files: { minimumChunkSize: () => 1, beginNewFileUpload } })
  controller.shouldUseStreamingAPI = true
  const file = new File([], 'Budget <final> & notes.bin', { type: 'application/octet-stream' })
  Object.defineProperty(file, 'size', { value: 120 * BYTES_IN_ONE_MEGABYTE })

  const completion = controller.uploadNewFile(file)
  await Promise.resolve()
  const dialog = document.querySelector('.sk-modal')!
  const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
  const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
  try {
    await changeLanguage('pt-PT')
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    const formattedSize = new Intl.NumberFormat('pt-PT', {
      style: 'unit',
      unit: 'megabyte',
      maximumFractionDigits: 0,
    }).format(120)
    expect(dialog.textContent).toContain(`«Budget <final> & notes.bin» tem ${formattedSize}`)
    expect(confirm.textContent?.trim()).toBe('Manter neste dispositivo')
    expect(document.activeElement).toBe(cancel)
  } finally {
    cancel.click()
    await completion
    controller.deinit()
  }
  expect(beginNewFileUpload).not.toHaveBeenCalled()
})

describe('fileDownloadCopy', () => {
  it('keeps an unknown diagnostic separate from the localized failure', () => {
    expect(fileDownloadCopy(new Error('Encrypted file metadata was not found.'))).toEqual({
      message: 'There was an error while downloading the file.',
      detail: 'Encrypted file metadata was not found.',
    })
  })

  it('removes control characters and bounds reflected details', () => {
    const { detail } = fileDownloadCopy(new Error(`bad\u0000response ${'x'.repeat(500)}`))

    expect(detail).not.toContain('\u0000')
    expect(detail?.length).toBeLessThanOrEqual(300)
  })

  it('uses a stable fallback for unknown thrown values', () => {
    expect(fileDownloadCopy({ reason: 'unknown' })).toMatchObject({
      message: 'There was an error while downloading the file.',
    })
  })

  it('uses the localized download reason in a ZIP error and preserves the file name', async () => {
    const error = new FileArchiveEntryError('Notes.zip', new FileDownloadError('incomplete', 'transfer diagnostic'))
    await changeLanguage('fr')
    const message = formatFileArchiveDownloadError(error)
    expect(message).toContain('Notes.zip')
    expect(message).toContain('Le téléchargement s’est terminé avant la réception du fichier complet.')
  })
})

describe('ZIP download localization', () => {
  it('switches the language of in-flight progress and completion without interrupting the archive', async () => {
    const originalPicker = Object.getOwnPropertyDescriptor(window, 'showSaveFilePicker')
    const originalTransform = Object.getOwnPropertyDescriptor(globalThis, 'TransformStream')
    const started = Deferred<void>()
    const chunkWasWritten = Deferred<void>()
    const readyForChunk = Deferred<void>()
    const readyToFinish = Deferred<void>()
    const downloadFile = jest.fn(
      async (_file: FileItem, push: (chunk: Uint8Array, progress: object) => Promise<void>) => {
        started.resolve()
        await readyForChunk.promise
        await push(new Uint8Array([0x42]), { percentComplete: 42 })
        chunkWasWritten.resolve()
        await readyToFinish.promise
      },
    )
    const picker = jest.fn().mockResolvedValue({ createWritable: jest.fn().mockResolvedValue({}) })
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: picker })
    Object.defineProperty(globalThis, 'TransformStream', { configurable: true, value: NodeTransformStream })
    const file = fileFixture()
    const controller = batchControllerFixture(downloadFile, [file])
    controller.shouldUseStreamingAPI = true
    const transfer = controller.downloadFilesAsZip([file])
    const getToast = () => toastStore.get().at(-1)
    try {
      await Promise.race([started.promise, transfer])
      expect(picker).toHaveBeenCalledWith(
        expect.objectContaining({ types: [expect.objectContaining({ description: 'ZIP file' })] }),
      )
      expect(getToast()?.message).toBe('Preparing the archive…')
      await changeLanguage('pt-PT')
      expect(getToast()?.title).toBe('A transferir o arquivo ZIP · Ficheiros: 1')
      expect(getToast()?.message).toBe('A preparar o arquivo…')

      readyForChunk.resolve()
      await Promise.race([chunkWasWritten.promise, transfer])
      expect(getToast()?.message).toContain('archive.bin')
      expect(getToast()?.progress).toBe(42)
      await changeLanguage('en-US')
      expect(getToast()?.message).toBe('Downloading file "archive.bin"')
      expect(getToast()?.progress).toBe(42)
      readyToFinish.resolve()
      await transfer
      expect(getToast()?.message).toBe('ZIP archive downloaded · Files: 1')
      await changeLanguage('pt-PT')
      expect(getToast()?.message).toBe('Arquivo ZIP transferido · Ficheiros: 1')
      expect(downloadFile).toHaveBeenCalledTimes(1)
    } finally {
      readyForChunk.resolve()
      readyToFinish.resolve()
      await transfer.catch(() => undefined)
      controller.deinit()
      if (originalPicker) {
        Object.defineProperty(window, 'showSaveFilePicker', originalPicker)
      } else {
        Reflect.deleteProperty(window, 'showSaveFilePicker')
      }
      if (originalTransform) {
        Object.defineProperty(globalThis, 'TransformStream', originalTransform)
      } else {
        Reflect.deleteProperty(globalThis, 'TransformStream')
      }
    }
  })

  it('uses the current language for known causes and a generic message for unknown failures', async () => {
    const unsupported = new FileArchiveDownloadError('unsupported')
    const protectedFiles = new FileArchiveDownloadError('protected')
    expect(formatFileArchiveDownloadError(unsupported)).toBe('This browser cannot save files as a ZIP archive.')
    await changeLanguage('pt-PT')
    expect(formatFileArchiveDownloadError(unsupported)).toBe(
      'Este navegador não permite guardar ficheiros como arquivo ZIP.',
    )
    expect(formatFileArchiveDownloadError(protectedFiles)).toBe(
      'Autorize o acesso aos ficheiros protegidos antes de os transferir como arquivo.',
    )
    expect(formatFileArchiveDownloadError(new Error('Untranslated native error'))).toBe(
      'Falha ao transferir os ficheiros como arquivo',
    )
  })

  it.each(['source', 'destination'])(
    'discards the ZIP when the %s fails and localizes the failed entry',
    async (failureLocation) => {
      const file = fileFixture()
      const error = { tag: 'file-storage-backup-integrity', text: 'Legacy backup diagnostic' }
      if (failureLocation === 'destination') {
        mockZipEntryFailure.mockReturnValue(new Error('Destination write failed'))
      }
      let downloadSignal: AbortSignal | undefined
      const downloadFile = jest.fn(
        async (
          _file: FileItem,
          push: (chunk: Uint8Array, progress: object) => Promise<void>,
          options: { signal: AbortSignal },
        ) => {
          downloadSignal = options.signal
          await push(new Uint8Array([0x42]), { percentComplete: 42 })
          return error
        },
      )
      const abort = jest.fn().mockResolvedValue(undefined)
      const originalPicker = Object.getOwnPropertyDescriptor(window, 'showSaveFilePicker')
      const originalTransform = Object.getOwnPropertyDescriptor(globalThis, 'TransformStream')
      Object.defineProperty(window, 'showSaveFilePicker', {
        configurable: true,
        value: jest.fn().mockResolvedValue({ createWritable: async () => ({ abort }) }),
      })
      Object.defineProperty(globalThis, 'TransformStream', { configurable: true, value: NodeTransformStream })
      const controller = batchControllerFixture(downloadFile, [file])
      controller.shouldUseStreamingAPI = true
      try {
        const failure = await controller.downloadFilesAsZip([file]).catch((reason: unknown) => reason)
        expect(failure).toBeInstanceOf(FileArchiveEntryError)
        expect(downloadSignal?.aborted).toBe(true)
        expect(abort).toHaveBeenCalledWith(failure)
        expect(toastStore.get()).toEqual([])
        expect(formatFileArchiveDownloadError(failure)).toContain('Could not add “archive.bin” to the ZIP archive.')
        await changeLanguage('pt-PT')
        expect(formatFileArchiveDownloadError(failure)).toBe(
          failureLocation === 'source'
            ? 'Não foi possível adicionar «archive.bin» ao arquivo ZIP. A aplicação não conseguiu verificar a integridade da cópia de segurança.'
            : 'Não foi possível adicionar «archive.bin» ao arquivo ZIP.',
        )
      } finally {
        controller.deinit()
        if (originalPicker) {
          Object.defineProperty(window, 'showSaveFilePicker', originalPicker)
        } else {
          Reflect.deleteProperty(window, 'showSaveFilePicker')
        }
        if (originalTransform) {
          Object.defineProperty(globalThis, 'TransformStream', originalTransform)
        } else {
          Reflect.deleteProperty(globalThis, 'TransformStream')
        }
      }
    },
  )
})

describe('Batch upload localization', () => {
  const inputs = [
    { file: new File(['first'], 'first.txt'), path: 'Folder/first.txt' },
    { file: new File(['second'], 'second.txt'), path: 'Folder/second.txt' },
    { file: new File(['third'], 'third.txt'), path: 'Folder/third.txt' },
  ]

  it('switches the language while uploading and counts each skipped file or failed follow-up once', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const controller = Object.create(FilesController.prototype) as FilesController
    const first = fileFixture()
    const third = { ...fileFixture(), uuid: 'third-file' } as FileItem
    const thirdStarted = Deferred<void>()
    const thirdUpload = Deferred<FileItem>()
    controller.uploadNewFile = jest
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(() => {
        thirdStarted.resolve()
        return thirdUpload.promise
      })
    const onFileUploaded = jest.fn().mockImplementation((_file, path: string) => {
      if (path === inputs[2].path) {
        throw new Error('Could not file this upload')
      }
    })

    const completion = controller.uploadFiles(inputs, { concurrency: 1, onFileUploaded })
    try {
      expect(toastStore.get().at(-1)?.message).toBe('Uploading files (0 of 3)')
      await Promise.race([thirdStarted.promise, completion])
      expect(toastStore.get().at(-1)).toMatchObject({ message: 'Uploading files (2 of 3)', progress: 67 })
      await changeLanguage('pt-PT')
      expect(toastStore.get().at(-1)).toMatchObject({ message: 'A carregar ficheiros (2 de 3)', progress: 67 })

      thirdUpload.resolve(third)
      await expect(completion).resolves.toEqual({ uploaded: [first, third], failed: 2 })
      expect(updateToast).toHaveBeenLastCalledWith('download-progress', expect.objectContaining({ progress: 100 }))
      expect(toastStore.get().at(-1)?.message).toBe('Concluídos: 1 de 3. Ignorados ou com falha: 2.')
      await changeLanguage('en-US')
      expect(toastStore.get().at(-1)?.message).toBe('Completed: 1 of 3. Skipped or failed: 2.')
      expect(controller.uploadNewFile).toHaveBeenCalledTimes(3)
      expect(onFileUploaded).toHaveBeenCalledWith(first, inputs[0].path)
      expect(onFileUploaded).toHaveBeenCalledWith(third, inputs[2].path)
    } finally {
      thirdUpload.resolve(third)
      await completion
      consoleError.mockRestore()
    }
  })

  it.each([
    [true, ToastType.Success, 'Ficheiros carregados: 3'],
    [false, ToastType.Error, 'Concluídos: 0 de 3. Ignorados ou com falha: 3.'],
  ])('localizes the batch outcome when all uploads have success=%s', async (success, type, message) => {
    const controller = Object.create(FilesController.prototype) as FilesController
    controller.uploadNewFile = jest.fn().mockResolvedValue(success ? fileFixture() : undefined)
    await changeLanguage('pt-PT')
    await controller.uploadFiles(inputs)
    expect(toastStore.get().at(-1)).toMatchObject({ type, message })
  })
})

it('localizes a local upload quota failure and updates its toast on language change', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  const controller = Object.create(FilesController.prototype) as FilesController
  const finishLocalOnlyUpload = jest.fn().mockResolvedValue(new FileStorageError('quota'))
  const file = new File(['mock bytes'], 'large.bin', { type: 'application/octet-stream' })
  Object.defineProperty(file, 'size', { value: 101 * 1024 * 1024 })
  Object.assign(controller, {
    alertIfFileExceedsSizeLimit: () => false,
    alertIfFileExceedsLocalMax: () => false,
    confirmLargeLocalOnlyFile: async () => true,
    uploadProgressMap: new Map(),
    reader: { readFile: async () => ({ mimeType: file.type }) },
    files: {
      minimumChunkSize: () => 1,
      beginNewLocalOnlyFileUpload: () => ({}),
      finishLocalOnlyUpload,
    },
  })

  try {
    await expect(controller.uploadNewFile(file)).resolves.toBeUndefined()
    const toast = toastStore.get().at(-1)
    expect(toast?.message).toContain('There is not enough space on this device to save the file.')
    await changeLanguage('fr')
    expect(toastStore.get().at(-1)).toMatchObject({ id: toast?.id, type: ToastType.Error })
    expect(toastStore.get().at(-1)?.message).toContain(
      'Il n’y a pas assez d’espace sur cet appareil pour enregistrer le fichier.',
    )
    expect(finishLocalOnlyUpload).toHaveBeenCalledTimes(1)
  } finally {
    consoleError.mockRestore()
  }
})

it.each([
  [true, 'You can upload it again.', 'Vous pouvez l’envoyer à nouveau.'],
  [false, 'Check before uploading it again.', 'Vérifiez avant de l’envoyer à nouveau.'],
])('localizes a realtime upload failure with safeToFallback=%s', async (safeToFallback, english, french) => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  const controller = Object.create(FilesController.prototype) as FilesController
  const file = new File(['mock bytes'], 'attachment.bin', { type: 'application/octet-stream' })
  const pushBytesForUpload = jest
    .fn()
    .mockResolvedValue(FileUploadError.fromRealtimeFailure('transfer_interrupted', safeToFallback))
  const finishUpload = jest.fn()
  Object.assign(controller, {
    alertIfFileExceedsSizeLimit: () => false,
    alertIfFileExceedsLocalMax: () => false,
    uploadProgressMap: new Map(),
    vaultDisplayService: {},
    reader: {
      readFile: async (_file: File, _chunkSize: number, onChunk: (chunk: object) => Promise<void>) => {
        await onChunk({ data: new Uint8Array(1), index: 0, isLast: true })
        return { mimeType: file.type }
      },
    },
    files: {
      minimumChunkSize: () => 1,
      beginNewFileUpload: () => ({ getProgress: () => ({ percentComplete: 0 }) }),
      pushBytesForUpload,
      finishUpload,
    },
  })

  try {
    await expect(controller.uploadNewFile(file)).resolves.toBeUndefined()
    expect(pushBytesForUpload).toHaveBeenCalledTimes(1)
    expect(finishUpload).not.toHaveBeenCalled()
    const toast = toastStore.get().at(-1)
    expect(toast?.message).toContain(english)
    expect(toast?.message).not.toContain('transfer_interrupted')
    expect(toast?.actions?.[0]?.label).toBe('Technical details')
    await changeLanguage('fr')
    expect(toastStore.get().at(-1)).toMatchObject({ id: toast?.id, type: ToastType.Error })
    const localized = toastStore.get().at(-1)
    expect(localized?.message).toContain(french)
    expect(localized?.message).not.toContain('transfer_interrupted')
    expect(localized?.actions?.[0]?.label).toBe('Détails techniques')
  } finally {
    consoleError.mockRestore()
  }
})

describe('FilesController explicit download errors', () => {
  let consoleError: jest.SpyInstance

  beforeEach(() => {
    jest.clearAllMocks()
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    consoleError.mockRestore()
  })

  it('keeps a failed transfer separate from successful files in a bulk result', async () => {
    const file = fileFixture()
    const other = { ...file, uuid: 'saved-file', name: 'saved.bin' } as FileItem
    const error = { tag: 'file-storage-not-on-device', text: 'Legacy storage diagnostic' }
    const downloadFile = jest.fn(async (requested: FileItem) => (requested.uuid === file.uuid ? error : undefined))
    const controller = batchControllerFixture(downloadFile, [file, other])
    try {
      const result = await controller.downloadFiles([file, other])
      expect(result?.succeeded).toEqual([other])
      expect(result?.failed).toEqual([
        { uuid: file.uuid, name: file.name, downloadFailure: expect.objectContaining({ error }) },
      ])
      expect(downloadFile).toHaveBeenCalledTimes(2)
    } finally {
      controller.deinit()
    }
  })

  it('shows a localized failure and preserves the original download diagnostic behind Technical details', async () => {
    const file = fileFixture()
    const detail = 'Encrypted metadata was not found for <img src=example.test>.'
    const downloadFile = jest.fn().mockResolvedValue(new ClientDisplayableError(detail))
    const controller = controllerFixture(file, downloadFile)

    await expect(invokeExplicitDownload(controller, file)).resolves.toBeInstanceOf(BulkFileDownloadError)

    expect(mockedAddToast).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        type: ToastType.Progress,
      }),
    )
    expect(mockedAddToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ToastType.Error,
        message: 'There was an error while downloading the file.',
      }),
    )
    expect(mockedDismissToast).toHaveBeenCalledTimes(1)
    expect(mockedDismissToast).toHaveBeenCalledWith('download-progress')
    const originalToast = toastStore.get().at(-1)
    expect(originalToast?.actions?.map(({ label }) => label)).toEqual(['Retry', 'Technical details'])

    await changeLanguage('fr')
    const localized = toastStore.get().at(-1)!
    expect(localized.id).toBe(originalToast?.id)
    expect(localized.message).toBe('Une erreur s’est produite lors du téléchargement du fichier.')
    const showDetails = localized.actions?.find(({ label }) => label === 'Détails techniques')
    expect(showDetails).toBeDefined()
    showDetails?.handler(localized.id)
    const dialog = document.querySelector('.sk-modal')!
    try {
      expect(dialog.textContent).toContain('Détails techniques')
      expect(dialog.textContent).toContain(detail)
      expect(dialog.querySelector('img')).toBeNull()
      expect(downloadFile).toHaveBeenCalledTimes(1)
    } finally {
      dialog.querySelector<HTMLButtonElement>('#button-0')?.click()
    }
  })

  it('updates a known storage failure in the download toast without retrying the transfer', async () => {
    const file = fileFixture()
    const downloadFile = jest.fn().mockResolvedValue({ ...new FileStorageError('backup-integrity') })
    const controller = controllerFixture(file, downloadFile)

    await invokeExplicitDownload(controller, file)
    const toast = toastStore.get().at(-1)
    expect(toast?.message).toBe(
      'Unable to download the file: The app could not verify the integrity of the backup copy.',
    )
    await changeLanguage('pt-PT')
    expect(toastStore.get().at(-1)).toMatchObject({ id: toast?.id, type: ToastType.Error })
    expect(toastStore.get().at(-1)?.message).toContain(
      'A aplicação não conseguiu verificar a integridade da cópia de segurança.',
    )
    expect(toastStore.get().at(-1)?.actions?.[0].label).toBe('Tentar novamente')
    expect(downloadFile).toHaveBeenCalledTimes(1)
  })

  it('updates a known transfer failure in the same toast when the language changes', async () => {
    const file = fileFixture()
    const downloadFile = jest.fn().mockResolvedValue(new FileDownloadError('response', 'transfer diagnostic'))
    const controller = controllerFixture(file, downloadFile)

    await invokeExplicitDownload(controller, file)
    const toast = toastStore.get().at(-1)
    expect(toast?.message).toContain('The file server returned data that did not match the encrypted file information.')
    await changeLanguage('pt-PT')
    expect(toastStore.get().at(-1)).toMatchObject({ id: toast?.id, type: ToastType.Error })
    expect(toastStore.get().at(-1)?.message).toContain(
      'dados que não correspondem às informações do ficheiro encriptado',
    )
    expect(downloadFile).toHaveBeenCalledTimes(1)
  })

  it('offers a retry affordance on the failure toast that re-runs the download', async () => {
    const file = fileFixture()
    const downloadFile = jest.fn().mockResolvedValue(new ClientDisplayableError('Encrypted file metadata not found.'))
    const controller = controllerFixture(file, downloadFile)

    await invokeExplicitDownload(controller, file)

    const errorToast = mockedAddToast.mock.calls
      .map(([options]) => options)
      .find((options) => options.type === ToastType.Error)
    const retry = errorToast?.actions?.find(({ label }) => label === 'Retry')
    expect(retry).toBeDefined()

    // Pressing it dismisses its own toast and starts a fresh transfer, so a
    // one-off stall is recoverable without reopening the file.
    expect(downloadFile).toHaveBeenCalledTimes(1)
    retry?.handler('error-toast-id')
    expect(mockedDismissToast).toHaveBeenCalledWith('error-toast-id')
    await Promise.resolve()
    expect(downloadFile).toHaveBeenCalledTimes(2)
  })

  it('dismisses the progress toast when the file download is cancelled', async () => {
    const file = fileFixture()
    const downloadFile = jest.fn().mockRejectedValue(new DOMException('Cancelled by the user.', 'AbortError'))
    const controller = controllerFixture(file, downloadFile)

    await expect(invokeExplicitDownload(controller, file)).resolves.toMatchObject({
      error: expect.objectContaining({ name: 'AbortError' }),
    })

    expect(mockedAddToast).toHaveBeenCalledTimes(1)
    expect(mockedAddToast).toHaveBeenCalledWith(expect.objectContaining({ type: ToastType.Progress }))
    expect(mockedAddToast).not.toHaveBeenCalledWith(expect.objectContaining({ type: ToastType.Error }))
    expect(mockedDismissToast).toHaveBeenCalledTimes(1)
    expect(mockedDismissToast).toHaveBeenCalledWith('download-progress')
  })

  it('updates the live download status and source text on language change without restarting the transfer', async () => {
    const file = fileFixture()
    let reportProgress!: (bytes: Uint8Array, progress: FileDownloadProgress) => Promise<void>
    let finish!: (failure: DOMException) => void
    const downloadFile = jest.fn((_file, onBytes: typeof reportProgress) => {
      reportProgress = onBytes
      return new Promise<never>((_, reject) => (finish = reject))
    })
    const controller = controllerFixture(file, downloadFile)
    const pending = invokeExplicitDownload(controller, file)
    try {
      await reportProgress(new Uint8Array(), {
        encryptedFileSize: 100,
        encryptedBytesDownloaded: 26,
        encryptedBytesRemaining: 74,
        percentComplete: 26.8,
        source: 'local',
      })
      expect(updateToast).toHaveBeenLastCalledWith('download-progress', {
        message: 'Downloading file from backup "archive.bin" (26%)',
        progress: 26,
      })
      await changeLanguage('pt-PT')
      const percent = new Intl.NumberFormat('pt-PT', { style: 'percent', maximumFractionDigits: 0 }).format(0.26)
      expect(updateToast).toHaveBeenLastCalledWith('download-progress', {
        message: `A transferir o ficheiro «archive.bin» da cópia de segurança (${percent})`,
      })
      expect(downloadFile).toHaveBeenCalledTimes(1)
    } finally {
      finish(new DOMException('Cancelled by the user.', 'AbortError'))
      await pending
    }
  })
})

/**
 * Standard Red Notes: a `/files/v1/files` range request that stalls used to hold
 * this method open for the full one-hour fetch deadline (and nginx's matching
 * one-hour `proxy_read_timeout`) with a "Downloading file … (0%)" toast and no
 * error — the "files get stuck loading forever" report. These prove the three
 * outcomes are now DISTINCT: a stall ends in a named failure, an empty-but-real
 * download still reports success, and the stall does not fire early.
 */
describe('FilesController explicit download stalls', () => {
  let consoleError: jest.SpyInstance

  /**
   * Resolves only when the controller aborts the transfer, which is what
   * `FileService.downloadFile` does with an abort signal. When NO signal is
   * handed in, resolve with a loud sentinel instead of hanging, so a regression
   * that drops the signal fails on an assertion rather than on a test timeout.
   */
  const stallingDownload = () => {
    const signals: (AbortSignal | undefined)[] = []
    const mock = jest.fn((_file: FileItem, _onBytes: unknown, options?: { signal?: AbortSignal }): Promise<unknown> => {
      signals.push(options?.signal)

      const signal = options?.signal
      if (!signal) {
        return Promise.resolve(new ClientDisplayableError('NO_ABORT_SIGNAL_WAS_PASSED'))
      }

      return new Promise((resolve) => {
        signal.addEventListener('abort', () => resolve(undefined), { once: true })
      })
    })

    return { mock, signals }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.useRealTimers()
    consoleError.mockRestore()
  })

  it('ends a transfer that delivers nothing with a stated failure and a retry', async () => {
    const file = fileFixture()
    const { mock: downloadFile, signals } = stallingDownload()
    const controller = controllerFixture(file, downloadFile)

    const pending = invokeExplicitDownload(controller, file)

    // Preconditions: the transfer really started, really received a live signal,
    // and really had not failed yet when the clock was advanced.
    expect(downloadFile).toHaveBeenCalledTimes(1)
    expect(signals[0]).toBeInstanceOf(AbortSignal)
    expect(signals[0]?.aborted).toBe(false)
    expect(mockedAddToast).not.toHaveBeenCalledWith(expect.objectContaining({ type: ToastType.Error }))

    jest.advanceTimersByTime(FILE_DOWNLOAD_IDLE_TIMEOUT_MS)
    await pending

    expect(signals[0]?.aborted).toBe(true)
    expect(mockedAddToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ToastType.Error,
        message: fileDownloadCopy(new FileDownloadStalledError(FILE_DOWNLOAD_IDLE_TIMEOUT_MS / 1000)).message,
        actions: [expect.objectContaining({ label: 'Retry' })],
      }),
    )
    // A stall must never be reported as a completed download.
    expect(mockedAddToast).not.toHaveBeenCalledWith(expect.objectContaining({ type: ToastType.Success }))
    expect(mockedDismissToast).toHaveBeenCalledWith('download-progress')
  })

  it('does not declare a stall before the idle window elapses', async () => {
    const file = fileFixture()
    const { mock: downloadFile, signals } = stallingDownload()
    const controller = controllerFixture(file, downloadFile)

    const pending = invokeExplicitDownload(controller, file)
    expect(downloadFile).toHaveBeenCalledTimes(1)

    jest.advanceTimersByTime(FILE_DOWNLOAD_IDLE_TIMEOUT_MS - 1)
    await Promise.resolve()

    expect(signals[0]?.aborted).toBe(false)
    expect(mockedAddToast).not.toHaveBeenCalledWith(expect.objectContaining({ type: ToastType.Error }))

    // Let the pending transfer settle so the test does not leak a live timer.
    jest.advanceTimersByTime(1)
    await pending
    expect(signals[0]?.aborted).toBe(true)
  })

  it('reports success for a download that genuinely carried no bytes', async () => {
    const file = fileFixture()
    // Distinguishable from the stall above: it RESOLVES on its own, without the
    // transfer ever being aborted. An empty result and a dead request must not
    // land on the same screen.
    const downloadFile = jest.fn().mockResolvedValue(undefined)
    const controller = controllerFixture(file, downloadFile)

    await invokeExplicitDownload(controller, file)

    expect(mockedAddToast).toHaveBeenCalledWith(expect.objectContaining({ type: ToastType.Success }))
    expect(mockedAddToast).not.toHaveBeenCalledWith(expect.objectContaining({ type: ToastType.Error }))
  })
})
