import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import { useTranslation } from 'react-i18next'
import { sanitizePrintBody } from '@/Components/NoteView/Print/PrintNote'
import {
  loadNoteLayout,
  saveNoteLayout,
  NOTE_LAYOUT_SETTINGS_CHANGED_EVENT,
  PAGE_ZOOM_PRESETS,
  type NoteLayout,
} from './layoutSettings'
import { SCROLL_DOCUMENT_TARGET_EVENT } from './pageViewNavigation'
import { WatermarkLayer } from './WatermarkLayer'
import { geometryMargins, pageGeometryForLayout, PageGeometryError } from '../Lexical/Utils/DocExport/PageLayoutOptions'
import layoutExtras from '@/Internationalization/Resources/en/layoutExtras'
import './DocumentPages.scss'
import { formatPdfPageNumber, substitutePageTokens } from '../Lexical/Utils/PDFExport/pageLayoutRender'

const PX_PER_MM = 96 / 25.4
const GAP = 24
const READ_WINDOW_RADIUS = 2
const PAGE_CONTROLS = {
  Reading: ['viewReadingPageControls', 'viewPreviousReadingPage', 'viewNextReadingPage'],
  Editing: ['viewEditingPageControls', 'viewPreviousEditingPage', 'viewNextEditingPage'],
  Preview: ['viewPreviewPageControls', 'viewPreviousPreviewPage', 'viewNextPreviewPage'],
} as const
const FONT_FAMILY = {
  default: undefined,
  sans: 'sans-serif',
  serif: 'serif',
  mono: 'monospace',
}

function ReadingPageBody({ source, offset }: { source: HTMLElement | null; offset: number }) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = host.current
    if (element && source) {
      element.replaceChildren(source.cloneNode(true))
      return () => element.replaceChildren()
    }
  }, [source])

  return (
    <div className="srn-preview-crop" aria-hidden="true">
      <div
        ref={host}
        className="srn-preview-flow-host"
        style={{ '--srn-preview-offset': `${offset}px` } as CSSProperties}
      />
    </div>
  )
}

function clonePageFlow(root: HTMLElement) {
  const clone = sanitizePrintBody(root.cloneNode(true) as HTMLElement, root)
  clone.removeAttribute('id')
  clone.removeAttribute('style')
  clone.classList.add('srn-page-flow')
  return clone
}
export function screenPageGeometry(layout: NoteLayout) {
  const geometry = pageGeometryForLayout({ ...layout, columns: 1 })
  const margins = geometryMargins(geometry)
  return {
    width: geometry.widthMm * PX_PER_MM,
    height: geometry.heightMm * PX_PER_MM,
    left: margins.left * PX_PER_MM,
    right: margins.right * PX_PER_MM,
    top:
      margins.top * PX_PER_MM +
      (layout.header.enabled || (layout.pageNumbering.enabled && layout.pageNumbering.location === 'header')
        ? (22 * 96) / 72
        : 0),
    bottom:
      margins.bottom * PX_PER_MM +
      (layout.footer.enabled || (layout.pageNumbering.enabled && layout.pageNumbering.location === 'footer')
        ? (22 * 96) / 72
        : 0),
  }
}
export function pageCountForWidth(scrollWidth: number, contentWidth: number, columnGap: number): number {
  return Math.max(1, Math.ceil((Math.max(contentWidth, scrollWidth) + columnGap - 1) / (contentWidth + columnGap)))
}

