/** @jest-environment jsdom */
import { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import RemindersButton from '@/Reminders/RemindersButton'
import { downloadICS } from '@/Utils/ICS/downloadICS'
import { act, ReactNode } from 'react'
import { createRoot, Root } from 'react-dom/client'
import RemindersView from './RemindersView'

jest.mock('@/Utils/ICS/downloadICS', () => ({
  ...jest.requireActual('@/Utils/ICS/downloadICS'),
  downloadICS: jest.fn(),
}))
jest.mock('@/Components/StyledTooltip/StyledTooltip', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => children,
}))
jest.mock('@/Components/Popover/Popover', () => ({
  __esModule: true,
  default: ({ children, open, title }: { children: ReactNode; open: boolean; title: string }) =>
    open && (
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const dueAt = '2025-01-21T11:00:00.000Z'
const reminder = { id: 'renew', dueAt, message: 'Keep this text', recurrence: { frequency: 'weekly' } }
const note = { uuid: 'notes-id', title: 'Source note', getAppDomainValue: () => [reminder] }
let container: HTMLDivElement
let root: Root
let application: WebApplication

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  const unsubscribe = () => undefined
  application = {
    items: { getItems: () => [note], streamItems: () => unsubscribe },
    addEventObserver: () => unsubscribe,
    notesController: { removeNoteReminder: jest.fn().mockResolvedValue(undefined) },
  } as unknown as WebApplication
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

const click = async (label: string) => {
  await act(async () => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click())
}

it('keeps the combined page open during a language change and exports the original reminder data', async () => {
  await act(async () => root.render(<RemindersView id="reminder-pane" application={application} />))
  const overdue = container.querySelector('[aria-label="Overdue"]')!
  expect(overdue.textContent).toContain('Overdue ·')
  expect(overdue.textContent).toContain('Repeat interval: 1 week')

  const combined = Array.from(container.querySelectorAll('button')).find(
    (button) => button.textContent === 'Combined page',
  )!
  await act(async () => combined.click())
  expect(container.querySelector('pre')?.textContent).toContain('All reminders')
  await act(async () => changeLanguage('pt-PT'))
  expect(container.querySelector('pre')?.textContent).toContain('Todos os lembretes')
  expect(container.querySelector('pre')?.textContent).toContain('# Em atraso (1)')
  expect(container.querySelector('pre')?.textContent).toContain('Source note')
  expect(container.querySelector('pre')?.textContent).toContain('Keep this text')

  await click('Exportar todos os lembretes para .ics')
  expect(downloadICS).toHaveBeenCalledWith(
    [
      {
        uid: 'notes-id-renew@standard-red-notes',
        title: 'Source note',
        description: 'Keep this text',
        start: dueAt,
        recurrence: { frequency: 'weekly' },
      },
    ],
    expect.stringMatching(/^Lembretes-\d{4}-\d{2}-\d{2}\.ics$/),
  )
})

it('updates overdue and dismissal labels on the open floating reminder list', async () => {
  await act(async () => root.render(<RemindersButton application={application} />))
  expect(container.querySelector('[aria-label="Overdue reminders: 1"]')).not.toBeNull()
  await click('Reminders')
  expect(container.querySelector('[role="dialog"]')?.textContent).toContain('Overdue ·')
  await act(async () => changeLanguage('ja'))
  expect(container.querySelector('[role="dialog"][aria-label="リマインダー"]')).not.toBeNull()
  await act(async () => changeLanguage('pt-PT'))
  expect(container.querySelector('[role="dialog"][aria-label="Lembretes"]')?.textContent).toContain('Em atraso · há')
  expect(container.querySelector('[aria-label="Lembretes em atraso: 1"]')).not.toBeNull()
  await click('Dispensar lembrete')
  expect(application.notesController.removeNoteReminder).toHaveBeenCalledWith(note, 'renew')
})
