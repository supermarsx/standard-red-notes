/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { TimelineEditorIdentifier } from '@/Constants/StructuredNoteEditors'
import ConstellationView from './ConstellationView'

jest.mock('../Panes/ResponsivePaneProvider', () => ({
  useResponsiveAppPane: () => ({ presentPane: jest.fn() }),
}))

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

it('keeps the graph scope, topic and selected note when switching languages', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const createObserver = globalThis.ResizeObserver
  globalThis.ResizeObserver = ResizeObserverStub as typeof ResizeObserver
  const context = jest
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ setTransform: jest.fn() } as never)
  const frame = jest.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
  const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  const previousActEnvironment = actEnvironment.IS_REACT_ACT_ENVIRONMENT
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  const notes = [
    { uuid: 'first-note', title: 'Untitled is my title' },
    { uuid: 'second-note', title: '', editorIdentifier: TimelineEditorIdentifier, preview_plain: 'Timeline: 1 item' },
  ]
  const tags = [
    { uuid: 'first-topic', title: 'First topic' },
    { uuid: 'second-topic', title: 'Selected topic' },
  ]
  const topicNotes = new Map(tags.map((tag, index) => [tag.uuid, [notes[index]]]))
  const getDisplayableNotes = jest.fn(() => notes)
  const application = {
    getPreference: (_key: unknown, fallback: unknown) => fallback,
    itemListController: { activeControllerItem: null },
    items: {
      getDisplayableTags: () => tags,
      getItems: () => [],
      getDisplayableNotes,
      findItem: (uuid: string) => [...notes, ...tags].find((item) => item.uuid === uuid),
      referencesForItem: (item: { uuid: string }) => topicNotes.get(item.uuid) ?? [],
      streamItems: () => () => {},
    },
    protections: { requiresPasscode: () => false },
  } as unknown as WebApplication

  try {
    await act(async () => root.render(<ConstellationView application={application} id="test-constellation" />))
    expect(container.textContent).toContain('2 notes · 0 links')
    const topic = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(
      (tab) => tab.textContent === 'Topic',
    )!
    await act(async () => topic.click())
    const selector = container.querySelector('select')!
    await act(async () => {
      selector.value = 'second-topic'
      selector.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(container.textContent).toContain('1 note · 0 links')

    const canvas = container.querySelector('canvas')!
    canvas.setPointerCapture = jest.fn()
    canvas.releasePointerCapture = jest.fn()
    // The animation frame is mocked. The single note is initially 16 pixels
    // to the right of the origin in jsdom's zero-sized graph viewport.
    await act(async () => {
      for (const type of ['pointerdown', 'pointerup']) {
        canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 16, clientY: 0 }))
      }
    })
    expect(container.textContent).toContain('Timeline · 1 item')
    expect(container.textContent).toContain('Untitled')
    const graphReads = getDisplayableNotes.mock.calls.length

    await act(() => changeLanguage('pt-PT'))
    expect(container.querySelector('canvas')).toBe(canvas)
    expect(canvas.getAttribute('aria-label')).toBe('Grafo de ligações entre notas')
    expect(topic.getAttribute('aria-selected')).toBe('true')
    expect(topic.textContent).toBe('Tópico')
    expect(selector.value).toBe('second-topic')
    expect(selector.selectedOptions[0].textContent).toBe('Selected topic')
    expect(container.textContent).toContain('1 nota · 0 ligações')
    expect(container.textContent).toContain('Sem título')
    expect(container.textContent).toContain('Cronologia · 1 item')
    expect(container.querySelector('button[aria-label="Ampliar"]')?.getAttribute('title')).toBe('Ampliar')
    expect(getDisplayableNotes).toHaveBeenCalledTimes(graphReads)
  } finally {
    await act(async () => root.unmount())
    await changeLanguage('en-US')
    container.remove()
    frame.mockRestore()
    context.mockRestore()
    globalThis.ResizeObserver = createObserver
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment
  }
})
