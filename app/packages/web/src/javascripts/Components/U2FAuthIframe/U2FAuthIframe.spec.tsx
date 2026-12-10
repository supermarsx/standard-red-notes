/**
 * @jest-environment jsdom
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'

jest.mock('@/Logging', () => ({
  log: jest.fn(),
  LoggingDomain: { U2F: 'u2f' },
}))

jest.mock('@simplewebauthn/browser', () => ({
  startAuthentication: jest.fn(),
}))

import U2FAuthIframe from './U2FAuthIframe'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import * as localeTranslations from '@/Internationalization/loadLocaleTranslations'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLElement
let root: Root
let fetchMock: jest.Mock
let parentPostMessage: jest.SpyInstance
let reportError: jest.SpyInstance

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  fetchMock = jest.fn().mockResolvedValue({
    json: jest.fn().mockResolvedValue({}),
  })
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: fetchMock,
  })
  parentPostMessage = jest.spyOn(window.parent, 'postMessage').mockImplementation()
  reportError = jest.spyOn(console, 'error').mockImplementation()
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  parentPostMessage.mockRestore()
  reportError.mockRestore()
  container.remove()
})

async function sendMessage(source: MessageEventSource | null, data: unknown): Promise<void> {
  await act(async () => {
    window.dispatchEvent(new MessageEvent('message', { source, origin: 'file://', data }))
  })
}

async function clickAuthenticate(): Promise<void> {
  const button = container.querySelector('button') as HTMLButtonElement
  await act(async () => {
    button.click()
    await Promise.resolve()
  })
}

describe('U2FAuthIframe message authentication', () => {
  it('rejects a correctly-originated message from a sibling frame', async () => {
    act(() => {
      root.render(createElement(U2FAuthIframe))
    })
    const sibling = document.createElement('iframe')
    document.body.appendChild(sibling)

    await sendMessage(sibling.contentWindow, {
      username: 'victim@example.com',
      apiHost: 'https://attacker.example',
      interfaceLanguage: 'pt-PT',
    })
    expect(container.querySelector('button')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(i18n.language).toBe('en-US')
    sibling.remove()
  })

  it('accepts credentials only from its exact parent window', async () => {
    act(() => {
      root.render(createElement(U2FAuthIframe))
    })

    await sendMessage(window.parent, {
      username: 'alice@example.com',
      apiHost: 'https://api.example',
    })
    await clickAuthenticate()

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example/v1/authenticators/generate-authentication-options',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('updates a visible authentication failure when the native app changes language', async () => {
    act(() => root.render(createElement(U2FAuthIframe)))
    await sendMessage(window.parent, { username: 'alice@example.com', apiHost: 'https://api.example' })
    await clickAuthenticate()
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Could not verify the security key. Try again.')

    await sendMessage(window.parent, { interfaceLanguage: 'pt-PT' })
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Não foi possível verificar a chave de segurança. Tente novamente.',
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('waits for the parent’s locale before showing the authentication prompt', async () => {
    let releaseFrench!: () => void
    const frenchCatalog = new Promise<void>((resolve) => {
      releaseFrench = resolve
    })
    const loadLocaleTranslations = localeTranslations.loadLocaleTranslations
    const load = jest
      .spyOn(localeTranslations, 'loadLocaleTranslations')
      .mockImplementation(async (instance, locale) => {
        if (locale === 'fr') {
          await frenchCatalog
        }
        return loadLocaleTranslations(instance, locale)
      })

    try {
      act(() => root.render(createElement(U2FAuthIframe)))
      expect(parentPostMessage).toHaveBeenCalledWith({ mountedAuthView: true }, 'file://')
      expect(container.querySelector('button')).toBeNull()
      await sendMessage(window.parent, {
        username: 'alice@example.com',
        apiHost: 'https://api.example',
        interfaceLanguage: 'fr',
      })
      expect(container.querySelector('button')).toBeNull()

      await act(async () => releaseFrench())
      expect(container.querySelector('button')?.textContent).toBe("S'authentifier")
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      releaseFrench()
      load.mockRestore()
    }
  })
})
