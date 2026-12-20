import { addToast, dismissToast, toastStore, updateToast } from '@standardrednotes/toast'
import type { MobileDeviceInterface, SNNote } from '@standardrednotes/snjs'
import { Deferred } from '@standardrednotes/utils'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { downloadBlobOnAndroid } from '@/NativeMobileWeb/DownloadBlobOnAndroid'
import { downloadNoteImagesAsZip } from './NoteImagesUtils'

jest.mock('@standardrednotes/toast', () => ({
  addToast: jest.fn(),
  dismissToast: jest.fn(),
  updateToast: jest.fn(),
  toastStore: { listen: jest.fn() },
  ToastType: { Error: 'error', Loading: 'loading', Progress: 'progress', Regular: 'regular', Success: 'success' },
}))
jest.mock('@/Utils', () => ({ getBase64FromBlob: async () => 'aW1hZ2U=' }))

const mockAddBlob = jest.fn()
const mockExportBlob = jest.fn(async () => new Blob(['archive']))
jest.mock('@zip.js/zip.js', () => ({
  fs: {
    FS: class {
      root = { addBlob: mockAddBlob }
      exportBlob = mockExportBlob
    },
  },
}))

const listeners = new Set<Parameters<typeof toastStore.listen>[0]>()

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  let nextId = 0
  jest.mocked(addToast).mockImplementation(() => String(++nextId))
  jest.mocked(toastStore.listen).mockImplementation((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  })
  mockExportBlob.mockResolvedValue(new Blob(['archive']))
})

afterEach(() => {
  listeners.forEach((listener) => listener([], undefined))
})

it('relocalizes Android download progress and uses the actual saved filename on success', async () => {
  const pending = Deferred<string | undefined>()
  const downloadBase64AsFile = jest.fn(() => pending.promise)
  const device = { downloadBase64AsFile } as unknown as MobileDeviceInterface
  const download = downloadBlobOnAndroid(device, new Blob(['image']), 'Photo:1.png')

  expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Downloading file "Photo:1.png"' }))
  await changeLanguage('pt-PT')
  expect(updateToast).toHaveBeenCalledWith('1', { message: 'A transferir o ficheiro «Photo:1.png»' })
  pending.resolve('/downloads/Photo_1.png')
  await download

  expect(downloadBase64AsFile).toHaveBeenCalledWith('aW1hZ2U=', 'Photo_1.png')
  expect(dismissToast).toHaveBeenCalledWith('1')
  expect(addToast).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: 'success', message: 'Ficheiro «Photo_1.png» transferido com sucesso' }),
  )
})

it('dismisses Android download progress if the native download rejects', async () => {
  const error = new Error('device unavailable')
  const device = {
    downloadBase64AsFile: jest.fn().mockRejectedValue(error),
  } as unknown as MobileDeviceInterface

  await expect(downloadBlobOnAndroid(device, new Blob(['image']), 'Photo.png')).rejects.toBe(error)
  expect(dismissToast).toHaveBeenCalledWith('1')
})

it('relabels archive progress while using the selected language for generated image names', async () => {
  await changeLanguage('pt-PT')
  const startedSecond = Deferred<void>()
  const secondResponse = Deferred<Response>()
  const originalFetch = globalThis.fetch
  const originalCreate = URL.createObjectURL
  const originalRevoke = URL.revokeObjectURL
  URL.createObjectURL = jest.fn(() => 'blob:archive')
  URL.revokeObjectURL = jest.fn()
  let downloadedFilename = ''
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloadedFilename = this.download
  })
  globalThis.fetch = jest
    .fn()
    .mockResolvedValueOnce({ ok: true, blob: async () => undefined })
    .mockImplementationOnce(() => {
      startedSecond.resolve()
      return secondResponse.promise
    })
    .mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['image'], { type: 'image/png' }) })
  const application = {
    items: { referencesForItem: () => [], itemsReferencingItem: () => [] },
  } as unknown as WebApplication
  const note = {
    title: ' ',
    text: JSON.stringify({
      root: {
        children: ['skipped.png', '', 'included.png'].map((name) => ({
          type: 'unencrypted-image',
          src: `https://example.test/${name}`,
        })),
      },
    }),
  } as SNNote

  const archive = downloadNoteImagesAsZip(application, note)
  try {
    await Promise.race([
      startedSecond.promise,
      archive.then(() => {
        throw new Error('Archive completed before the second image was requested.')
      }),
    ])
    expect(updateToast).toHaveBeenLastCalledWith('1', { message: 'Imagens verificadas: 1 de 3…', progress: 33 })
    await changeLanguage('en-US')
    expect(updateToast).toHaveBeenLastCalledWith('1', { message: 'Checked 1 of 3 images…' })
    secondResponse.resolve({ ok: true, blob: async () => new Blob(['image'], { type: 'image/png' }) } as Response)
    await archive

    expect(updateToast).toHaveBeenLastCalledWith('1', { message: 'Checked 3 of 3 images…', progress: 100 })
    expect(mockAddBlob).toHaveBeenCalledTimes(2)
    expect(mockAddBlob).toHaveBeenCalledWith('imagem-remota-2.png', expect.any(Blob))
    expect(mockAddBlob).toHaveBeenCalledWith('included.png', expect.any(Blob))
    expect(click).toHaveBeenCalledTimes(1)
    expect(downloadedFilename).toBe('imagem.zip')
    expect(dismissToast).toHaveBeenCalledWith('1')
    expect(addToast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        message: 'Image archive downloaded. Included: 2. Skipped: 1.',
      }),
    )
  } finally {
    secondResponse.resolve({ ok: false, status: 404 } as Response)
    await archive.catch(() => undefined)
    globalThis.fetch = originalFetch
    URL.createObjectURL = originalCreate
    URL.revokeObjectURL = originalRevoke
    click.mockRestore()
  }
})
