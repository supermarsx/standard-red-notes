/**
 * @jest-environment jsdom
 *
 * Standard Red Notes: INVITE-URL signup control + APPROVAL queue — ConfirmPassword
 * render/behavior guard (MEMORY: verify UI render paths; tsc/jest green is not
 * proof a pane behaves). These drive the REAL ConfirmPassword pane in jsdom and
 * assert:
 *   - register is called WITH the invite token when the launch carried `?invite=`,
 *   - register is called WITHOUT one (trailing arg undefined) when it did not,
 *   - a pendingApproval:true register response shows the awaiting-approval screen
 *     and does NOT proceed to a signed-in state (no closeAccountMenu / pane swap).
 *
 * The repo has no @testing-library, so we drive React directly with
 * react-dom/client's createRoot + act (mirroring AdminUsersTab.spec).
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import type { WebApplicationGroup } from '@/Application/WebApplicationGroup'

// Translate keys to themselves so assertions can match on the key text.
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
jest.mock('@/Internationalization/i18n', () => ({ __esModule: true, default: { language: 'fr' } }))

// Treat a response as an error only when it carries an explicit error field.
jest.mock('@standardrednotes/snjs', () => ({
  getCaptchaHeader: () => undefined,
  isErrorResponse: (response: unknown) => Boolean((response as { error?: unknown })?.error),
}))

// useApplication() reads from React context via ApplicationProvider; inject our
// mock application instead of standing up the whole provider tree.
let mockApplication: ReturnType<typeof makeApplication>
jest.mock('../ApplicationProvider', () => ({
  useApplication: () => mockApplication,
}))
jest.mock('./GeneralAccountMenu', () => () => null)

import ConfirmPassword from './ConfirmPassword'
import InviteLanding from './InviteLanding'
import { AccountMenuPane } from './AccountMenuPane'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const EMAIL = 'invitee@example.com'
const PASSWORD = 'a-strong-password'

const makeApplication = (registerResult: unknown = { session: { access_token: 't' } }) => ({
  accountMenuController: {
    notesAndTagsCount: 0,
    closeAccountMenu: jest.fn(),
    setCurrentPane: jest.fn(),
    openSignIn: jest.fn(),
    setServer: jest.fn(),
  },
  getCaptchaUrl: jest.fn().mockResolvedValue({ data: { captchaUIUrl: '' } }),
  register: jest.fn().mockResolvedValue(registerResult),
  signIn: jest.fn().mockResolvedValue({ data: {} }),
  getHost: { execute: () => ({ getValue: () => window.defaultSyncServer }) },
  setCustomHost: jest.fn().mockResolvedValue(undefined),
})

let container: HTMLElement
let root: Root

beforeEach(() => {
  window.defaultSyncServer = 'https://sync.example.com'
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

const render = async (inviteToken?: string) => {
  await act(async () => {
    root.render(
      createElement(ConfirmPassword, {
        inviteToken,
        setMenuPane: jest.fn(),
        email: EMAIL,
        password: PASSWORD,
      }),
    )
  })
}

const setInputValue = async (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  await act(async () => {
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

// Type the matching confirm password and submit, then flush the getCaptchaUrl +
// register promise chain.
const submitRegistration = async () => {
  const confirmInput = Array.from(container.querySelectorAll('input')).find(
    (i) => i.type !== 'checkbox',
  ) as HTMLInputElement
  await setInputValue(confirmInput, PASSWORD)

  const submit = Array.from(container.querySelectorAll('button')).find((b) =>
    (b.textContent ?? '').includes('createAccountAndSignIn'),
  ) as HTMLButtonElement

  await act(async () => {
    submit.click()
  })
  // Flush getCaptchaUrl().then(...) → register().then(...) → setState.
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('ConfirmPassword — invite token threading + pending-approval handling', () => {
  it('threads the invite token into register when the launch carried ?invite=', async () => {
    mockApplication = makeApplication()

    await render('raw-invite-token')
    await submitRegistration()

    expect(mockApplication.register).toHaveBeenCalledTimes(1)
    // register(email, password, hvmToken, ephemeral, mergeLocal, workspaceIdentifier, inviteToken)
    const call = mockApplication.register.mock.calls[0]
    expect(call[0]).toEqual(EMAIL)
    expect(call[6]).toEqual('raw-invite-token')
  })

  it('does NOT pass an invite token when the launch carried no ?invite=', async () => {
    mockApplication = makeApplication()

    await render()
    await submitRegistration()

    expect(mockApplication.register).toHaveBeenCalledTimes(1)
    expect(mockApplication.register.mock.calls[0][6]).toBeUndefined()
  })

  it('shows the awaiting-approval screen on a pendingApproval response, not a signed-in state', async () => {
    mockApplication = makeApplication({ pendingApproval: true })

    await render()
    await submitRegistration()

    expect(mockApplication.register).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('awaitingApprovalTitle')
    expect(container.textContent).toContain('awaitingApprovalMessage')
    // Must NOT proceed to a signed-in state.
    expect(mockApplication.accountMenuController.closeAccountMenu).not.toHaveBeenCalled()
    expect(mockApplication.accountMenuController.setCurrentPane).not.toHaveBeenCalledWith(AccountMenuPane.GeneralMenu)
  })

  it('shows the inbox prompt on an emailConfirmationRequired response, not a signed-in state', async () => {
    mockApplication = makeApplication({ emailConfirmationRequired: true })

    await render()
    await submitRegistration()

    expect(container.textContent).toContain('emailConfirmationRequiredTitle')
    expect(container.textContent).toContain('emailConfirmationRequiredMessage')
    expect(mockApplication.accountMenuController.closeAccountMenu).not.toHaveBeenCalled()
    expect(mockApplication.accountMenuController.setCurrentPane).not.toHaveBeenCalledWith(AccountMenuPane.GeneralMenu)
  })

  it('proceeds to a signed-in state on a normal (non-pending) registration', async () => {
    mockApplication = makeApplication()

    await render()
    await submitRegistration()

    expect(mockApplication.accountMenuController.closeAccountMenu).toHaveBeenCalledTimes(1)
    expect(container.textContent).not.toContain('awaitingApprovalTitle')
  })

  it('keeps the signup credential off a different configured server', async () => {
    mockApplication = makeApplication()
    mockApplication.getHost.execute = () => ({ getValue: () => 'https://other.example.com' })

    await render('raw-invite-token')
    await submitRegistration()

    expect(mockApplication.register).not.toHaveBeenCalled()
    expect(container.textContent).toContain('inviteServerMismatch')
  })
})

describe('dedicated invitation landing', () => {
  const signIn = jest.fn()
  const renderLanding = async (mode: 'signup' | 'sign-in' = 'signup') => {
    const leave = jest.fn()
    await act(async () => {
      root.render(
        createElement(InviteLanding, {
          mainApplicationGroup: {} as WebApplicationGroup,
          token: mode === 'signup' ? 'signup-secret' : undefined,
          onSignIn: signIn,
          onLeave: leave,
        }),
      )
    })
    return leave
  }

  const clickButton = async (label: string) => {
    const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent === label)
    expect(button).toBeDefined()
    await act(async () => {
      button!.click()
    })
  }

  it('registers through the full-page form and keeps the token out of the visible page', async () => {
    mockApplication = makeApplication({ emailConfirmationRequired: true })
    const leave = await renderLanding()

    expect(container.querySelector('main h1')?.textContent).toBe('inviteTitle')
    expect(container.textContent).not.toContain('signup-secret')
    await setInputValue(container.querySelector<HTMLInputElement>('input[type="email"]')!, EMAIL)
    await setInputValue(container.querySelector<HTMLInputElement>('input[type="password"]')!, PASSWORD)
    await clickButton('common:next')
    await submitRegistration()

    expect(mockApplication.register.mock.calls[0][6]).toBe('signup-secret')
    expect(mockApplication.register.mock.calls[0][7]).toBe('fr')
    expect(container.textContent).toContain('emailConfirmationRequiredTitle')
    expect(leave).not.toHaveBeenCalled()
    await clickButton('close')
    expect(leave).toHaveBeenCalledTimes(1)
  })

  it('opens the existing sign-in flow without registering', async () => {
    mockApplication = makeApplication()
    const leave = await renderLanding()
    await clickButton('account:signIn')
    expect(signIn).toHaveBeenCalled()
    expect(leave).not.toHaveBeenCalled()
    expect(mockApplication.register).not.toHaveBeenCalled()
  })

  it('signs in through the existing form without sending the signup token', async () => {
    mockApplication = makeApplication()
    const leave = await renderLanding('sign-in')
    expect(container.querySelector('main h1')?.textContent).toBe('account:signIn')
    await setInputValue(container.querySelector<HTMLInputElement>('input[type="email"]')!, EMAIL)
    await setInputValue(container.querySelector<HTMLInputElement>('input[type="password"]')!, PASSWORD)
    await clickButton('account:signIn')
    expect(mockApplication.signIn.mock.calls[0]).toEqual([EMAIL, PASSWORD, false, false, true, false, '', undefined])
    expect(mockApplication.register).not.toHaveBeenCalled()
    expect(leave).toHaveBeenCalledTimes(1)
  })

  it('asks to switch to the issuing server before showing a form on a custom workspace', async () => {
    mockApplication = makeApplication()
    mockApplication.getHost.execute = () => ({ getValue: () => 'https://other.example.test' })
    await renderLanding()

    expect(container.querySelector('form')).toBeNull()
    expect(container.textContent).not.toContain('account:signIn')
    await clickButton('useInviteServer')
    expect(mockApplication.setCustomHost).toHaveBeenCalledWith(window.defaultSyncServer, undefined)
    expect(container.querySelector('form')).not.toBeNull()
    expect(mockApplication.register).not.toHaveBeenCalled()
  })

  it('leaves the selected server untouched when the visitor cancels', async () => {
    mockApplication = makeApplication()
    mockApplication.getHost.execute = () => ({ getValue: () => 'https://other.example.test' })
    const leave = await renderLanding()
    await clickButton('common:cancel')
    expect(leave).toHaveBeenCalledTimes(1)
    expect(mockApplication.setCustomHost).not.toHaveBeenCalled()
    expect(mockApplication.register).not.toHaveBeenCalled()
  })

  it('keeps credentials hidden if the requested server switch fails', async () => {
    mockApplication = makeApplication()
    mockApplication.getHost.execute = () => ({ getValue: () => 'https://other.example.test' })
    mockApplication.setCustomHost.mockRejectedValueOnce(new Error('storage unavailable'))
    await renderLanding()
    await clickButton('useInviteServer')

    expect(container.querySelector('[role="alert"]')?.textContent).toBe('inviteServerError')
    expect(container.querySelector('form')).toBeNull()
    expect(container.textContent).not.toContain('account:signIn')
    await clickButton('useInviteServer')
    expect(container.querySelector('form')).not.toBeNull()
  })
})
