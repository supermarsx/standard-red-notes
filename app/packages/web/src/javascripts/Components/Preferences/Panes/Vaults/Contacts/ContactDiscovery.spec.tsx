/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useApplication } from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ContactDiscovery from './ContactDiscovery'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it.each([{}, { policy: 'approval', mode: 'mutual', matches: [] }])(
  'keeps the rest of the pane mounted when contact discovery returns an incomplete status (%j)',
  async (data) => {
    await initializeI18n().changeLanguage('en')
    const request = jest.fn().mockResolvedValue({ ok: true, data })
    jest.mocked(useApplication).mockReturnValue({ httpOnlyJsonRequest: request } as never)
    const container = document.createElement('div')
    const root = createRoot(container)
    try {
      await act(async () =>
        root.render(
          <>
            <p>Vault settings</p>
            <ContactDiscovery />
          </>,
        ),
      )
      expect(request).toHaveBeenCalledTimes(1)
      expect(container.textContent).toBe('Vault settings')
    } finally {
      await act(async () => root.unmount())
    }
  },
)

it('preserves pending requests when a refresh returns an incomplete status', async () => {
  const i18n = initializeI18n()
  await i18n.changeLanguage('en')
  const status = {
    policy: 'approval',
    mode: 'approval',
    incoming: [{ senderUuid: 'sender', email: 'peer@example.com' }],
  }
  const request = jest
    .fn()
    .mockResolvedValueOnce({ ok: true, data: { ...status, matches: [] } })
    .mockResolvedValueOnce({ ok: true, data: status })
  jest.mocked(useApplication).mockReturnValue({ httpOnlyJsonRequest: request } as never)
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<ContactDiscovery />))
    const refresh = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Refresh requests',
    )!
    await act(async () => refresh.click())
    expect(container.textContent).toContain('peer@example.com')
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(i18n.t('sharing:discoveryUnavailable'))
  } finally {
    await act(async () => root.unmount())
  }
})

it('only renders shared pictures when allowed and sends the local photo only on an explicit choice', async () => {
  const i18n = initializeI18n()
  await i18n.changeLanguage('en')
  const local = 'data:image/jpeg;base64,c2VsZg=='
  const peer = 'data:image/jpeg;base64,cGVlcg=='
  const base = {
    policy: 'approval',
    mode: 'approval',
    incoming: [],
    matches: [{ uuid: 'peer', email: 'peer@example.com', collaborationId: 'id', avatar: peer }],
  }
  const request = jest
    .fn()
    .mockResolvedValueOnce({ ok: true, data: { ...base, avatarAllowed: false } })
    .mockResolvedValueOnce({ ok: true, data: { ...base, avatarAllowed: true } })
    .mockResolvedValueOnce({ ok: true, data: { ...base, avatarAllowed: true, avatarPublished: true } })
    .mockResolvedValueOnce({ ok: true, data: { ...base, avatarAllowed: true, avatarPublished: false } })
  jest.mocked(useApplication).mockReturnValue({
    httpOnlyJsonRequest: request,
    getValue: () => local,
    contacts: { findContact: jest.fn() },
  } as never)
  const container = document.createElement('div')
  const root = createRoot(container)
  const button = (text: string) =>
    [...container.querySelectorAll('button')].find((element) => element.textContent === text)
  try {
    await act(async () => root.render(<ContactDiscovery />))
    expect(container.querySelector('img')).toBeNull()
    expect(button('Share profile picture')).toBeUndefined()
    await act(async () => button('Refresh requests')!.click())
    expect(container.querySelector('img')?.getAttribute('src')).toBe(peer)
    expect(request).toHaveBeenCalledTimes(2)
    await act(async () => button('Share profile picture')!.click())
    expect(request.mock.calls[2]?.[2]).toEqual({ action: 'avatar', avatar: local })
    await act(async () => button('Stop sharing picture')!.click())
    expect(request.mock.calls[3]?.[2]).toEqual({ action: 'avatar', avatar: null })
    expect(button('Stop sharing picture')).toBeUndefined()
  } finally {
    await act(async () => root.unmount())
  }
})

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
    await act(async () => {
      await changeLanguage('de')
    })
    expect(container.textContent).toContain('Anfragen aktualisieren')
    expect(select?.querySelector('option[value="approval"]')?.textContent).toBe('Personen, deren Anfrage ich annehme')
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Du hast das Tageslimit für Kontaktanfragen erreicht.',
    )
    expect(container.querySelector('select')).toBe(select)
    expect(select?.value).toBe('mutual')
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
    await changeLanguage('en-US')
  }
})
