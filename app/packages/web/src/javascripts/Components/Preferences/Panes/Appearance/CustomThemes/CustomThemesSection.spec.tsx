/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import CustomThemesSection from './CustomThemesSection'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => ({}) }))
jest.mock('@/Hooks/usePreference', () => ({ useLocalPreference: () => [undefined] }))
jest.mock('../ThemeSelection', () => ({ persistAndApplyCustomThemesState: jest.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('translates an open custom theme editor in Russian and preserves its draft', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  try {
    await act(() => root.render(<CustomThemesSection />))
    const create = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Create custom theme'),
    )
    expect(create).toBeDefined()
    await act(() => create?.click())
    const input = container.querySelector<HTMLInputElement>('input[type="text"]')
    expect(input?.placeholder).toBe('My custom theme')
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'Night desk')
      input?.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(() => changeLanguage('ru'))
    expect(container.querySelector('input[type="text"]')).toBe(input)
    expect(input?.value).toBe('Night desk')
    expect(input?.placeholder).toBe('Моя собственная тема')
    expect(container.querySelector('input[aria-label="Акцентный цвет"]')?.getAttribute('type')).toBe('color')
    expect(container.textContent).toContain('Предпросмотр')
  } finally {
    await act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
