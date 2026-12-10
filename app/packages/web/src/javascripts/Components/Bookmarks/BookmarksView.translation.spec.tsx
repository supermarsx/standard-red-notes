/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import BookmarksView from './BookmarksView'

jest.mock('../Panes/ResponsivePaneProvider', () => ({
  useResponsiveAppPane: () => ({ presentPane: jest.fn() }),
}))
jest.mock('@/Components/Icon/IconPicker', () => () => null)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const createdAt = '2026-03-02T12:00:00.000Z'
const originalLabel = 'Release plan'

const enterText = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('preserves the query, selected bookmark and draft on a live language switch', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const note = {
    uuid: 'first-note',
    title: '',
    getAppDomainValue: () => [
      { id: 'release', label: originalLabel, createdAt, anchor: { kind: 'plain', offset: 1, snippet: 'text' } },
      { id: 'weekly', label: 'Weekly notes', createdAt, anchor: { kind: 'super', bookmarkId: 'weekly' } },
    ],
  }
  const getItems = jest.fn(() => [note])
  const updateNoteBookmark = jest.fn()
  const removeNoteBookmark = jest.fn().mockRejectedValue(new Error('Save failed'))
  const application = {
    items: { getItems, findItem: () => note, streamItems: () => () => {} },
    notesController: { updateNoteBookmark, removeNoteBookmark },
    addEventObserver: () => () => {},
  } as unknown as WebApplication

  try {
    await act(async () => root.render(<BookmarksView application={application} id="test-bookmarks" />))
    const search = container.querySelector<HTMLInputElement>('input[aria-label="Search bookmarks"]')!
    enterText(search, 'release')
    expect(container.textContent).not.toContain('Weekly notes')
    const selected = container.querySelector<HTMLButtonElement>('button[aria-pressed]')!
    act(() => selected.click())
    const rename = container.querySelector<HTMLInputElement>('label[for] + input')!
    expect(rename.value).toBe(originalLabel)
    enterText(rename, 'Uncommitted title')
    expect(container.querySelector('time')?.dateTime).toBe(createdAt)

    await act(() => changeLanguage('pt-PT'))
    expect(search.value).toBe('release')
    expect(search.placeholder).toBe('Pesquisar marcadores')
    expect(selected.getAttribute('aria-pressed')).toBe('true')
    expect(selected.title).toBe('Clique para gerir, faça duplo clique para ir para o ponto marcado')
    expect(rename.value).toBe('Uncommitted title')
    expect(container.textContent).toContain(originalLabel)
    expect(container.textContent).toContain('Em Nota sem título')
    expect(container.querySelector('time')?.dateTime).toBe(createdAt)
    expect(container.querySelector('time')?.textContent).toBe(
      new Intl.DateTimeFormat('pt-PT', { dateStyle: 'medium' }).format(new Date(createdAt)),
    )
    expect(getItems).toHaveBeenCalledTimes(1)
    expect(updateNoteBookmark).not.toHaveBeenCalled()

    const remove = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Eliminar marcador',
    )
    expect(remove).toBeDefined()
    await act(async () => remove?.click())
    expect(removeNoteBookmark).toHaveBeenCalledWith(note, 'release')
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Não foi possível eliminar o marcador.')
    await act(() => changeLanguage('fr'))
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Impossible de supprimer le signet.')
    expect(selected.getAttribute('aria-pressed')).toBe('true')
    expect(rename.value).toBe('Uncommitted title')
    expect(container.textContent).toContain('Dans Note sans titre')

    enterText(search, 'note sans titre')
    expect(container.textContent).toContain('Weekly notes')
    enterText(search, 'untitled')
    expect(container.textContent).not.toContain('Weekly notes')
  } finally {
    act(() => root.unmount())
    await changeLanguage('en-US')
    container.remove()
  }
})
