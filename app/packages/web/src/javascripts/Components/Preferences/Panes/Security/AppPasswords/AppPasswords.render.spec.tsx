/** @jest-environment jsdom */
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { toastStore, ToastType } from '@standardnotes/toast'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import AppPasswords from './AppPasswords'

jest.mock('@standardnotes/toast', () => ({
  ...jest.requireActual('@standardnotes/styles/src/Alert/Alert'),
  ...jest.requireActual('@standardnotes/toast/src/index'),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const createdAt = '2026-03-19T13:00:00Z'
const appPassword = {
  uuid: 'password-record',
  label: 'My MCP automation',
  createdAt,
  lastUsedAt: null,
  expiresAt: null,
  revokedAt: null,
  expired: false,
  revoked: false,
}

let container: HTMLDivElement
let root: Root
let legacyApi: {
  listAppPasswords: jest.Mock
  createAppPassword: jest.Mock
  revokeAppPassword: jest.Mock
}

beforeAll(() => {
  initializeI18n()
  localizeAlertActions()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  jest.clearAllMocks()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  legacyApi = {
    listAppPasswords: jest.fn().mockResolvedValue({ status: 200, data: { appPasswords: [appPassword] } }),
    createAppPassword: jest.fn().mockResolvedValue({ status: 200, data: { password: 'srn_ap_test_secret' } }),
    revokeAppPassword: jest.fn(),
  }
  const application = { legacyApi } as unknown as WebApplication
  await act(async () => root.render(<AppPasswords application={application} />))
})

afterEach(async () => {
  document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
  await act(async () => root.unmount())
  toastStore.set([])
  container.remove()
  Reflect.deleteProperty(navigator, 'clipboard')
})

const button = (label: string) =>
  Array.from(container.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === label)!

it('localizes a live form and record without changing the draft, expiry value or automation label', async () => {
  const labelInput = container.querySelector<HTMLInputElement>('input')!
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  const expiry = container.querySelector<HTMLSelectElement>('select')!
  await act(async () => {
    setValue.call(labelInput, 'Workstation')
    labelInput.dispatchEvent(new Event('input', { bubbles: true }))
    expiry.value = '7'
    expiry.dispatchEvent(new Event('change', { bubbles: true }))
  })

  await act(async () => changeLanguage('ru'))
  expect(container.textContent).toContain('Пароли приложений')
  expect(container.textContent).toContain(appPassword.label)
  expect(container.textContent).toContain(new Date(createdAt).toLocaleString('ru'))
  expect(labelInput.value).toBe('Workstation')
  expect(expiry.value).toBe('7')
  expect(expiry.selectedOptions[0].textContent).toBe('7 дней')
  expect(legacyApi.listAppPasswords).toHaveBeenCalledTimes(1)

  await act(async () => button('Отозвать').click())
  const dialog = document.querySelector('.sk-modal')
  expect(dialog?.textContent).toContain('потеряют доступ')
  expect(dialog?.textContent).toContain('Отзыв пароля приложения')
  expect(dialog?.querySelector('#button-1')?.textContent?.trim()).toBe('Отозвать')
  await act(async () => dialog?.querySelector<HTMLButtonElement>('#button-0')?.click())
  expect(legacyApi.revokeAppPassword).not.toHaveBeenCalled()

  await act(async () => button('Создать').click())
  expect(legacyApi.createAppPassword).toHaveBeenCalledWith('Workstation', 7)
  expect(container.querySelector('code')?.textContent).toBe('srn_ap_test_secret')

  const writeText = jest.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  await act(async () => container.querySelector<HTMLButtonElement>('[title="Копировать в буфер обмена"]')!.click())
  expect(writeText).toHaveBeenCalledWith('srn_ap_test_secret')
  const toast = toastStore.get().at(-1)
  expect(toast).toMatchObject({
    type: ToastType.Success,
    message: 'Пароль приложения скопирован в буфер обмена.',
  })
  await act(() => changeLanguage('pt-PT'))
  expect(toastStore.get()).toHaveLength(1)
  expect(toastStore.get()[0]).toMatchObject({
    id: toast?.id,
    message: 'Palavra-passe de aplicação copiada para a área de transferência.',
  })
})

it('relabels an active validation message without creating an app password', async () => {
  await act(async () => button('Create').click())
  const [notice] = toastStore.get()
  expect(notice).toMatchObject({ type: ToastType.Error, message: 'Enter a label for the app password.' })

  await act(() => changeLanguage('fr'))
  expect(toastStore.get()).toEqual([
    expect.objectContaining({ id: notice.id, message: 'Saisissez un libellé pour le mot de passe d’application.' }),
  ])
  expect(legacyApi.createAppPassword).not.toHaveBeenCalled()
})

it('reports a localized loading failure and offers a retry', async () => {
  legacyApi.listAppPasswords.mockResolvedValueOnce({ status: 503, data: {} })
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  const labelInput = container.querySelector<HTMLInputElement>('input')!
  await act(async () => {
    setValue.call(labelInput, 'Automation')
    labelInput.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => button('Create').click())
  await act(async () => changeLanguage('pt-PT'))
  expect(container.textContent).toContain('Não foi possível carregar as suas palavras-passe de aplicação.')

  const retry = Array.from(container.querySelectorAll('button')).find((candidate) =>
    candidate.textContent?.includes('Tentar'),
  )!
  await act(async () => retry.click())
  expect(legacyApi.listAppPasswords).toHaveBeenCalledTimes(3)
  expect(container.textContent).not.toContain('Não foi possível carregar as suas palavras-passe de aplicação.')
})
