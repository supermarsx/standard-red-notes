/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { ModalAction } from '@/Components/Modal/Modal'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import ChangeEmail from './ChangeEmail'
import Credentials from '../Credentials'

jest.mock('@/Components/Modal/Modal', () => ({
  __esModule: true,
  default: ({ children, actions, title }: { children: ReactNode; actions: ModalAction[]; title: string }) => (
    <div role="dialog" aria-label={title}>
      {children}
      {actions.map((action) => (
        <button key={action.type} type="button" onClick={action.onClick} disabled={action.disabled}>
          {action.label}
        </button>
      ))}
    </div>
  ),
}))

jest.mock('@/Components/Modal/ModalOverlay', () => ({ __esModule: true, default: () => null }))
jest.mock('@/Components/PasswordWizard/PasswordWizard', () => ({ __esModule: true, default: () => null }))
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('preserves form input and localizes the response in the active language', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  let settleChange!: (response: { error: Error }) => void
  const changeEmail = jest
    .fn()
    .mockReturnValueOnce(new Promise((resolve) => (settleChange = resolve)))
    .mockResolvedValue({})
  const application = {
    validateAccountPassword: jest.fn().mockResolvedValue(true),
    performDesktopTextBackup: jest.fn().mockResolvedValue(undefined),
    changeEmail,
  } as never
  const close = jest.fn()
  const fill = (input: HTMLInputElement, value: string) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const button = (label: string) => [...host.querySelectorAll('button')].find((item) => item.textContent === label)!
  const alert = () => document.querySelector('.sk-modal')
  const dismiss = () => act(async () => alert()?.querySelector<HTMLButtonElement>('#button-0')?.click())

  try {
    await act(async () => root.render(<ChangeEmail application={application} onCloseDialog={close} />))
    const email = host.querySelector<HTMLInputElement>('#change-email-email-input')!
    const password = host.querySelector<HTMLInputElement>('#change-email-password-input')!
    await act(async () => button('Continue').click())
    expect(alert()?.textContent).toContain('Enter your current account password.')
    await dismiss()
    await act(async () => {
      fill(email, 'test@example.com')
      fill(password, 'example-password')
    })
    await act(async () => button('Continue').click())
    expect(button('Updating email…').disabled).toBe(true)
    expect(changeEmail).toHaveBeenCalledWith('test@example.com', 'example-password', undefined, undefined, {
      showError: false,
    })

    await act(() => changeLanguage('pt-PT'))
    expect(host.querySelector('label[for="change-email-email-input"]')?.textContent).toBe('Novo endereço de e-mail')
    expect(email.value).toBe('test@example.com')
    expect(password.value).toBe('example-password')
    expect(button('A atualizar o endereço de e-mail…').disabled).toBe(true)
    await act(async () => settleChange({ error: Error('The email you entered is already taken. Please try again.') }))
    const failure = alert()
    expect(failure?.textContent).toContain('Este endereço de e-mail já está em uso. Experimente outro.')
    await act(() => changeLanguage('en-US'))
    expect(alert()).toBe(failure)
    expect(failure?.textContent).toContain('That email address is already in use. Try a different one.')
    expect(email.value).toBe('test@example.com')
    expect(password.value).toBe('example-password')
    await dismiss()

    await act(async () => button('Continue').click())
    await act(() => changeLanguage('pt-PT'))
    expect(host.textContent).toContain('O seu endereço de e-mail foi alterado.')
    await act(() => changeLanguage('ru'))
    expect(host.textContent).toContain('Ваш адрес электронной почты изменён.')
  } finally {
    await dismiss()
    act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})

it('formats the password date in the selected locale and preserves the signed-in address', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const date = new Date(2026, 8, 24, 17, 26, 22)
  const application = {
    sessions: { getUser: () => ({ email: 'account@example.com' }) },
    getUserPasswordCreationDate: () => date,
  } as never
  try {
    await act(async () => root.render(<Credentials application={application} />))
    expect(host.querySelector('bdi')?.textContent).toBe('account@example.com')
    expect(host.textContent).toContain('Current password set on')
    await act(() => changeLanguage('ar'))
    expect(host.querySelector('bdi')?.textContent).toBe('account@example.com')
    expect(host.textContent).toContain(date.toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'medium' }))
  } finally {
    act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
