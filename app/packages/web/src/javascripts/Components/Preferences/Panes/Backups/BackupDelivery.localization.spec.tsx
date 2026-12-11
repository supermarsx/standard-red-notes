import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { NextcloudBackupSettingName } from './NextcloudBackupSettings'
import NextcloudBackups from './NextcloudBackups'
import ReminderDelivery from './ReminderDelivery'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relocalizes live backup controls, reminder statuses, and validation while preserving unsaved values', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const dueAt = '2026-04-15T12:23:00Z'
  const settings = {
    listSettings: jest.fn(async () => ({
      getSettingValue: () => 'true',
      getRawSettingValue: (key: string) =>
        ({
          [NextcloudBackupSettingName.Url]: 'https://cloud.example.com',
          [NextcloudBackupSettingName.Frequency]: 'daily',
          [NextcloudBackupSettingName.Folder]: 'Author folder',
        })[key],
    })),
    getDoesRawSensitiveSettingExist: jest.fn(async () => true),
    updateRawSetting: jest.fn(async () => undefined),
  }
  const legacyApi = {
    getReminderDeliveryConfig: jest.fn(async () => ({
      status: 200,
      data: { reminderDeliveryEnabled: true, allowed: true, available: true },
    })),
    getReminderDeliveryDeliveryConfig: jest.fn(async () => ({
      status: 200,
      data: { config: { channel: 'email', destination: 'not-an-email', enabled: true } },
    })),
    listReminderDeliveries: jest.fn(async () => ({
      status: 200,
      data: {
        reminders: [
          { id: 'authored', message: 'Author’s reminder', dueAtUtc: dueAt, sent: false, error: 'Provider response' },
          {
            id: 'queued',
            message: 'Queued message',
            dueAtUtc: dueAt,
            sent: false,
            error: 'The reminder is awaiting provider acceptance.',
          },
          {
            id: 'provider',
            message: 'Provider limit',
            dueAtUtc: dueAt,
            sent: false,
            error: 'Telegram API returned 429: Original provider response',
          },
          { id: 'done', message: 'Sent already', dueAtUtc: dueAt, sent: true },
        ],
      },
    })),
  }
  const application = {
    hasAccount: () => true,
    sessions: { getUser: () => ({}) },
    legacyApi,
    settings,
  } as unknown as WebApplication

  try {
    await act(async () => {
      root.render(
        <>
          <NextcloudBackups application={application} />
          <ReminderDelivery application={application} />
        </>,
      )
    })
    const url = container.querySelector<HTMLInputElement>('[aria-label="Nextcloud URL"]')!
    const destination = container.querySelector<HTMLInputElement>('[aria-label="Email address"]')!
    const password = container.querySelector<HTMLInputElement>('[aria-label="App password"]')!
    const setInputValue = (input: HTMLInputElement, value: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    act(() => {
      setInputValue(password, 'unsaved secret')
      setInputValue(url, 'http://draft.example.com')
      url.focus()
    })
    expect(container.textContent).toContain('Nextcloud backups require HTTPS.')
    expect(container.textContent).toContain('Enter a valid email address.')
    expect(container.querySelector('[aria-selected="true"]')?.textContent).toBe('Daily')
    expect(container.textContent).toContain('Pending — The delivery attempt failed.')
    expect(container.textContent).toContain('Pending — Waiting for the delivery provider to accept the reminder.')
    expect(container.textContent).toContain('Pending — The delivery provider returned an error (HTTP 429).')
    const details = [...container.querySelectorAll('details')].find(
      (item) => item.querySelector('bdi')?.textContent === 'Provider response',
    )!
    expect(details.querySelector('summary')?.textContent).toBe('Technical details')
    expect(details.open).toBe(false)
    act(() => details.querySelector('summary')?.click())

    await act(() => changeLanguage('pt-PT'))

    expect(container.querySelector('[aria-label="URL do Nextcloud"]')).toBe(url)
    expect(container.querySelector('[aria-label="Endereço de correio eletrónico"]')).toBe(destination)
    expect(container.querySelector('[aria-label="Palavra-passe de aplicação"]')).toBe(password)
    expect(document.activeElement).toBe(url)
    expect(url.value).toBe('http://draft.example.com')
    expect(destination.value).toBe('not-an-email')
    expect(password.value).toBe('unsaved secret')
    expect(container.textContent).toContain('As cópias no Nextcloud exigem HTTPS.')
    expect(container.textContent).toContain('Introduz um endereço de correio eletrónico válido.')
    expect(container.textContent).toContain('Author’s reminder')
    expect(container.textContent).toContain('Pendente — A tentativa de entrega falhou.')
    expect(container.textContent).toContain('Pendente — A aguardar que o fornecedor de entrega aceite o lembrete.')
    expect(container.textContent).toContain('Pendente — O fornecedor de entrega devolveu um erro (HTTP 429).')
    expect(details.querySelector('summary')?.textContent).toBe('Detalhes técnicos')
    expect(details.querySelector('bdi')?.textContent).toBe('Provider response')
    expect(details.open).toBe(true)
    expect(container.textContent).toContain('Original provider response')
    expect(container.textContent).not.toContain('Telegram API returned 429:')
    expect(container.textContent).toContain('Entregue')
    expect(container.textContent).toContain(new Date(dueAt).toLocaleString('pt-PT'))
    expect(settings.listSettings).toHaveBeenCalledTimes(2)
    expect(settings.updateRawSetting).not.toHaveBeenCalled()
    expect(legacyApi.listReminderDeliveries).toHaveBeenCalledTimes(1)

    act(() => container.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click())
    expect(container.querySelector<HTMLInputElement>('[aria-label="ID da conversa no Telegram"]')?.placeholder).toBe(
      '123456789',
    )
    expect(container.textContent).toContain('Introduz um ID numérico de conversa no Telegram.')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
