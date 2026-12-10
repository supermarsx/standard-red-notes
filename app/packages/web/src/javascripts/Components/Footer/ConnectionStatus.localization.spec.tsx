/** @jest-environment jsdom */

import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ConnectionStatus from './ConnectionStatus'

jest.mock('@/Hooks/useConnectionStatus', () => ({
  useConnectionStatus: () => ({ kind: 'login-needed', signedOut: false }),
}))
jest.mock('../StyledTooltip/StyledTooltip', () => ({ label, children }: { label: string; children: ReactNode }) => (
  <div data-tooltip={label}>{children}</div>
))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the footer sign-in button and tooltip without replacing the button', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const openSignIn = jest.fn()
  const application = { accountMenuController: { openSignIn } } as unknown as WebApplication

  try {
    act(() => root.render(<ConnectionStatus application={application} />))
    const button = host.querySelector<HTMLButtonElement>('button[aria-label="Sign-in required"]')!
    expect(host.querySelector('[data-tooltip]')?.getAttribute('data-tooltip')).toBe('Sign in again to resume syncing.')
    button.focus()

    await act(() => changeLanguage('ar'))
    expect(host.querySelector('button[aria-label="يلزم تسجيل الدخول"]')).toBe(button)
    expect(host.querySelector('[data-tooltip]')?.getAttribute('data-tooltip')).toBe(
      'سجّل الدخول مجددًا لاستئناف المزامنة.',
    )
    expect(document.activeElement).toBe(button)
    act(() => button.click())
    expect(openSignIn).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    host.remove()
    await changeLanguage('en-US')
  }
})
