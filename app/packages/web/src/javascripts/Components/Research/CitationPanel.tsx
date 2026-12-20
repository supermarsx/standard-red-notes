import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { sanitizeFileName } from '@standardrednotes/utils'
import type { CitationLocator, FormattedCitation, formatReferences } from '@/References/citationEngine'
import { citationStyles, type CitationStyleId } from '@/References/citationStyles'
import type { ReferenceItem } from '@/References/references'

type Props = {
  items: ReferenceItem[]
  style: CitationStyleId
  setStyle: (style: CitationStyleId) => void
  bibliography?: boolean
  onDownload?: (data: string, name: string, mime: string) => void
}

const controlClass = 'border-border bg-default text-text min-w-0 rounded border px-2 py-1 text-sm'
const actionClass = 'text-info hover:bg-default rounded px-2 py-1 text-sm disabled:opacity-50'

async function copyFormatted(value: FormattedCitation) {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([value.html], { type: 'text/html' }),
          'text/plain': new Blob([value.text], { type: 'text/plain' }),
        }),
      ])
      return
    } catch {
      // Some browsers allow only plain-text clipboard writes.
    }
  }
  await navigator.clipboard.writeText(value.text)
}

export default function CitationPanel({ items, style, setStyle, bibliography, onDownload }: Props) {
  const { t, i18n } = useTranslation('notes')
  const [format, setFormat] = useState<typeof formatReferences>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [mode, setMode] = useState<'reference' | 'citation'>('reference')
  const [locatorType, setLocatorType] = useState<CitationLocator['label']>('page')
  const [locator, setLocator] = useState('')
  const [copyResult, setCopyResult] = useState<{ value: FormattedCitation; success: boolean }>()
  const untitled = t('settings:commandPaletteUntitled')

  useEffect(() => {
    let current = true
    void import('@/References/citationEngine').then(
      (module) => {
        if (current) {
          setFormat(() => module.formatReferences)
        }
      },
      () => {
        if (current) {
          setLoadFailed(true)
        }
      },
    )
    return () => {
      current = false
    }
  }, [])

  const output = useMemo(() => {
    if (!format) {
      return undefined
    }
    try {
      const references = items.map((item) => (item.note.title?.trim() ? item : { ...item, title: untitled }))
      return {
        result: format(references, style, i18n.resolvedLanguage ?? 'en-US', { label: locatorType, value: locator }),
      }
    } catch {
      return { result: undefined }
    }
  }, [format, items, style, i18n.resolvedLanguage, locatorType, locator, untitled])

  const value = bibliography || mode === 'reference' ? output?.result?.reference : output?.result?.citation
  const heading = bibliography ? t('researchBibliography') : t('researchCitation')
  const bibliographyFilename = `${sanitizeFileName(heading.toLocaleLowerCase(i18n.resolvedLanguage))}-${style}`
  const copy = async () => {
    if (!value?.text) {
      return
    }
    try {
      await copyFormatted(value)
      setCopyResult({ value, success: true })
    } catch {
      setCopyResult({ value, success: false })
    }
  }

  return (
    <section className="border-border bg-contrast mt-3 space-y-2 rounded border p-3" aria-label={heading}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h3 className="font-semibold">{heading}</h3>
        {bibliography && (
          <span className="text-passive-1 text-xs">{t('researchBibliographyCount', { count: items.length })}</span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs">
          {t('researchCitationStyle')}
          <select
            className={controlClass}
            value={style}
            onChange={(event) => setStyle(event.target.value as CitationStyleId)}
          >
            {citationStyles.map(({ id, name, edition, variant }) => {
              const label = edition === undefined ? name : t('researchCitationStyleEdition', { name, edition })
              return (
                <option key={id} value={id}>
                  {variant ? `${label} · ${t(`researchCitationStyleVariant_${variant}`)}` : label}
                </option>
              )
            })}
          </select>
        </label>
        {!bibliography && (
          <label className="flex flex-col gap-1 text-xs">
            {t('researchCitationFormat')}
            <select
              className={controlClass}
              value={mode}
              onChange={(event) => setMode(event.target.value as typeof mode)}
            >
              <option value="reference">{t('researchReferenceEntry')}</option>
              <option value="citation">{t('researchInTextOrNote')}</option>
            </select>
          </label>
        )}
      </div>
      {!bibliography && mode === 'citation' && (
        <div className="flex flex-wrap gap-2">
          <select
            className={controlClass}
            aria-label={t('researchLocatorType')}
            value={locatorType}
            onChange={(event) => setLocatorType(event.target.value as CitationLocator['label'])}
          >
            {(['page', 'chapter', 'section', 'paragraph'] as const).map((label) => (
              <option key={label} value={label}>
                {t(`researchLocator_${label}`)}
              </option>
            ))}
          </select>
          <input
            className={controlClass}
            aria-label={t('researchLocator')}
            placeholder={t('researchLocator')}
            value={locator}
            maxLength={120}
            onChange={(event) => setLocator(event.target.value)}
          />
        </div>
      )}
      {value?.text ? (
        <div
          className="bg-default text-text max-h-60 overflow-auto rounded p-2 text-sm break-words"
          dangerouslySetInnerHTML={{ __html: value.html }}
        />
      ) : loadFailed || (output && !output.result) ? (
        <p role="alert">{t('researchCitationError')}</p>
      ) : !format ? (
        <p role="status" className="text-passive-1">
          {t('researchCitationLoading')}
        </p>
      ) : (
        <p className="text-passive-1">{t('researchNoCitation')}</p>
      )}
      <div className="flex flex-wrap gap-1">
        <button className={actionClass} type="button" disabled={!value?.text} onClick={() => void copy()}>
          {bibliography ? t('researchCopyBibliography') : t('researchCopyCitation')}
        </button>
        {bibliography && onDownload && value?.text && (
          <>
            <button
              className={actionClass}
              type="button"
              onClick={() => onDownload(value.text, `${bibliographyFilename}.txt`, 'text/plain;charset=utf-8')}
            >
              {t('researchDownloadText')}
            </button>
            <button
              className={actionClass}
              type="button"
              onClick={() => {
                const bibliographyDocument = document.implementation.createHTMLDocument(heading)
                bibliographyDocument.documentElement.lang = i18n.resolvedLanguage ?? 'en-US'
                bibliographyDocument.documentElement.dir = i18n.dir()
                const encoding = bibliographyDocument.createElement('meta')
                encoding.setAttribute('charset', 'utf-8')
                bibliographyDocument.head.prepend(encoding)
                const main = bibliographyDocument.createElement('main')
                main.innerHTML = value.html
                bibliographyDocument.body.append(main)
                onDownload(
                  `<!doctype html>${bibliographyDocument.documentElement.outerHTML}`,
                  `${bibliographyFilename}.html`,
                  'text/html;charset=utf-8',
                )
              }}
            >
              {t('researchDownloadHtml')}
            </button>
          </>
        )}
      </div>
      {copyResult && copyResult.value === value && (
        <p role={copyResult.success ? 'status' : 'alert'} className="text-passive-1 text-xs">
          {t(copyResult.success ? 'researchCitationCopied' : 'researchCitationCopyError')}
        </p>
      )}
    </section>
  )
}
