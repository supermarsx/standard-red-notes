/**
 * @jest-environment jsdom
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'

jest.mock('@standardnotes/toast', () => ({
  addToast: () => 'pairing-toast',
  updateToast: jest.fn(),
  toastStore: { listen: () => () => undefined },
  ToastType: { Error: 'error', Success: 'success' },
}))

jest.mock('@standardnotes/ui-services', () => ({
  confirmDialog: jest.fn().mockResolvedValue(true),
  configureAlertActionLabels: jest.fn(),
}))

import CodexPairingWizard from './CodexPairingWizard'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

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
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  jest.restoreAllMocks()
})

describe('CodexPairingWizard security and per-id lifecycle', () => {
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
    expect(container.textContent).toContain('Unpairing is blocked')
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
    expect(container.textContent).toContain('Use 1–128 letters')
    expect(container.textContent).toContain('Start and end with an ASCII letter or digit')
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Comece e termine com uma letra ou um algarismo ASCII')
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

    expect(container.textContent).toContain('Run or update the supported installer')
    expect(container.textContent).toContain('Restore the original installation secrets')
    expect(container.textContent).not.toContain('set ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY')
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
    expect(container.textContent).toContain('Generate a new authorisation link and try again.')
    await act(() => changeLanguage('pt-PT'))
    expect(idInput.value).toBe('team-a')
    expect(codeInput.value).toBe('mock-code')
    expect(codeInput.getAttribute('aria-label')).toBe('Colar código de autorização')
    expect(container.textContent).toContain('https://auth.example.test')
    expect(container.textContent).toContain('ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY')
    expect(container.textContent).toContain('Gere uma nova ligação de autorização e tente novamente.')
    expect(container.textContent).not.toContain(STATE)
    expect(container.textContent).not.toContain('mock-code')
    expect(application.assistantSubscriptionStatus).toHaveBeenCalledTimes(statusReads)
    await act(async () => button('Concluir associação')!.click())
    expect(application.serverJsonRequest).toHaveBeenCalledWith('/v1/assistant/subscription/complete', {
      state: STATE,
      code: 'mock-code',
    })
    expect(application.assistantSubscriptionStatus).toHaveBeenLastCalledWith('team-a')
  })
})
