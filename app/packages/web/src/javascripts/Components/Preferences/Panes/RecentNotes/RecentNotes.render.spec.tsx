/** @jest-environment jsdom */
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import RecentNotes from './RecentNotes'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  initializeI18n()
})

it('reformats open timestamps and relabels controls without mutating history during a language change', async () => {
  await changeLanguage('en-US')
  const now = new Date('2026-07-14T20:00:00Z').getTime()
  const clock = jest.spyOn(Date, 'now').mockReturnValue(now)
  const recent = now - 5 * 60_000
  const older = now - 10 * 24 * 60 * 60_000
  const state = {
    recordingEnabled: true,
    historyLimit: 25,
    resolvedNotes: [
      { uuid: 'local-item', openedAt: recent, note: { title: 'Untouched note title' } },
      { uuid: 'unavailable-item', openedAt: older },
    ],
    clear: jest.fn(),
    setHistoryLimit: jest.fn(),
  }
  const openNote = jest.fn()
  const closePreferences = jest.fn()
  const application = {
    recentNotesState: state,
    itemListController: { openNote },
    preferencesController: { closePreferences },
  } as unknown as WebApplication
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  try {
    await act(async () => root.render(<RecentNotes application={application} />))
    const limit = container.querySelector('select')!
    const note = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Untouched note title'),
    )!
    const unavailableNote = container.querySelector<HTMLButtonElement>('button[title].cursor-default')!
    expect(note.title).toBe('open this note')
    expect(note.disabled).toBe(false)
    expect(unavailableNote.title).toBe('this note is no longer available')
    expect(unavailableNote.disabled).toBe(true)
    expect(limit.value).toBe('25')
    expect(limit.selectedOptions[0].textContent).toBe('25 notes')
    expect(container.textContent).toContain(new Intl.DateTimeFormat('en-US').format(older))

    await act(async () => changeLanguage('pt-PT'))
    expect(note.title).toBe('Abrir esta nota')
    expect(unavailableNote.title).toBe('Esta nota já não está disponível')
    expect(limit.value).toBe('25')
    expect(limit.selectedOptions[0].textContent).toBe('25 notas')
    expect(container.textContent).toContain('Histórico (2)')
    expect(container.textContent).toContain('Nota indisponível')
    expect(container.textContent).toContain(new Intl.DateTimeFormat('pt-PT').format(older))
    expect(container.textContent).toContain(
      new Intl.RelativeTimeFormat('pt-PT', { style: 'short', numeric: 'auto' }).format(-5, 'minute'),
    )
    expect(state.clear).not.toHaveBeenCalled()
    expect(state.setHistoryLimit).not.toHaveBeenCalled()

    await act(async () => note.click())
    expect(openNote).toHaveBeenCalledWith('local-item')
    expect(closePreferences).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    clock.mockRestore()
  }
})
