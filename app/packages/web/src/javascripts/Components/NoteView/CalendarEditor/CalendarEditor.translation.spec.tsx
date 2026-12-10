/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { downloadICS } from '@/Utils/ICS/downloadICS'
import ListItemNotePreviewText from '../../ContentListView/ListItemNotePreviewText'
import { CalendarEditor, CalendarEditorIdentifier } from './CalendarEditor'
import { serializeCalendarDocument } from './CalendarDocument'

jest.mock('@/Components/Icon/Icon', () => () => null)
jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => ({ navigationController: { requiresNotePasscode: () => false } }),
}))
jest.mock('@/Utils/ICS/downloadICS', () => ({
  ...jest.requireActual('@/Utils/ICS/downloadICS'),
  downloadICS: jest.fn(),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('reformats dates, times, actions and saved previews in place without rewriting the note', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.useFakeTimers({ now: new Date(2026, 2, 2, 12) })
  const date = '2026-03-02'
  const text = serializeCalendarDocument({
    version: 1,
    events: [
      {
        id: 'release',
        date,
        title: 'Release planning',
        allDay: false,
        start: new Date(2026, 2, 2, 15, 30).toISOString(),
        recurrence: { freq: 'weekly', interval: 2 },
      },
      { id: 'draft', date, title: '' },
    ],
  })
  const item = {
    uuid: 'calendar-note',
    title: 'Roadmap',
    locked: false,
    editorIdentifier: CalendarEditorIdentifier,
    preview_plain: 'Calendar: 2 events',
    text,
  }
  const controller = {
    item,
    registerEditorFlush: () => () => undefined,
    saveAndAwaitLocalPropagation: jest.fn(),
    addNoteInnerValueChangeObserver: () => () => undefined,
  }
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  try {
    await act(() =>
      root.render(
        <>
          <CalendarEditor application={{} as never} controller={controller as never} />
          <div data-preview>
            <ListItemNotePreviewText hidePreview={false} item={item as never} />
          </div>
        </>,
      ),
    )
    expect(container.textContent).toContain('March 2026')
    expect(container.textContent).toContain('3:30 PM Release planning')
    const day = container.querySelector<HTMLButtonElement>('[aria-current="date"]')!
    expect(day.querySelector('.sr-only')?.textContent).toBe('Monday, March 2, 2026')
    const grid = day.parentElement!
    expect(grid.firstElementChild?.querySelector('.sr-only')?.textContent).toBe('Sunday')
    expect(grid.querySelector('button .sr-only')?.textContent).toBe('Sunday, March 1, 2026')
    act(() => day.click())
    const eventTitle = container.querySelector<HTMLInputElement>('input[placeholder="Event title"]')!
    eventTitle.focus()
    const interval = container.querySelector<HTMLInputElement>('input[type="number"]')!
    expect(interval.closest('label')?.textContent).toBe('Repeat interval (weeks)')
    expect(interval.value).toBe('2')

    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('março de 2026')
    expect(container.textContent).toContain('15:30 Release planning')
    expect(container.textContent).toContain('Adicionar evento')
    expect(container.textContent).toContain('Evento sem título')
    expect(container.querySelector('time')?.dateTime).toBe(date)
    expect(container.querySelector('time')?.textContent).toBe('segunda-feira, 2 de março de 2026')
    expect(day.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(eventTitle)
    expect(eventTitle.getAttribute('aria-label')).toBe('Título do evento')
    expect(eventTitle.value).toBe('Release planning')
    expect(container.querySelector('input[type="time"]')?.getAttribute('lang')).toBe('pt-PT')
    expect(container.querySelector('[data-preview]')?.textContent).toBe('Eventos do calendário: 2')
    expect(container.querySelector('option[value="weekly"]')?.textContent).toBe('Semanalmente')
    expect(interval.closest('label')?.textContent).toBe('Intervalo de repetição (semanas)')
    expect(interval.value).toBe('2')
    expect(container.querySelector('button[aria-label="Definir cor: Vermelho"]')).not.toBeNull()
    expect(controller.saveAndAwaitLocalPropagation).not.toHaveBeenCalled()

    const exportButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Exportar os eventos deste calendário para .ics"]',
    )!
    act(() => exportButton.click())
    expect(downloadICS).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ title: 'Release planning', description: 'De: Roadmap' }),
        expect.objectContaining({ title: 'Evento sem título', date }),
      ]),
      expect.stringMatching(/^Roadmap-\d{4}-\d{2}-\d{2}\.ics$/),
    )

    await act(() => changeLanguage('ar'))
    expect(document.documentElement.dir).toBe('rtl')
    const firstDate = new Date('2026-02-28T00:00:00Z')
    expect(grid.firstElementChild?.querySelector('.sr-only')?.textContent).toBe(
      new Intl.DateTimeFormat('ar', { weekday: 'long', timeZone: 'UTC' }).format(firstDate),
    )
    expect(grid.querySelector('button .sr-only')?.textContent).toBe(
      new Intl.DateTimeFormat('ar', { calendar: 'gregory', dateStyle: 'full', timeZone: 'UTC' }).format(firstDate),
    )
    expect(day.getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('time')?.dateTime).toBe(date)
    expect(container.textContent).toContain('إضافة حدث')
    expect(controller.saveAndAwaitLocalPropagation).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    jest.useRealTimers()
    await changeLanguage('en-US')
    container.remove()
  }
})
