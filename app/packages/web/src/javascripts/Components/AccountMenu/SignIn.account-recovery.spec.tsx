/** @jest-environment jsdom */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

jest.mock('@/Hooks/useCaptcha', () => ({
  useCaptcha: () => null,
}))
jest.mock('@/Achievements', () => ({
  achievements: { increment: jest.fn() },
  METRICS: { failedLoginsTotal: 'failed-logins' },
}))
jest.mock('./AdvancedOptions', () => () => null)

let mockApplication: ReturnType<typeof createApplication>
jest.mock('../ApplicationProvider', () => ({
  useApplication: () => mockApplication,
}))

import SignIn from './SignIn'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const successfulResult = (value: unknown) => ({
  isFailed: () => false,
  getValue: () => value,
})

const createApplication = (result: unknown) => ({
  accountMenuController: {
    notesAndTagsCount: 0,
    closeAccountMenu: jest.fn(),
  },
  recoverAccount: {
    execute: jest.fn().mockResolvedValue(result),
  },
  signInWithRecoveryCodes: { execute: jest.fn() },
  signIn: jest.fn(),
})

let container: HTMLElement
let root: Root

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const renderRecovery = async () => {
  await act(async () => {
    root.render(createElement(SignIn, { setMenuPane: jest.fn() }))
  })
  const entry = [...container.querySelectorAll('button')].find((button) =>
    button.textContent?.includes('Recover account with an account recovery code'),
  )
  await act(async () => {
    entry?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

const setInputValue = async (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  await act(async () => {
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const fillAndSubmit = async () => {
  const code = container.querySelector<HTMLInputElement>('input[placeholder="Account recovery code"]')!
  const password = container.querySelector<HTMLInputElement>('input[placeholder="Strong new password"]')!
  const confirmation = container.querySelector<HTMLInputElement>('input[placeholder="Confirm new password"]')!
  await setInputValue(code, 'SRN-RECOVERY-V2.code')
  await setInputValue(password, 'strong new password')
  await setInputValue(confirmation, 'strong new password')
  const submit = [...container.querySelectorAll('button')].find((button) =>
    button.textContent?.includes('Recover account and change password'),
  )
  await act(async () => {
    submit?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  return { code, password, confirmation }
}

it('formats the local merge count in the current language without changing the user’s choice', async () => {
  mockApplication = createApplication(undefined)
  const count = 12345
  mockApplication.accountMenuController.notesAndTagsCount = count
  await act(async () => root.render(createElement(SignIn, { setMenuPane: jest.fn() })))
  const checkbox = container.querySelector<HTMLInputElement>('#should-merge-local')!
  const label = checkbox.closest('label')!
  expect(label.textContent).toContain('Merge local data (notes and topics: 12,345)')
  await act(async () => checkbox.click())
  const checked = checkbox.checked

  await act(() => changeLanguage('ar'))
  const arabicCount = new Intl.NumberFormat('ar').format(count)
  expect(label.textContent).toContain(`دمج البيانات المحلية (عدد الملاحظات والمواضيع: ${arabicCount})`)
  expect(container.querySelector('#should-merge-local')).toBe(checkbox)
  expect(checkbox.checked).toBe(checked)
  expect(mockApplication.signIn).not.toHaveBeenCalled()
})

it('clears recovery secrets and removes Back to sign in after a partial signed-in outcome', async () => {
  mockApplication = createApplication(
    successfulResult({
      signedIn: true,
      passwordReset: false,
      passwordResetError: 'Retry from Security preferences.',
    }),
  )
  await renderRecovery()

  const inputs = await fillAndSubmit()

  expect(inputs.code.value).toBe('')
  expect(inputs.password.value).toBe('')
  expect(inputs.confirmation.value).toBe('')
  expect(container.textContent).toContain('You are signed in, but the password was not changed.')
  expect(container.textContent).toContain('Retry the password change from Security settings.')
  expect(container.textContent).not.toContain('Retry from Security preferences.')
  expect(container.textContent).not.toContain('Back to sign in')
  expect(container.textContent).toContain('Close')
  await act(() => changeLanguage('pt-PT'))
  expect(container.textContent).toContain('Volte a tentar alterar a palavra-passe nas definições de Segurança.')
  expect(mockApplication.recoverAccount.execute).toHaveBeenCalledTimes(1)
})

it('renders a bounded manual-copy fallback when clipboard access fails', async () => {
  mockApplication = createApplication(
    successfulResult({
      signedIn: true,
      passwordReset: true,
      recoveryCode: 'fresh-one-time-code',
    }),
  )
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: jest.fn().mockRejectedValue(new Error('sensitive platform detail')) },
  })
  await renderRecovery()
  await fillAndSubmit()

  const copy = [...container.querySelectorAll('button')].find((button) =>
    button.textContent?.includes('Copy recovery code'),
  )
  await act(async () => {
    copy?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })

  expect(container.textContent).toContain('Could not copy the recovery code. Select and save it manually.')
  expect(container.textContent).not.toContain('sensitive platform detail')
})

it('relabels a recovery validation error and keeps the private draft without submitting again', async () => {
  mockApplication = createApplication({
    isFailed: () => true,
    getError: () => 'The new password must contain at least 8 characters.',
  })
  await renderRecovery()
  const { code, password, confirmation } = await fillAndSubmit()
  expect(container.querySelector('[role=alert]')?.textContent).toBe('Minimum new password length: 8 characters.')
  expect(mockApplication.recoverAccount.execute).toHaveBeenCalledTimes(1)

  password.focus()
  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('[role=alert]')?.textContent).toBe(
    'Comprimento mínimo da nova palavra-passe: 8 carateres.',
  )
  expect(code.placeholder).toBe('Código de recuperação da conta')
  expect(code.getAttribute('aria-label')).toBe('Código de recuperação da conta')
  expect(code.value).toBe('SRN-RECOVERY-V2.code')
  expect(password.value).toBe('strong new password')
  expect(confirmation.value).toBe('strong new password')
  expect(document.activeElement).toBe(password)
  expect(mockApplication.recoverAccount.execute).toHaveBeenCalledTimes(1)
})

it('uses regional English spelling for sign-in cancellation', async () => {
  expect(i18n.t('auth:signInCanceled')).toBe('Sign-in was canceled.')
  await changeLanguage('en-GB')
  expect(i18n.t('auth:signInCanceled')).toBe('Sign-in was cancelled.')
})