/** One live Lexical surface. CSS fragmentation paginates its text without splitting or rewriting note nodes. */
export function DocumentPages({ noteUuid, children }: { noteUuid?: string; children: ReactNode }) {
  const { t, i18n } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const editable = useLexicalEditable()
  const [layout, setLayout] = useState(() => loadNoteLayout(noteUuid))
  const [pages, setPages] = useState(1),
    [page, setPage] = useState(0),
    [previewPage, setPreviewPage] = useState(0)
  const [{ width: availableWidth, height: availableHeight }, setAvailableSize] = useState({ width: 0, height: 0 })
  const [readingSource, setReadingSource] = useState<HTMLElement | null>(null)
  const accessibleReadingContent = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null),
    previewContent = useRef<HTMLDivElement>(null)
  const enabled = layout.pagedEditing || layout.pagePreview
  const resolved = useMemo(() => {
    try {
      return { geometry: screenPageGeometry(layout) }
    } catch (error) {
      return {
        error: error instanceof PageGeometryError ? error.key : ('viewInvalidPageGeometry' as const),
      }
    }
  }, [layout])
  const geometry = resolved.geometry
  const paged = layout.pagedEditing && !!geometry
  const vertical = paged && layout.pageMovement === 'vertical'
  const preview = layout.pagePreview && !!geometry && !vertical
  useEffect(() => {
    const element = viewport.current
    if (!element) {
      return
    }
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element
      setAvailableSize((size) => (size.width === width && size.height === height ? size : { width, height }))
    }
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    resize?.observe(element)
    window.addEventListener('resize', measure)
    measure()
    return () => {
      resize?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])
  useEffect(() => {
    const reload = () => setLayout(loadNoteLayout(noteUuid))
    reload()
    setPage(0)
    setPreviewPage(0)
    window.addEventListener(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT, reload)
    window.addEventListener('storage', reload)
    return () => {
      window.removeEventListener(NOTE_LAYOUT_SETTINGS_CHANGED_EVENT, reload)
      window.removeEventListener('storage', reload)
    }
  }, [noteUuid])
  const previewContentLabel = t('viewPagePreviewContent', { defaultValue: 'Page preview content' })
  useEffect(() => {
    const previewHost = previewContent.current
    previewHost?.replaceChildren()
    if (!vertical) {
      setReadingSource(null)
    }
    if (!enabled || !geometry) {
      setPages(1)
      return
    }
    let stopRoot = () => {}
    const unregister = editor.registerRootListener((root) => {
      stopRoot()
      if (!root) {
        previewContent.current?.replaceChildren()
        return
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      let disposed = false
      const measure = () => {
        timer = undefined
        if (disposed) {
          return
        }
        let measured = root
        if (vertical) {
          setReadingSource(clonePageFlow(root))
        } else if (preview && previewContent.current) {
          const clone = clonePageFlow(root)
          clone.setAttribute('aria-label', previewContentLabel)
          previewContent.current.replaceChildren(clone)
          measured = clone
        }
        const count = pageCountForWidth(
          measured.scrollWidth,
          geometry.width - geometry.left - geometry.right,
          geometry.left + geometry.right + GAP,
        )
        setPages(count)
        setPage((value) => Math.min(value, count - 1))
        setPreviewPage((value) => Math.min(value, count - 1))
      }
      const schedule = () => {
        if (timer === undefined) {
          timer = setTimeout(measure, 150)
        }
      }
      const mutation = new MutationObserver(schedule)
      mutation.observe(root, { subtree: true, childList: true, characterData: true })
      const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule)
      resize?.observe(root)
      root.addEventListener('load', schedule, true)
      document.fonts?.addEventListener('loadingdone', schedule)
      schedule()
      stopRoot = () => {
        disposed = true
        clearTimeout(timer)
        mutation.disconnect()
        resize?.disconnect()
        root.removeEventListener('load', schedule, true)
        document.fonts?.removeEventListener('loadingdone', schedule)
      }
    })
    return () => {
      unregister()
      stopRoot()
      previewHost?.replaceChildren()
    }
  }, [editor, enabled, paged, preview, vertical, geometry, noteUuid, previewContentLabel])
  useLayoutEffect(() => {
    const element = accessibleReadingContent.current
    if (vertical && readingSource && element) {
      // The reading view exposes document text once. Its visual pages each clip the same flow.
      element.textContent = readingSource.textContent
      return () => element.replaceChildren()
    }
  }, [readingSource, vertical])
  const width = geometry?.width ?? 794,
    height = geometry?.height ?? 1123,
    left = geometry?.left ?? 57,
    right = geometry?.right ?? 57
  const step = width + GAP
  const verticalStep = height + GAP
  const actualScale =
    layout.readingZoom * (layout.pageZoom || (availableWidth > 0 ? Math.min(1, availableWidth / (width + 48)) : 0.75))
  const scrollToPage = useCallback(
    (index: number) => {
      const element = viewport.current
      if (element) {
        if (vertical) {
          element.scrollTo({ top: index * verticalStep * actualScale, behavior: 'auto' })
        } else {
          const sign = getComputedStyle(element).direction === 'rtl' ? -1 : 1
          element.scrollTo({ left: sign * index * step * actualScale, behavior: 'auto' })
        }
      }
    },
    [actualScale, step, vertical, verticalStep],
  )
  useLayoutEffect(() => {
    const element = viewport.current
    if (element) {
      element.scrollLeft = 0
      element.scrollTop = 0
    }
    setPage(0)
  }, [paged, vertical])
  useEffect(() => {
    if (!vertical) {
      return
    }
    const onTarget = (event: Event) => {
      const root = editor.getRootElement()
      const target = (event as CustomEvent<HTMLElement>).detail
      if (!root || !target || !root.contains(target)) {
        return
      }
      const rootRect = root.getBoundingClientRect()
      const targetRect = target.getBoundingClientRect()
      const rtl = getComputedStyle(root).direction === 'rtl'
      const offset = rtl ? rootRect.right - targetRect.right : targetRect.left - rootRect.left
      const index = Math.max(0, Math.min(pages - 1, Math.floor((offset + 1) / step)))
      event.preventDefault()
      setPage(index)
      scrollToPage(index)
    }
    return editor.registerRootListener((next, previous) => {
      previous?.removeEventListener(SCROLL_DOCUMENT_TARGET_EVENT, onTarget)
      next?.addEventListener(SCROLL_DOCUMENT_TARGET_EVENT, onTarget)
    })
  }, [editor, pages, scrollToPage, step, vertical])
  useEffect(() => {
    if (!paged || vertical || !viewport.current) {
      return
    }
    // Changing <html dir> resets native scrollLeft; Firefox can do so without a scroll event.
    const direction = new MutationObserver(([change]) => {
      if (change.oldValue !== (change.target as HTMLElement).dir) {
        scrollToPage(page)
      }
    })
    direction.observe(viewport.current.ownerDocument.documentElement, {
      attributes: true,
      attributeFilter: ['dir'],
      attributeOldValue: true,
    })
    return () => direction.disconnect()
  }, [page, paged, scrollToPage, vertical])
  const top = geometry?.top ?? 57,
    bottom = geometry?.bottom ?? 57
  const variables = {
    '--srn-paper-width': `${width}px`,
    '--srn-paper-height': `${height}px`,
    '--srn-page-left': `${left}px`,
    '--srn-page-right': `${right}px`,
    '--srn-page-body-width': `${width - left - right}px`,
    '--srn-page-body-height': `${Math.max(1, height - top - bottom)}px`,
    '--srn-page-top': `${top}px`,
    '--srn-page-bottom': `${bottom}px`,
    '--srn-page-column-gap': `${left + right + GAP}px`,
    '--srn-view-continuous-width': `${width * layout.pageZoom}px`,
  } as CSSProperties
  const controls = (current: number, onChange: (index: number) => void, mode: keyof typeof PAGE_CONTROLS) => {
    const [label, previous, next] = PAGE_CONTROLS[mode]
    return (
      <div className="srn-page-controls" role="group" aria-label={t(label, { defaultValue: layoutExtras[label] })}>
        <button
          type="button"
          aria-label={t(previous, { defaultValue: layoutExtras[previous] })}
          disabled={current === 0}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChange(current - 1)}
        >
          ‹
        </button>
        <span>
          {t('viewPagePosition', {
            defaultValue: `Page ${current + 1} of ${pages}`,
            current: unitNumber.format(current + 1),
            total: unitNumber.format(pages),
          })}
        </span>
        <button
          type="button"
          aria-label={t(next, { defaultValue: layoutExtras[next] })}
          disabled={current >= pages - 1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChange(current + 1)}
        >
          ›
        </button>
      </div>
    )
  }
  const band = (location: 'header' | 'footer', index: number) => {
    const value = layout[location]
    const numbering = layout.pageNumbering.enabled && layout.pageNumbering.location === location
    if (!value.enabled && !numbering) {
      return null
    }
    return (
      <div className={location === 'header' ? 'srn-paper-header' : 'srn-paper-footer'}>
        {value.enabled && (
          <div
            style={{
              textAlign: value.align,
              fontWeight: value.bold ? 'bold' : undefined,
              fontStyle: value.italic ? 'italic' : undefined,
              fontFamily: FONT_FAMILY[value.fontId ?? 'default'],
              textDecoration: value.underline ? 'underline' : undefined,
              color: value.color,
              fontSize: value.fontSizePt ? `${value.fontSizePt}pt` : undefined,
            }}
          >
            {substitutePageTokens(value.text, index + 1, pages, layout.pageNumbering.startAt - 1, unitNumber.format)}
          </div>
        )}
        {numbering && (
          <div style={{ textAlign: layout.pageNumbering.align }}>
            {layout.pageNumbering.format === 'page-n'
              ? t('viewPageNumber', {
                  defaultValue: `Page ${index + layout.pageNumbering.startAt}`,
                  number: unitNumber.format(index + layout.pageNumbering.startAt),
                })
              : formatPdfPageNumber(
                  layout.pageNumbering.format,
                  index + layout.pageNumbering.startAt,
                  pages,
                  undefined,
                  unitNumber.format,
                )}
          </div>
        )}
      </div>
    )
  }
  const sheet = (index: number) => (
    <div key={index} className="srn-paper-sheet" aria-hidden="true">
      <WatermarkLayer watermark={layout.watermark} />
      {band('header', index)}
      {band('footer', index)}
    </div>
  )
  const rulerScale = paged ? actualScale : layout.readingZoom
  const rulerWidth = paged ? width * rulerScale : availableWidth
  const rulerStep = 10 * PX_PER_MM * rulerScale
  const rulerTicks = Math.floor(rulerWidth / rulerStep)
  const unitNumber = new Intl.NumberFormat(i18n.resolvedLanguage)
  const percentFormat = new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'percent' })
  const firstReadingPage = Math.max(0, page - READ_WINDOW_RADIUS)
  const lastReadingPage = Math.min(pages - 1, page + READ_WINDOW_RADIUS)
  return (
    <div
      className="srn-document-pages"
      style={variables}
      data-srn-paged-editing={paged ? 'true' : undefined}
      data-srn-page-movement={paged ? layout.pageMovement : undefined}
      data-srn-gridlines={layout.showGridlines ? 'true' : undefined}
      data-srn-fixed-view-width={!paged && layout.pageZoom ? 'true' : undefined}
    >
      {enabled && resolved.error && (
        <p role="alert" className="text-danger p-2 text-xs">
          {t(resolved.error, { defaultValue: layoutExtras[resolved.error] })}
        </p>
      )}
      {paged && (
        <div className="srn-page-bar" data-srn-print-exclude="true">
          {controls(
            page,
            (index) => {
              setPage(index)
              scrollToPage(index)
            },
            vertical || !editable ? 'Reading' : 'Editing',
          )}
          <label>
            {t('viewPageWidth')}{' '}
            <select
              aria-label={t('viewPageWidth')}
              value={layout.pageZoom}
              onChange={(event) =>
                saveNoteLayout(noteUuid, { ...loadNoteLayout(noteUuid), pageZoom: Number(event.target.value) })
              }
            >
              {PAGE_ZOOM_PRESETS.map((value) => (
                <option key={value} value={value}>
                  {value ? percentFormat.format(value) : t('viewFitPageWidth')}
                </option>
              ))}
            </select>
          </label>
          {vertical && (
            <button
              type="button"
              className="border-border bg-default rounded border px-2 py-1"
              onClick={() => saveNoteLayout(noteUuid, { ...loadNoteLayout(noteUuid), pageMovement: 'horizontal' })}
            >
              {t(editable ? 'viewEditOnPages' : 'viewSideToSidePages')}
            </button>
          )}
        </div>
      )}
      {layout.showRuler && (
        <div className="srn-view-ruler-rail" data-srn-print-exclude="true">
          <div
            className="srn-view-ruler"
            role="img"
            aria-label={t('viewRulerInCentimetres')}
            style={
              {
                width: rulerWidth,
                '--ruler-minor': `${PX_PER_MM * rulerScale}px`,
                '--ruler-major': `${rulerStep}px`,
                '--ruler-start-margin': paged ? `${left * rulerScale}px` : '0px',
                '--ruler-end-margin': paged ? `${right * rulerScale}px` : '0px',
              } as CSSProperties
            }
          >
            {Array.from({ length: rulerTicks + 1 }, (_, index) => (
              <span key={index} aria-hidden="true" style={{ left: index * rulerStep + 2 }}>
                {unitNumber.format(index)}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="srn-document-page-panes">
        <div
          ref={viewport}
          className="srn-document-edit-viewport"
          onScroll={(event) => {
            if (paged) {
              const element = event.currentTarget
              const rtl = getComputedStyle(element).direction === 'rtl'
              const offset = vertical ? element.scrollTop : rtl ? -element.scrollLeft : element.scrollLeft
              const stride = (vertical ? verticalStep : step) * actualScale
              setPage(Math.max(0, Math.min(pages - 1, Math.round(offset / stride))))
            }
          }}
        >
          <div
            className="srn-document-edit-track"
            style={
              paged && !vertical
                ? { width: pages * step - GAP + 48, height: height + 48, zoom: actualScale }
                : !paged && layout.readingZoom !== 1
                  ? { zoom: layout.readingZoom }
                  : undefined
            }
            inert={vertical || undefined}
          >
            {paged && !vertical && (
              <div className="srn-paper-sheets">{Array.from({ length: pages }, (_, index) => sheet(index))}</div>
            )}
            {children}
          </div>
          {vertical && (
            <>
              <div
                className="srn-vertical-page-track"
                style={{
                  width: (width + 48) * actualScale,
                  height: Math.max(
                    (pages * verticalStep - GAP + 48) * actualScale,
                    (pages - 1) * verticalStep * actualScale + availableHeight,
                  ),
                }}
                aria-hidden="true"
                data-srn-print-exclude="true"
              >
                {Array.from({ length: lastReadingPage - firstReadingPage + 1 }, (_, localIndex) => {
                  const index = firstReadingPage + localIndex
                  return (
                    <div
                      key={index}
                      className="srn-vertical-page-slot"
                      style={{ top: (24 + index * verticalStep) * actualScale, insetInlineStart: 24 * actualScale }}
                    >
                      <div className="srn-preview-paper" style={{ zoom: actualScale }}>
                        {sheet(index)}
                        <ReadingPageBody source={readingSource} offset={index * step} />
                      </div>
                    </div>
                  )
                })}
              </div>
              <div ref={accessibleReadingContent} className="sr-only" data-srn-print-exclude="true" />
            </>
          )}
        </div>
        {preview && (
          <aside
            className="srn-page-preview"
            aria-label={t('viewPaginatedPreview', { defaultValue: 'Paginated note preview' })}
            data-srn-print-exclude="true"
          >
            {controls(previewPage, setPreviewPage, 'Preview')}
            <div className="srn-preview-window">
              <div className="srn-preview-paper" style={{ zoom: 0.4 }}>
                {sheet(previewPage)}
                <div className="srn-preview-crop">
                  <div
                    ref={previewContent}
                    className="srn-preview-flow-host"
                    style={{ '--srn-preview-offset': `${previewPage * step}px` } as CSSProperties}
                  />
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}
