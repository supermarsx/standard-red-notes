/**
 * @jest-environment jsdom
 *
 * Mirrors QrCodeNodeSerialization.spec.ts:
 *   1. StockChartNode serialization round-trips (symbol + range).
 *   2. Old / missing / malformed data degrades gracefully to an empty, editable
 *      block (empty symbol, default range) rather than throwing.
 *   3. The srcdoc builder injects the sanitized symbol and the chosen range.
 */

import { createHeadlessEditor } from '@lexical/headless'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $getRoot, LexicalEditor } from 'lexical'
import { act, createElement, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

import {
  $createStockChartNode,
  buildStockChartSrcDoc,
  normalize,
  StockChartData,
  StockChartNode,
  STOCK_CHART_DEFAULT_RANGE,
  SerializedStockChartNode,
} from './StockChartNode'

const editor = createHeadlessEditor({
  namespace: 'StockChartNodeSerializationTest',
  nodes: [StockChartNode],
  onError: (error) => {
    throw error
  },
})

function inEditor<T>(fn: () => T): T {
  let result: T
  editor.update(
    () => {
      result = fn()
    },
    { discrete: true },
  )
  return result!
}

const sampleData: StockChartData = {
  version: 1,
  symbol: 'NYSE:TSLA',
  range: 'YTD',
}

describe('StockChartNode serialization round-trip', () => {
  it('round-trips symbol and range without loss', () => {
    const { first, second } = inEditor(() => {
      const first = $createStockChartNode(sampleData).exportJSON()
      const second = StockChartNode.importJSON(first).exportJSON()
      return { first, second }
    })
    expect(second.data).toEqual(first.data)
    expect(second.data.symbol).toBe('NYSE:TSLA')
    expect(second.data.range).toBe('YTD')
  })

  it('keeps type and version stable', () => {
    const json = inEditor(() => $createStockChartNode(sampleData).exportJSON())
    expect(json.type).toBe('stock-chart')
    expect(json.type).toBe(StockChartNode.getType())
    expect(json.version).toBe(1)
  })

  it('is a block node and exposes the symbol as text content', () => {
    const { inline, text } = inEditor(() => {
      const node = $createStockChartNode(sampleData)
      return { inline: node.isInline(), text: node.getTextContent() }
    })
    expect(inline).toBe(false)
    expect(text).toBe('NYSE:TSLA')
  })

  it('degrades gracefully when data is missing (old data)', () => {
    const legacy = { type: 'stock-chart', version: 1 } as unknown as SerializedStockChartNode
    const json = inEditor(() => StockChartNode.importJSON(legacy).exportJSON())
    expect(json.data.symbol).toBe('')
    expect(json.data.range).toBe(STOCK_CHART_DEFAULT_RANGE)
  })

  it('does not throw on a completely malformed data blob', () => {
    const garbage = { type: 'stock-chart', version: 1, data: 'oops' } as unknown as SerializedStockChartNode
    const json = inEditor(() => StockChartNode.importJSON(garbage).exportJSON())
    expect(json.data.symbol).toBe('')
    expect(json.data.range).toBe(STOCK_CHART_DEFAULT_RANGE)
  })
})

describe('normalize', () => {
  it('falls back to the default range for invalid values', () => {
    expect(normalize({ range: '7D' as never }).range).toBe(STOCK_CHART_DEFAULT_RANGE)
  })

  it('returns defaults for null/undefined', () => {
    expect(normalize(null).symbol).toBe('')
    expect(normalize(undefined).range).toBe(STOCK_CHART_DEFAULT_RANGE)
  })
})

describe('buildStockChartSrcDoc', () => {
  it('injects the symbol, range and symbol-overview script', () => {
    const doc = buildStockChartSrcDoc({ version: 1, symbol: 'NYSE:TSLA', range: 'YTD' }, false)
    expect(doc).toContain('NYSE:TSLA')
    expect(doc).toContain('"dateRange":"YTD"')
    expect(doc).toContain('embed-widget-symbol-overview.js')
  })

  it('honors the dark-theme flag', () => {
    const doc = buildStockChartSrcDoc({ version: 1, symbol: 'AAPL', range: '1M' }, true)
    expect(doc).toContain('"colorTheme":"dark"')
  })

  // Same blank-iframe problem as the TradingView block: srcdoc inherits the page
  // CSP, which allows scripts from 'self' only, so the widget script is refused and
  // nothing is ever drawn. This widget also sets isTransparent, which is why the
  // notice is a SIBLING revealed by :empty rather than a backdrop behind the
  // widget — a backdrop would show through a perfectly healthy chart.
  it('carries a no-JS notice revealed only while the widget container is empty', () => {
    const doc = buildStockChartSrcDoc({ version: 1, symbol: 'NYSE:TSLA', range: 'YTD' }, false)
    expect(doc).toContain('Chart not shown')
    expect(doc).toContain('s3.tradingview.com')
    expect(doc).toMatch(/#w:empty \+ #fb\{[^}]*display:flex/)
    expect(doc).toMatch(/id="w"[^>]*><\/div><div id="fb" lang="en-US" dir="ltr">/)
    expect(doc.match(/<script/g) ?? []).toHaveLength(1)
    // The notice must never be stacked behind this transparent widget.
    expect(doc).not.toMatch(/#fb\{[^}]*z-index/)
  })
})

describe('Stock Chart interface language', () => {
  beforeAll(() => {
    initializeI18n()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  it('refreshes the chart language while preserving the symbol draft and saved range', async () => {
    await changeLanguage('en-US')
    const container = document.body.appendChild(document.createElement('div'))
    const root = createRoot(container)
    let activeEditor: LexicalEditor | undefined
    const CaptureEditor = () => {
      const [editor] = useLexicalComposerContext()
      useEffect(() => {
        activeEditor = editor
      }, [editor])
      return null
    }

    try {
      await act(async () => {
        root.render(
          createElement(
            LexicalComposer,
            {
              initialConfig: {
                namespace: 'StockChartLocaleTest',
                nodes: [StockChartNode],
                onError: (error: Error) => {
                  throw error
                },
                editorState: () => $getRoot().append($createStockChartNode()),
              },
            },
            createElement(RichTextPlugin, {
              contentEditable: createElement(ContentEditable, {}),
              ErrorBoundary: LexicalErrorBoundary,
            }),
            createElement(CaptureEditor),
          ),
        )
      })
      const button = (label: string) =>
        [...container.querySelectorAll('button')].find((item) => item.textContent === label)!
      const draft = container.querySelector<HTMLInputElement>('input[aria-label="TradingView symbol"]')!
      const emptyState = activeEditor!.getEditorState().toJSON()
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(draft, 'NYSE:TSLA')
        draft.dispatchEvent(new Event('input', { bubbles: true }))
      })
      draft.setSelectionRange(4, 4)
      await act(() => changeLanguage('pt-PT'))
      expect(container.textContent).toContain('Gráfico de ações')
      expect(container.textContent).toContain('encriptação de ponta a ponta')
      expect(container.querySelector('input[aria-label="Símbolo do TradingView"]')).toBe(draft)
      expect(draft.value).toBe('NYSE:TSLA')
      expect(document.activeElement).toBe(draft)
      expect(draft.selectionStart).toBe(4)
      expect(container.querySelector('iframe')).toBeNull()
      expect(activeEditor!.getEditorState().toJSON()).toEqual(emptyState)

      await act(async () => button('Carregar gráfico').click())
      await act(async () => button('Desde o início do ano').click())
      const frame = container.querySelector('iframe')!
      const srcDoc = frame.getAttribute('srcdoc')
      const savedState = activeEditor!.getEditorState().toJSON()
      expect(frame.title).toBe('Gráfico de ações para NYSE:TSLA')
      expect(srcDoc).toContain('lang="pt-PT" dir="ltr">O gráfico não foi apresentado.')
      expect(srcDoc).toContain('"locale":"br"')
      expect(srcDoc).toContain('"dateRange":"YTD"')
      expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-popups allow-popups-to-escape-sandbox')
      expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer')
      expect(container.querySelector('[role="group"][aria-label="Intervalo de datas"]')).not.toBeNull()

      const activeRange = button('Desde o início do ano')
      activeRange.focus()
      await act(() => changeLanguage('en-US'))
      expect(container.querySelector('iframe')).toBe(frame)
      expect(frame.getAttribute('srcdoc')).toContain('lang="en-US" dir="ltr">Chart not shown.')
      expect(frame.getAttribute('srcdoc')).toContain('"locale":"en"')
      expect(frame.getAttribute('srcdoc')).toContain('"dateRange":"YTD"')
      expect(frame.title).toBe('Stock chart for NYSE:TSLA')
      expect(activeEditor!.getEditorState().toJSON()).toEqual(savedState)
      expect(container.querySelector('[role="group"][aria-label="Date range"]')).not.toBeNull()
      expect(button('Year to date')).toBe(activeRange)
      expect(activeRange.getAttribute('aria-pressed')).toBe('true')
      expect(document.activeElement).toBe(activeRange)

      await act(async () => button('All time').click())
      const updatedFrame = container.querySelector('iframe')
      expect(updatedFrame).not.toBe(frame)
      expect(updatedFrame?.getAttribute('srcdoc')).toContain('lang="en-US" dir="ltr">Chart not shown.')
      expect(updatedFrame?.getAttribute('srcdoc')).toContain('"dateRange":"ALL"')
    } finally {
      await act(async () => root.unmount())
      container.remove()
      await changeLanguage('en-US')
    }
  })
})
