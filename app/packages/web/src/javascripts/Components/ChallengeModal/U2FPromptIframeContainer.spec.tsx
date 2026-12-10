/**
 * @jest-environment jsdom
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

jest.mock('@/Logging', () => ({
  log: jest.fn(),
  LoggingDomain: { U2F: 'u2f' },
}))

import U2FPromptIframeContainer from './U2FPromptIframeContainer'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLElement
let root: Root

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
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

function sendMessage(source: MessageEventSource | null, origin: string, data: unknown): void {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { source, origin, data }))
  })
}

describe('U2FPromptIframeContainer message authentication', () => {
  it('rejects a same-origin message from any window except its iframe', () => {
    const onResponse = jest.fn()
    act(() => {
      root.render(
        createElement(U2FPromptIframeContainer, {
          contextData: { username: 'alice@example.com' },
          apiHost: 'https://api.example',
          onResponse,
        }),
      )
    })

    const iframe = container.querySelector('iframe') as HTMLIFrameElement
    const assertionResponse = { id: 'credential-id' }

    sendMessage(window, window.location.origin, { assertionResponse })
    expect(onResponse).not.toHaveBeenCalled()

    sendMessage(iframe.contentWindow, window.location.origin, { assertionResponse })
    expect(onResponse).toHaveBeenCalledWith(assertionResponse)
  })

  it('sends the locale with initial context and updates the iframe when the locale changes', async () => {
    act(() => {
      root.render(
        createElement(U2FPromptIframeContainer, {
          contextData: { username: 'alice@example.com' },
          apiHost: 'https://api.example',
          onResponse: jest.fn(),
        }),
      )
    })

    const iframe = container.querySelector('iframe') as HTMLIFrameElement
    const postMessage = jest.spyOn(iframe.contentWindow as Window, 'postMessage').mockImplementation()

    sendMessage(iframe.contentWindow, window.location.origin, { mountedAuthView: true })

    expect(postMessage).toHaveBeenCalledWith(
      { username: 'alice@example.com', apiHost: 'https://api.example', interfaceLanguage: 'en-US' },
      window.location.origin,
    )
    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('iframe')).toBe(iframe)
    expect(postMessage).toHaveBeenLastCalledWith({ interfaceLanguage: 'pt-PT' }, window.location.origin)
  })
})
