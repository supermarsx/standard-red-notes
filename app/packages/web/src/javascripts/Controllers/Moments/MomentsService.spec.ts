/**
 * @jest-environment jsdom
 *
 * MomentsService.takePhoto acquires a live camera stream via PhotoRecorder and
 * MUST always release it (PhotoRecorder.finish stops the MediaStream tracks /
 * turns off the OS camera indicator). A prior version only called finish() on the
 * single happy path, so a failed capture or a throwing upload left the camera
 * streaming until the next hourly Moment. These tests pin the try/finally cleanup.
 */
import { MomentsService } from './MomentsService'
import { PhotoRecorder } from './PhotoRecorder'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { toastStore, ToastType, type Toast, type ToastOptions } from '@standardrednotes/toast'
import { sanitizeFileName } from '@standardrednotes/utils'

jest.mock('./PhotoRecorder')

jest.mock('@standardrednotes/toast', () => {
  let toasts: Toast[] = []
  let count = 0
  const listeners = new Set<(next: Toast[]) => void>()
  const toastStore = {
    get: () => toasts,
    set: (next: Toast[]) => {
      toasts = next
      listeners.forEach((listener) => listener(next))
    },
    listen: (listener: (next: Toast[]) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  const updateToast = (id: string, patch: Partial<Omit<Toast, 'id'>>) => {
    toastStore.set(toasts.map((toast) => (toast.id === id ? { ...toast, ...patch } : toast)))
  }
  return {
    ...jest.requireActual('@standardrednotes/toast/src/enums'),
    toastStore,
    updateToast,
    addToast: (options: ToastOptions) => {
      const id = `moments-${++count}`
      toastStore.set([...toasts, { ...options, id, dismissed: false }])
      return id
    },
    dismissToast: (id: string) => updateToast(id, { dismissed: true }),
  }
})

const installPhotoRecorder = (overrides: { takePhoto?: jest.Mock; initialize?: jest.Mock } = {}) => {
  const finish = jest.fn()
  const takePhoto =
    overrides.takePhoto ?? jest.fn().mockResolvedValue(new File(['x'], 'moment.png', { type: 'image/png' }))
  ;(PhotoRecorder as unknown as jest.Mock).mockImplementation(() => ({
    initialize: overrides.initialize ?? jest.fn().mockResolvedValue(undefined),
    takePhoto,
    finish,
  }))
  return { finish, takePhoto }
}

const makeService = (desktopDevice?: { askForMediaAccess: jest.Mock }) => {
  const filesController = { uploadNewFile: jest.fn().mockResolvedValue(undefined) }
  const linkingController = { linkItemToSelectedItem: jest.fn(), linkItems: jest.fn() }
  const storage = { getValue: jest.fn(), setValue: jest.fn() }
  const preferences = { getValue: jest.fn() }
  const items = { findItem: jest.fn() }
  const protections = { isLocked: jest.fn().mockResolvedValue(false) }
  const isMobileDevice = { execute: () => ({ getValue: () => false }) }
  const eventBus = { addEventHandler: jest.fn(), publishSync: jest.fn() }

  const service = new MomentsService(
    filesController as never,
    linkingController as never,
    storage as never,
    preferences as never,
    items as never,
    protections as never,
    desktopDevice as never,
    isMobileDevice as never,
    eventBus as never,
  )
  return { service, filesController }
}

beforeEach(async () => {
  jest.clearAllMocks()
  initializeI18n()
  await changeLanguage('en-US')
  jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
})

afterEach(() => {
  toastStore.set([])
  jest.restoreAllMocks()
  jest.useRealTimers()
})

describe('MomentsService.takePhoto camera-stream cleanup', () => {
  it('releases the camera stream when the upload throws', async () => {
    const { finish } = installPhotoRecorder()
    const { service, filesController } = makeService()
    filesController.uploadNewFile.mockRejectedValue(new Error('upload failed'))

    await expect(service.takePhoto()).rejects.toThrow('upload failed')

    // The finally block must have released the camera despite the upload error.
    expect(finish).toHaveBeenCalledTimes(1)
  })

  it('releases the camera stream when both capture attempts fail', async () => {
    jest.useFakeTimers()
    // takePhoto returns undefined every time -> the service retries once (after a
    // 1s sleep) then returns undefined. Cleanup must still run.
    const { finish, takePhoto } = installPhotoRecorder({ takePhoto: jest.fn().mockResolvedValue(undefined) })
    const { service } = makeService()

    const promise = service.takePhoto()
    // Flush the retry sleep (setTimeout(1000)) and let microtasks settle.
    await jest.advanceTimersByTimeAsync(1500)
    const result = await promise

    expect(result).toBeUndefined()
    expect(takePhoto).toHaveBeenCalledTimes(2)
    expect(finish).toHaveBeenCalledTimes(1)
  })

  it('still releases the camera on the normal success path', async () => {
    const { finish } = installPhotoRecorder()
    const { service } = makeService()

    await service.takePhoto()

    expect(finish).toHaveBeenCalledTimes(1)
  })
})

it('relabels the pending capture notice in place and shows a localized camera permission notice', async () => {
  let finishPermission!: (granted: boolean) => void
  const askForMediaAccess = jest.fn(() => new Promise<boolean>((resolve) => (finishPermission = resolve)))
  const { service, filesController } = makeService({ askForMediaAccess })
  const pendingCapture = service.takePhoto()
  await Promise.resolve()
  const progress = toastStore.get().find((toast) => toast.type === ToastType.Regular)
  expect(progress?.message).toBe('Capturing a moment…')
  expect(askForMediaAccess).toHaveBeenCalledWith('camera')

  await changeLanguage('pt-PT')
  expect(toastStore.get().find((toast) => toast.id === progress?.id)?.message).toBe('A captar um momento…')
  expect(askForMediaAccess).toHaveBeenCalledTimes(1)
  finishPermission(false)
  await expect(pendingCapture).resolves.toBeUndefined()
  expect(toastStore.get().find((toast) => toast.id === progress?.id)?.dismissed).toBe(true)
  expect(toastStore.get().find((toast) => toast.type === ToastType.Error)?.message).toBe(
    'Nas definições do sistema, permita que o Standard Red Notes aceda à câmara para tirar fotografias com Momentos.',
  )
  expect(filesController.uploadNewFile).not.toHaveBeenCalled()
})

it('keeps the localized filename selected for one capture while its camera initializes', async () => {
  const instant = new Date('2026-06-21T23:13:04Z')
  jest.useFakeTimers({ now: instant })
  await changeLanguage('pt-PT')
  let finishInitialization!: () => void
  const initialize = jest.fn(() => new Promise<void>((resolve) => (finishInitialization = resolve)))
  const { takePhoto, finish } = installPhotoRecorder({ initialize })
  const { service, filesController } = makeService()

  const pendingCapture = service.takePhoto()
  await Promise.resolve()
  expect(initialize).toHaveBeenCalledTimes(1)
  await changeLanguage('en-GB')
  finishInitialization()
  await pendingCapture

  const date = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'medium', timeStyle: 'short' }).format(instant)
  expect(takePhoto).toHaveBeenCalledWith(`${sanitizeFileName(`Momento ${date}`)}.png`)
  expect(filesController.uploadNewFile).toHaveBeenCalledTimes(1)
  expect(finish).toHaveBeenCalledTimes(1)
})
