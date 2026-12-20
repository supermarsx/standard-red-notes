/** @jest-environment jsdom */
import { WebApplication } from '@/Application/WebApplication'
import { NotesController } from '@/Controllers/NotesController/NotesController'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { SNNote } from '@standardrednotes/snjs'
import { act, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import SetReminderModal from './SetReminderModal'
import { showNotification } from './notificationService'
import { REMINDER_CHECK_INTERVAL_MS, useReminderChecker } from './useReminderChecker'

jest.mock('./notificationService', () => ({
  ...jest.requireActual('./notificationService'),
  showNotification: jest.fn(),
}))

jest.mock('@/Components/Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => children,
}))

jest.mock('@/Components/Modal/Modal', () => ({
  __esModule: true,
  default: ({ children, title }: { children: ReactNode; title: string }) => (
    <div role="dialog" aria-label={title}>
      {children}
    </div>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('translates the open editor and custom recurrence without losing the reminder draft', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const application = { hasAccount: () => false } as WebApplication
  const note = {
    getAppDomainValue: () => [
      { id: 'existing', dueAt: '2027-09-20T13:00:00Z', recurrence: { frequency: 'custom', interval: 2, unit: 'week' } },
    ],
  } as unknown as SNNote
  try {
    await act(async () =>
      root.render(
        <SetReminderModal
          application={application}
          notesController={{} as NotesController}
          note={note}
          isOpen
          close={() => undefined}
        />,
      ),
    )
    expect(container.querySelector('[aria-label="Edit reminder"]')).not.toBeNull()
    expect(container.textContent).toContain('Repeat interval: 2 weeks')
    const message = container.querySelector<HTMLInputElement>('#reminder-message')!
    const due = container.querySelector<HTMLInputElement>('#reminder-due')!
    const interval = container.querySelector<HTMLInputElement>('input[type="number"]')!
    const dueValue = due.value
    expect(due.getAttribute('lang')).toBe('en-US')
    expect(interval.getAttribute('lang')).toBe('en-US')
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setValue.call(message, 'Call Alex')
      message.dispatchEvent(new Event('input', { bubbles: true }))
    })

    await act(async () => changeLanguage('pt-PT'))
    expect(container.querySelector('[aria-label="Editar lembrete"]')).not.toBeNull()
    expect(container.textContent).toContain('Intervalo de repetição: 2 semanas')
    expect(container.querySelector('#reminder-message')).toBe(message)
    expect(message.value).toBe('Call Alex')
    expect(due.getAttribute('lang')).toBe('pt-PT')
    expect(due.value).toBe(dueValue)
    expect(interval.getAttribute('lang')).toBe('pt-PT')
    expect(interval.value).toBe('2')
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

it('uses the active language for a due alert after the checker has mounted', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.useFakeTimers()
  const settleFiredReminder = jest.fn().mockResolvedValue(undefined)
  const note = {
    uuid: 'note',
    getAppDomainValue: () => [{ id: 'later', dueAt: new Date(dueAt).toISOString() }],
  }
  const dueAt = Date.now() + REMINDER_CHECK_INTERVAL_MS
  const application = {
    items: { getItems: () => [note] },
    notesController: { settleFiredReminder },
  } as unknown as WebApplication
  const Checker = () => {
    useReminderChecker(application)
    return null
  }
  const root = createRoot(document.createElement('div'))
  try {
    await act(async () => root.render(<Checker />))
    expect(showNotification).not.toHaveBeenCalled()
    await act(async () => changeLanguage('pt-PT'))
    await act(async () => jest.advanceTimersByTime(REMINDER_CHECK_INTERVAL_MS))
    expect(showNotification).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ tag: 'reminder-later' }),
    )
    const copy = jest.mocked(showNotification).mock.lastCall?.[0]
    expect(typeof copy === 'function' && copy()).toMatchObject({
      title: 'Lembrete',
      body: 'Chegou a hora de um lembrete que definiu.',
    })
    await act(() => changeLanguage('en-US'))
    expect(typeof copy === 'function' && copy()).toMatchObject({
      title: 'Reminder',
      body: 'A reminder you set is now due.',
    })
    expect(showNotification).toHaveBeenCalledTimes(1)
    expect(settleFiredReminder).toHaveBeenCalledWith(note, 'later', dueAt)
  } finally {
    await act(async () => root.unmount())
    jest.useRealTimers()
  }
})
