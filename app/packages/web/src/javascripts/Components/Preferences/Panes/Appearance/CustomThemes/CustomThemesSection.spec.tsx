/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { LocalPrefKey } from '@standardrednotes/snjs'
import { CustomThemesState, DefaultCustomThemeColors } from './CustomTheme'
import { removeCustomThemeOverride } from './CustomThemeManager'
import CustomThemesSection from './CustomThemesSection'

let mockStoredThemes: CustomThemesState | undefined
const mockApplication = {
  preferences: {
    getLocalValue: (key: LocalPrefKey, fallback: unknown) => {
      return key === LocalPrefKey.CustomThemes ? (mockStoredThemes ?? fallback) : fallback
    },
    setLocalValue: (key: LocalPrefKey, value: CustomThemesState) => {
      if (key === LocalPrefKey.CustomThemes) {
        mockStoredThemes = value
      }
    },
  },
  themeManager: { setColorSchemeMode: jest.fn() },
}

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@/Hooks/usePreference', () => ({ useLocalPreference: () => [mockStoredThemes] }))
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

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

it('saves an unnamed theme and relabels it and its delete confirmation after a language switch', async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
  mockStoredThemes = {
    themes: [{ id: 'custom-theme:named', name: 'Custom Theme', colors: DefaultCustomThemeColors }],
    selectedId: null,
  }
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find((b) => b.textContent === label)
  try {
    await act(() => root.render(<CustomThemesSection />))
    await act(() => button('Create custom theme')?.click())
    await act(() => button('Create')?.click())
    expect(mockStoredThemes?.themes.map((theme) => theme.name)).toEqual(['Custom Theme', ''])
    expect(container.textContent?.match(/Custom Theme/g)).toHaveLength(2)
    const removeButtons = Array.from(container.querySelectorAll('button')).filter((b) => b.textContent === 'Delete')
    await act(() => removeButtons[1]!.click())
    const dialog = document.querySelector('.sk-modal')!
    expect(dialog.textContent).toContain('Custom Theme')

    await act(() => changeLanguage('fr'))
    expect(container.textContent).toContain('Thème personnalisé')
    expect(container.textContent?.match(/Custom Theme/g)).toHaveLength(1)
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Thème personnalisé')
    expect(mockStoredThemes?.themes).toHaveLength(2)
    await act(async () => dialog.querySelector<HTMLButtonElement>('#button-1')!.click())
    expect(mockStoredThemes?.themes.map((theme) => theme.name)).toEqual(['Custom Theme'])
  } finally {
    document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click()
    await act(() => root.unmount())
    container.remove()
    removeCustomThemeOverride()
    mockStoredThemes = undefined
    await changeLanguage('en-US')
  }
})
