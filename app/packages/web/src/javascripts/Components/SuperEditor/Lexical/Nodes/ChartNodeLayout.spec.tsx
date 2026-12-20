/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createEditor, $getRoot, type LexicalEditor, UNDO_COMMAND } from 'lexical'
import { createEmptyHistoryState, registerHistory } from '@lexical/history'
import { initializeI18n, changeLanguage } from '@/Internationalization/i18n'
import { GanttChartNode, $createGanttChartNode } from './GanttChartNode'
import { TimingDiagramNode, $createTimingDiagramNode } from './TimingDiagramNode'
import { StockChartNode, $createStockChartNode } from './StockChartNode'
import { useObjectRibbon } from './ObjectRibbon'
import { chartLayoutFields } from './ChartNodeLayout'

let mockEditor: LexicalEditor
jest.mock('@lexical/react/LexicalComposerContext', () => ({ useLexicalComposerContext: () => [mockEditor] }))
jest.mock('./MermaidRuntime', () => ({
  renderMermaidDiagram: async () => ({ svg: '<svg viewBox="0 0 640 300"></svg>' }),
}))
jest.mock('wavedrom', () => ({
  renderWaveElement: (_index: number, _source: unknown, element: HTMLElement) => {
    element.innerHTML = '<svg viewBox="0 0 600 200"></svg>'
  },
}))

function Host() {
  const { mount } = useObjectRibbon(mockEditor, true)
  return <div data-host ref={mount} />
}

beforeAll(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  initializeI18n()
  await changeLanguage('en-US')
})

it('only accepts bounded layout fields', () => {
  expect(chartLayoutFields({ width: Infinity, height: '10%', fit: 'url()', align: 'absolute', other: true })).toEqual(
    {},
  )
  expect(chartLayoutFields({ width: 99999, height: 1, align: 'end', fit: 'content' })).toEqual({
    layout: { width: 8192, height: 160, align: 'end', fit: 'content' },
  })
})

type Chart = GanttChartNode | TimingDiagramNode | StockChartNode
it.each(['gantt', 'timing', 'stock'])(
  'resizes %s through its own ribbon and grip, preserves content and supports undo',
  async (kind) => {
    mockEditor = createEditor({ nodes: [GanttChartNode, TimingDiagramNode, StockChartNode] })
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    mockEditor.update(
      () => {
        const node =
          kind === 'gantt'
            ? $createGanttChartNode()
            : kind === 'timing'
              ? $createTimingDiagramNode()
              : $createStockChartNode({ version: 1, symbol: 'MSFT', range: '12M' })
        $getRoot().append(node)
      },
      { discrete: true },
    )
    const stop = registerHistory(mockEditor, createEmptyHistoryState(), 300)
    jest.spyOn(mockEditor, 'registerRootListener').mockImplementation((listener) => {
      const editorRoot = container.querySelector<HTMLElement>('[data-object-ribbon]')!
      listener(editorRoot, null)
      return () => listener(null, editorRoot)
    })
    jest.spyOn(mockEditor, 'getElementByKey').mockReturnValue(container)
    const read = () => mockEditor.getEditorState().read(() => $getRoot().getFirstChild() as Chart)
    const render = async () => {
      await act(async () =>
        root.render(
          <>
            <Host />
            {read().decorate(mockEditor, { namespace: 'test', theme: {} })}
          </>,
        ),
      )
    }
    const one = (selector: string) => container.querySelector<HTMLElement>(selector)!
    const group = '[data-host] [aria-label="Chart layout"]'
    const pointer = async (type: string, x: number, y: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
      Object.defineProperty(event, 'pointerId', { value: 1 })
      await act(async () => {
        one('[data-object-frame] > button').dispatchEvent(event)
      })
    }
    try {
      await render()
      const original = read().exportJSON().data
      const frame = one('[data-object-frame]')
      const iframe = one('iframe')
      jest.spyOn(frame, 'getBoundingClientRect').mockReturnValue({ width: 520, height: 280 } as DOMRect)
      await pointer('pointerdown', 10, 10)
      await pointer('pointermove', 60, 90)
      expect(frame.style.width).toBe('570px')
      expect(read().exportJSON().data.layout).toBeUndefined()
      await pointer('pointerup', 60, 90)
      await render()
      const saved = read().exportJSON()
      expect(saved.data).toMatchObject({ ...original, layout: { width: 570, height: 360, fit: 'fixed' } })
      expect(frame.style.height).toBe('360px')
      if (kind === 'gantt') {
        expect(one('[data-mermaid-viewport] > div').style.height).toBe('360px')
      }
      if (kind === 'stock') {
        expect(iframe).not.toBeNull()
        expect(one('iframe')).toBe(iframe)
      }
      mockEditor.getEditorState().read(() => {
        expect(
          mockEditor.parseEditorState(JSON.stringify(mockEditor.getEditorState())).toJSON().root.children[0],
        ).toEqual(saved)
      })
      const width = one(group + ' input') as HTMLInputElement
      await act(async () => {
        width.focus()
        width.value = '450'
        width.blur()
      })
      await render()
      expect(frame.style.width).toBe('450px')
      const fit = one(group + ' select') as HTMLSelectElement
      await act(async () => {
        fit.value = 'full'
        fit.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await render()
      expect(frame.style.width).toBe('100%')
      if (kind === 'gantt') {
        expect(one('[data-mermaid-viewport]').getAttribute('data-mermaid-fit-mode')).toBe('fitWidth')
      }
      await act(async () => {
        fit.value = 'content'
        fit.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await render()
      expect(frame.style.width).toBe('fit-content')
      await act(async () => one(group + ' button').click())
      await render()
      expect(read().exportJSON().data).toEqual(original)
      await act(async () => {
        mockEditor.dispatchCommand(UNDO_COMMAND, undefined)
      })
      expect(read().exportJSON().data.layout?.fit).toBe('content')
      act(() => mockEditor.setEditable(false))
      expect(one('[data-object-frame] > button')).toBeNull()
      expect((one(group + ' input') as HTMLInputElement).disabled).toBe(true)
    } finally {
      stop()
      act(() => root.unmount())
      container.remove()
      jest.restoreAllMocks()
    }
  },
)
