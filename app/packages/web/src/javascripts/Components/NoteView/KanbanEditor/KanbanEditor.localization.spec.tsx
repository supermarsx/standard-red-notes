import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { KanbanEditorIdentifier } from '@/Constants/StructuredNoteEditors'
import ListItemNotePreviewText from '../../ContentListView/ListItemNotePreviewText'
import type { NoteViewController } from '../Controller/NoteViewController'
import { createEmptyKanbanDocument, parseKanbanDocument, serializeKanbanDocument } from './KanbanDocument'
import { initializeKanbanNoteText, KanbanEditor } from './KanbanEditor'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => ({ navigationController: { requiresNotePasscode: () => false } }),
}))

const mountKanban = async (text: string, preview?: string) => {
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  let flush = () => {}
  const save = jest
    .fn<Promise<void>, Parameters<NoteViewController['saveAndAwaitLocalPropagation']>>()
    .mockResolvedValue(undefined)
  const controller = {
    item: { uuid: 'test-kanban', text, locked: false },
    registerEditorFlush: (callback: () => void) => {
      flush = callback
      return () => {}
    },
    addNoteInnerValueChangeObserver: () => () => {},
    saveAndAwaitLocalPropagation: save,
  } as unknown as NoteViewController
  const note = { editorIdentifier: KanbanEditorIdentifier, preview_plain: preview }
  await act(() =>
    root.render(
      <>
        <KanbanEditor application={{} as WebApplication} controller={controller} />
        {preview && (
          <div data-kanban-preview>
            <ListItemNotePreviewText hidePreview={false} item={note as never} />
          </div>
        )}
      </>,
    ),
  )
  return {
    container,
    save,
    flush: () => act(() => flush()),
    dispose: () => {
      act(() => root.unmount())
      container.remove()
    },
  }
}

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

afterEach(async () => {
  await changeLanguage('en-US')
})

it('updates board actions and counts in place while preserving card content and focus', async () => {
  const board = createEmptyKanbanDocument()
  board.columns = [{ id: 'todo', title: 'Customer requests', cards: [{ id: 'request', text: 'Send the draft' }] }]
  const legacyPreview = 'Kanban: 1 columns, 1 card'
  const { container, dispose, save, flush } = await mountKanban(serializeKanbanDocument(board), legacyPreview)
  try {
    const card = container.querySelector('textarea')
    act(() => card?.focus())
    expect(container.textContent).toContain('1 column · 1 card')
    const preview = container.querySelector('[data-kanban-preview]')
    expect(preview?.textContent).toBe('Kanban Board: 1 column, 1 card')
    expect(card?.getAttribute('aria-label')).toBe('Card text')

    await act(() => changeLanguage('ar'))
    const formatNumber = new Intl.NumberFormat('ar')
    const one = formatNumber.format(1)
    expect(container.textContent).toContain(`عدد الأعمدة: ${one} · عدد البطاقات: ${one}`)
    expect(preview?.textContent).toBe(`لوحة كانبان، عدد الأعمدة: ${one}، عدد البطاقات: ${one}`)
    expect(card?.getAttribute('aria-label')).toBe('نص البطاقة')
    expect(card?.value).toBe('Send the draft')
    expect(document.activeElement).toBe(card)
    expect(save).not.toHaveBeenCalled()

    const addColumn = container.querySelector<HTMLButtonElement>('[aria-label="إضافة عمود"]')
    expect(addColumn?.title).toBe('إضافة عمود')
    act(() => addColumn?.click())
    await flush()
    const params = save.mock.calls[0][0]
    expect(parseKanbanDocument(params.text).document.columns.map((column) => column.title)).toEqual([
      'Customer requests',
      'عمود جديد',
    ])
    expect(params.previews?.previewPlain).toBe('Kanban: 2 columns, 1 card')
  } finally {
    dispose()
  }
})

it('uses the active language in new starter columns and leaves recovered text alone until an edit', async () => {
  await changeLanguage('pt-PT')
  const columns = parseKanbanDocument(initializeKanbanNoteText()).document.columns
  expect(columns.map((column) => column.title)).toEqual(['Por fazer', 'Em curso', 'Concluído'])
  const { container, dispose, save } = await mountKanban('Original unrecognised text')
  try {
    expect(container.textContent).toContain('O texto original é mantido até editar o novo quadro.')
    await act(() => changeLanguage('en-GB'))
    expect(container.textContent).toContain('Add a column to start organising cards.')
    expect(save).not.toHaveBeenCalled()
  } finally {
    dispose()
  }
})
