/** @jest-environment jsdom */
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { toastStore, ToastType } from '@standardrednotes/toast'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import AppPasswords from './AppPasswords'

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
  ...jest.requireActual('@standardrednotes/toast/src/index'),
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
  deleteAppPassword: jest.Mock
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
    revokeAppPassword: jest.fn().mockResolvedValue({ status: 200, data: {} }),
    deleteAppPassword: jest.fn().mockResolvedValue({ status: 200, data: {} }),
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

const openCreate = () => act(async () => button('Create an app password').click())

const enterText = (value: string) =>
  act(async () => {
    const input = container.querySelector<HTMLInputElement>('input')!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

it('localizes the table, selected record and revoke confirmation', async () => {
  expect(container.querySelector('table')).not.toBeNull()
  expect(button('Revoke')).toBeUndefined()
  await act(async () => changeLanguage('ru'))
  expect(container.textContent).toContain('Пароли приложений')
  expect(container.textContent).toContain(appPassword.label)
  expect(container.textContent).toContain(new Date(createdAt).toLocaleString('ru'))
  await act(async () => container.querySelector<HTMLButtonElement>('tbody button')!.click())
  expect(container.querySelector('table')).toBeNull()
  expect(container.textContent).toContain(appPassword.label)
  await act(async () => button('Отозвать').click())
  const dialog = document.querySelector('.sk-modal')
  expect(dialog?.textContent).toContain('потеряют доступ')
  expect(dialog?.textContent).toContain('Отзыв пароля приложения')
  expect(dialog?.querySelector('#button-1')?.textContent?.trim()).toBe('Отозвать')
  await act(async () => dialog?.querySelector<HTMLButtonElement>('#button-0')?.click())
  expect(legacyApi.revokeAppPassword).not.toHaveBeenCalled()
})

it('localizes the draft and one-time copy page without changing inputs', async () => {
  await openCreate()
  expect(container.querySelector('table')).toBeNull()
  const labelInput = container.querySelector<HTMLInputElement>('input')!
  await enterText('Workstation')
  const expiry = container.querySelector<HTMLSelectElement>('select')!
  await act(async () => {
    expiry.value = '7'
    expiry.dispatchEvent(new Event('change', { bubbles: true }))
  })

  await act(async () => changeLanguage('ru'))
  expect(labelInput.value).toBe('Workstation')
  expect(expiry.value).toBe('7')
  expect(expiry.selectedOptions[0].textContent).toBe('7 дней')
  expect(legacyApi.listAppPasswords).toHaveBeenCalledTimes(1)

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
  await openCreate()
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
  await openCreate()
  await enterText('Automation')
  await act(async () => button('Create').click())
  await act(async () => button('Done').click())
  await act(async () => changeLanguage('pt-PT'))
  expect(container.textContent).toContain('Não foi possível carregar as suas palavras-passe de aplicação.')

  const retry = Array.from(container.querySelectorAll('button')).find((candidate) =>
    candidate.textContent?.includes('Tentar'),
  )!
  await act(async () => retry.click())
  expect(legacyApi.listAppPasswords).toHaveBeenCalledTimes(3)
  expect(container.textContent).not.toContain('Não foi possível carregar as suas palavras-passe de aplicação.')
})

it.each(['Done', 'Back'])('keeps the search and discards the one-time password on %s', async (action) => {
  await enterText('automation')
  await openCreate()
  await enterText('  New client  ')
  await act(async () => button('Create').click())
  expect(legacyApi.createAppPassword).toHaveBeenCalledWith('New client', null)
  expect(container.querySelector('code')?.textContent).toBe('srn_ap_test_secret')
  expect(container.querySelector('input')).toBeNull()
  const exit = Array.from(container.querySelectorAll('button')).find((candidate) =>
    candidate.textContent?.endsWith(action),
  )
  await act(async () => exit!.click())
  expect(container.querySelector('input')?.value).toBe('automation')
  expect(container.innerHTML).not.toContain('srn_ap_test_secret')
  await openCreate()
  expect(container.querySelector('input')?.value).toBe('')
  expect(container.querySelector('code')).toBeNull()
})

it('manages only the filtered record and permits permanent deletion after revocation', async () => {
  const other = { ...appPassword, uuid: 'other', label: 'Tablet', expired: true, password: 'never-render-this' }
  legacyApi.listAppPasswords
    .mockResolvedValueOnce({ status: 200, data: { appPasswords: [appPassword, other] } })
    .mockResolvedValueOnce({ status: 200, data: { appPasswords: [appPassword, { ...other, revoked: true }] } })
  await openCreate()
  await enterText('Tablet')
  await act(async () => button('Create').click())
  await act(async () => button('Done').click())
  expect(container.innerHTML).not.toContain(other.password)
  await enterText(other.password)
  expect(container.querySelector('tbody')).toBeNull()
  await enterText('tablet')
  await act(async () => button('Manage').click())
  expect(container.textContent).toContain('Expired')
  expect(container.textContent).not.toContain(appPassword.label)
  expect(button('Delete permanently')).toBeUndefined()
  await act(async () => button('Revoke').click())
  await act(async () => document.querySelector<HTMLButtonElement>('.sk-modal #button-1')!.click())
  expect(legacyApi.revokeAppPassword).toHaveBeenCalledWith(other.uuid)
  expect(container.querySelector('input')?.value).toBe('tablet')
  await act(async () => button('Manage').click())
  expect(button('Revoke')).toBeUndefined()
  await act(async () => button('Delete permanently').click())
  await act(async () => document.querySelector<HTMLButtonElement>('.sk-modal #button-1')!.click())
  expect(legacyApi.deleteAppPassword).toHaveBeenCalledWith(other.uuid)
  expect(container.textContent).not.toContain(other.label)
})
