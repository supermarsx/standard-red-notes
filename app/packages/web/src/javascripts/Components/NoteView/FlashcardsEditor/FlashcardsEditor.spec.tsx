/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { FlashcardsEditorIdentifier } from '@/Constants/StructuredNoteEditors'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import ListItemNotePreviewText from '../../ContentListView/ListItemNotePreviewText'
import { parseFlashcardsDocument } from './FlashcardsDocument'
import { FlashcardsEditor, initializeFlashcardsNoteText } from './FlashcardsEditor'

jest.mock('@/Components/Icon/Icon', () => () => null)
jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => ({ navigationController: { requiresNotePasscode: () => false } }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relabels the active study session and saved preview without changing the deck', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  let flush = () => {}
  const save = jest.fn()
  const controller = {
    item: { uuid: 'deck', text: '{"cards":[{"id":"a","front":"My question","back":"My answer"}]}' },
    registerEditorFlush(callback: () => void) {
      flush = callback
      return () => undefined
    },
    saveAndAwaitLocalPropagation: save,
    addNoteInnerValueChangeObserver: () => () => undefined,
  }
  const item = { editorIdentifier: FlashcardsEditorIdentifier, preview_plain: 'Flashcards: 1 card, 0 known' }
  const click = async (label: string) => {
    const button = [...container.querySelectorAll('button')].find(
      (candidate) => (candidate.getAttribute('aria-label') ?? candidate.textContent?.trim()) === label,
    )
    expect(button).toBeDefined()
    await act(() => button!.click())
  }
  try {
    await act(() =>
      root.render(
        <>
          <FlashcardsEditor application={{} as never} controller={controller as never} />
          <div data-preview>
            <ListItemNotePreviewText hidePreview={false} item={item as never} />
          </div>
        </>,
      ),
    )
    await click('Study')
    await click('Reveal answer')
    expect(container.textContent).toContain('My answer')
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('My answer')
    expect(container.querySelector('[data-preview]')?.textContent).toBe('Cartões: 1 · Dominados: 0')
    expect(save).not.toHaveBeenCalled()
    expect(parseFlashcardsDocument(initializeFlashcardsNoteText()).document.cards[0].front).toBe('Frente do cartão')
    await click('Sabia')
    expect(container.textContent).toContain('Sessão concluída')
    flush()
    const saved = save.mock.calls[0][0]
    expect(saved.previews.previewPlain).toBe('Flashcards: 1 card, 1 known')
    expect(parseFlashcardsDocument(saved.text).document.cards[0]).toMatchObject({
      front: 'My question',
      back: 'My answer',
      knownCount: 1,
    })
  } finally {
    await act(() => root.unmount())
    container.remove()
  }
})
