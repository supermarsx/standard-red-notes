import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { sanitizePrintBody } from '@/Components/NoteView/Print/PrintNote'
import { loadNoteLayout, NOTE_LAYOUT_SETTINGS_CHANGED_EVENT, type NoteLayout } from './layoutSettings'
import { geometryMargins, pageGeometryForLayout } from '../Lexical/Utils/DocExport/PageLayoutOptions'
import './DocumentPages.scss'
import { formatPdfPageNumber, substitutePageTokens } from '../Lexical/Utils/PDFExport/pageLayoutRender'

const PX_PER_MM = 96 / 25.4
const GAP = 24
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
  const [editor] = useLexicalComposerContext()
  const [layout, setLayout] = useState(() => loadNoteLayout(noteUuid))
  const [pages, setPages] = useState(1),
    [page, setPage] = useState(0),
    [previewPage, setPreviewPage] = useState(0)
  const [scale, setScale] = useState(0)
  const [availableWidth, setAvailableWidth] = useState(0)
  const viewport = useRef<HTMLDivElement>(null),
    previewContent = useRef<HTMLDivElement>(null)
  const enabled = layout.pagedEditing || layout.pagePreview
  const resolved = useMemo(() => {
    try {
      return { geometry: screenPageGeometry(layout) }
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Update the page dimensions and margins.' }
    }
  }, [layout])
  const geometry = resolved.geometry
  const paged = layout.pagedEditing && !!geometry
  const preview = layout.pagePreview && !!geometry
  useEffect(() => {
    const element = viewport.current
    if (!element) {
      return
    }
    const measure = () => setAvailableWidth(element.clientWidth)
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
  useEffect(() => {
    const previewHost = previewContent.current
    previewHost?.replaceChildren()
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
        if (preview && previewContent.current) {
          const clone = sanitizePrintBody(root.cloneNode(true) as HTMLElement, root)
          clone.removeAttribute('id')
          clone.removeAttribute('style')
          clone.classList.add('srn-page-flow')
          clone.setAttribute('aria-label', 'Page preview content')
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
  }, [editor, enabled, paged, preview, geometry, noteUuid])
  const width = geometry?.width ?? 794,
    height = geometry?.height ?? 1123,
    left = geometry?.left ?? 57,
    right = geometry?.right ?? 57
  const step = width + GAP
  const actualScale = scale || (availableWidth > 0 ? Math.min(1, availableWidth / (width + 48)) : 0.75)
  const scrollToPage = useCallback(
    (index: number) => {
      const element = viewport.current
      if (element) {
        const sign = getComputedStyle(element).direction === 'rtl' ? -1 : 1
        element.scrollTo({ left: sign * index * step * actualScale, behavior: 'auto' })
      }
    },
    [actualScale, step],
  )
  useEffect(() => {
    if (!paged || !viewport.current) {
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
  }, [page, paged, scrollToPage])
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
  } as CSSProperties
  const controls = (current: number, onChange: (index: number) => void, label: string) => (
    <div className="srn-page-controls" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Previous ${label}`}
        disabled={current === 0}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onChange(current - 1)}
      >
        ‹
      </button>
      <span>
        Page {current + 1} of {pages}
      </span>
      <button
        type="button"
        aria-label={`Next ${label}`}
        disabled={current >= pages - 1}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onChange(current + 1)}
      >
        ›
      </button>
    </div>
  )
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
              color: value.color,
              fontSize: value.fontSizePt ? `${value.fontSizePt}pt` : undefined,
            }}
          >
            {substitutePageTokens(value.text, index + 1, pages, layout.pageNumbering.startAt - 1)}
          </div>
        )}
        {numbering && (
          <div style={{ textAlign: layout.pageNumbering.align }}>
            {formatPdfPageNumber(layout.pageNumbering.format, index + layout.pageNumbering.startAt, pages)}
          </div>
        )}
      </div>
    )
  }
  const sheet = (index: number) => (
    <div key={index} className="srn-paper-sheet" aria-hidden="true">
      {band('header', index)}
      {band('footer', index)}
    </div>
  )
  return (
    <div className="srn-document-pages" style={variables} data-srn-paged-editing={paged ? 'true' : undefined}>
      {enabled && resolved.error && (
        <p role="alert" className="text-danger p-2 text-xs">
          {resolved.error}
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
            'editing page',
          )}
          <label>
            Zoom{' '}
            <select
              aria-label="Page editing zoom"
              value={scale}
              onChange={(event) => setScale(Number(event.target.value))}
            >
              <option value={0}>Fit width</option>
              {[0.5, 0.75, 1, 1.25].map((value) => (
                <option key={value} value={value}>
                  {value * 100}%
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="srn-document-page-panes">
        <div
          ref={viewport}
          className="srn-document-edit-viewport"
          onScroll={(event) => {
            if (paged) {
              const element = event.currentTarget
              const offset = getComputedStyle(element).direction === 'rtl' ? -element.scrollLeft : element.scrollLeft
              setPage(Math.max(0, Math.min(pages - 1, Math.round(offset / (step * actualScale)))))
            }
          }}
        >
          <div
            className="srn-document-edit-track"
            style={paged ? { width: pages * step - GAP + 48, height: height + 48, zoom: actualScale } : undefined}
          >
            {paged && (
              <div className="srn-paper-sheets">{Array.from({ length: pages }, (_, index) => sheet(index))}</div>
            )}
            {children}
          </div>
        </div>
        {preview && (
          <aside className="srn-page-preview" aria-label="Paginated note preview" data-srn-print-exclude="true">
            {controls(previewPage, setPreviewPage, 'preview page')}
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
