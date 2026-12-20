/**
 * @jest-environment jsdom
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'

jest.mock('@standardrednotes/toast', () => ({
  ...jest.requireActual('@standardrednotes/styles/src/Alert/Alert'),
  addToast: jest.fn(() => 'pairing-toast'),
  updateToast: jest.fn(),
  toastStore: { listen: () => () => undefined },
  ToastType: { Error: 'error', Success: 'success' },
}))

import { addToast, updateToast } from '@standardrednotes/toast'
function notices() {
  return [
    ...jest.mocked(addToast).mock.calls.map(([toast]) => toast.message),
    ...jest.mocked(updateToast).mock.calls.map(([, toast]) => toast.message),
  ].join(' ')
}
import CodexPairingWizard from './CodexPairingWizard'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const STATE = Buffer.alloc(32, 3).toString('base64url')
const AUTHORIZE_URL = `https://auth.example.test/oauth/authorize?state=${STATE}&client_id=client`

let container: HTMLElement
let root: Root

const flush = async (times = 5) => {
  await act(async () => {
    for (let index = 0; index < times; index += 1) {
      await Promise.resolve()
    }
  })
}

const button = (label: string): HTMLButtonElement | undefined =>
  Array.from(container.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === label)

const setInput = async (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
  await act(async () => {
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
  act(() => root.unmount())
  container.remove()
  jest.restoreAllMocks()
})

describe('CodexPairingWizard security and per-id lifecycle', () => {
  it('does not offer an unregistered callback link for device-only clients', async () => {
    const application = {
      assistantSubscriptionStatus: jest.fn().mockResolvedValue({ paired: false, deviceOnly: true }),
    }
    await act(async () => {
      root.render(createElement(CodexPairingWizard, { application: application as never }))
    })
    await flush()
    expect(button('Generate authorization link')).toBeFalsy()
    expect(button('Sign in with a ChatGPT device code')).toBeDefined()
  })

  it('polls the requested id, displays only the sanitized provider origin, and opens without an opener', async () => {
    const application = {
      assistantSubscriptionStatus: jest.fn().mockResolvedValue({
        paired: false,
        subscriptionId: 'default',
        profileReferencesKnown: true,
      }),
      assistantSubscriptionStart: jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        data: { authorizeUrl: AUTHORIZE_URL, state: STATE, subscriptionId: 'team-a' },
      }),
      serverJsonRequest: jest.fn(),
      assistantSubscriptionUnpair: jest.fn(),
    }
    const open = jest.spyOn(window, 'open').mockReturnValue(null)

    await act(async () => {
      root.render(createElement(CodexPairingWizard, { application: application as never }))
    })
    await flush()

    const idInput = container.querySelector('input[placeholder^="Subscription ID"]') as HTMLInputElement
    await setInput(idInput, 'team-a')
    await act(async () => button('Generate authorization link')?.click())
    await flush()

    expect(application.assistantSubscriptionStart).toHaveBeenCalledWith('team-a')
    expect(container.textContent).toContain('https://auth.example.test')
    expect(container.textContent).not.toContain(STATE)
    expect(container.textContent).not.toContain('/oauth/authorize')
    expect(container.textContent).not.toContain('client_id')

    const codeInput = container.querySelector('input[placeholder="Paste authorization code"]') as HTMLInputElement
    expect(codeInput.getAttribute('type')).toBe('password')
    expect(codeInput.getAttribute('autocomplete')).toBe('off')
    expect(codeInput.getAttribute('spellcheck')).toBe('false')
    expect(button('Complete pairing')).toBeDefined()

    await act(async () => button('Open in new tab')?.click())
    expect(open).toHaveBeenCalledWith(AUTHORIZE_URL, '_blank', expect.stringContaining('noopener,noreferrer'))

    await act(async () => button('Check pairing')?.click())
    expect(application.assistantSubscriptionStatus).toHaveBeenLastCalledWith('team-a')
  })

  it('blocks client-side unpair when profile-reference status is unknown', async () => {
    const application = {
      assistantSubscriptionStatus: jest.fn().mockResolvedValue({
        paired: true,
        subscriptionId: 'default',
        profileReferencesKnown: false,
      }),
      assistantSubscriptionStart: jest.fn(),
      serverJsonRequest: jest.fn(),
      assistantSubscriptionUnpair: jest.fn(),
    }

    await act(async () => {
      root.render(createElement(CodexPairingWizard, { application: application as never }))
    })
    await flush()
    await act(async () => button('Unpair')?.click())
    await flush()

    expect(application.assistantSubscriptionUnpair).not.toHaveBeenCalled()
    expect(notices()).toContain('Unpairing is blocked')
  })

  it('updates the unpair disclosure while keeping the original pairing and dependent profiles', async () => {
    const application = {
      assistantSubscriptionStatus: jest.fn().mockResolvedValue({
        paired: true,
        subscriptionId: 'default',
        profileReferencesKnown: true,
        referencedByProfiles: [{ id: 'ops', name: 'Team profile' }],
      }),
      assistantSubscriptionUnpair: jest.fn().mockResolvedValue({ ok: true }),
    }

    await act(async () => root.render(createElement(CodexPairingWizard, { application: application as never })))
    await act(() => button('Unpair')!.click())
    const dialog = document.querySelector('.sk-modal')!
    const approve = dialog.querySelector<HTMLButtonElement>('#button-1')!
    expect(dialog.textContent).toContain('default')
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Desassociar a subscrição «default»?')
    expect(approve.textContent?.trim()).toBe('Desassociar')
    expect(container.textContent).toContain('Team profile')
    expect(application.assistantSubscriptionUnpair).not.toHaveBeenCalled()
    await act(async () => approve.click())
    expect(application.assistantSubscriptionUnpair).toHaveBeenCalledTimes(1)
    expect(application.assistantSubscriptionUnpair).toHaveBeenCalledWith('default', true)
  })

  it('rejects surrounding whitespace instead of silently rewriting a subscription id', async () => {
    const application = {
      assistantSubscriptionStatus: jest.fn().mockResolvedValue({
        paired: false,
        subscriptionId: 'default',
        profileReferencesKnown: true,
      }),
      assistantSubscriptionStart: jest.fn(),
      serverJsonRequest: jest.fn(),
      assistantSubscriptionUnpair: jest.fn(),
    }

    await act(async () => {
      root.render(createElement(CodexPairingWizard, { application: application as never }))
    })
    await flush()

    const idInput = container.querySelector('input[placeholder^="Subscription ID"]') as HTMLInputElement
    await setInput(idInput, ' team-a ')
    await act(async () => button('Generate authorization link')?.click())
    await flush()

    expect(application.assistantSubscriptionStart).not.toHaveBeenCalled()
    expect(notices()).toContain('Use 1–128 letters')
    expect(notices()).toContain('Start and end with an ASCII letter or digit')
    await act(() => changeLanguage('pt-PT'))
    expect(notices()).toContain('Comece e termine com uma letra ou um algarismo ASCII')
    expect(idInput.value).toBe(' team-a ')
  })

  it('directs an operator to the supported installer when pairing storage is unavailable', async () => {
    const application = {
      assistantSubscriptionStatus: jest.fn().mockResolvedValue({
        paired: false,
        subscriptionId: 'default',
        profileReferencesKnown: true,
      }),
      assistantSubscriptionStart: jest.fn().mockResolvedValue({ ok: false, status: 503 }),
      serverJsonRequest: jest.fn(),
      assistantSubscriptionUnpair: jest.fn(),
    }

    await act(async () => {
      root.render(createElement(CodexPairingWizard, { application: application as never }))
    })
    await flush()
    await act(async () => button('Generate authorization link')?.click())
    await flush()

    expect(notices()).toContain('Run or update the supported installer')
    expect(container.textContent).not.toContain('Run or update the supported installer')
    expect(notices()).toContain('Restore the original installation secrets')
    expect(notices()).not.toContain('set ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY')
  })

  it('localizes a failed request and an unfamiliar status reason without reloading the wizard', async () => {
    const application = {
      assistantSubscriptionStatus: jest.fn().mockResolvedValue({
        paired: false,
        subscriptionId: 'default',
        reason: 'Unexpected status from the provider',
      }),
      assistantSubscriptionStart: jest.fn().mockRejectedValue(new Error('Failed to fetch')),
    }

    await act(async () => root.render(createElement(CodexPairingWizard, { application: application as never })))
    await act(async () => button('Generate authorization link')!.click())
    expect(notices()).toContain('Could not load pairing status from the server.')
    expect(notices()).toContain('The subscription request could not be completed. Try again.')
    expect(notices()).not.toContain('Failed to fetch')
    expect(notices()).not.toContain('Unexpected status from the provider')

    await act(() => changeLanguage('fr'))
    expect(notices()).toContain('Impossible de traiter la demande liée à l’abonnement. Réessayez.')
    expect(application.assistantSubscriptionStatus).toHaveBeenCalledTimes(1)
    expect(application.assistantSubscriptionStart).toHaveBeenCalledTimes(1)
  })

  it('updates the authorization step in place and preserves the entered code and subscription slot', async () => {
    const application = {
      assistantSubscriptionStatus: jest.fn().mockResolvedValue({
        paired: false,
        subscriptionId: 'default',
        profileReferencesKnown: true,
      }),
      assistantSubscriptionStart: jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        data: { authorizeUrl: AUTHORIZE_URL, state: STATE, subscriptionId: 'team-a' },
      }),
      serverJsonRequest: jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          data: {
            error: { message: 'Pairing could not be completed. Generate a new authorization link and try again.' },
          },
        })
        .mockResolvedValueOnce({ ok: false, data: { error: { message: 'Unexpected provider error' } } })
        .mockResolvedValueOnce({ ok: true }),
      assistantSubscriptionUnpair: jest.fn(),
    }

    await act(async () => root.render(createElement(CodexPairingWizard, { application: application as never })))
    const idInput = container.querySelector<HTMLInputElement>('input[placeholder^="Subscription ID"]')!
    await setInput(idInput, 'team-a')
    await act(async () => button('Generate authorization link')!.click())
    const codeInput = container.querySelector<HTMLInputElement>('input[type="password"]')!
    await setInput(codeInput, 'mock-code')
    const statusReads = application.assistantSubscriptionStatus.mock.calls.length

    await act(() => changeLanguage('en-GB'))
    expect(codeInput.getAttribute('aria-label')).toBe('Paste authorisation code')
    await act(async () => button('Complete pairing')!.click())
    expect(notices()).toContain('Generate a new authorisation link and try again.')
    await act(() => changeLanguage('pt-PT'))
    expect(idInput.value).toBe('team-a')
    expect(codeInput.value).toBe('mock-code')
    expect(codeInput.getAttribute('aria-label')).toBe('Colar código de autorização')
    expect(container.textContent).toContain('https://auth.example.test')
    expect(container.textContent).toContain('ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY')
    expect(notices()).toContain('Gere uma nova ligação de autorização e tente novamente.')
    expect(notices()).not.toContain(STATE)
    expect(container.textContent).not.toContain('mock-code')
    expect(application.assistantSubscriptionStatus).toHaveBeenCalledTimes(statusReads)
    await act(async () => button('Concluir associação')!.click())
    expect(notices()).toContain('Não foi possível concluir o pedido relativo à subscrição. Tente novamente.')
    expect(notices()).not.toContain('Unexpected provider error')
    await act(async () => button('Concluir associação')!.click())
    expect(application.serverJsonRequest).toHaveBeenCalledWith('/v1/assistant/subscription/complete', {
      state: STATE,
      code: 'mock-code',
    })
    expect(application.assistantSubscriptionStatus).toHaveBeenLastCalledWith('team-a')
  })
})
