/**
 * @jest-environment jsdom
 *
 * Mirrors QrCodeNodeSerialization.spec.ts:
 *   1. TradingViewNode serialization round-trips (exportJSON -> importJSON ->
 *      exportJSON) including symbol, interval and theme.
 *   2. Old / missing / malformed data degrades gracefully to an empty, editable
 *      block (empty symbol, default interval/theme) rather than throwing.
 *   3. The symbol sanitizer and srcdoc builder behave safely.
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
  $createTradingViewNode,
  buildTradingViewSrcDoc,
  normalize,
  sanitizeSymbol,
  TradingViewData,
  TradingViewNode,
  TRADINGVIEW_DEFAULT_INTERVAL,
  TRADINGVIEW_DEFAULT_THEME,
  SerializedTradingViewNode,
} from './TradingViewNode'

const editor = createHeadlessEditor({
  namespace: 'TradingViewNodeSerializationTest',
  nodes: [TradingViewNode],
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

const sampleData: TradingViewData = {
  version: 1,
  symbol: 'NASDAQ:AAPL',
  interval: '60',
  theme: 'dark',
}

describe('TradingViewNode serialization round-trip', () => {
  it('round-trips symbol, interval and theme without loss', () => {
    const { first, second } = inEditor(() => {
      const first = $createTradingViewNode(sampleData).exportJSON()
      const second = TradingViewNode.importJSON(first).exportJSON()
      return { first, second }
    })
    expect(second.data).toEqual(first.data)
    expect(second.data.symbol).toBe('NASDAQ:AAPL')
    expect(second.data.interval).toBe('60')
    expect(second.data.theme).toBe('dark')
  })

  it('keeps type and version stable', () => {
    const json = inEditor(() => $createTradingViewNode(sampleData).exportJSON())
    expect(json.type).toBe('tradingview')
    expect(json.type).toBe(TradingViewNode.getType())
    expect(json.version).toBe(1)
  })

  it('is a block node and exposes the symbol as text content', () => {
    const { inline, text } = inEditor(() => {
      const node = $createTradingViewNode(sampleData)
      return { inline: node.isInline(), text: node.getTextContent() }
    })
    expect(inline).toBe(false)
    expect(text).toBe('NASDAQ:AAPL')
  })

  it('degrades gracefully when data is missing (old data)', () => {
    const legacy = { type: 'tradingview', version: 1 } as unknown as SerializedTradingViewNode
    const json = inEditor(() => TradingViewNode.importJSON(legacy).exportJSON())
    expect(json.data.symbol).toBe('')
    expect(json.data.interval).toBe(TRADINGVIEW_DEFAULT_INTERVAL)
    expect(json.data.theme).toBe(TRADINGVIEW_DEFAULT_THEME)
  })

  it('does not throw on a completely malformed data blob', () => {
    const garbage = { type: 'tradingview', version: 1, data: 42 } as unknown as SerializedTradingViewNode
    const json = inEditor(() => TradingViewNode.importJSON(garbage).exportJSON())
    expect(json.data.symbol).toBe('')
    expect(json.data.interval).toBe(TRADINGVIEW_DEFAULT_INTERVAL)
    expect(json.data.theme).toBe(TRADINGVIEW_DEFAULT_THEME)
  })
})

describe('normalize', () => {
  it('falls back to defaults for invalid interval/theme', () => {
    expect(normalize({ interval: '999' as never }).interval).toBe(TRADINGVIEW_DEFAULT_INTERVAL)
    expect(normalize({ theme: 'neon' as never }).theme).toBe(TRADINGVIEW_DEFAULT_THEME)
  })

  it('returns defaults for null/undefined', () => {
    expect(normalize(null).symbol).toBe('')
    expect(normalize(undefined).interval).toBe(TRADINGVIEW_DEFAULT_INTERVAL)
  })
})

describe('sanitizeSymbol', () => {
  it('upper-cases and strips disallowed characters', () => {
    expect(sanitizeSymbol('  nasdaq:aapl  ')).toBe('NASDAQ:AAPL')
    expect(sanitizeSymbol('AA PL<script>')).toBe('AAPLSCRIPT')
    expect(sanitizeSymbol('BTC-USD.X')).toBe('BTC-USD.X')
  })

  it('returns empty string for non-strings', () => {
    expect(sanitizeSymbol(undefined)).toBe('')
    expect(sanitizeSymbol(123 as never)).toBe('')
  })
})

describe('buildTradingViewSrcDoc', () => {
  it('embeds the sanitized symbol and escapes closing script tags', () => {
    const doc = buildTradingViewSrcDoc({
      version: 1,
      symbol: 'NASDAQ:AAPL',
      interval: 'D',
      theme: 'light',
    })
    expect(doc).toContain('NASDAQ:AAPL')
    expect(doc).toContain('embed-widget-advanced-chart.js')
    // No raw closing-script sequence inside the injected JSON config.
    expect(doc).not.toContain('"</script')
  })

  // The widget script is refused by the app's own CSP (srcdoc inherits the page
  // policy, which allows scripts from 'self' only), so without this the iframe
  // renders BLANK and reads as an empty note. The notice must be CSS-revealed: a
  // script that reported the failure would be refused by the same policy.
  it('carries a no-JS notice revealed only while the widget container is empty', () => {
    const doc = buildTradingViewSrcDoc({
      version: 1,
      symbol: 'NASDAQ:AAPL',
      interval: 'D',
      theme: 'light',
    })
    expect(doc).toContain('Chart not shown')
    expect(doc).toContain('s3.tradingview.com')
    // Revealed by adjacent-sibling + :empty, so it disappears the moment the
    // widget draws anything into the container.
    expect(doc).toMatch(/#w:empty \+ #fb\{[^}]*display:flex/)
    // The notice must be the container's immediate next sibling or the selector
    // above never matches.
    expect(doc).toMatch(/id="w"[^>]*><\/div><div id="fb" lang="en-US" dir="ltr">/)
    // No script may be added to carry the notice: it would be refused too.
    expect(doc.match(/<script/g) ?? []).toHaveLength(1)
  })

  it('renders the localized notice as text with its language and direction', () => {
    const noticeText = 'حركة السعر < الحد & الحجم'
    const html = buildTradingViewSrcDoc(sampleData, noticeText, 'ar')
    const document = new DOMParser().parseFromString(html, 'text/html')
    const notice = document.getElementById('fb')
    expect(document.documentElement.lang).toBe('ar')
    expect(document.documentElement.dir).toBe('rtl')
    expect(html).toContain('"locale":"ar_AE"')
    expect(notice?.lang).toBe('ar')
    expect(notice?.dir).toBe('rtl')
    expect(notice?.textContent).toBe(noticeText)
    expect(notice?.childElementCount).toBe(0)
    expect(document.querySelectorAll('script')).toHaveLength(1)
  })

  it.each([
    ['de', 'de_DE'],
    ['ko', 'kr'],
    ['pt-BR', 'br'],
    ['zh-CN', 'zh_CN'],
    ['nl', 'en'],
    ['uk', 'en'],
  ])('passes the hosted-widget locale for %s', (language, widgetLocale) => {
    const html = buildTradingViewSrcDoc(sampleData, 'Chart notice', language)
    expect(html).toContain(`<html lang="${language}" dir="ltr">`)
    expect(html).toContain(`"locale":"${widgetLocale}"`)
  })
})

describe('TradingView interface language', () => {
  beforeAll(() => {
    initializeI18n()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  it('preserves the symbol draft and refreshes the frame language without editing the saved chart', async () => {
    await changeLanguage('en-US')
    const noticeKey = 'sn-super-tradingview-note-dismissed'
    localStorage.removeItem(noticeKey)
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
                namespace: 'TradingViewLocaleTest',
                nodes: [TradingViewNode],
                onError: (error: Error) => {
                  throw error
                },
                editorState: () => $getRoot().append($createTradingViewNode()),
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
      const input = container.querySelector<HTMLInputElement>('input[aria-label="TradingView symbol"]')!
      const emptyState = activeEditor!.getEditorState().toJSON()
      expect(container.textContent).toContain('outside your note’s end-to-end encryption')
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'NASDAQ:AAPL')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      input.setSelectionRange(3, 3)
      await act(async () => {
        await changeLanguage('pt-PT')
      })
      expect(container.querySelector('input[aria-label="Símbolo do TradingView"]')).toBe(input)
      expect(input.value).toBe('NASDAQ:AAPL')
      expect(document.activeElement).toBe(input)
      expect(input.selectionStart).toBe(3)
      expect(input.placeholder).toContain('BITSTAMP:BTCUSD')
      expect(container.textContent).toContain('encriptação de ponta a ponta')
      expect(container.querySelector('iframe')).toBeNull()
      expect(activeEditor!.getEditorState().toJSON()).toEqual(emptyState)

      await act(async () => button('OK').click())
      expect(localStorage.getItem(noticeKey)).toBe('1')
      expect(container.querySelector('iframe')).toBeNull()
      await act(async () => button('Carregar gráfico').click())
      const frame = container.querySelector('iframe')!
      const srcDoc = frame.getAttribute('srcdoc')
      const chartState = activeEditor!.getEditorState().toJSON()
      expect(frame.title).toBe('Gráfico do TradingView para NASDAQ:AAPL')
      expect(srcDoc).toContain('lang="pt-PT" dir="ltr">O gráfico não foi apresentado.')
      expect(srcDoc).toContain('"locale":"br"')
      expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-popups allow-popups-to-escape-sandbox')
      expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer')

      await act(async () => {
        await changeLanguage('en-US')
      })
      expect(container.querySelector('iframe')).toBe(frame)
      expect(frame.getAttribute('srcdoc')).toContain('lang="en-US" dir="ltr">Chart not shown.')
      expect(frame.getAttribute('srcdoc')).toContain('"locale":"en"')
      expect(frame.title).toBe('TradingView chart for NASDAQ:AAPL')
      expect(activeEditor!.getEditorState().toJSON()).toEqual(chartState)
      expect(container.textContent).not.toContain('outside your note’s end-to-end encryption')
      const interval = container.querySelector<HTMLSelectElement>('select[aria-label="Chart interval"]')!
      expect(interval.value).toBe('D')
      expect(container.querySelector<HTMLSelectElement>('select[aria-label="Chart theme"]')?.value).toBe('light')

      await act(async () => {
        interval.value = '60'
        interval.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const updatedFrame = container.querySelector('iframe')
      expect(updatedFrame).not.toBe(frame)
      expect(updatedFrame?.getAttribute('srcdoc')).toContain('lang="en-US" dir="ltr">Chart not shown.')
      expect(updatedFrame?.getAttribute('srcdoc')).toContain('"interval":"60"')
    } finally {
      await act(async () => root.unmount())
      container.remove()
      localStorage.removeItem(noticeKey)
      await changeLanguage('en-US')
    }
  })
})
