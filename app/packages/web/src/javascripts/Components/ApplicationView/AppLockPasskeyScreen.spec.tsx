/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import {
  authenticateAppLockPasskey,
  disableAppLockPasskeyAfterVerifiedPasscode,
} from '@/AppLockPasskey/appLockPasskeyService'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import AppLockPasskeyScreen from './AppLockPasskeyScreen'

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
  await changeLanguage('en-US')
  let resolve!: (success: boolean) => void
  const promise = new Promise<boolean>((complete) => {
    resolve = complete
  })
  jest.mocked(authenticateAppLockPasskey).mockReturnValueOnce(promise)
  const onUnlocked = jest.fn()
  const confirm = jest.fn().mockResolvedValue(false)
  const application = { alerts: { confirm } } as unknown as WebApplication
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
    expect(confirm).toHaveBeenCalledWith(
      'Use your verified app passcode and disable the passkey lock on this device?',
      'Use passcode instead?',
      'Use passcode',
    )
    expect(jest.mocked(disableAppLockPasskeyAfterVerifiedPasscode)).not.toHaveBeenCalled()
    expect(onUnlocked).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
