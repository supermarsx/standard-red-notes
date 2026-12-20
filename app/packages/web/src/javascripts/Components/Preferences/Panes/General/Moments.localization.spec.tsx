/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import type { WebApplication } from '@/Application/WebApplication'
import Moments from './Moments'

const mockTag = { uuid: 'moments-tag', title: 'Family photos' }
const mockApplication = {
  momentsService: {
    isEnabled: true,
    enableMoments: jest.fn(),
    disableMoments: jest.fn(),
    takePhoto: jest.fn(),
  },
  featuresController: { entitledToFiles: true },
  items: { findItem: () => mockTag, getItems: () => [] },
  setPreference: jest.fn(),
}

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: () => mockApplication }))
jest.mock('@/Hooks/usePreference', () => ({ __esModule: true, default: () => mockTag.uuid }))
jest.mock('@/Components/LinkedItems/LinkedItemBubble', () => ({
  __esModule: true,
  default: ({ link }: { link: { item: { title: string } } }) => <span>{link.item.title}</span>,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels Moments and its open tag search without changing the saved tag, search or enabled state', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(<Moments application={mockApplication as unknown as WebApplication} />))
    expect(container.querySelector('h2')?.textContent).toBe('Moments Photo Journal')
    expect(container.textContent).not.toContain('Labs')
    expect(container.textContent).toContain('every hour')
    const combo = container.querySelector<HTMLInputElement>('[role=combobox]')!
    const enable = container.querySelector<HTMLInputElement>('input[type=checkbox]')!
    expect(combo.getAttribute('aria-label')).toBe('Choose a tag for Moments…')
    expect(enable.getAttribute('aria-label')).toBe('Enable Moments on this device')
    expect(enable.checked).toBe(true)
    await act(async () => {
      combo.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(combo, 'missing tag')
      combo.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(combo.getAttribute('aria-expanded')).toBe('true')
    expect(document.body.textContent).toContain('No results')

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('h2')?.textContent).toBe('Momentos — Diário fotográfico')
    expect(container.textContent).not.toContain('Laboratórios')
    expect(container.textContent).toContain('de hora a hora')
    expect(container.querySelector('[role=combobox]')).toBe(combo)
    expect(combo.value).toBe('missing tag')
    expect(document.activeElement).toBe(combo)
    expect(combo.getAttribute('aria-label')).toBe('Escolher uma etiqueta para Momentos…')
    expect(combo.getAttribute('aria-expanded')).toBe('true')
    expect(document.body.textContent).toContain('Sem resultados')
    expect(container.textContent).toContain('Family photos')
    expect(enable.getAttribute('aria-label')).toBe('Ativar Momentos neste dispositivo')
    expect(enable.checked).toBe(true)
    expect(mockApplication.setPreference).not.toHaveBeenCalled()
    expect(mockApplication.momentsService.enableMoments).not.toHaveBeenCalled()
    expect(mockApplication.momentsService.disableMoments).not.toHaveBeenCalled()
    expect(mockApplication.momentsService.takePhoto).not.toHaveBeenCalled()

    const capture = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Captar este momento',
    )!
    await act(async () => capture.click())
    expect(mockApplication.momentsService.takePhoto).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
