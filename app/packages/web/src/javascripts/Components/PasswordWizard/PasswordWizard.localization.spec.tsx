/** @jest-environment jsdom */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { CredentialsChangeStrings } from '@standardrednotes/services'
import type { ModalAction } from '@/Components/Modal/Modal'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import PasswordWizard from './PasswordWizard'

jest.mock('../Modal/Modal', () => ({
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

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const button = (label: string) => [...host.querySelectorAll('button')].find((item) => item.textContent === label)!

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  jest.restoreAllMocks()
})

it('keeps the form draft and relabels a retained rollback warning', async () => {
  let settleChange!: (response: { error: Error }) => void
  const changePassword = jest
    .fn()
    .mockReturnValueOnce(new Promise((resolve) => (settleChange = resolve)))
    .mockResolvedValue({})
  const application = {
    featuresController: { isVaultsEnabled: () => false },
    sessions: { getUser: () => ({ email: 'account@example.com' }) },
    validateAccountPassword: jest.fn().mockResolvedValue(true),
    performDesktopTextBackup: jest.fn().mockResolvedValue(undefined),
    changePassword,
  } as never
  await act(async () => root.render(<PasswordWizard application={application} dismissModal={jest.fn()} />))
  const fill = (id: string, value: string) => {
    const input = host.querySelector<HTMLInputElement>(`#password-wiz-${id}`)!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  act(() => button('Continue').click())
  expect(host.querySelector('[role="alert"]')?.textContent).toBe('Enter your current account password.')
  act(() => {
    fill('current-password', 'example-current-password')
    fill('new-password', 'example-new-password')
    fill('confirm-new-password', 'example-new-password')
  })
  await act(async () => button('Continue').click())
  expect(host.querySelector('button:disabled')?.textContent).toContain('Updating password…')
  expect(changePassword).toHaveBeenCalledWith(
    'example-current-password',
    'example-new-password',
    undefined,
    undefined,
    true,
    { showError: false },
  )
  await act(async () => settleChange({ error: Error(CredentialsChangeStrings.RollbackUnconfirmed) }))
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Keep both sets of credentials')
  await act(() => changeLanguage('pt-PT'))
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('O servidor não confirmou')
  expect(host.querySelector<HTMLInputElement>('#password-wiz-new-password')?.value).toBe('example-new-password')
  await act(async () => button('Continuar').click())
  expect(host.textContent).toContain('A sua palavra-passe foi alterada.')
  await act(() => changeLanguage('ru'))
  expect(host.textContent).toContain('Ваш пароль изменён.')
})

it('localizes a failed vault check and retries without bypassing pending invitations', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
  const sync = jest.fn().mockResolvedValueOnce({ error: true }).mockResolvedValue(undefined)
  const application = {
    featuresController: { isVaultsEnabled: () => true },
    sync: { sync },
    asymmetric: { downloadAndProcessInboundMessages: jest.fn().mockResolvedValue(undefined) },
    vaultInvites: {
      downloadInboundInvites: jest.fn().mockResolvedValue(undefined),
      getCachedPendingInviteRecords: () => [{}],
    },
  } as never
  await act(async () => root.render(<PasswordWizard application={application} dismissModal={jest.fn()} />))
  expect(button('Continue').disabled).toBe(true)
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Could not finish the checks')
  await act(() => changeLanguage('pt-PT'))
  expect(sync).toHaveBeenCalledTimes(1)
  await act(async () => button('Tentar novamente').click())
  expect(sync).toHaveBeenCalledTimes(2)
  expect(host.textContent).toContain('Tem convites para cofres pendentes.')
  expect(host.querySelector('#password-wiz-current-password')).toBeNull()
  act(() => button('Continuar').click())
  expect(host.querySelector('#password-wiz-current-password')).not.toBeNull()
})
