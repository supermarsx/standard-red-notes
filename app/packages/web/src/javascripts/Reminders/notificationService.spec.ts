import { toastStore, ToastType } from '@standardrednotes/toast'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import {
  getNotificationPermission,
  notificationsSupported,
  requestNotificationPermission,
  showNotification,
} from './notificationService'

/**
 * Standard Red Notes: tests for the framework-agnostic notification service.
 *
 * The Web Notification API is stubbed per test on window.Notification.
 */

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))

type NotificationStub = jest.Mock & {
  permission: NotificationPermission
  requestPermission: jest.Mock
}

const originalNotification = (window as unknown as { Notification?: unknown }).Notification

const setNotification = (value: unknown): void => {
  Object.defineProperty(window, 'Notification', {
    value,
    configurable: true,
    writable: true,
  })
}

/** Build a stub Notification constructor with a controllable permission. */
const makeNotificationStub = (permission: NotificationPermission): NotificationStub => {
  const ctor = jest.fn(function (this: Record<string, unknown>) {
    this.onclick = null
    this.close = jest.fn()
  }) as unknown as NotificationStub
  ctor.permission = permission
  ctor.requestPermission = jest.fn()
  return ctor
}

afterEach(() => {
  setNotification(originalNotification)
  toastStore.set([])
})

describe('notificationsSupported / getNotificationPermission', () => {
  it('reports unsupported when window.Notification is absent', () => {
    setNotification(undefined)
    expect(notificationsSupported()).toBe(false)
    expect(getNotificationPermission()).toBe('unsupported')
  })

  it('reads the current permission when supported', () => {
    setNotification(makeNotificationStub('granted'))
    expect(notificationsSupported()).toBe(true)
    expect(getNotificationPermission()).toBe('granted')

    setNotification(makeNotificationStub('denied'))
    expect(getNotificationPermission()).toBe('denied')
  })
})

describe('requestNotificationPermission', () => {
  it('returns unsupported without prompting when unsupported', async () => {
    setNotification(undefined)
    await expect(requestNotificationPermission()).resolves.toBe('unsupported')
  })

  it('does not re-prompt when permission is already granted or denied', async () => {
    const granted = makeNotificationStub('granted')
    setNotification(granted)
    await expect(requestNotificationPermission()).resolves.toBe('granted')
    expect(granted.requestPermission).not.toHaveBeenCalled()

    const denied = makeNotificationStub('denied')
    setNotification(denied)
    await expect(requestNotificationPermission()).resolves.toBe('denied')
    expect(denied.requestPermission).not.toHaveBeenCalled()
  })

  it('prompts when permission is default and returns the result', async () => {
    const stub = makeNotificationStub('default')
    stub.requestPermission.mockResolvedValue('granted')
    setNotification(stub)
    await expect(requestNotificationPermission()).resolves.toBe('granted')
    expect(stub.requestPermission).toHaveBeenCalledTimes(1)
  })

  it('falls back to the current permission when requestPermission throws', async () => {
    const stub = makeNotificationStub('default')
    stub.requestPermission.mockImplementation(() => {
      throw new Error('legacy callback form')
    })
    setNotification(stub)
    // getNotificationPermission() still reads 'default' off the stub.
    await expect(requestNotificationPermission()).resolves.toBe('default')
  })
})

describe('showNotification', () => {
  it('uses the interface direction for the OS notification and updates the in-app action on language change', async () => {
    initializeI18n()
    await changeLanguage('ar')
    const stub = makeNotificationStub('granted')
    setNotification(stub)
    const handler = jest.fn()
    showNotification(() => ({
      title: i18n.t('settings:diaryPromptTitle'),
      body: 'Personal text',
      toastActions: [{ label: i18n.t('settings:diaryPromptAction'), handler }],
    }))
    const [notice] = toastStore.get()
    try {
      expect(notice.title).toBe('حان وقت كتابة يومياتك')
      expect(stub).toHaveBeenCalledWith(
        'حان وقت كتابة يومياتك',
        expect.objectContaining({ body: 'Personal text', lang: 'ar', dir: 'rtl' }),
      )
      await changeLanguage('fr')
      expect(toastStore.get()).toEqual([
        expect.objectContaining({
          id: notice.id,
          title: 'C’est l’heure de votre entrée de journal',
          message: 'Personal text',
          actions: [{ label: 'Écrire l’entrée du jour', handler }],
        }),
      ])
      expect(stub).toHaveBeenCalledTimes(1)
    } finally {
      await changeLanguage('en-US')
    }
  })

  it('shows an OS notification AND a toast when permission is granted', () => {
    const stub = makeNotificationStub('granted')
    setNotification(stub)

    const result = showNotification('Hello', { body: 'World', tag: 'r1' })

    expect(stub).toHaveBeenCalledWith('Hello', { body: 'World', tag: 'r1' })
    expect(result).toEqual({ osNotificationShown: true, toastShown: true })
    expect(toastStore.get()).toHaveLength(1)
    expect(toastStore.get().at(-1)).toMatchObject({ title: 'Hello', message: 'World', type: ToastType.Regular })
  })

  it('only shows the toast fallback when permission is not granted', () => {
    setNotification(makeNotificationStub('denied'))
    const result = showNotification('Hi')
    expect(result).toEqual({ osNotificationShown: false, toastShown: true })
    expect(toastStore.get()).toHaveLength(1)
    // Empty body becomes an empty toast message, never undefined.
    expect(toastStore.get().at(-1)).toMatchObject({ message: '' })
  })

  it('only shows the toast fallback when unsupported', () => {
    setNotification(undefined)
    const result = showNotification('Hi', { toastType: ToastType.Error })
    expect(result.osNotificationShown).toBe(false)
    expect(result.toastShown).toBe(true)
    expect(toastStore.get().at(-1)).toMatchObject({ type: ToastType.Error })
  })

  it('still shows the toast when the OS Notification constructor throws', () => {
    const throwingCtor = jest.fn(() => {
      throw new Error('blocked')
    }) as unknown as NotificationStub
    throwingCtor.permission = 'granted'
    setNotification(throwingCtor)

    const result = showNotification('Hi', { body: 'x' })
    expect(result).toEqual({ osNotificationShown: false, toastShown: true })
    expect(toastStore.get()).toHaveLength(1)
  })

  it('wires onClick to focus the window and close the notification', () => {
    const closeSpy = jest.fn()
    const focusSpy = jest.spyOn(window, 'focus').mockImplementation(() => undefined)
    const created: Record<string, unknown>[] = []
    const ctor = jest.fn(function (this: Record<string, unknown>) {
      this.onclick = null
      this.close = closeSpy
      created.push(this)
    }) as unknown as NotificationStub
    ctor.permission = 'granted'
    setNotification(ctor)

    const onClick = jest.fn()
    showNotification('Hi', { onClick })

    const instance = created[0]
    expect(typeof instance.onclick).toBe('function')
    ;(instance.onclick as () => void)()

    expect(focusSpy).toHaveBeenCalled()
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(closeSpy).toHaveBeenCalledTimes(1)
    focusSpy.mockRestore()
  })

  it('passes toast actions through to the fallback toast', () => {
    setNotification(makeNotificationStub('denied'))
    const actions = [{ label: 'Open', handler: jest.fn() }]
    showNotification('Hi', { toastActions: actions })
    expect(toastStore.get().at(-1)).toMatchObject({ actions })
  })
})
