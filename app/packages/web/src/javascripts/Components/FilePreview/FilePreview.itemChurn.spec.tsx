/**
 * @jest-environment jsdom
 */
import { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ClientDisplayableError, ContentType, FileDownloadProgress, FileItem } from '@standardrednotes/snjs'
import { FileDownloadError } from '@standardrednotes/files'
import { FileStorageError } from '@standardrednotes/services'
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import FilePreview, { PREVIEW_DOWNLOAD_IDLE_TIMEOUT_MS, PREVIEW_TOTAL_DEADLINE_MS } from './FilePreview'

jest.mock('./PreviewComponent', () => ({
  __esModule: true,
  default: ({ bytes, file }: { bytes: Uint8Array; file: FileItem }) => {
    const React = jest.requireActual<typeof import('react')>('react')
    return React.createElement('div', { 'data-preview-name': file.name }, `decrypted-preview:${[...bytes].join(',')}`)
  },
}))
jest.mock('@/Components/Spinner/Spinner', () => ({ __esModule: true, default: () => 'spinner' }))
jest.mock('@standardrednotes/icons', () => ({
  ProtectedIllustration: () => 'protected',
  NoPreviewIllustration: () => null,
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type FileStreamEvent = { changed: FileItem[]; inserted: FileItem[]; removed: { uuid: string }[] }

const baseFile = {
  uuid: 'churn-file',
  remoteIdentifier: 'churn-remote',
  key: 'file-key',
  encryptionHeader: 'file-header',
  encryptedChunkSizes: [16],
  content_type: ContentType.TYPES.File,
  mimeType: 'text/plain',
  name: 'notes.txt',
  decryptedSize: 3,
} as unknown as FileItem

describe('FilePreview under local item churn', () => {
  let container: HTMLElement
  let root: Root

  beforeEach(async () => {
    initializeI18n()
    await changeLanguage('en-US')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    act(() => root.unmount())
    container.remove()
    jest.clearAllMocks()
    await changeLanguage('en-US')
  })

  const mountPreview = () => {
    let currentFile: FileItem | undefined = baseFile
    const fileObservers: ((event: FileStreamEvent) => void)[] = []
    const downloads: {
      emit: (chunk: Uint8Array, progress?: FileDownloadProgress) => Promise<void>
      resolve: (error: ClientDisplayableError | undefined) => void
      signal: AbortSignal
    }[] = []
    const downloadFile = jest.fn(
      (
        _file: FileItem,
        emit: (chunk: Uint8Array, progress?: FileDownloadProgress) => Promise<void>,
        options: { signal: AbortSignal },
      ) =>
        new Promise<ClientDisplayableError | undefined>((resolve) =>
          downloads.push({ emit, resolve, signal: options.signal }),
        ),
    )
    const application = {
      isAuthorizedToRenderItem: jest.fn(() => true),
      addEventObserver: jest.fn(() => jest.fn()),
      vaultLocks: { addEventObserver: jest.fn(() => jest.fn()) },
      items: {
        findItem: jest.fn(() => currentFile),
        streamItems: jest.fn((contentType: string | string[], observer: (event: FileStreamEvent) => void) => {
          if (contentType === ContentType.TYPES.File) {
            fileObservers.push(observer)
          }
          return jest.fn()
        }),
      },
      files: { downloadFile },
      filesController: {},
      hasProtectionSources: jest.fn(() => true),
      protections: { authorizeItemAccess: jest.fn() },
    } as unknown as WebApplication

    const publish = async (next: FileItem) => {
      currentFile = next
      await act(async () => {
        fileObservers.forEach((observer) => observer({ changed: [next], inserted: [], removed: [] }))
        await Promise.resolve()
      })
    }

    return { application, downloadFile, downloads, publish }
  }

  it('keeps a download alive when sync re-applies the same stored file', async () => {
    const { application, downloadFile, downloads, publish } = mountPreview()

    await act(async () => {
      root.render(createElement(FilePreview, { application, file: baseFile }))
      await Promise.resolve()
    })
    expect(downloadFile).toHaveBeenCalledTimes(1)

    // Half the payload has arrived when sync republishes the item unchanged.
    const firstChunk = new Uint8Array([1, 2])
    await act(async () => {
      await downloads[0].emit(firstChunk)
      await Promise.resolve()
    })

    for (let reapply = 0; reapply < 5; reapply++) {
      await publish({ ...baseFile } as FileItem)
    }

    expect(downloadFile).toHaveBeenCalledTimes(1)
    expect(downloads[0].signal.aborted).toBe(false)
    expect([...firstChunk]).toEqual([1, 2])

    // The original transfer finishes and renders, having never restarted.
    await act(async () => {
      await downloads[0].emit(new Uint8Array([3]))
      downloads[0].resolve(undefined)
      await Promise.resolve()
    })
    expect(container.textContent).toContain('decrypted-preview:1,2,3')
  })

  it('updates an on-device storage error in the open preview without re-fetching', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const { application, downloadFile, downloads } = mountPreview()
    try {
      await act(() => root.render(createElement(FilePreview, { application, file: baseFile })))
      await act(() => downloads[0].resolve(new FileStorageError('not-on-device')))
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        'This file is stored on another device and is unavailable here.',
      )
      await act(() => changeLanguage('pt-PT'))
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        'Este ficheiro está guardado noutro dispositivo e não está disponível aqui.',
      )
      expect(downloadFile).toHaveBeenCalledTimes(1)
    } finally {
      consoleError.mockRestore()
    }
  })

  it('relabels a verification error in the open preview without restarting the transfer', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const { application, downloadFile, downloads } = mountPreview()
    try {
      await act(() => root.render(createElement(FilePreview, { application, file: baseFile })))
      await act(() => downloads[0].resolve(new FileDownloadError('authentication', 'transfer diagnostic')))
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        'The app could not verify or decrypt the downloaded file.',
      )
      await act(() => changeLanguage('fr'))
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        'L’application n’a pas pu vérifier ou déchiffrer le fichier téléchargé.',
      )
      expect(downloadFile).toHaveBeenCalledTimes(1)
    } finally {
      consoleError.mockRestore()
    }
  })

  it('localizes a generic download failure and retains the original diagnostic in technical details', async () => {
    const { application, downloadFile, downloads } = mountPreview()
    await act(() => root.render(createElement(FilePreview, { application, file: baseFile })))
    await act(() => downloads[0].resolve(new ClientDisplayableError('Storage upstream\nreturned 502')))
    const message = container.querySelector('[role="alert"]')
    const details = container.querySelector('details')
    expect(message?.textContent).toContain('There was an error loading the file.')
    expect(details?.open).toBe(false)
    expect(details?.querySelector('summary')?.textContent).toBe('Technical details')
    if (details) {
      details.open = true
    }

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('[role="alert"]')).toBe(message)
    expect(message?.textContent).toContain('Ocorreu um erro ao carregar o ficheiro.')
    expect(details?.open).toBe(true)
    expect(details?.querySelector('summary')?.textContent).toBe('Detalhes técnicos')
    expect(details?.querySelector('bdi')?.textContent).toBe('Storage upstream returned 502')
    expect(downloadFile).toHaveBeenCalledTimes(1)
  })

  it('applies a rename mid-download without refetching the bytes', async () => {
    const { application, downloadFile, downloads, publish } = mountPreview()

    await act(async () => {
      root.render(createElement(FilePreview, { application, file: baseFile }))
      await Promise.resolve()
    })

    await publish({ ...baseFile, name: 'renamed.txt' } as FileItem)
    expect(downloadFile).toHaveBeenCalledTimes(1)

    await act(async () => {
      await downloads[0].emit(new Uint8Array([7, 8, 9]))
      downloads[0].resolve(undefined)
      await Promise.resolve()
    })

    expect(container.querySelector('[data-preview-name="renamed.txt"]')).not.toBeNull()
    expect(container.textContent).toContain('decrypted-preview:7,8,9')
  })

  it('updates download progress during a language change without replacing the transfer or rendered preview', async () => {
    const { application, downloadFile, downloads } = mountPreview()
    await act(async () => root.render(createElement(FilePreview, { application, file: baseFile })))
    const firstChunk = new Uint8Array([1, 2])
    await act(() =>
      downloads[0].emit(firstChunk, {
        encryptedFileSize: 64,
        encryptedBytesDownloaded: 32,
        encryptedBytesRemaining: 32,
        percentComplete: 50,
        source: 'memcache',
      }),
    )
    expect(container.textContent).toContain('Loading file “notes.txt” from cache')

    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('A carregar o ficheiro «notes.txt» da cache')
    expect(downloads[0].signal.aborted).toBe(false)
    expect(downloadFile).toHaveBeenCalledTimes(1)
    expect([...firstChunk]).toEqual([1, 2])

    await act(async () => {
      await downloads[0].emit(new Uint8Array([3]))
      downloads[0].resolve(undefined)
    })
    const preview = container.querySelector('[data-preview-name="notes.txt"]')
    expect(preview?.textContent).toBe('decrypted-preview:1,2,3')
    await act(() => changeLanguage('en-US'))
    expect(container.querySelector('[data-preview-name="notes.txt"]')).toBe(preview)
    expect(downloadFile).toHaveBeenCalledTimes(1)
  })

  it('still restarts when the stored payload really is replaced', async () => {
    const { application, downloadFile, downloads, publish } = mountPreview()

    await act(async () => {
      root.render(createElement(FilePreview, { application, file: baseFile }))
      await Promise.resolve()
    })

    await publish({ ...baseFile, remoteIdentifier: 'churn-remote-v2' } as FileItem)

    expect(downloadFile).toHaveBeenCalledTimes(2)
    expect(downloads[0].signal.aborted).toBe(true)
  })

  it('localizes a stalled preview without restarting it on a language change', async () => {
    jest.useFakeTimers({ doNotFake: ['performance'] })
    try {
      const { application, downloadFile, downloads } = mountPreview()
      await act(async () => root.render(createElement(FilePreview, { application, file: baseFile })))
      await act(() => jest.advanceTimersByTimeAsync(PREVIEW_DOWNLOAD_IDLE_TIMEOUT_MS))
      expect(downloadFile).toHaveBeenCalledTimes(2)
      expect(downloads[0].signal.aborted).toBe(true)
      await act(() => jest.advanceTimersByTimeAsync(PREVIEW_DOWNLOAD_IDLE_TIMEOUT_MS))
      expect(downloads[1].signal.aborted).toBe(true)
      expect(container.querySelector('[role="alert"]')?.textContent).toContain('received no data for 45 seconds')

      await act(() => changeLanguage('pt-PT'))
      expect(container.querySelector('[role="alert"]')?.textContent).toContain('não recebeu dados durante 45 segundos')
      expect(downloadFile).toHaveBeenCalledTimes(2)
    } finally {
      jest.useRealTimers()
    }
  })

  it('names the failure instead of spinning when re-keying outlives the deadline', async () => {
    jest.useFakeTimers({ doNotFake: ['performance'] })
    try {
      const { application, downloadFile, publish } = mountPreview()

      await act(async () => {
        root.render(createElement(FilePreview, { application, file: baseFile }))
        await Promise.resolve()
      })
      expect(container.textContent).toContain('spinner')

      // Payload genuinely re-keyed each time, so each restart is legitimate --
      // but collectively they must not spin past the ceiling.
      await publish({ ...baseFile, remoteIdentifier: 'churn-remote-v2' } as FileItem)
      jest.setSystemTime(Date.now() + PREVIEW_TOTAL_DEADLINE_MS + 1)
      const callsBeforeDeadline = downloadFile.mock.calls.length
      await publish({ ...baseFile, remoteIdentifier: 'churn-remote-v3' } as FileItem)

      expect(downloadFile).toHaveBeenCalledTimes(callsBeforeDeadline)
      expect(container.textContent).toContain('The file record kept changing while the preview was loading')
      expect(container.textContent).not.toContain('spinner')
    } finally {
      jest.useRealTimers()
    }
  })
})
