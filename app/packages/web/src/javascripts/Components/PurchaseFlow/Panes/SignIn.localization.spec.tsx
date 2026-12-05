/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import SignIn from './SignIn'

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
