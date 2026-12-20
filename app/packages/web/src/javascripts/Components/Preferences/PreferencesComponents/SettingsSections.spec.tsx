/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import SettingsSections from './SettingsSections'

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it.each(['smooth', 'instant'])('navigates a wide pane with %s scrolling and focuses the heading', async (behavior) => {
  const pane = document.createElement('div')
  const originalMatchMedia = window.matchMedia
  window.matchMedia = jest.fn().mockReturnValue({ matches: behavior === 'smooth' })
  pane.scrollTo = jest.fn()
  const content = document.createElement('div')
  const host = document.createElement('div')
  pane.append(host, content)
  document.body.append(pane)
  content.innerHTML =
    '<h2>One</h2><button data-settings-section="Two">Two 1/5</button><section hidden><h2>Hidden</h2></section><h2>Three</h2>'
  const root = createRoot(host)
  let width = 1260
  Object.defineProperties(pane, {
    clientWidth: { get: () => width },
    clientHeight: { value: 500 },
    scrollHeight: { value: 1200 },
  })
  Object.defineProperty(content, 'scrollHeight', { value: 1200 })
  content.querySelectorAll('h2, button').forEach((heading, index) => {
    Object.defineProperty(heading, 'getClientRects', { value: () => [{}] })
    Object.defineProperty(heading, 'getBoundingClientRect', { value: () => ({ top: index * 300 }) })
  })
  const original = globalThis.ResizeObserver
  let resize!: () => void
  globalThis.ResizeObserver = class {
    constructor(fn: () => void) {
      resize = fn
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
  try {
    await act(async () =>
      root.render(<SettingsSections pane={{ current: pane }} content={{ current: content }} wide />),
    )
    const buttons = host.querySelectorAll('button')
    expect([...buttons].map((button) => button.textContent)).toEqual(['One', 'Two', 'Three'])
    await act(async () => buttons[1].click())
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: no-preference)')
    expect(pane.scrollTo).toHaveBeenCalledWith({ top: 240, behavior })
    expect(document.activeElement).toBe(content.querySelector('button'))
    expect(content.querySelector('button')?.tabIndex).toBe(0)
    await act(async () => {
      pane.scrollTop = 700
      pane.dispatchEvent(new Event('scroll'))
    })
    expect(buttons[2].getAttribute('aria-current')).toBe('location')
    width = 600
    await act(async () => {
      resize()
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    })
    expect(host.querySelector('nav')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    globalThis.ResizeObserver = original
    window.matchMedia = originalMatchMedia
    pane.remove()
  }
})
