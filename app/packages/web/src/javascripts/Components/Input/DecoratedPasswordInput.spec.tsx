/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import DecoratedPasswordInput from './DecoratedPasswordInput'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the password control while preserving the field value and visibility', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  const root = createRoot(container)

  try {
    await act(() => root.render(<DecoratedPasswordInput aria-label="Test password" defaultValue="test input" />))
    const input = container.querySelector('input')
    const toggle = container.querySelector('button')
    expect(input?.getAttribute('aria-label')).toBe('Test password')
    expect(input?.type).toBe('password')
    expect(toggle?.getAttribute('aria-label')).toBe('Show password')

    await act(() => toggle?.click())
    await act(() => changeLanguage('pt-PT'))
    expect(input?.type).toBe('text')
    expect(input?.value).toBe('test input')
    expect(toggle?.getAttribute('aria-label')).toBe('Ocultar palavra-passe')

    await act(() => toggle?.click())
    expect(input?.type).toBe('password')
    expect(toggle?.getAttribute('aria-label')).toBe('Mostrar palavra-passe')
  } finally {
    await act(() => root.unmount())
    await changeLanguage('en-US')
  }
})
