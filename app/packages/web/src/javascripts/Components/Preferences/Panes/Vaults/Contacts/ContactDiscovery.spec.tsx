/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useApplication } from '@/Components/ApplicationProvider'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ContactDiscovery from './ContactDiscovery'

jest.mock('@/Components/ApplicationProvider', () => ({ useApplication: jest.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const enter = async (input: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('exact email discovery', () => {
  const uuid = '11111111-2222-4333-8444-555555555555'
  const match = { uuid, email: 'peer@example.org', collaborationId: btoa(`1:${uuid}:public:signing`) }
  const status = { policy: 'open', mode: 'mutual', incoming: [], matches: [] }
  const request = jest.fn()
  const add = jest.fn()
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  const button = (label: string) => [...container.querySelectorAll('button')].find((item) => item.textContent === label)
  const render = async (data = status) => {
    request.mockResolvedValueOnce({ ok: true, data })
    await act(async () => root.render(<ContactDiscovery />))
  }
  const submit = async (data: unknown) => {
    request.mockResolvedValueOnce({ ok: true, data })
    await enter(container.querySelector<HTMLInputElement>('input[type=email]')!, 'Peer@example.org')
    await act(async () => container.querySelector('form')!.requestSubmit())
  }
  beforeEach(async () => {
    await initializeI18n().changeLanguage('en-US')
    request.mockReset()
    add.mockReset().mockResolvedValue({ contactUuid: uuid })
    jest.mocked(useApplication).mockReturnValue({
      httpOnlyJsonRequest: request,
      contacts: {
        findContact: jest.fn(),
        isCollaborationEnabled: () => true,
        getCollaborationID: () => 'my-id',
        addTrustedContactFromCollaborationID: add,
      },
    } as never)
    container = document.createElement('div')
    root = createRoot(container)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    await changeLanguage('en-US')
  })

  it.each(['mutual', 'approval', 'open'])(
    'limits choices to the %s policy without enabling discovery',
    async (policy) => {
      await render({ ...status, policy, mode: 'off' })
      const select = container.querySelector('select')!
      expect(select.value).toBe('off')
      expect(Boolean(select.querySelector('[value=open]'))).toBe(policy === 'open')
      expect(Boolean(select.querySelector('[value=approval]'))).toBe(policy !== 'mutual')
      expect(container.querySelector('form')).toBeNull()
      expect(request).toHaveBeenCalledTimes(1)
    },
  )

  it.each([
    { ...status, policy: 'off' },
    { ...status, mode: 'off' },
    { ...status, matches: [null] },
  ])('does not expose email lookup in the contact picker for unavailable status %#', async (data) => {
    request.mockResolvedValueOnce({ ok: true, data })
    await act(async () =>
      root.render(<ContactDiscovery picker={{ active: false, toggle: jest.fn(), onAdded: jest.fn() }} />),
    )
    expect(container.textContent).toBe('')
    expect(container.querySelector('input')).toBeNull()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('discards the previous match and confirmation when the lookup changes', async () => {
    await render()
    await submit({ received: true, match })
    await act(async () => button('Add to contacts')!.click())
    expect(container.querySelector('code')).not.toBeNull()
    await enter(container.querySelector<HTMLInputElement>('input[type=email]')!, 'another@example.org')
    expect(container.querySelector('code')).toBeNull()
    expect(container.textContent).not.toContain(match.email)
    expect(button('Add Contact')).toBeUndefined()
    expect(request).toHaveBeenCalledTimes(2)
    expect(add).not.toHaveBeenCalled()
  })

  it('only publishes the ID after choosing open and removes the request form on opt-out', async () => {
    await render({ ...status, mode: 'off' })
    for (const mode of ['open', 'off']) {
      request.mockResolvedValueOnce({ ok: true, data: { ...status, mode } })
      await act(async () => {
        const select = container.querySelector('select')!
        select.value = mode
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(request.mock.calls.at(-1)?.[2]).toEqual({
        action: 'configure',
        mode,
        ...(mode === 'open' && { collaborationId: 'my-id' }),
      })
      expect(Boolean(container.querySelector('form'))).toBe(mode === 'open')
    }
  })

  it('requests only on submit, verifies the match and requires confirmation even after a language change', async () => {
    await render()
    await enter(container.querySelectorAll('input')[1], ' team ')
    expect(request).toHaveBeenCalledTimes(1)
    await submit({ received: true, match })
    expect(request.mock.calls[1][2]).toEqual({ action: 'request', email: 'Peer@example.org', workspace: 'team' })
    expect(request).toHaveBeenCalledTimes(2)
    expect(add).not.toHaveBeenCalled()
    await act(async () => button('Add to contacts')!.click())
    expect(container.querySelector('code')?.textContent).toBe(match.collaborationId)
    await act(async () => button('Cancel')!.click())
    expect(add).not.toHaveBeenCalled()
    await act(async () => button('Add to contacts')!.click())
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Antes de adicionar')
    await act(() => changeLanguage('en-US'))
    const confirm = button('Add Contact')!
    await act(async () => {
      confirm.click()
      confirm.click()
    })
    expect(add).toHaveBeenCalledTimes(1)
    expect(add).toHaveBeenCalledWith(match.collaborationId, match.email)
    expect(button('Added')?.disabled).toBe(true)
  })

  it.each([
    { ...match, uuid: 'other' },
    { ...match, email: 'other@example.org' },
    { ...match, collaborationId: 'bad' },
    {},
  ])('rejects malformed or mismatched identities %#', async (invalid) => {
    await render()
    await submit({ received: true, match: invalid })
    expect(button('Add to contacts')).toBeUndefined()
    expect(container.querySelector('[role=alert]')?.textContent).toContain('Could not verify')
    expect(add).not.toHaveBeenCalled()
  })

  it.each(['approval', 'open'])('gives a neutral response without an authorized match under %s', async (policy) => {
    await render({ ...status, policy })
    await submit({ received: true, ...(policy === 'approval' && { match }) })
    expect(container.querySelector('[role=status]')?.textContent).toContain('Request saved')
    expect(container.textContent).not.toContain(match.email)
    expect(button('Add to contacts')).toBeUndefined()
    expect(add).not.toHaveBeenCalled()
  })
})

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
    await act(async () => form!.requestSubmit())
    expect(request).toHaveBeenCalledTimes(1)
    await enter(container.querySelector<HTMLInputElement>('input[type=email]')!, 'peer@example.org')
    await act(async () => form!.requestSubmit())
    expect(request.mock.calls[1][2]).toEqual({ action: 'request', email: 'peer@example.org' })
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
