/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import SignIn from './SignIn'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels purchase-flow validation without discarding the entered email or submitting it', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const signIn = jest.fn()
  const application = { signIn, purchaseFlowController: { setCurrentPane: jest.fn() } } as unknown as WebApplication

  try {
    await act(async () => root.render(<SignIn application={application} />))
    const email = container.querySelector<HTMLInputElement>('input[type=email]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(email, 'not-an-address')
      email.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[type=submit]')?.click()
    })
    expect(container.querySelector('[role=alert]')?.textContent).toBe('Please provide a valid email address.')

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('[role=alert]')?.textContent).toBe('Introduza um endereço de e-mail válido.')
    expect(container.querySelector('input[type=email]')).toBe(email)
    expect(email.value).toBe('not-an-address')
    expect(document.activeElement).toBe(email)
    expect(signIn).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})

it.each([
  {
    error: 'Example sign-in failure',
    english: 'Could not sign in. Please try again.',
    portuguese: 'Não foi possível iniciar sessão. Tente novamente.',
  },
  {
    error: 'Too many requests. Please wait a moment and try again.',
    english: 'Too many requests. Wait a few minutes and try again.',
    portuguese: 'Demasiados pedidos. Aguarde alguns minutos e tente novamente.',
  },
  {
    error: 'Your network address has been blocked by the server administrator.',
    english: 'The server administrator has blocked your network address.',
    portuguese: 'O administrador do servidor bloqueou o seu endereço de rede.',
  },
  {
    error: 'Please update your client application.',
    english: 'Update the app before signing in.',
    portuguese: 'Atualize a aplicação antes de iniciar sessão.',
  },
])(
  'retranslates a sign-in failure without resubmitting credentials ($english)',
  async ({ error, english, portuguese }) => {
    initializeI18n()
    localizeAlertActions()
    await changeLanguage('en-US')
    const container = document.body.appendChild(document.createElement('div'))
    const root = createRoot(container)
    const signIn = jest.fn().mockRejectedValue(new Error(error))
    const application = { signIn, purchaseFlowController: { setCurrentPane: jest.fn() } } as unknown as WebApplication
    const diagnostic = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      await act(async () => root.render(<SignIn application={application} />))
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      await act(async () => {
        for (const [type, value] of [
          ['email', 'person@example.test'],
          ['password', 'example-password'],
        ]) {
          const field = container.querySelector<HTMLInputElement>(`input[type="${type}"]`)!
          setValue?.call(field, value)
          field.dispatchEvent(new Event('input', { bubbles: true }))
        }
      })
      await act(async () => container.querySelector<HTMLButtonElement>('button[type=submit]')!.click())
      const notice = document.querySelector('.sk-modal')
      expect(notice?.querySelector('[data-alert-message]')?.textContent).toBe(english)
      await act(() => changeLanguage('pt-PT'))
      expect(document.querySelector('.sk-modal')).toBe(notice)
      expect(notice?.querySelector('[data-alert-message]')?.textContent).toBe(portuguese)
      expect(signIn).toHaveBeenCalledTimes(1)
    } finally {
      document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
      await act(async () => root.unmount())
      container.remove()
      diagnostic.mockRestore()
      await changeLanguage('en-US')
    }
  },
)
