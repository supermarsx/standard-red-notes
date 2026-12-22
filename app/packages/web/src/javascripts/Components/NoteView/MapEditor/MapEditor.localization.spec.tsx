import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import ListItemNotePreviewText from '@/Components/ContentListView/ListItemNotePreviewText'
import { MapEditorIdentifier } from '@/Constants/StructuredNoteEditors'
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
import { MapEditor } from './MapEditor'
import { parseMapDocument } from './MapDocument'

jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => ({ navigationController: { requiresNotePasscode: () => false } }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relocalizes the open map and creates sample labels in the selected language without rewriting existing labels', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const savedMap = new SNNote(
    new DecryptedPayload<NoteContent>(
      {
        uuid: 'saved-map',
        content_type: ContentType.TYPES.Note,
        content: FillItemContent<NoteContent>({
          title: 'Saved map',
          text: '',
          editorIdentifier: MapEditorIdentifier,
          preview_plain: 'Map: 1 node, 0 links',
        }),
        ...PayloadTimestampDefaults(),
      },
      PayloadSource.Constructor,
    ),
  )
  const saveAndAwaitLocalPropagation = jest.fn<Promise<void>, [{ text: string }]>().mockResolvedValue(undefined)
  let flush = () => {}
  const controller = {
    item: { uuid: 'local-map', text: 'Original plain text', locked: false },
    addNoteInnerValueChangeObserver: () => () => undefined,
    registerEditorFlush(callback: () => void) {
      flush = callback
      return () => undefined
    },
    saveAndAwaitLocalPropagation,
  } as unknown as NoteViewController
  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find(
      (item) => item.textContent?.trim() === label || item.getAttribute('aria-label') === label,
    )

  try {
    await act(async () =>
      root.render(
        <>
          <div data-map-preview>
            <ListItemNotePreviewText item={savedMap} hidePreview={false} />
          </div>
          <MapEditor controller={controller} application={{} as WebApplication} />
        </>,
      ),
    )
    expect(container.textContent).toContain('Empty map')
    expect(container.textContent).toContain('Its original text is kept')
    expect(button('Reset view')).toBeDefined()
    expect(container.querySelector('[data-map-preview]')?.textContent).toContain('1 node · 0 links')

    await act(() => changeLanguage('fr'))
    expect(container.textContent).toContain('Carte vide')
    expect(container.textContent).toContain('Le texte d’origine est conservé')
    expect(button('Réinitialiser la vue')).toBeDefined()
    expect(container.querySelector('[data-map-preview]')?.textContent).toContain('1 nœud')
    expect(saveAndAwaitLocalPropagation).not.toHaveBeenCalled()

    const template = button('Carte mentale')
    expect(template).toBeDefined()
    act(() => template?.click())
    act(flush)
    expect(container.textContent).toContain('5 nœuds')
    expect(container.textContent).toContain('Sujet 1')
    const arrange = button('Disposer les branches autour du sujet central')
    expect(arrange?.title).toBe('Disposer les branches autour du sujet central')
    const [saved] = saveAndAwaitLocalPropagation.mock.calls[0]
    expect(parseMapDocument(saved.text).document.nodes[0].text).toBe('Idée centrale')

    await act(() => changeLanguage('ar'))
    expect(button('إضافة عقدة')).toBeDefined()
    expect(button('إعادة ضبط العرض')).toBeDefined()
    expect(container.textContent).toContain('Idée centrale')
    expect(saveAndAwaitLocalPropagation).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
