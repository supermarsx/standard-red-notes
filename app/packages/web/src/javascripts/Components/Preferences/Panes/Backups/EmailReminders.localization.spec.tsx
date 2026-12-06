/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import {
  deleteEmailReminder,
  getEmailRemindersOptIn,
  listEmailReminders,
  setEmailRemindersOptIn,
  type ServerEmailReminder,
} from '@/Reminders/emailReminders'
import EmailReminders from './EmailReminders'

jest.mock('@/Reminders/emailReminders', () => ({
  deleteEmailReminder: jest.fn(),
  getEmailRemindersOptIn: jest.fn(),
  listEmailReminders: jest.fn(),
  setEmailRemindersOptIn: jest.fn(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('updates the email disclosure and due date while one pending read continues, then cancels the same reminder', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const application = { hasAccount: () => true } as WebApplication
  const dueAt = new Date(2026, 9, 8, 13, 30).getTime()
  let respond!: (items: ServerEmailReminder[]) => void
  jest.mocked(listEmailReminders).mockReturnValue(new Promise((resolve) => (respond = resolve)))
  jest.mocked(getEmailRemindersOptIn).mockResolvedValue(true)
  jest.mocked(deleteEmailReminder).mockResolvedValue(true)

  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(<EmailReminders application={application} />))
    expect(container.textContent).toContain('receives its time and text in plaintext')
    expect(container.querySelector('[role="status"]')).not.toBeNull()
    await act(async () => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('recebe a hora e o texto em claro')
    expect(listEmailReminders).toHaveBeenCalledTimes(1)
    expect(getEmailRemindersOptIn).toHaveBeenCalledTimes(1)
    expect(setEmailRemindersOptIn).not.toHaveBeenCalled()

    await act(async () => respond([{ uuid: 'reminder-id', message: 'My reminder', dueAt, sent: true, createdAt: 0 }]))
    const date = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'medium', timeStyle: 'short' }).format(dueAt)
    expect(container.textContent).toContain(date)
    expect(container.textContent).toContain('Enviado')
    expect(container.textContent).toContain('My reminder')
    const cancel = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Cancelar')
    expect(cancel).toBeDefined()
    await act(async () => cancel?.click())
    expect(deleteEmailReminder).toHaveBeenCalledWith(application, 'reminder-id')
    expect(container.textContent).toContain('Ainda não tem lembretes registados')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
