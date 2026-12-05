/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { alertDialog, LockInterval } from '@standardnotes/ui-services'
import { MobileUnlockTiming } from '@standardnotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import PasscodeLock from './PasscodeLock'

jest.mock('@standardnotes/ui-services', () => ({
  ...jest.requireActual('@standardnotes/ui-services'),
  alertDialog: jest.fn(async () => undefined),
}))

jest.mock('@/AppLockPasskey/appLockPasskeyService', () => ({
  removeAppLockPasskey: jest.fn(async () => undefined),
}))

jest.mock('@/Achievements', () => ({
  achievements: { markEvent: jest.fn() },
  METRICS: { passcodeLockAdded: 'passcodeLockAdded' },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

const button = (label: string) =>
  Array.from(container.querySelectorAll('button')).find((item) => item.textContent === label)!
const input = (label: string) => container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!

const mount = async (overrides: Partial<WebApplication> = {}) => {
  const addPasscode = jest.fn(async (_value: string) => true)
  const application = {
    accountMenuController: {
      setIsEncryptionEnabled: jest.fn(),
      setIsBackupEncrypted: jest.fn(),
      setEncryptionStatusString: jest.fn(),
    },
    isNativeMobileWeb: () => false,
    isEphemeralSession: () => false,
    hasAccount: () => false,
    hasPasscode: () => false,
    addEventObserver: () => () => undefined,
    protections: { getMobilePasscodeTimingOptions: () => [] },
    addPasscode,
    ...overrides,
  } as unknown as WebApplication
  await act(async () => root.render(<PasscodeLock application={application} />))
  return { addPasscode }
}

const fill = (field: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(field, value)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

beforeAll(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  jest.mocked(alertDialog).mockClear()
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  await changeLanguage('en-US')
})

it('relabels an open form without clearing or submitting its draft and localizes the mismatch notice', async () => {
  const { addPasscode } = await mount()
  await act(async () => button('Add passcode').click())
  const field = input('Passcode')
  const confirmation = input('Confirm passcode')
  await act(async () => {
    fill(field, 'test-passcode')
    fill(confirmation, 'different-passcode')
    confirmation.focus()
  })

  await act(() => changeLanguage('pt-PT'))
  expect(input('Código de acesso')).toBe(field)
  expect(input('Confirmar código de acesso')).toBe(confirmation)
  expect(field.value).toBe('test-passcode')
  expect(confirmation.value).toBe('different-passcode')
  expect(document.activeElement).toBe(confirmation)
  expect(addPasscode).not.toHaveBeenCalled()

  await act(async () => button('Definir código de acesso').click())
  expect(alertDialog).toHaveBeenLastCalledWith({
    text: 'Os dois códigos de acesso que introduziu não coincidem. Tente novamente.',
  })
  expect(addPasscode).not.toHaveBeenCalled()

  await act(async () => fill(confirmation, 'test-passcode'))
  await act(async () => button('Definir código de acesso').click())
  expect(addPasscode).toHaveBeenCalledTimes(1)
  expect(addPasscode).toHaveBeenCalledWith('test-passcode')
})

it('uses the localized sign-in option in the temporary-session notice', async () => {
  await mount({ isEphemeralSession: () => true })
  expect(container.textContent).toContain('“Stay signed in”')
  await act(() => changeLanguage('pt-PT'))
  expect(container.textContent).toContain('«Manter sessão iniciada»')
  expect(container.querySelector('button')).toBeNull()
})

it('translates desktop interval choices without changing their values or bypassing authorization', async () => {
  const authorize = jest.fn(async () => false)
  let interval: number = LockInterval.None
  const setInterval = jest.fn(async (value: number) => {
    interval = value
  })
  await mount({
    hasPasscode: () => true,
    authorizeAutolockIntervalChange: authorize,
    autolockService: {
      getAutoLockInterval: async () => interval,
      getAutoLockIntervalOptions: () => [
        { value: LockInterval.None, label: 'Off' },
        { value: LockInterval.OneHour, label: '1h' },
      ],
      setAutoLockInterval: setInterval,
    } as unknown as WebApplication['autolockService'],
  })
  await act(() => changeLanguage('ar'))
  const off = button('إيقاف')
  const hour = button(new Intl.NumberFormat('ar', { style: 'unit', unit: 'hour', unitDisplay: 'short' }).format(1))
  expect(document.documentElement.dir).toBe('rtl')
  expect(off.getAttribute('aria-pressed')).toBe('true')

  await act(async () => hour.click())
  expect(authorize).toHaveBeenCalledTimes(1)
  expect(setInterval).not.toHaveBeenCalled()
  authorize.mockResolvedValue(true)
  await act(async () => hour.click())
  expect(setInterval).toHaveBeenCalledWith(LockInterval.OneHour)
  expect(hour.getAttribute('aria-pressed')).toBe('true')
})

it('translates native timing labels while preserving the original mobile timing preference keys', async () => {
  let selected: MobileUnlockTiming = MobileUnlockTiming.Immediately
  const setTiming = jest.fn((value: MobileUnlockTiming) => {
    selected = value
  })
  await mount({
    isNativeMobileWeb: () => true,
    hasPasscode: () => true,
    protections: {
      getMobilePasscodeTimingOptions: () =>
        [MobileUnlockTiming.Immediately, MobileUnlockTiming.OnQuit].map((key) => ({ key, selected: key === selected })),
      setMobilePasscodeTiming: setTiming,
    } as unknown as WebApplication['protections'],
  })
  await act(() => changeLanguage('ru'))
  expect(button('Сразу').getAttribute('aria-pressed')).toBe('true')
  const onQuit = button('При выходе')
  await act(async () => onQuit.click())
  expect(setTiming).toHaveBeenCalledWith(MobileUnlockTiming.OnQuit)
  expect(onQuit.getAttribute('aria-pressed')).toBe('true')
})
