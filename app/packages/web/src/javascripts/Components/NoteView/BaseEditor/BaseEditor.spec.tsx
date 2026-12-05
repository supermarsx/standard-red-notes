/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { BaseEditorIdentifier } from '@/Constants/StructuredNoteEditors'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ListItemNotePreviewText from '../../ContentListView/ListItemNotePreviewText'
import { BaseEditor } from './BaseEditor'
import { parseBaseDocument } from './BaseDocument'

jest.mock('@/Components/Icon/Icon', () => () => null)
jest.mock('@/Components/Panes/ResponsivePaneProvider', () => ({
  useResponsiveAppPane: () => ({ presentPane: jest.fn() }),
}))
jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => ({ navigationController: { requiresNotePasscode: () => false } }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels an open, edited filter and its saved preview while keeping source values and column identities', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  let flush = () => {}
  const save = jest.fn()
  const columns = [
    { id: 'name', kind: 'builtin', property: 'title' },
    { id: 'owner', kind: 'parsed', key: 'owner', label: 'Assigned person' },
    { id: 'pin', kind: 'builtin', property: 'pinned' },
    { id: 'date', kind: 'builtin', property: 'updatedAt' },
  ]
  const controller = {
    item: {
      uuid: 'base',
      text: JSON.stringify({
        columns,
        filters: [{ id: 'filter', target: 'title', operator: 'contains', value: '' }],
        sort: { columnId: 'owner', dir: 'desc' },
      }),
    },
    registerEditorFlush(callback: () => void) {
      flush = callback
      return () => undefined
    },
    saveAndAwaitLocalPropagation: save,
    addNoteInnerValueChangeObserver: () => () => undefined,
  }
  const updatedAt = new Date('2026-03-19T15:32:18Z')
  const notes = [
    { uuid: 'one', title: 'Release notes', text: 'owner:: Ana', pinned: true, userModifiedDate: updatedAt },
    { uuid: 'two', title: 'Book list', text: 'owner:: Alex', pinned: false, userModifiedDate: updatedAt },
  ]
  const items = {
    getDisplayableNotes: jest.fn(() => notes),
    getSortedTagsForItem: () => [],
    getDisplayableTags: () => [],
    getItems: () => [],
    streamItems: () => () => undefined,
  }
  const item = { editorIdentifier: BaseEditorIdentifier, preview_plain: 'Base: 4 columns, 1 filters' }
  const preview = (id: string) => container.querySelector(`[data-preview="${id}"]`)?.textContent
  const header = () => [...container.querySelectorAll('th')].map((element) => element.textContent)
  try {
    await act(() =>
      root.render(
        <>
          <BaseEditor application={{ items } as never} controller={controller as never} />
          <div data-preview="base">
            <ListItemNotePreviewText hidePreview={false} item={item as never} />
          </div>
          <div data-preview="plain">
            <ListItemNotePreviewText hidePreview={false} item={{ ...item, editorIdentifier: undefined } as never} />
          </div>
          <div data-preview="protected">
            <ListItemNotePreviewText hidePreview={false} item={{ ...item, protected: true } as never} />
          </div>
        </>,
      ),
    )
    expect(header()).toEqual(['Title', 'Assigned person', 'Pinned', 'Modified'])
    await act(() => container.querySelector<HTMLButtonElement>('[aria-label="Configure base"]')!.click())
    const filter = container.querySelector<HTMLInputElement>('[aria-label="Filter value"]')!
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(filter, 'Release')
      filter.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1)
    const resolutions = items.getDisplayableNotes.mock.calls.length
    const saves = save.mock.calls.length
    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('[aria-label="Valor do filtro"]')).toBe(filter)
    expect(filter.value).toBe('Release')
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Operador do filtro"]')?.value).toBe('contains')
    expect(header()).toContain('Assigned person')
    expect(container.querySelector('tbody')?.textContent).toContain('Release notesAnaSim')
    expect(container.querySelector('tbody')?.textContent).toContain(
      new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'medium' }).format(updatedAt),
    )
    expect(preview('base')).toBe('Base de dados · Colunas: 4 · Filtros: 1')
    expect(preview('plain')).toBe(item.preview_plain)
    expect(preview('protected')).toBe('')
    expect(items.getDisplayableNotes).toHaveBeenCalledTimes(resolutions)
    expect(save).toHaveBeenCalledTimes(saves)
    flush()
    const saved = save.mock.calls[0][0]
    expect(parseBaseDocument(saved.text).document).toMatchObject({
      columns,
      filters: [{ id: 'filter', target: 'title', operator: 'contains', value: 'Release' }],
      sort: { columnId: 'owner', dir: 'desc' },
    })
    expect(saved.previews.previewPlain).toBe(item.preview_plain)
  } finally {
    await act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
