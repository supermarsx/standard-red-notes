/** @jest-environment jsdom */
import { act } from 'react'
import { changeLanguage, initializeI18n, localizeAlertActions } from '@/Internationalization/i18n'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { telegramBridgeRequest } from '@/Assistant/telegramBridge'
import TelegramBridgeSetting from './TelegramBridgeSetting'

jest.mock('@/Assistant/telegramBridge', () => ({
  ...jest.requireActual('@/Assistant/telegramBridge'),
  telegramBridgeRequest: jest.fn(),
}))
jest.mock('@standardrednotes/styles', () => jest.requireActual('@standardrednotes/styles/src/Alert/Alert'))

beforeEach(async () => {
  initializeI18n()
  localizeAlertActions()
  await changeLanguage('en-US')
})

it('retranslates the open clear-inbox prompt and preserves configuration when clearing and disconnecting', async () => {
  const application = {
    sessions: { isSignedIn: () => true, getUser: () => ({ uuid: 'alice' }) },
  } as unknown as WebApplication
  jest.mocked(telegramBridgeRequest).mockImplementation(async (_app, action) => {
    return action === 'inbox' ? { configured: true, linked: true, messages: [{ updateId: 1 }] } : { ok: true }
  })
  const container = document.createElement('div')
  const root = createRoot(container)
  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find((element) => element.textContent === label)!
  try {
    await act(async () => root.render(<TelegramBridgeSetting application={application} />))
    await act(() => button('Clear inbox').click())
    const dialog = document.querySelector('.sk-modal')!
    const confirm = dialog.querySelector<HTMLButtonElement>('#button-1')!
    await act(() => changeLanguage('pt-PT'))
    expect(document.querySelector('.sk-modal')).toBe(dialog)
    expect(dialog.textContent).toContain('Limpar a caixa de entrada do Telegram?')
    expect(confirm.textContent?.trim()).toBe('Limpar caixa de entrada')
    expect(jest.mocked(telegramBridgeRequest).mock.calls.map((call) => call[1])).toEqual(['inbox'])
    await act(async () => confirm.click())
    await act(() => changeLanguage('en-US'))
    expect(container.textContent).toContain('Connected')
    expect(button('Clear inbox').disabled).toBe(true)
    await act(async () => button('Disconnect').click())
    expect(container.textContent).toContain('Not paired')
    expect(container.textContent).not.toContain('Ask your administrator')
  } finally {
    await act(() => document.querySelector<HTMLButtonElement>('.sk-modal #button-0')?.click())
    await act(async () => root.unmount())
  }
})

it('relocalizes a Telegram error without displaying an unrecognized server message', async () => {
  const application = {
    sessions: { isSignedIn: () => true, getUser: () => ({ uuid: 'alice' }) },
  } as unknown as WebApplication
  jest.mocked(telegramBridgeRequest).mockResolvedValue({
    error: 'Unexpected gateway response',
    issueKey: 'assistantTelegramPair',
  })
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<TelegramBridgeSetting application={application} />))
    const alert = container.querySelector('[role="alert"]')
    expect(alert?.textContent).toBe('The Telegram bridge is unavailable.')
    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('[role="alert"]')).toBe(alert)
    expect(alert?.textContent).toBe('A ligação ao Telegram está indisponível.')
  } finally {
    await act(async () => root.unmount())
    await changeLanguage('en-US')
  }
})

it('pairs explicitly and discards a late pairing response after an account switch', async () => {
  let user = 'alice'
  const application = {
    sessions: { isSignedIn: () => true, getUser: () => ({ uuid: user }) },
  } as unknown as WebApplication
  let finishPair!: (value: Record<string, unknown>) => void
  jest.mocked(telegramBridgeRequest).mockImplementation(async (_app, action) => {
    return action === 'pair'
      ? new Promise((resolve) => {
          finishPair = resolve
        })
      : { configured: true, linked: false, messages: [] }
  })
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<TelegramBridgeSetting application={application} />))
    expect(container.textContent).toContain('Not paired')
    await act(async () =>
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === 'Pair bot')!
        .click(),
    )
    user = 'bob'
    await act(async () => root.render(<TelegramBridgeSetting application={application} />))
    await act(async () => finishPair({ code: 'alice-private-code' }))
    expect(container.querySelector('input')).toBeNull()
    expect(
      Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Pair bot')!.disabled,
    ).toBe(false)
  } finally {
    await act(async () => root.unmount())
  }
})
