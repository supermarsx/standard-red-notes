/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useApplication } from '@/Components/ApplicationProvider'
import { initializeI18n } from '@/Internationalization/i18n'
import ContactDiscovery from './ContactDiscovery'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates the open contact form and its existing error on language change without refetching', async () => {
  const i18n = initializeI18n()
  await i18n.changeLanguage('en')
  const request = jest
    .fn()
    .mockResolvedValueOnce({ ok: true, data: { policy: 'approval', mode: 'mutual', incoming: [], matches: [] } })
    .mockResolvedValueOnce({ ok: false, status: 429 })
  jest.mocked(useApplication).mockReturnValue({ httpOnlyJsonRequest: request } as never)
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<ContactDiscovery />))
    const select = container.querySelector('select')
    const form = container.querySelector('form')
    expect(select?.value).toBe('mutual')
    expect(container.textContent).toContain('Who can find me')
    await act(async () => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Daily contact request limit reached.')
    await act(async () => {
      await i18n.changeLanguage('pt-PT')
    })
    expect(container.textContent).toContain('Quem me pode encontrar')
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Atingiu o limite diário de pedidos de contacto.',
    )
    expect(container.querySelector('select')).toBe(select)
    expect(select?.value).toBe('mutual')
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
  }
})
