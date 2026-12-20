/** @jest-environment jsdom */
import { act, createElement, ReactNode } from 'react'
import { createRoot, Root } from 'react-dom/client'
import SessionsModal from './SessionsModal'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import type { SessionListEntry } from '@standardrednotes/responses'
jest.mock('../Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => createElement('div', null, children),
}))
jest.mock('../Modal/Modal', () => ({
  __esModule: true,
  default: ({ children, title }: { children: ReactNode; title: string }) => createElement('div', null, title, children),
}))
jest.mock('../AlertDialog/AlertDialog', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => createElement('div', { role: 'alertdialog' }, children),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('session/device management', () => {
  beforeAll(() => {
    initializeI18n()
    return changeLanguage('en-US')
  })
  let container: HTMLElement
  let root: Root
  beforeEach(() => {
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })
  const session = (uuid: string, current = false) => ({
    uuid,
    current,
    device_info: uuid === 'current' ? 'Current browser' : 'Other browser',
    created_at: '2026-01-01',
    updated_at: '2099-01-01',
    api_version: '1',
    last_seen_at: '2026-01-01T00:00:00Z',
    activity_checked_at: '2026-01-01T00:00:30Z',
    active: true,
    devices: [{ device_id: 'hidden-profile', last_seen_at: '2026-01-01T00:00:00Z', active: true }],
  })
  const render = async (
    revokeSession: jest.Mock,
    entries: SessionListEntry[] = [session('current', true), session('other')],
    getSessions = jest.fn().mockResolvedValue({ status: 200, data: entries }),
  ) => {
    await act(async () => {
      root.render(
        createElement(SessionsModal, {
          application: {
            getSessions,
            revokeSession,
            closeSessionsModal: () => {},
            isSessionsModalVisible: true,
          } as unknown as WebApplication,
        }),
      )
    })
  }
  const revoke = async () => {
    await act(async () =>
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === 'Revoke')!
        .click(),
    )
    await act(async () =>
      Array.from(container.querySelector('[role=alertdialog]')!.querySelectorAll('button')).at(-1)!.click(),
    )
  }
  it('keeps current-session protection and adopts the authoritative remaining list after confirmed revocation', async () => {
    const revokeSession = jest.fn().mockResolvedValue({ status: 200, data: [session('current', true)] })
    await render(revokeSession)
    expect(container.textContent).toContain('Active recently')
    expect(container.textContent).not.toContain('hidden-profile')
    expect(container.querySelectorAll('button').length).toBe(1)
    await revoke()
    expect(revokeSession).toHaveBeenCalledWith('other')
    expect(container.textContent).not.toContain('Other browser')
    expect(container.textContent).toContain('Current session')
  })
  it('keeps a session revocable after a rejected request without a stuck spinner', async () => {
    await render(jest.fn().mockRejectedValue(new Error('network')))
    await revoke()
    expect(container.querySelector('[role=alert]')?.textContent).toContain('Try again')
    expect(container.textContent).toContain('Other browser')
    const button = Array.from(container.querySelectorAll('button')).find((entry) => entry.textContent === 'Revoke')!
    expect(button.disabled).toBe(false)
  })

  it('updates the load failure and sign-in guidance while leaving server details intact', async () => {
    const detail = 'Gateway rejected request: session expired'
    const getSessions = jest.fn().mockResolvedValue({ status: 401, data: { error: { message: detail } } })
    await render(jest.fn(), [], getSessions)
    const alert = container.querySelector('[role=alert]')
    const disclosure = container.querySelector('details')!
    expect(alert?.textContent).toContain('Could not load sessions and devices.')
    expect(alert?.textContent).toContain('Sign in again to restore your server session.')
    expect(alert?.textContent).not.toContain(detail)
    expect(disclosure.open).toBe(false)
    disclosure.open = true
    try {
      await act(() => changeLanguage('fr'))
      expect(alert?.textContent).toContain('Impossible de charger les sessions et les appareils.')
      expect(alert?.textContent).toContain('Reconnectez-vous pour rétablir votre session sur le serveur.')
      expect(disclosure.open).toBe(true)
      expect(disclosure.querySelector('summary')?.textContent).toBe('Détails techniques')
      expect(disclosure.querySelector('bdi')?.textContent).toBe(detail)
      expect(getSessions).toHaveBeenCalledTimes(1)
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('keeps revocation retryable when the server returns a diagnostic or an empty error response', async () => {
    const detail = 'Temporary service failure'
    const revokeSession = jest
      .fn()
      .mockResolvedValueOnce({ status: 503, data: { error: { message: detail } } })
      .mockResolvedValueOnce({ status: 503 })
      .mockResolvedValueOnce({ status: 200, data: [session('current', true)] })
    await render(revokeSession)
    await revoke()
    const alert = container.querySelector('[role=alert]')
    expect(alert?.textContent).toContain('Could not revoke the session.')
    expect(alert?.textContent).not.toContain(detail)
    try {
      await act(() => changeLanguage('fr'))
      expect(alert?.textContent).toBe('Impossible de révoquer la session. Réessayez.')
      expect(container.querySelector('details bdi')?.textContent).toBe(detail)
    } finally {
      await act(() => changeLanguage('en-US'))
    }
    await revoke()
    expect(container.querySelector('details')).toBeNull()
    expect(container.querySelector('[role=alert]')?.textContent).toContain('Could not revoke the session.')
    expect(container.textContent).toContain('Other browser')
    await revoke()
    expect(container.querySelector('[role=alert]')).toBeNull()
    expect(container.textContent).not.toContain('Other browser')
    expect(revokeSession).toHaveBeenCalledTimes(3)
  })

  it('updates an open revocation confirmation when the interface language changes', async () => {
    const revokeSession = jest.fn()
    await render(revokeSession)
    await act(async () => container.querySelector('button')?.click())
    const dialog = container.querySelector('[role=alertdialog]')
    expect(dialog?.textContent).toContain('Revoke this session?')
    try {
      await act(() => changeLanguage('pt-PT'))
      expect(dialog?.textContent).toContain('Revogar esta sessão?')
      expect(dialog?.querySelector('[aria-label="Fechar"]')).not.toBeNull()
      const cancel = [...(dialog?.querySelectorAll('button') ?? [])].find((button) => button.textContent === 'Cancelar')
      expect(cancel).toBeDefined()
      await act(async () => cancel?.click())
      expect(container.querySelector('[role=alertdialog]')).toBeNull()
      expect(revokeSession).not.toHaveBeenCalled()
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })

  it('updates device labels for new and older server responses when the language changes', async () => {
    await render(jest.fn(), [
      {
        ...session('current', true),
        device_info: 'Safari on macOS',
        device_details: { client: 'Safari', os: 'macOS' },
      },
      { ...session('legacy'), device_info: 'Chrome 80 on Linux' },
      { ...session('unknown'), device_info: 'Unknown Client on Unknown OS' },
      { ...session('partial'), device_info: 'Unknown Client on Windows' },
    ])
    const headings = () => [...container.querySelectorAll('h2')].map((heading) => heading.textContent)
    expect(headings()).toEqual(['Safari on macOS', 'Chrome 80 on Linux', 'Unknown device', 'Windows'])
    try {
      await act(() => changeLanguage('fr'))
      expect(headings()).toEqual(['Safari sous macOS', 'Chrome 80 sous Linux', 'Appareil inconnu', 'Windows'])
    } finally {
      await act(() => changeLanguage('en-US'))
    }
  })
})
