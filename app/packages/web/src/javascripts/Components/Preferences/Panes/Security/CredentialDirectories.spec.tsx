/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { CredentialDirectories } from './CredentialDirectories'

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
jest.mock('./McpTokens/McpTokens', () => () => <input aria-label="token" />)
jest.mock('./AppPasswords/AppPasswords', () => () => <div>passwords</div>)
jest.mock('./TrustedDevices/TrustedDevices', () => () => <div>devices</div>)
jest.mock('./Webhooks/Webhooks', () => () => <div>hooks</div>)
jest.mock('./CalDav/CalDavTokens', () => () => <div>caldav</div>)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('mounts only the active directory and discards one-time values on navigation', () => {
  const container = document.createElement('div')
  const root = createRoot(container)
  act(() => root.render(<CredentialDirectories application={{} as never} />))
  try {
    const buttons = container.querySelectorAll('button')
    expect(container.querySelectorAll('div')).toHaveLength(0)
    const field = container.querySelector('input')!
    field.value = 'one-time value'
    for (const [index, title] of ['passwords', 'hooks', 'devices', 'caldav'].entries()) {
      act(() => buttons[index + 1].click())
      expect(container.contains(field)).toBe(false)
      expect(container.querySelectorAll('div')).toHaveLength(1)
      expect(container.querySelector('div')?.textContent).toBe(title)
      expect(buttons[index + 1].getAttribute('aria-pressed')).toBe('true')
    }
    act(() => buttons[0].click())
    expect(container.querySelector('input')?.value).toBe('')
  } finally {
    act(() => root.unmount())
  }
})
