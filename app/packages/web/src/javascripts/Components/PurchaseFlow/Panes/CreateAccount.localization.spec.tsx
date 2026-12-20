/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { PurchaseFlowPane } from '@/Controllers/PurchaseFlow/PurchaseFlowPane'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import PurchaseFlowView from '../PurchaseFlowView'
import CreateAccount from './CreateAccount'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const setValue = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

const clickButton = (container: HTMLElement, label: string) => {
  const button = Array.from(container.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  expect(button).toBeDefined()
  button!.click()
}

it('updates signup instructions and validation in place when the language changes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const register = jest.fn()
  const closePurchaseFlow = jest.fn()
  const application = {
    register,
    isNativeIOS: () => false,
    purchaseFlowController: { currentPane: PurchaseFlowPane.CreateAccount, closePurchaseFlow },
  } as unknown as WebApplication

  try {
    await act(async () => root.render(<PurchaseFlowView application={application} />))
    const email = container.querySelector<HTMLInputElement>('input[type=email]')!
    const password = container.querySelector<HTMLInputElement>('#purchase-create-account-password')!
    const confirm = container.querySelector<HTMLInputElement>('#create-account-confirm')!
    await act(async () => {
      setValue(email, 'person@example.test')
      setValue(password, 'a-long-password')
      setValue(confirm, 'different')
    })
    await act(async () => clickButton(container, 'Create account'))
    expect(container.querySelector('[role=alert]')?.textContent).toBe('The passwords do not match. Try again.')
    expect(document.activeElement).toBe(confirm)
    expect(register).not.toHaveBeenCalled()

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('h1')?.textContent).toBe('Criar conta gratuita')
    expect(container.querySelector('[role=alert]')?.textContent).toBe(
      'As palavras-passe não coincidem. Tente novamente.',
    )
    expect(email.value).toBe('person@example.test')
    expect(password.value).toBe('a-long-password')
    expect(document.activeElement).toBe(confirm)
    const close = container.querySelector<HTMLButtonElement>('button[aria-label="Fechar"]')!
    await act(async () => close.click())
    expect(closePurchaseFlow).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it('sends the interface language and translates the server’s signup error', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('fr')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const register = jest.fn().mockRejectedValue(new Error('This email is already registered for this workspace.'))
  const application = {
    register,
    isNativeIOS: () => false,
    getCaptchaUrl: jest.fn().mockResolvedValue({ status: 200, data: {} }),
    purchaseFlowController: {},
  } as unknown as WebApplication
  const errorLog = jest.spyOn(console, 'error').mockImplementation(() => undefined)

  try {
    await act(async () => root.render(<CreateAccount application={application} />))
    await act(async () => {
      setValue(container.querySelector<HTMLInputElement>('input[type=email]')!, 'person@example.test')
      for (const password of container.querySelectorAll<HTMLInputElement>('input[type=password]')) {
        setValue(password, 'a-long-password')
      }
    })
    const submit = container.querySelector<HTMLButtonElement>('button[type=submit]')!
    expect(submit.form).toBe(container.querySelector('form'))
    await act(async () => submit.click())
    expect(register.mock.calls[0][7]).toBe('fr')
    const notice = document.querySelector('.sk-modal')
    expect(notice?.textContent).toContain('Cette adresse courriel est déjà inscrite dans cet espace de travail.')
    await act(() => changeLanguage('en-US'))
    expect(document.querySelector('.sk-modal')).toBe(notice)
    expect(notice?.textContent).toContain('This email address is already registered for this workspace.')
    expect(register).toHaveBeenCalledTimes(1)
  } finally {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
    await act(async () => root.unmount())
    container.remove()
    errorLog.mockRestore()
    await changeLanguage('en-US')
  }
})
