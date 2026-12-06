import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import PlainNotePreview from '@/Components/ContentListView/PlainNotePreview'
import { CanvasEditorIdentifier } from '@/Constants/StructuredNoteEditors'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import type { NoteViewController } from '../Controller/NoteViewController'
import { parseCanvasDocument } from './CanvasDocument'
import { CanvasEditor } from './CanvasEditor'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relocalizes the canvas, open card and saved preview without modifying authored content', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const card = { id: 'existing', x: 10, y: 20, width: 120, height: 60, text: 'Project Delta', color: '#ef4444' }
  const saveAndAwaitLocalPropagation = jest.fn<Promise<void>, [{ text: string }]>().mockResolvedValue(undefined)
  let flush = () => {}
  const controller = {
    item: {
      uuid: 'local-canvas',
      text: JSON.stringify({ nodes: [card], edges: [] }),
      locked: false,
    },
    addNoteInnerValueChangeObserver: () => () => undefined,
    registerEditorFlush(callback: () => void) {
      flush = callback
      return () => undefined
    },
    saveAndAwaitLocalPropagation,
  } as unknown as NoteViewController
  const button = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)

  try {
    await act(async () =>
      root.render(
        <>
          <div data-canvas-preview>
            <PlainNotePreview editorIdentifier={CanvasEditorIdentifier} preview="Canvas: 1 cards, 0 connections" />
          </div>
          <CanvasEditor controller={controller} application={{} as WebApplication} />
        </>,
      ),
    )
    expect(container.querySelector('[data-canvas-preview]')?.textContent).toBe('Canvas · 1 card · 0 connections')
    expect(container.textContent).toContain('100%')
    expect(button('Fit to content')).not.toBeNull()

    const existingCard = container.querySelector('.canvas-card')!
    const pointer = (type: string, x: number) => {
      act(() => existingCard.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, button: 0 })))
    }
    pointer('pointerdown', 10)
    pointer('pointerup', 10)
    act(flush)
    expect(saveAndAwaitLocalPropagation).not.toHaveBeenCalled()

    pointer('pointerdown', 10)
    pointer('pointermove', 30)
    pointer('pointermove', 10)
    pointer('pointerup', 10)
    act(flush)
    expect(saveAndAwaitLocalPropagation).not.toHaveBeenCalled()

    await act(() => changeLanguage('fr'))
    expect(container.querySelector('[data-canvas-preview]')?.textContent).toContain('Canevas · 1 carte')
    expect(container.textContent).toContain(new Intl.NumberFormat('fr', { style: 'percent' }).format(1))
    expect(button('Ajuster au contenu')).not.toBeNull()
    expect(saveAndAwaitLocalPropagation).not.toHaveBeenCalled()

    const addCard = button('Ajouter une carte')
    expect(addCard).not.toBeNull()
    act(() => addCard?.click())
    const textBox = container.querySelector('textarea')
    expect(textBox?.getAttribute('aria-label')).toBe('Texte de la carte')
    expect(textBox?.value).toBe('')
    act(flush)
    const [saved] = saveAndAwaitLocalPropagation.mock.calls[0]
    const nodes = parseCanvasDocument(saved.text).document.nodes
    expect(nodes[0]).toEqual(card)
    expect(nodes[1].text).toBe('')

    await act(() => changeLanguage('ar'))
    expect(button('إضافة بطاقة')).not.toBeNull()
    expect(container.querySelector('textarea')).toBe(textBox)
    expect(textBox?.getAttribute('aria-label')).toBe('نص البطاقة')
    expect(container.textContent).toContain('Project Delta')
    expect(saveAndAwaitLocalPropagation).toHaveBeenCalledTimes(1)

    pointer('pointerdown', 10)
    pointer('pointermove', 30)
    pointer('pointerup', 30)
    act(flush)
    const moved = parseCanvasDocument(saveAndAwaitLocalPropagation.mock.calls[1][0].text).document
    expect(moved.nodes[0]).toEqual({ ...card, x: 30 })
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
