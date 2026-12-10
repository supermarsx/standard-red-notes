/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { downloadICS } from '@/Utils/ICS/downloadICS'
import { CalendarEditorIdentifier } from '../NoteView/CalendarEditor/CalendarEditor'
import { serializeCalendarDocument } from '../NoteView/CalendarEditor/CalendarDocument'
import CalendarAggregateView from './CalendarAggregateView'

jest.mock('@/Utils/ICS/downloadICS', () => ({
  ...jest.requireActual('@/Utils/ICS/downloadICS'),
  downloadICS: jest.fn(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const sourceDate = '2026-03-02'
const note = {
  uuid: 'calendar-note',
  title: '',
  editorIdentifier: CalendarEditorIdentifier,
  text: serializeCalendarDocument({
    version: 1,
    events: [
      { id: 'release', date: sourceDate, title: 'Release planning' },
      { id: 'untitled', date: sourceDate, title: '' },
      { id: 'review', date: sourceDate, title: 'Review' },
      { id: 'retro', date: sourceDate, title: 'Retrospective' },
    ],
  }),
}

it('reformats dates and controls in place, keeping the navigated month and selected day', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.useFakeTimers({ now: new Date(2026, 1, 7, 12) })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const getItems = jest.fn(() => [note])
  const application = {
    items: { getItems, streamItems: () => () => {} },
    addEventObserver: () => () => {},
  } as unknown as WebApplication

  try {
    await act(async () => root.render(<CalendarAggregateView application={application} id="calendar-test" />))
    expect(container.textContent).toContain('Calendar · February 2026')
    const nextMonth = container.querySelector<HTMLButtonElement>('button[aria-label="Next month"]')
    expect(nextMonth).not.toBeNull()
    act(() => nextMonth?.click())
    const selectedDay = Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')).find(
      (button) => button.querySelector('.sr-only')?.textContent === 'Monday, March 2, 2026',
    )
    expect(selectedDay).toBeDefined()
    const grid = selectedDay?.parentElement
    expect(grid?.firstElementChild?.querySelector('.sr-only')?.textContent).toBe('Sunday')
    act(() => selectedDay?.click())
    expect(selectedDay?.getAttribute('aria-pressed')).toBe('true')
    expect(container.textContent).toContain('+1 more')
    expect(container.querySelector('time')?.dateTime).toBe(sourceDate)
    expect(container.querySelector('time')?.textContent).toBe('Monday, March 2, 2026')

    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Calendário · março de 2026')
    expect(container.querySelector('time')?.dateTime).toBe(sourceDate)
    expect(container.querySelector('time')?.textContent).toBe('segunda-feira, 2 de março de 2026')
    expect(selectedDay?.getAttribute('aria-pressed')).toBe('true')
    expect(selectedDay?.querySelector('.sr-only')?.textContent).toBe('segunda-feira, 2 de março de 2026')
    expect(container.textContent).toContain('Release planning')
    expect(container.textContent).toContain('Evento sem título')
    expect(container.textContent).toContain('Nota sem título')
    expect(container.textContent).toContain('Mais 1')
    expect(nextMonth?.getAttribute('aria-label')).toBe('Mês seguinte')
    expect(nextMonth?.title).toBe('Mês seguinte')
    expect(getItems).toHaveBeenCalledTimes(1)

    const exportButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Exportar todos os eventos do calendário para .ics"]',
    )
    expect(exportButton).not.toBeNull()
    act(() => exportButton?.click())
    expect(downloadICS).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ title: 'Release planning', date: sourceDate })]),
      expect.stringMatching(/^Calendário-\d{4}-\d{2}-\d{2}\.ics$/),
    )

    await act(() => changeLanguage('en-GB'))
    expect(grid?.firstElementChild?.querySelector('.sr-only')?.textContent).toBe('Monday')
    expect(grid?.querySelector('button .sr-only')?.textContent).toBe('Monday, 23 February 2026')
    expect(selectedDay?.getAttribute('aria-pressed')).toBe('true')

    await act(() => changeLanguage('ar'))
    expect(document.documentElement.dir).toBe('rtl')
    expect(container.querySelector('time')?.dateTime).toBe(sourceDate)
    expect(container.querySelector('time')?.textContent).toBe(
      new Intl.DateTimeFormat('ar', { calendar: 'gregory', timeZone: 'UTC', dateStyle: 'full' }).format(
        new Date(`${sourceDate}T00:00:00Z`),
      ),
    )
    expect(selectedDay?.getAttribute('aria-pressed')).toBe('true')
    expect(getItems).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    jest.useRealTimers()
    await changeLanguage('en-US')
    container.remove()
  }
})
