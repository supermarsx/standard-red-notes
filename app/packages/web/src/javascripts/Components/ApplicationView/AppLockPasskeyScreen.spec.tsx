/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import {
  authenticateAppLockPasskey,
  disableAppLockPasskeyAfterVerifiedPasscode,
} from '@/AppLockPasskey/appLockPasskeyService'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import AppLockPasskeyScreen from './AppLockPasskeyScreen'

jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

jest.mock('@/AppLockPasskey/appLockPasskeyService', () => ({
  authenticateAppLockPasskey: jest.fn(),
  disableAppLockPasskeyAfterVerifiedPasscode: jest.fn(),
}))
jest.mock('@/Hooks/useMediaQuery', () => ({
  MutuallyExclusiveMediaQueryBreakpoints: { sm: '' },
  useMediaQuery: () => false,
}))
jest.mock('@/Components/Modal/Modal', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
jest.mock('@/Components/Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels a pending unlock and keeps the failed passkey gate closed across a language switch', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  let resolve!: (success: boolean) => void
  const promise = new Promise<boolean>((complete) => {
    resolve = complete
  })
  jest.mocked(authenticateAppLockPasskey).mockReturnValueOnce(promise)
  const onUnlocked = jest.fn()
  const application = {} as WebApplication
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(async () => root.render(<AppLockPasskeyScreen application={application} onUnlocked={onUnlocked} />))
    expect(container.textContent).toContain('Waiting for passkey…')
    await act(() => changeLanguage('de'))
    expect(container.textContent).toContain('Warten auf den Passkey …')
    expect(jest.mocked(authenticateAppLockPasskey)).toHaveBeenCalledTimes(1)

    await act(async () => resolve(false))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Die Passkey-Prüfung wurde abgebrochen')
    await act(() => changeLanguage('en-GB'))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('was cancelled')

    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === 'Use verified passcode instead')
        ?.click()
    })
    const dialog = document.querySelector('.sk-modal')
    expect(dialog?.textContent).toContain('Use your verified app passcode and disable the passkey lock on this device?')
    expect(dialog?.querySelector('#button-1')?.textContent?.trim()).toBe('Use passcode')
    await act(() => changeLanguage('de'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog?.querySelector('#button-1')?.textContent?.trim()).toBe('Code verwenden')
    await act(() => dialog?.querySelector<HTMLButtonElement>('#button-0')?.click())
    expect(jest.mocked(disableAppLockPasskeyAfterVerifiedPasscode)).not.toHaveBeenCalled()
    expect(onUnlocked).not.toHaveBeenCalled()
  } finally {
    await act(async () => {
      document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
      root.unmount()
      await changeLanguage('en-US')
    })
    container.remove()
  }
})
