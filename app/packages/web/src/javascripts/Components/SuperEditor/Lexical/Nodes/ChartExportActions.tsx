import Icon from '@/Components/Icon/Icon'
import { RibbonGroup } from './ObjectRibbon'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { chartPng, chartSurface, chartSvg, downloadChart } from './chartExport'

type Props = { target: () => Element | null; filename: string; mermaid?: boolean }
type Action = 'png' | 'svg' | 'copy'

export function ChartExportActions({ target, filename, mermaid }: Props) {
  const { t } = useTranslation('common')
  const [kind, setKind] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<'copied' | 'copyError' | 'exportError'>()
  const clipboard =
    typeof ClipboardItem !== 'undefined' &&
    !!navigator.clipboard?.write &&
    (!ClipboardItem.supports || ClipboardItem.supports('image/png'))

  useEffect(() => {
    if (result === 'copied') {
      const timer = setTimeout(() => setResult(undefined), 2500)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [result])

  useEffect(() => {
    // Renderers such as ECharts mount asynchronously. Keep only the kind for
    // button availability, never a cached chart or plaintext image.
    const host = target()
    const refresh = () =>
      setKind(chartSurface(mermaid ? (host?.querySelector('[data-mermaid-svg-host]') ?? null) : host)?.localName)
    refresh()
    if (!host) {
      return
    }
    const observer = new MutationObserver(refresh)
    observer.observe(host, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [target, mermaid])

  const run = async (action: Action) => {
    setBusy(true)
    setResult(undefined)
    try {
      const host = target()
      const surface = chartSurface(mermaid ? (host?.querySelector('[data-mermaid-svg-host]') ?? null) : host)
      if (!surface) {
        throw new Error('Missing chart')
      }
      if (action === 'copy') {
        // Start write in the original click task, including while SVG decoding
        // is pending. WebKit otherwise loses transient clipboard activation.
        const image = chartPng(surface)
        void image.catch(() => undefined)
        await Promise.all([image, navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])])
        setResult('copied')
      } else if (action === 'svg') {
        if (!(surface instanceof SVGSVGElement)) {
          throw new Error('Vector chart required')
        }
        downloadChart(chartSvg(surface).blob, filename)
      } else {
        downloadChart(await chartPng(surface), filename)
      }
    } catch {
      setResult(action === 'copy' ? 'copyError' : 'exportError')
    } finally {
      setBusy(false)
    }
  }

  const button = (action: Action, label: string, unavailable = false) => (
    <button
      type="button"
      className="text-foreground hover:bg-default focus-visible:ring-info flex items-center gap-2 rounded px-2 py-1 text-xs focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50"
      disabled={busy || !kind || unavailable}
      title={action === 'copy' && !clipboard ? t('editor:clipboardUnavailable') : label}
      onClick={() => void run(action)}
    >
      <Icon type={action === 'copy' ? 'copy' : 'download'} size="small" className="text-info" />
      {label}
    </button>
  )
  return (
    <RibbonGroup label={t('export')}>
      <div className="srn-chart-export" aria-busy={busy} data-srn-print-exclude="true">
        {button('png', t('download') + ' PNG')}
        {button('copy', t('copy') + ' PNG', !clipboard)}
        {kind !== 'canvas' && button('svg', t('download') + ' SVG')}
        {result === 'copied' && (
          <span role="status" className="text-xs">
            {t('copied')}
          </span>
        )}
        {(result === 'copyError' || result === 'exportError') && (
          <span role="alert" className="text-danger text-xs">
            {result === 'copyError' ? t('sharing:failedToCopyToClipboard') : t('editor:exportAccountFailed')}
          </span>
        )}
      </div>
    </RibbonGroup>
  )
}
