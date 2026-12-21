/**
 * @jest-environment jsdom
 * @jest-environment-options {"url":"https://notes.test/"}
 */
import { act, useState } from 'react'
import { createRoot, Root } from 'react-dom/client'
import SignIn from './SignIn'
import ConfirmPassword from './ConfirmPassword'
import CreateAccount from './CreateAccount'
import { AccountMenuPane } from './AccountMenuPane'

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
jest.mock('@/Internationalization/i18n', () => ({ __esModule: true, default: { language: 'en' } }))
jest.mock('@/Hooks/useCaptcha', () => ({ useCaptcha: () => null }))
jest.mock('@/Achievements', () => ({ achievements: { increment: jest.fn() }, METRICS: {} }))
jest.mock(
  './AdvancedOptions',
  () =>
    ({ onRecoveryCodesChange }: { onRecoveryCodesChange?: (active: boolean, codes: string) => void }) => (
      <button type="button" onClick={() => onRecoveryCodesChange?.(true, 'codes')}>
        recovery codes
      </button>
    ),
)
jest.mock('../ApplicationProvider', () => ({ useApplication: () => mockApp }))
jest.mock('@standardrednotes/snjs', () => ({ getCaptchaHeader: () => undefined, isErrorResponse: () => false }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const host = 'https://notes.test'
const mockApp = {
  accountMenuController: { server: host, notesAndTagsCount: 0, closeAccountMenu: jest.fn(), setCurrentPane: jest.fn() },
  getHost: { execute: () => ({ getValue: (): string => mockApp.accountMenuController.server }) },
  signIn: jest.fn(),
  recoverAccount: { execute: jest.fn() },
  signInWithRecoveryCodes: { execute: jest.fn() },
  register: jest.fn(),
  getCaptchaUrl: jest.fn(),
}
const originalFetch = globalThis.fetch
const request = jest.fn()
const required = { mode: 'required', available: true }
const email = 'verified@example.com'
const response = (data: unknown) => ({ ok: true, json: async () => data })
let root: Root
let container: HTMLElement
const render = async () => {
  await act(async () => root.render(<SignIn setMenuPane={jest.fn()} />))
}
const button = (label: string) => [...container.querySelectorAll('button')].find((b) => b.textContent === label)!
const input = (placeholder: string) => container.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`)!
const click = async (label: string) => {
  await act(async () => button(label).click())
}
const tick = async (ms: number) => {
  await act(async () => jest.advanceTimersByTimeAsync(ms))
}
const type = async (field: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  mockApp.accountMenuController = { ...mockApp.accountMenuController, server: host }
  mockApp.signIn.mockResolvedValue({})
  mockApp.register.mockResolvedValue({})
  mockApp.getCaptchaUrl.mockResolvedValue({ data: {} })
  globalThis.fetch = request.mockReset().mockResolvedValue(response(required))
  jest.spyOn(window, 'open').mockReturnValue(null)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  globalThis.fetch = originalFetch
  jest.restoreAllMocks()
  jest.useRealTimers()
})

it('offers a separate empty browser logout POST even after the login grant was consumed', async () => {
  await render()
  const form = button('authentikBrowserLogout').form!
  expect(form.action).toBe(host + '/v1/authentik/end-session')
  expect(form.method).toBe('post')
  expect(form.target).toBe('_blank')
  expect(form.getAttribute('rel')).toBe('noopener')
  expect([...new FormData(form)]).toEqual([])
  const submit = () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  expect(submit()).toBe(true)
  mockApp.accountMenuController.server = host + '/other'
  expect(submit()).toBe(false)
  expect(request).toHaveBeenCalledTimes(1)
  expect(mockApp.signIn).not.toHaveBeenCalled()
})

it.each([
  [host, 'off', true],
  [host, 'optional', false],
  ['https://other.test', 'required', true],
] as const)('hides browser logout for %s mode %s available %s', async (server, mode, available) => {
  mockApp.accountMenuController.server = server
  request.mockResolvedValue(response({ mode, available }))
  await render()
  expect(button('authentikBrowserLogout')).toBeUndefined()
})

it('gates Enter and submit, verifies in a separate tab, and requires the local password on the normal sign-in path', async () => {
  await render()
  expect(request).toHaveBeenCalledWith(
    host + '/v1/authentik/status',
    expect.objectContaining({
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      method: 'GET',
    }),
  )
  expect(button('account:signIn').disabled).toBe(true)
  await type(input('account:email'), 'manual@example.com')
  await type(input('account:password'), 'local')
  act(() => {
    input('account:password').dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }))
  })
  expect(mockApp.signIn).not.toHaveBeenCalled()
  await type(input('account:password'), '')
  await click('authentikStart')
  expect(window.open).toHaveBeenCalledWith(host + '/v1/authentik/start', '_blank', 'noopener,noreferrer')
  request.mockResolvedValueOnce(response({ ...required, email }))
  await tick(2000)
  expect(input('account:email').value).toBe(email)
  expect(input('account:email').disabled).toBe(true)
  await click('account:signIn')
  expect(mockApp.signIn).not.toHaveBeenCalled()
  await type(input('account:password'), 'password')
  mockApp.signIn.mockRejectedValueOnce(new Error('bad password'))
  request.mockRejectedValueOnce(new Error('status unavailable'))
  jest.spyOn(console, 'error').mockImplementation(() => {})
  await click('account:signIn')
  expect(mockApp.signIn.mock.calls[0].slice(0, 2)).toEqual([email, 'password'])
  expect(button('account:signIn').disabled).toBe(true)
  expect(request).toHaveBeenCalledTimes(3)
})

it('supports cancellation, provider failure, stale failure cookies on retry and the five-minute deadline', async () => {
  await render()
  await click('authentikStart')
  await click('common:cancel')
  await tick(5000)
  expect(request).toHaveBeenCalledTimes(1)
  await click('authentikStart')
  const failure = response({ ...required, error: 'verification_failed' })
  request.mockResolvedValueOnce(failure).mockResolvedValueOnce(failure)
  await tick(2000)
  await click('authentikRetry')
  await tick(2000)
  expect(button('common:cancel')).toBeDefined()
  request.mockImplementationOnce(() => new Promise(() => {}))
  await tick(298000)
  expect(container.textContent).toContain('authentikTimeout')
  expect(request.mock.calls.at(-1)[1].signal.aborted).toBe(true)
  expect(button('account:signIn').disabled).toBe(true)
  request.mockResolvedValueOnce(response({ ...required, email }))
  await click('authentikRetry')
  await tick(2000)
  expect(input('account:email').value).toBe(email)
})

it.each(['http://notes.test', 'https://other.test', 'https://notes.test:444', 'https://user@notes.test', 'invalid'])(
  'leaves ordinary login alone without contacting %s',
  async (server) => {
    mockApp.accountMenuController.server = server
    await render()
    expect(request).not.toHaveBeenCalled()
    expect(button('account:signIn').disabled).toBe(false)
  },
)

it('invalidates an in-flight check on server switch and ignores its late email', async () => {
  let resolve!: (value: unknown) => void
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )
  await render()
  mockApp.accountMenuController.server = 'https://other.test'
  await render()
  expect(request.mock.calls[0][1].signal.aborted).toBe(true)
  await act(async () => resolve(response({ ...required, email })))
  expect(input('account:email').value).toBe('')
  expect(request).toHaveBeenCalledTimes(1)
})

it.each(['off', 'optional'])('keeps ordinary sign-in available in %s mode', async (mode) => {
  request.mockResolvedValue(response({ mode, available: mode !== 'off' }))
  await render()
  expect(button('account:signIn').disabled).toBe(false)
  expect(!!button('authentikStart')).toBe(mode === 'optional')
})

function Registration() {
  const [pane, setMenuPane] = useState(AccountMenuPane.Register)
  const [address, setEmail] = useState('')
  const [password, setPassword] = useState('')
  return pane === AccountMenuPane.Register ? (
    <CreateAccount
      email={address}
      password={password}
      setEmail={setEmail}
      setPassword={setPassword}
      setMenuPane={setMenuPane}
      workspaceIdentifier=""
      setWorkspaceIdentifier={jest.fn()}
    />
  ) : (
    <ConfirmPassword email={address} password={password} setMenuPane={setMenuPane} />
  )
}

it('blocks restricted registration and MFA recovery while allowing ordinary login', async () => {
  request.mockResolvedValue(response({ ...required, email, registration: false, recovery: false }))
  await render()
  await type(input('account:password'), 'local')
  expect(button('account:signIn').disabled).toBe(false)
  await click('recovery codes')
  expect(button('account:signIn').disabled).toBe(true)
  expect(container.textContent).toContain('authentikActionDenied')
  await act(async () => root.render(<Registration />))
  await type(input('account:password'), 'strong password')
  expect(button('common:next').disabled).toBe(true)
  expect(container.textContent).toContain('authentikActionDenied')
})

it('requires verification before registration and rechecks the matching identity at confirmation', async () => {
  await act(async () => root.render(<Registration />))
  await type(input('account:password'), 'strong password')
  expect(button('common:next').disabled).toBe(true)
  await click('authentikStart')
  request.mockResolvedValueOnce(response({ ...required, email }))
  await tick(2000)
  await click('common:next')
  await type(input('confirmPassword'), 'strong password')
  expect(button('createAccountAndSignIn').disabled).toBe(true)
  await click('authentikStart')
  request.mockResolvedValueOnce(response({ ...required, email }))
  await tick(2000)
  await click('createAccountAndSignIn')
  expect(mockApp.register.mock.calls[0].slice(0, 2)).toEqual([email, 'strong password'])
})

it('passes the verified email and password to recovery-code login only after verification', async () => {
  mockApp.signInWithRecoveryCodes.execute.mockResolvedValue({ isFailed: () => false })
  await render()
  await click('recovery codes')
  await type(input('account:password'), 'local')
  expect(button('account:signIn').disabled).toBe(true)
  await click('authentikStart')
  request.mockResolvedValueOnce(response({ ...required, email }))
  await tick(2000)
  await click('account:signIn')
  expect(mockApp.signInWithRecoveryCodes.execute).toHaveBeenCalledWith(
    expect.objectContaining({ username: email, password: 'local', recoveryCodes: 'codes' }),
  )
  expect(mockApp.signIn).not.toHaveBeenCalled()
})

it('ignores malformed proof and retries the check without opening a new tab', async () => {
  request.mockResolvedValueOnce(response({ mode: 'invalid', available: true, email }))
  await render()
  expect(button('account:signIn').disabled).toBe(false)
  expect(input('account:email').value).toBe('')
  await click('authentikRetry')
  expect(button('authentikStart')).toBeDefined()
  expect(window.open).not.toHaveBeenCalled()
})

it.each(['404', 'offline'])('allows local sign-in and registration when status is unavailable (%s)', async (reason) => {
  if (reason === '404') {
    request.mockResolvedValue({ ok: false, status: 404 })
  } else {
    request.mockRejectedValue(new Error('offline'))
  }
  await render()
  await type(input('account:email'), email)
  await type(input('account:password'), 'local')
  await click('account:signIn')
  expect(mockApp.signIn).toHaveBeenCalledTimes(1)
  await act(async () => root.render(<Registration />))
  await type(input('account:email'), email)
  await type(input('account:password'), 'local')
  await click('common:next')
  await type(input('confirmPassword'), 'local')
  await click('createAccountAndSignIn')
  expect(mockApp.register).toHaveBeenCalledTimes(1)
  expect(window.open).not.toHaveBeenCalled()
})

it('can switch a verified identity without accepting the previous cookie during startup', async () => {
  request
    .mockResolvedValueOnce(response({ ...required, email }))
    .mockResolvedValueOnce(response({ ...required, email }))
  await render()
  await click('authentikSwitch')
  await tick(2000)
  expect(button('account:signIn').disabled).toBe(true)
  request.mockResolvedValueOnce(response({ ...required, email: 'new@example.com' }))
  await tick(2000)
  expect(input('account:email').value).toBe('new@example.com')
  expect(button('account:signIn').disabled).toBe(false)
})

it.each([{ email }, { error: 'verification_failed' }])(
  'distinguishes a fast new attempt from an identical previous result %j',
  async (outcome) => {
    const previous = response({ ...required, ...outcome, attempt: '427bc457-a52c-493e-a423-bfaa16a70474' })
    request
      .mockResolvedValueOnce(previous)
      .mockResolvedValueOnce(previous)
      .mockResolvedValueOnce(response({ ...required, ...outcome, attempt: '574f2976-a6b3-4ee7-986e-3914c3453959' }))
    await render()
    const action = outcome.email ? 'authentikSwitch' : 'authentikRetry'
    await click(action)
    await tick(2000)
    expect(button('common:cancel')).toBeDefined()
    await tick(2000)
    expect(button(action)).toBeDefined()
    expect(button('account:signIn').disabled).toBe(!outcome.email)
    expect(request).toHaveBeenCalledTimes(3)
  },
)

it('gates account recovery when verification is required but unavailable', async () => {
  request.mockResolvedValueOnce(response({ ...required, available: false }))
  await render()
  await click('signInRecoveryEntry')
  expect(button('signInRecoverySubmit').disabled).toBe(true)
  await type(input('signInRecoveryCode'), 'code')
  await type(input('signInRecoveryNewPassword'), 'new password')
  await type(input('signInRecoveryConfirmPassword'), 'new password')
  act(() => {
    input('signInRecoveryCode').dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }))
  })
  expect(mockApp.recoverAccount.execute).not.toHaveBeenCalled()
  request.mockResolvedValueOnce(response({ ...required, email }))
  await click('authentikRetry')
  expect(button('signInRecoverySubmit').disabled).toBe(false)
})

it('retains the required policy but no proof across a failed confirmation check', async () => {
  request.mockResolvedValueOnce(response({ ...required, email })).mockResolvedValueOnce({ ok: false, status: 404 })
  await act(async () => root.render(<Registration />))
  await type(input('account:password'), 'local')
  await click('common:next')
  expect(button('createAccountAndSignIn').disabled).toBe(true)
  expect(button('authentikRetry')).toBeDefined()
  expect(mockApp.register).not.toHaveBeenCalled()
})

it('blocks registration if another tab verified a different identity', async () => {
  request.mockResolvedValueOnce(response({ ...required, email }))
  await act(async () =>
    root.render(<ConfirmPassword email="other@example.com" password="secret" setMenuPane={jest.fn()} />),
  )
  expect(container.textContent).toContain('authentikMismatch')
  expect(button('createAccountAndSignIn').disabled).toBe(true)
})
