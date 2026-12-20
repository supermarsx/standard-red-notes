/** @jest-environment jsdom */
import { toastStore, ToastType } from '@standardrednotes/toast'
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { confirmDialog } from '@standardrednotes/ui-services'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import AdminUserMfa from './AdminUserMfa'
jest.mock('@standardrednotes/ui-services', () => ({
  ...jest.requireActual('@standardrednotes/ui-services'),
  confirmDialog: jest.fn(),
}))
jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/toast/src/index'),
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
}))
jest.mock('@standardrednotes/snjs', () => ({ isErrorResponse: (value: { error?: unknown }) => Boolean(value.error) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let container: HTMLDivElement, root: Root
beforeEach(async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  jest.mocked(confirmDialog).mockResolvedValue(true)
})
afterEach(async () => {
  await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
  await act(async () => root.unmount())
  container.remove()
  toastStore.set([])
  await changeLanguage('en-US')
  jest.clearAllMocks()
})
const clear = {
  totpConfigured: false,
  securityKeyCount: 0,
  magicLinkEnabled: false,
  recoveryCodesAvailable: false,
  trustedDeviceCount: 0,
  appPasswordCount: 0,
  openSessionCount: 0,
}
const configured = {
  ...clear,
  totpConfigured: true,
  securityKeyCount: 2,
  recoveryCodesAvailable: true,
  trustedDeviceCount: 1,
  appPasswordCount: 3,
  openSessionCount: 4,
  secret: 'must-never-display',
}
const render = async (api: unknown, uuid = 'user-a', onReset = jest.fn()) => {
  await act(async () => {
    root.render(
      createElement(AdminUserMfa, {
        application: { legacyApi: api } as never,
        userUuid: uuid,
        email: uuid + '@test.invalid',
        noteIfForbidden: () => undefined,
        onReset,
      }),
    )
    await Promise.resolve()
  })
}
const reset = async () => {
  await act(async () => {
    ;[...container.querySelectorAll('button')]
      .find((button) => button.textContent === 'Reset all sign-in factors')!
      .click()
    await Promise.resolve()
  })
}
it('shows safe factor status and confirms every removed factor and forced signout before reset', async () => {
  const api = {
      adminGetUserMfaStatus: jest.fn().mockResolvedValue({ data: configured }),
      adminResetAllUserFactors: jest
        .fn()
        .mockResolvedValue({ data: { success: true, userUuid: 'user-a', scope: 'all_factors', status: clear } }),
    },
    onReset = jest.fn()
  await render(api, 'user-a', onReset)
  expect(container.textContent).toContain('Configured')
  expect(container.textContent).not.toContain('must-never-display')
  await reset()
  const dialog = jest.mocked(confirmDialog).mock.calls[0][0]
  const text = typeof dialog.text === 'function' ? dialog.text() : dialog.text
  expect(text).toContain('security keys')
  expect(text).toContain('app passwords')
  expect(text).toContain('signs out every open session')
  expect(api.adminResetAllUserFactors).toHaveBeenCalledWith('user-a')
  expect(onReset).toHaveBeenCalledWith('user-a')
  expect(container.textContent).toContain('Not configured')
})
it('does not send a reset if confirmation is canceled', async () => {
  jest.mocked(confirmDialog).mockResolvedValueOnce(false)
  const api = {
    adminGetUserMfaStatus: jest.fn().mockResolvedValue({ data: configured }),
    adminResetAllUserFactors: jest.fn(),
  }
  await render(api)
  await reset()
  expect(api.adminResetAllUserFactors).not.toHaveBeenCalled()
})

it('updates the displayed factor status and open reset confirmation when the language changes', async () => {
  const { confirmDialog: realConfirmDialog } =
    jest.requireActual<typeof import('@standardrednotes/ui-services')>('@standardrednotes/ui-services')
  jest.mocked(confirmDialog).mockImplementationOnce(realConfirmDialog)
  const api = {
    adminGetUserMfaStatus: jest.fn().mockResolvedValue({ data: configured }),
    adminResetAllUserFactors: jest.fn(),
  }
  await render(api)
  await reset()
  const dialog = document.querySelector('.sk-modal')!
  const cancel = dialog.querySelector<HTMLButtonElement>('#button-0')!
  expect(dialog.textContent).toContain('signs out every open session')
  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('section')?.getAttribute('aria-label')).toBe(
    'Fatores de início de sessão do utilizador',
  )
  expect(container.textContent).toContain('Chaves de segurança')
  expect(api.adminGetUserMfaStatus).toHaveBeenCalledTimes(1)
  expect(document.querySelector('.sk-modal')).toBe(dialog)
  expect(dialog.textContent).toContain('user-a@test.invalid')
  expect(dialog.textContent).toContain('termina todas as sessões abertas')
  expect(dialog.querySelector('#button-1')?.textContent?.trim()).toBe('Repor fatores e terminar sessões')
  expect(document.activeElement).toBe(cancel)
  await act(() => cancel.click())
  expect(api.adminResetAllUserFactors).not.toHaveBeenCalled()
})
it('withdraws a pending confirmation if another target is selected', async () => {
  let finish!: (value: boolean) => void
  jest.mocked(confirmDialog).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const api = {
    adminGetUserMfaStatus: jest.fn().mockResolvedValue({ data: configured }),
    adminResetAllUserFactors: jest.fn(),
  }
  await render(api)
  await reset()
  await render(api, 'user-b')
  await act(async () => {
    finish(true)
    await Promise.resolve()
  })
  expect(api.adminResetAllUserFactors).not.toHaveBeenCalled()
})
it('never reports a partial or wrong-target reset as complete', async () => {
  const api = {
      adminGetUserMfaStatus: jest.fn().mockResolvedValue({ data: configured }),
      adminResetAllUserFactors: jest
        .fn()
        .mockResolvedValue({ data: { success: true, userUuid: 'other', scope: 'all_factors', status: clear } }),
    },
    onReset = jest.fn()
  await render(api, 'user-a', onReset)
  await reset()
  expect(onReset).not.toHaveBeenCalled()
  expect(container.querySelector('[role="alert"]')).toBeNull()
  expect(toastStore.get().at(-1)).toMatchObject({
    type: ToastType.Error,
    message: 'The reset could not be confirmed. Refresh the status before trying again.',
  })
})

it('does not send a late confirmed reset after the target component unmounts', async () => {
  let finish!: (confirmed: boolean) => void
  jest.mocked(confirmDialog).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const api = {
    adminGetUserMfaStatus: jest.fn().mockResolvedValue({ data: configured }),
    adminResetAllUserFactors: jest.fn(),
  }
  await render(api)
  await reset()
  await act(async () => root.render(null))
  await act(async () => {
    finish(true)
    await Promise.resolve()
  })
  expect(api.adminResetAllUserFactors).not.toHaveBeenCalled()
})
