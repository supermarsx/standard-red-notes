import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import ListItemNotePreviewText from '@/Components/ContentListView/ListItemNotePreviewText'
import { TimelineEditorIdentifier } from '@/Constants/StructuredNoteEditors'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import {
  ContentType,
  DecryptedPayload,
  FillItemContent,
  NoteContent,
  PayloadSource,
  PayloadTimestampDefaults,
  SNNote,
} from '@standardrednotes/snjs'
import type { NoteViewController } from '../Controller/NoteViewController'
import { parseTimelineDocument, serializeTimelineDocument, TIMELINE_DOCUMENT_VERSION } from './TimelineDocument'
import { TimelineEditor } from './TimelineEditor'

jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => ({ navigationController: { requiresNotePasscode: () => false } }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relocalizes the editor and saved preview without rewriting civil dates or existing labels', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const item = { id: 'existing', label: 'Project Delta', start: '2026-03-04', end: '2026-03-06', color: '#ef4444' }
  const savedTimeline = new SNNote(
    new DecryptedPayload<NoteContent>(
      {
        uuid: 'local-timeline',
        content_type: ContentType.TYPES.Note,
        content: FillItemContent<NoteContent>({
          title: 'Saved timeline',
          text: serializeTimelineDocument({ version: TIMELINE_DOCUMENT_VERSION, title: '', items: [item] }),
          editorIdentifier: TimelineEditorIdentifier,
          preview_plain: 'Timeline: 1 item',
        }),
        ...PayloadTimestampDefaults(),
      },
      PayloadSource.Constructor,
    ),
  )
  const saveAndAwaitLocalPropagation = jest.fn<Promise<void>, [{ text: string }]>().mockResolvedValue(undefined)
  let flush = () => {}
  const controller = {
    item: savedTimeline,
    addNoteInnerValueChangeObserver: () => () => undefined,
    registerEditorFlush(callback: () => void) {
      flush = callback
      return () => undefined
    },
    saveAndAwaitLocalPropagation,
  } as unknown as NoteViewController
  const button = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  const bar = () => container.querySelector('div[role="img"][title]')

  try {
    await act(async () =>
      root.render(
        <>
          <div data-timeline-preview>
            <ListItemNotePreviewText item={savedTimeline} hidePreview={false} />
          </div>
          <TimelineEditor controller={controller} application={{} as WebApplication} />
        </>,
      ),
    )
    expect(container.querySelector('[data-timeline-preview]')?.textContent).toBe('Timeline · 1 item')
    expect(button('Delete item')).not.toBeNull()
    const englishRange = bar()?.getAttribute('title')

    await act(() => changeLanguage('fr'))
    expect(container.querySelector('[data-timeline-preview]')?.textContent).toContain('1 élément')
    expect(container.textContent).toContain('Project Delta')
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Date de début"]')?.value).toBe(item.start)
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Date de fin"]')?.value).toBe(item.end)
    const frenchRange = bar()?.getAttribute('title')
    expect(frenchRange).toContain('mars')
    expect(frenchRange).not.toBe(englishRange)
    expect(bar()?.getAttribute('aria-label')).toBe(frenchRange)
    expect(button('Retirer la couleur Rouge')).not.toBeNull()
    expect(saveAndAwaitLocalPropagation).not.toHaveBeenCalled()

    const addItem = button('Ajouter un élément')
    expect(addItem).not.toBeNull()
    act(() => addItem?.click())
    act(flush)
    const [saved] = saveAndAwaitLocalPropagation.mock.calls[0]
    const labels = parseTimelineDocument(saved.text).document.items.map(({ label }) => label)
    expect(labels).toEqual(['Project Delta', 'Nouvel élément'])

    await act(() => changeLanguage('ar'))
    expect(button('إضافة عنصر')).not.toBeNull()
    expect(container.querySelector<HTMLInputElement>('input[aria-label="تاريخ البدء"]')?.value).toBe(item.start)
    expect(saveAndAwaitLocalPropagation).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
