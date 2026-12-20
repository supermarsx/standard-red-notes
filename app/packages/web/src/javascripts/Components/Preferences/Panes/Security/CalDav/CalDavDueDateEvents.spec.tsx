/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { toastStore, ToastType } from '@standardrednotes/toast'
import { NoteType } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import {
  DEFAULT_TODO_CALENDAR_PUBLICATION,
  TODO_CALENDAR_PUBLICATION_PREF_KEY,
} from '@/Components/TodoAggregate/todoCalendarPublication'
import { superChecklistNoteText } from '@/Components/TodoAggregate/todoLexicalFixture'
import CalDavDueDateEvents from './CalDavDueDateEvents'

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('translates calendar guidance and preserves unsaved input, scope and wire values across locale changes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  let finishPublish: (value: { data: { todos: [] } }) => void = () => undefined
  const getProjection = jest.fn().mockResolvedValue({ data: { projection: { timeZone: 'Europe/Berlin' } } })
  const putProjection = jest.fn(async (projection) => ({ data: { projection } }))
  const listCaldavTodos = jest.fn(
    () =>
      new Promise((resolve) => {
        finishPublish = resolve
      }),
  )
  const publishCaldavTodo = jest.fn().mockResolvedValue({ data: {} })
  const noteUuids = ['note-123', 'note-456']
  const notes = [
    { uuid: noteUuids[0], title: 'Planos & listas', summary: 'Buy tea' },
    { uuid: noteUuids[1], title: '', summary: 'Book tickets' },
  ].map(({ uuid, title, summary }) => ({
    uuid,
    title,
    noteType: NoteType.Super,
    trashed: false,
    text: superChecklistNoteText([{ text: summary }], {
      stateFor: () => ({ srnChecklistSchedule: { version: 1, dueAt: '2026-12-15T12:00:00.000Z' } }),
    }),
  }))
  const savePreference = jest.fn().mockResolvedValue(undefined)
  const application = {
    legacyApi: {
      getCaldavProjection: getProjection,
      putCaldavProjection: putProjection,
      listCaldavTodos,
      publishCaldavTodo,
    },
    items: { getDisplayableNotes: () => notes, getSortedTagsForItem: () => [] },
    getPreference: () => ({ ...DEFAULT_TODO_CALENDAR_PUBLICATION, scope: 'notes', noteUuids }),
    setPreference: savePreference,
  } as unknown as WebApplication
  const onPublished = jest.fn()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!
  const select = (value: string) => [...container.querySelectorAll('select')].find((item) => item.value === value)!
  try {
    await act(async () =>
      root.render(<CalDavDueDateEvents application={application} canWrite onPublished={onPublished} />),
    )
    expect(container.textContent).toContain('events in a separate calendar')
    expect(container.textContent).toContain('Maximum tasks per run (1–1,000)')
    const zone = container.querySelector<HTMLInputElement>('input[placeholder="e.g. Europe/Berlin"]')!
    const mode = select('auto')
    const scope = select('notes')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(zone, 'Asia/Tokyo')
      zone.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Mostrar as datas de vencimento das tarefas como eventos')
    expect(container.textContent).toContain('eventos num calendário separado')
    expect(select('auto')).toBe(mode)
    expect(scope.selectedOptions[0].textContent).toBe('Apenas tarefas nas notas selecionadas')
    expect(container.querySelector('input[placeholder="Por ex., Europe/Lisbon"]')).toBe(zone)
    expect(zone.value).toBe('Asia/Tokyo')
    expect(getProjection).toHaveBeenCalledTimes(1)
    expect(putProjection).not.toHaveBeenCalled()
    expect(savePreference).not.toHaveBeenCalled()

    await act(async () => button('Aplicar fuso horário').click())
    expect(putProjection).toHaveBeenCalledWith(
      expect.objectContaining({ timeZone: 'Asia/Tokyo', allDay: 'auto', anchor: 'end' }),
    )
    const completed = container.querySelector<HTMLInputElement>('input[aria-label="Incluir tarefas concluídas"]')!
    await act(async () => completed.click())
    expect(savePreference).toHaveBeenCalledWith(
      TODO_CALENDAR_PUBLICATION_PREF_KEY,
      expect.objectContaining({ scope: 'notes', version: 1, noteUuids, includeCompleted: true }),
    )
    await act(async () => button('Publicar agora os prazos das tarefas').click())
    expect(listCaldavTodos).toHaveBeenCalledTimes(1)
    await act(() => changeLanguage('en-US'))
    expect(button('Publishing…')).toBeDefined()
    await act(async () => finishPublish({ data: { todos: [] } }))
    expect(onPublished).toHaveBeenCalledTimes(1)
    expect(publishCaldavTodo).toHaveBeenCalledTimes(2)
    expect(publishCaldavTodo).toHaveBeenCalledWith(
      expect.objectContaining({
        summary: 'Buy tea',
        description: 'Tarefa da nota «Planos & listas» no Standard Red Notes.',
      }),
    )
    expect(publishCaldavTodo).toHaveBeenCalledWith(
      expect.objectContaining({
        summary: 'Book tickets',
        description: 'Tarefa da nota «Sem título» no Standard Red Notes.',
      }),
    )
    const [notice] = toastStore.get()
    expect(notice).toMatchObject({ type: ToastType.Success, message: 'Due dates published: 2. Removed: 0.' })
    await act(() => changeLanguage('fr'))
    expect(container.textContent).toContain(
      `Nombre maximal de tâches par publication (1–${new Intl.NumberFormat('fr').format(1000)})`,
    )
    expect(toastStore.get()).toEqual([
      expect.objectContaining({ id: notice.id, message: 'Échéances publiées : 2. Échéances retirées : 0.' }),
    ])
    expect(publishCaldavTodo).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    toastStore.set([])
    await changeLanguage('en-US')
  }
})
