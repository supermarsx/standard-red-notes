/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { SUPPORTED_LOCALE_CODES } from '@/Internationalization/Locales'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import TemplatesView from './TemplatesView'

const mockPresent = jest.fn()
jest.mock('../Panes/ResponsivePaneProvider', () => ({
  useResponsiveAppPane: () => ({ presentPane: mockPresent }),
}))
jest.mock('@/Components/Icon/Icon', () => () => null)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('retains the focused template, query and note identity as the interface language changes', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const note = {
    uuid: 'first',
    title: 'Release plan',
    preview_plain: 'Weekly checklist',
    getAppDomainValue: () => true,
  }
  const unnamed = { ...note, uuid: 'second', title: '', preview_plain: '' }
  const closeViewTab = jest.fn()
  const getItems = jest.fn(() => [note, unnamed])
  const selectItemUsingInstance = jest.fn().mockResolvedValue({ didSelect: true })
  const createNoteFromTemplate = jest
    .fn()
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValue({ uuid: 'new' })
  const application = {
    items: { getItems, streamItems: () => () => {} },
    addEventObserver: () => () => {},
    paneController: { closeViewTab },
    itemListController: { selectItemUsingInstance },
    notesController: { createNoteFromTemplate },
  } as unknown as WebApplication
  const search = (input: HTMLInputElement, value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  try {
    await act(async () => root.render(<TemplatesView id="templates" application={application} />))
    const field = container.querySelector<HTMLInputElement>('input')!
    search(field, 'weekly')
    const [edit, create] = container.querySelectorAll<HTMLButtonElement>('li button')
    edit.focus()
    for (const locale of SUPPORTED_LOCALE_CODES) {
      await act(async () => changeLanguage(locale))
      expect(document.activeElement).toBe(edit)
      expect(field.value).toBe('weekly')
      expect(field.placeholder).toBe(i18n.getResource(locale, 'notes', 'templatesSearch'))
      expect(edit.getAttribute('aria-label')).toBe(i18n.t('notes:templatesEdit', { title: note.title }))
      expect(create.textContent).toContain(i18n.t('editor:assistantNewNote'))
      expect(container.textContent).toContain(note.preview_plain)
    }
    expect(getItems).toHaveBeenCalledTimes(1)
    expect(createNoteFromTemplate).not.toHaveBeenCalled()
    await act(async () => edit.click())
    expect(selectItemUsingInstance).toHaveBeenCalledWith(note, true)
    expect(mockPresent).toHaveBeenCalledWith(AppPaneId.Editor)
    await act(async () => create.click())
    expect(container.querySelector('[role=alert]')?.textContent).toBe(i18n.t('notes:templatesCreateError'))
    await act(async () => changeLanguage('pt-PT'))
    expect(container.querySelector('[role=alert]')?.textContent).toBe(
      'Não foi possível concluir a criação da nota a partir deste modelo.',
    )
    await act(async () => create.click())
    expect(createNoteFromTemplate).toHaveBeenLastCalledWith(note)
    expect(container.querySelector('[role=alert]')).toBeNull()
    search(field, 'nota sem título')
    expect(container.querySelectorAll('li')).toHaveLength(1)
    expect(unnamed.title).toBe('')
    await act(async () => container.querySelector<HTMLButtonElement>('li button')!.click())
    expect(selectItemUsingInstance).toHaveBeenLastCalledWith(unnamed, true)
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Fechar modelos"]')!.click())
    expect(closeViewTab).toHaveBeenCalledWith(AppPaneId.Templates)
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
