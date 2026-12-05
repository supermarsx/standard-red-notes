/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { addToast, ToastType } from '@standardnotes/toast'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import {
  DEFAULT_TODO_CALENDAR_PUBLICATION,
  TODO_CALENDAR_PUBLICATION_PREF_KEY,
} from '@/Components/TodoAggregate/todoCalendarPublication'
import CalDavDueDateEvents from './CalDavDueDateEvents'

jest.mock('@standardnotes/toast', () => ({ addToast: jest.fn(), ToastType: { Error: 'error', Success: 'success' } }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('retains the calendar name, unsaved input, scope and wire values across locale changes', async () => {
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
  const savePreference = jest.fn().mockResolvedValue(undefined)
  const application = {
    legacyApi: { getCaldavProjection: getProjection, putCaldavProjection: putProjection, listCaldavTodos },
    items: { getDisplayableNotes: () => [] },
    getPreference: () => ({ ...DEFAULT_TODO_CALENDAR_PUBLICATION, scope: 'notes', noteUuids: ['note-123'] }),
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
    expect(container.querySelector('em')?.textContent).toBe('Task Due Dates')
    const zone = container.querySelector<HTMLInputElement>('input[placeholder="e.g. Europe/Berlin"]')!
    const mode = select('auto')
    const scope = select('notes')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(zone, 'Asia/Tokyo')
      zone.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Mostrar as datas de vencimento das tarefas como eventos')
    expect(container.querySelector('em')?.textContent).toBe('Task Due Dates')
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
      expect.objectContaining({ scope: 'notes', version: 1, noteUuids: ['note-123'], includeCompleted: true }),
    )
    await act(async () => button('Publicar agora os prazos das tarefas').click())
    expect(listCaldavTodos).toHaveBeenCalledTimes(1)
    await act(() => changeLanguage('en-US'))
    expect(button('Publishing…')).toBeDefined()
    await act(async () => finishPublish({ data: { todos: [] } }))
    expect(onPublished).toHaveBeenCalledTimes(1)
    expect(addToast).toHaveBeenCalledWith({ type: ToastType.Success, message: 'Due dates published: 0. Removed: 0.' })
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
