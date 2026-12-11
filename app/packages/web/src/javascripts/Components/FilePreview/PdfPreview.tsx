import { FunctionComponent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Spinner from '@/Components/Spinner/Spinner'
import Icon from '@/Components/Icon/Icon'
import StyledTooltip from '../StyledTooltip/StyledTooltip'
import { copyTextToClipboard } from '@/Utils/copyTextToClipboard'
import { sanitizeFileErrorDetail } from '@/Utils/FileErrorMessage'
import { normalizeDecimalDigits } from '@/Utils/normalizeDecimalDigits'
import { setMobileTextSizeAdjust } from '@/Utils/setMobileTextSizeAdjust'
import { formatPdfDeepLink, PdfDeepLinkTarget } from './PdfDeepLink'
import { getPdfjs, PDFDocumentProxy, PDFPageProxy } from './pdfjs'
import { findMatchesAcrossPages, joinTextItems, PdfPageText, PdfSearchMatch, wrapMatchIndex } from './pdfSearch'
import {
  buildOcrFileKey,
  getOcrServerConfig,
  joinPageTexts,
  mergeOcrWithEmbedded,
  OcrPageText,
  OcrServerConfig,
  parseServerOcrConfig,
  readOcrCache,
  resolveBrowserOcrConfig,
  ServerOcrConfig,
  ServerOcrConfigResponse,
  serverOcrIssue,
  ServerOcrResponseError,
  writeOcrCache,
} from './pdfOcr'
import { PdfOcrPageRenderError } from './renderPdfOcrPage'
import type { OcrProgress } from './runPdfOcr'
import type { WebApplication } from '@/Application/WebApplication'
import { useTranslation } from 'react-i18next'

type Props = {
  /** Used for the authenticated server-OCR config + recognize requests. */
  application?: WebApplication
  bytes: Uint8Array
  /** FileItem uuid, used to build a shareable deep link. */
  fileUuid?: string
  /** FileItem remoteIdentifier — part of the OCR cache key (changes on edit). */
  fileRemoteIdentifier?: string
  /** Optional location to scroll/highlight on open. */
  target?: PdfDeepLinkTarget
}

/** Phases of the client-side OCR action. */
type OcrStatus = 'idle' | 'running' | 'done' | 'error'

/** Where OCR ran: in the browser (E2E-safe) or on the server (E2E downgrade). */
type OcrMode = 'browser' | 'server'

const MIN_SCALE = 0.25
const MAX_SCALE = 4
const SCALE_STEP = 0.2
/** Debounce (ms) before a typed query is committed and matches recomputed. */
const SEARCH_DEBOUNCE_MS = 250

function normalizePageInput(value: string): string {
  return normalizeDecimalDigits(value).replace(/[^0-9]/g, '')
}

/**
 * Renders a single PDF page (canvas + selectable text layer) once it scrolls
 * near the viewport. Pages that are far away render a sized placeholder so the
 * scroll height is correct without paying the render cost (lazy rendering).
 */
export const PdfPage: FunctionComponent<{
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdfjs: any
  page: PDFPageProxy
  pageNumber: number
  scale: number
  searchQuery: string
  matchCase: boolean
  isActiveMatchPage: boolean
  registerContainer: (pageNumber: number, el: HTMLElement | null) => void
}> = ({ pdfjs, page, pageNumber, scale, searchQuery, matchCase, isActiveMatchPage, registerContainer }) => {
  const { t } = useTranslation('files')
  const wrapperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textLayerRef = useRef<HTMLDivElement>(null)
  const [isVisible, setIsVisible] = useState(false)
  const [isRendered, setIsRendered] = useState(false)
  const loadNow = useCallback(() => setIsVisible(true), [])

  const baseViewport = useMemo(() => page.getViewport({ scale }), [page, scale])

  // Observe visibility so we only render pages near the viewport.
  useEffect(() => {
    if (isVisible) {
      return
    }
    const wrapper = wrapperRef.current
    if (!wrapper) {
      return
    }
    if (typeof IntersectionObserver === 'undefined') {
      loadNow()
      return
    }
    const scrollParent = wrapper.closest('[data-pdf-scroll-container]')
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            loadNow()
          }
        }
      },
      { root: scrollParent instanceof HTMLElement ? scrollParent : null, rootMargin: '800px 0px' },
    )
    observer.observe(wrapper)
    return () => observer.disconnect()
  }, [isVisible, loadNow])

  useEffect(() => {
    registerContainer(pageNumber, wrapperRef.current)
    return () => registerContainer(pageNumber, null)
  }, [pageNumber, registerContainer])

  // Render canvas + text layer when visible / scale changes.
  useEffect(() => {
    if (!isVisible) {
      return
    }
    let cancelled = false
    let renderTask: { cancel: () => void } | undefined
    let textLayer: { cancel: () => void } | undefined

    const render = async () => {
      const canvas = canvasRef.current
      const textLayerDiv = textLayerRef.current
      if (!canvas || !textLayerDiv) {
        return
      }
      setMobileTextSizeAdjust(textLayerDiv, 'none')

      const outputScale = window.devicePixelRatio || 1
      const viewport = page.getViewport({ scale })
      canvas.width = Math.floor(viewport.width * outputScale)
      canvas.height = Math.floor(viewport.height * outputScale)
      canvas.style.width = `${Math.floor(viewport.width)}px`
      canvas.style.height = `${Math.floor(viewport.height)}px`

      const context = canvas.getContext('2d')
      if (!context) {
        return
      }

      try {
        renderTask = page.render({
          canvasContext: context,
          viewport,
          transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any)
        await (renderTask as unknown as { promise: Promise<void> }).promise

        if (cancelled) {
          return
        }

        // Text layer for selection + search highlighting.
        textLayerDiv.replaceChildren()
        textLayerDiv.style.setProperty('--scale-factor', `${scale}`)
        textLayerDiv.style.width = `${Math.floor(viewport.width)}px`
        textLayerDiv.style.height = `${Math.floor(viewport.height)}px`

        const textContentSource = page.streamTextContent({ includeMarkedContent: true })
        textLayer = new pdfjs.TextLayer({
          textContentSource,
          container: textLayerDiv,
          viewport,
        })
        await (textLayer as unknown as { render: () => Promise<void> }).render()

        if (!cancelled) {
          setIsRendered(true)
        }
      } catch (error) {
        // RenderingCancelledException is expected on rapid scale changes.
        if (!cancelled) {
          // eslint-disable-next-line no-console
          console.debug('PDF page render interrupted', error)
        }
      }
    }

    void render()

    return () => {
      cancelled = true
      try {
        renderTask?.cancel()
      } catch {
        /* noop */
      }
      try {
        textLayer?.cancel()
      } catch {
        /* noop */
      }
    }
  }, [isVisible, page, scale, pdfjs])

  // Highlight search matches inside the rendered text layer.
  useEffect(() => {
    const textLayerDiv = textLayerRef.current
    if (!textLayerDiv || !isRendered) {
      return
    }

    const spans = Array.from(textLayerDiv.querySelectorAll('span'))
    const rawQuery = searchQuery.trim()
    const query = matchCase ? rawQuery : rawQuery.toLowerCase()

    let firstMatch: HTMLElement | undefined
    for (const span of spans) {
      const spanText = span.textContent || ''
      const text = matchCase ? spanText : spanText.toLowerCase()
      const matched = query.length > 0 && text.includes(query)
      span.classList.toggle('pdf-search-highlight', matched)
      span.classList.toggle('pdf-search-highlight-active', matched && isActiveMatchPage)
      if (matched && !firstMatch) {
        firstMatch = span
      }
    }

    if (isActiveMatchPage && firstMatch) {
      firstMatch.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  }, [searchQuery, matchCase, isRendered, isActiveMatchPage])

  return (
    <div
      ref={wrapperRef}
      data-pdf-page={pageNumber}
      className="relative mx-auto my-2 bg-white shadow-md"
      style={{ width: `${Math.floor(baseViewport.width)}px`, height: `${Math.floor(baseViewport.height)}px` }}
    >
      <canvas ref={canvasRef} className="block" />
      <div ref={textLayerRef} className="textLayer pdf-text-layer absolute top-0 left-0 overflow-hidden opacity-100" />
      {!isRendered && (
        <div className="text-passive-1 absolute inset-0 flex items-center justify-center">
          {isVisible ? (
            <Spinner className="h-5 w-5" />
          ) : (
            <button
              className="border-border bg-default text-text hover:bg-contrast rounded border px-2.5 py-1.5 text-sm"
              onClick={loadNow}
              type="button"
            >
              {t('pdfLoadPage', { page: pageNumber })}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

const PdfPreview: FunctionComponent<Props> = ({ application, bytes, fileUuid, fileRemoteIdentifier, target }) => {
  const { t, i18n } = useTranslation('files')
  const pageNumberFormat = useMemo(() => new Intl.NumberFormat(i18n.resolvedLanguage), [i18n.resolvedLanguage])
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [pdfjs, setPdfjs] = useState<any>()
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [pages, setPages] = useState<PDFPageProxy[]>([])
  const [loadError, setLoadError] = useState<
    'pdfPasswordProtected' | 'pdfInvalidDocument' | 'pdfCorruptedOrProtected'
  >()
  const [scale, setScale] = useState(1)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageInput, setPageInput] = useState('1')
  const [showSearch, setShowSearch] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [committedQuery, setCommittedQuery] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [matches, setMatches] = useState<PdfSearchMatch[]>([])
  const [activeMatchIndex, setActiveMatchIndex] = useState(0)

  // --- OCR (client-side, gated by a server-exposed flag) -------------------
  // Files are end-to-end encrypted, so OCR cannot run on the server. The server
  // only exposes an enable flag + default language (read here); the actual OCR
  // runs in the browser on the already-decrypted page canvases.
  // The baked window.* config (OCR_ENABLED / OCR_DEFAULT_LANGUAGE), read once.
  const windowOcrConfig = useMemo(() => getOcrServerConfig(), [])
  // Standard Red Notes: the EFFECTIVE browser-OCR config. Starts at the baked
  // window.* value and is superseded at runtime by the admin overlay when the
  // server's /v1/ocr/config exposes it — so an admin can toggle on-device OCR
  // without rebuilding the web container. Kept in state, updated by the fetch
  // effect below.
  const [ocrConfig, setOcrConfig] = useState<OcrServerConfig>(windowOcrConfig)
  const [ocrStatus, setOcrStatus] = useState<OcrStatus>('idle')
  const [ocrProgress, setOcrProgress] = useState<OcrProgress | undefined>()
  const [ocrErrorDetail, setOcrErrorDetail] = useState<string>()
  const [ocrFailure, setOcrFailure] = useState<PdfOcrPageRenderError | ServerOcrResponseError>()
  const serverIssue = ocrFailure instanceof ServerOcrResponseError ? serverOcrIssue(ocrFailure) : undefined
  /** Per-page extracted text (embedded + OCR merged) once OCR has run. */
  const [extractedPages, setExtractedPages] = useState<OcrPageText[] | undefined>()
  /** True when `extractedPages` came straight from cache (no OCR run needed). */
  const [ocrFromCache, setOcrFromCache] = useState(false)
  /** Which path the in-flight / last OCR used (for progress + warning copy). */
  const [ocrMode, setOcrMode] = useState<OcrMode>('browser')
  const ocrAbortRef = useRef<AbortController | undefined>(undefined)

  // --- SERVER-side OCR availability (OPT-IN, E2E downgrade) -----------------
  // Browser OCR (above) keeps everything on-device. Server OCR uploads decrypted
  // page images to the server (leaves end-to-end encryption, like the AI proxy),
  // so it is offered ONLY when the authenticated /v1/ocr/config endpoint reports
  // it available for this user (operator env master switch AND the admin-managed
  // per-user allow flag). Fetched at runtime because availability is per-user.
  const [serverOcr, setServerOcr] = useState<ServerOcrConfig | undefined>()

  const ocrCacheKey = useMemo(
    () => (fileUuid ? buildOcrFileKey(fileUuid, fileRemoteIdentifier) : undefined),
    [fileUuid, fileRemoteIdentifier],
  )

  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const pageContainers = useRef<Map<number, HTMLElement>>(new Map())
  const didApplyInitialTarget = useRef(false)

  const registerContainer = useCallback((pageNumber: number, el: HTMLElement | null) => {
    if (el) {
      pageContainers.current.set(pageNumber, el)
    } else {
      pageContainers.current.delete(pageNumber)
    }
  }, [])

  // Load the PDF document (pdfjs is dynamically imported -> code-split).
  useEffect(() => {
    let cancelled = false
    let loadingTask: { destroy: () => void } | undefined
    setLoadError(undefined)

    const load = async () => {
      try {
        const lib = getPdfjs()
        if (cancelled) {
          return
        }
        setPdfjs(lib)
        // Clone bytes so pdf.js can transfer the buffer to the worker without
        // detaching the caller's Uint8Array (which other previews may reuse).
        const data = bytes.slice(0)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        loadingTask = (lib as any).getDocument({ data })
        const document = await (loadingTask as unknown as { promise: Promise<PDFDocumentProxy> }).promise
        if (cancelled) {
          return
        }
        setPdf(document)

        const loadedPages: PDFPageProxy[] = []
        for (let i = 1; i <= document.numPages; i++) {
          loadedPages.push(await document.getPage(i))
          if (cancelled) {
            return
          }
        }
        setPages(loadedPages)
      } catch (error) {
        if (!cancelled) {
          console.error('Failed to load PDF', error)
          const errorName = error instanceof Error ? error.name : undefined
          const key =
            errorName === 'PasswordException'
              ? 'pdfPasswordProtected'
              : errorName === 'InvalidPDFException'
                ? 'pdfInvalidDocument'
                : 'pdfCorruptedOrProtected'
          setLoadError(key)
        }
      }
    }

    void load()

    return () => {
      cancelled = true
      try {
        loadingTask?.destroy()
      } catch {
        /* noop */
      }
    }
  }, [bytes])

  // NOTE: The document is torn down via the loading task's `destroy()` in the
  // load effect above (fired on unmount and whenever `bytes` change). That is
  // the canonical teardown in pdfjs-dist 6 — destroying the loading task
  // destroys the worker/transport that owns this document proxy. Older pdfjs
  // exposed `PDFDocumentProxy.destroy()`; it was removed, so there is no
  // separate document-level teardown to call here.
  const numPages = pdf?.numPages ?? 0

  const scrollToPage = useCallback((pageNumber: number) => {
    const el = pageContainers.current.get(pageNumber)
    if (el) {
      el.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
  }, [])

  // Apply an incoming deep-link target once pages are ready.
  useEffect(() => {
    if (didApplyInitialTarget.current || pages.length === 0 || !target) {
      return
    }
    didApplyInitialTarget.current = true

    if (target.page && target.page >= 1 && target.page <= pages.length) {
      setCurrentPage(target.page)
      setPageInput(String(target.page))
      // Wait a tick for placeholders to mount before scrolling.
      window.setTimeout(() => scrollToPage(target.page as number), 50)
    }
    if (target.quote) {
      setShowSearch(true)
      setSearchQuery(target.quote)
      setCommittedQuery(target.quote)
    }
  }, [pages, target, scrollToPage])

  // Track which page is currently centered for the page-number indicator.
  useEffect(() => {
    const container = scrollContainerRef.current
    if (!container || pages.length === 0 || typeof IntersectionObserver === 'undefined') {
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        if (visible) {
          const pageNumber = Number(visible.target.getAttribute('data-pdf-page'))
          if (pageNumber) {
            setCurrentPage(pageNumber)
            setPageInput(String(pageNumber))
          }
        }
      },
      { root: container, threshold: [0.25, 0.5, 0.75] },
    )
    pageContainers.current.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [pages])

  // Debounce typed input -> committed query so we don't re-scan the whole
  // document on every keystroke.
  useEffect(() => {
    const handle = window.setTimeout(() => setCommittedQuery(searchQuery), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(handle)
  }, [searchQuery])

  // Compute search matches across all pages when the committed query (or the
  // match-case toggle) changes. Page text is extracted lazily here, not on load.
  useEffect(() => {
    let cancelled = false
    const query = committedQuery.trim()
    if (!query || pages.length === 0) {
      setMatches([])
      setActiveMatchIndex(0)
      return
    }

    const run = async () => {
      let pageTexts: PdfPageText[]
      if (extractedPages) {
        // OCR has run: search the merged (embedded + OCR) text so image-only
        // pages are searchable too.
        pageTexts = extractedPages.map((p) => ({ pageNumber: p.pageNumber, text: p.text }))
      } else {
        pageTexts = []
        for (const page of pages) {
          const content = await page.getTextContent()
          if (cancelled) {
            return
          }
          pageTexts.push({ pageNumber: page.pageNumber, text: joinTextItems(content.items) })
        }
      }
      const found = findMatchesAcrossPages(pageTexts, query, matchCase)
      if (!cancelled) {
        const preferredPage = query === target?.quote?.trim() ? target?.page : undefined
        const preferredMatch = preferredPage ? found.findIndex((match) => match.pageNumber === preferredPage) : 0
        setMatches(found)
        setActiveMatchIndex(Math.max(0, preferredMatch))
        if (found[preferredMatch]) {
          scrollToPage(found[preferredMatch].pageNumber)
        }
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [committedQuery, matchCase, pages, scrollToPage, extractedPages, target?.page, target?.quote])

  // Load any cached OCR result for this file as soon as the file key is known,
  // so reopening a previously-OCR'd file is instant (never re-OCR unchanged
  // files). A cache miss leaves the action available to run.
  useEffect(() => {
    if (!ocrCacheKey) {
      return
    }
    const cached = readOcrCache(ocrCacheKey)
    if (cached && cached.length > 0) {
      setExtractedPages(cached)
      setOcrFromCache(true)
      setOcrStatus('done')
    }
  }, [ocrCacheKey])

  // Cancel any in-flight OCR on unmount.
  useEffect(() => {
    return () => {
      ocrAbortRef.current?.abort()
    }
  }, [])

  // Ask the server whether server-side OCR is available for THIS user. Only when
  // the browser-OCR action is enabled (the env flag) is there any point offering
  // an alternative path. Availability is per-user (admin allow flag), so it is
  // resolved at runtime via the authenticated config endpoint. Fails closed.
  // Standard Red Notes: fetched unconditionally (when signed in) so the admin
  // overlay can ENABLE browser OCR even when the baked window flag is off — the
  // effective browser-OCR config AND the per-user server-OCR availability both
  // come from this one authenticated call. Fails closed to the baked window
  // config on any error.
  useEffect(() => {
    if (!application) {
      return
    }
    let cancelled = false
    const fetchConfig = async () => {
      try {
        const response = await application.ocrConfigRequest<ServerOcrConfigResponse>('/v1/ocr/config')
        if (!cancelled) {
          setOcrConfig(resolveBrowserOcrConfig(windowOcrConfig, response ?? undefined))
          setServerOcr(parseServerOcrConfig(response))
        }
      } catch {
        if (!cancelled) {
          setOcrConfig(windowOcrConfig)
          setServerOcr({ available: false, defaultLanguage: windowOcrConfig.defaultLanguage })
        }
      }
    }
    void fetchConfig()
    return () => {
      cancelled = true
    }
  }, [application, windowOcrConfig])

  const runOcr = useCallback(
    async (mode: OcrMode = 'browser') => {
      if (pages.length === 0 || ocrStatus === 'running') {
        return
      }
      // Guard: only run server OCR when the server reports it available.
      if (mode === 'server' && (!serverOcr?.available || !application)) {
        return
      }

      setOcrStatus('running')
      setOcrMode(mode)
      setOcrErrorDetail(undefined)
      setOcrFailure(undefined)
      setOcrProgress({ totalPages: 0, completedPages: 0, pageProgress: 0 })

      const controller = new AbortController()
      ocrAbortRef.current = controller

      try {
        let embedded: OcrPageText[]
        let ocr: OcrPageText[]
        if (mode === 'server') {
          // E2E DOWNGRADE: uploads decrypted page images to the server.
          const { runServerPdfOcr } = await import('./runServerPdfOcr')
          ;({ embedded, ocr } = await runServerPdfOcr({
            pages,
            language: serverOcr?.defaultLanguage ?? ocrConfig.defaultLanguage,
            onProgress: setOcrProgress,
            signal: controller.signal,
            post: (body, signal) =>
              application!.ocrRecognizeRequest('/v1/ocr/recognize', body, signal) as ReturnType<
                Parameters<typeof runServerPdfOcr>[0]['post']
              >,
          }))
        } else {
          // Lazy-load the heavy OCR runner (tesseract.js) so it is code-split out
          // of the main bundle and only fetched when the user requests OCR.
          const { runPdfOcr } = await import('./runPdfOcr')
          ;({ embedded, ocr } = await runPdfOcr({
            pages,
            language: ocrConfig.defaultLanguage,
            onProgress: setOcrProgress,
            signal: controller.signal,
          }))
        }
        const merged = mergeOcrWithEmbedded(embedded, ocr)
        setExtractedPages(merged)
        setOcrFromCache(false)
        setOcrStatus('done')
        if (ocrCacheKey) {
          writeOcrCache(ocrCacheKey, merged)
        }
      } catch (error) {
        if ((error as DOMException)?.name === 'AbortError') {
          setOcrStatus('idle')
          return
        }

        console.error('PDF OCR failed', error)
        if (error instanceof PdfOcrPageRenderError) {
          setOcrFailure(error)
        } else if (mode === 'server') {
          if (error instanceof ServerOcrResponseError) {
            setOcrFailure(error)
          }
          if (!(error instanceof ServerOcrResponseError) || serverOcrIssue(error).key === 'serverOcrHttpError') {
            setOcrErrorDetail(sanitizeFileErrorDetail(error))
          }
        }
        setOcrStatus('error')
      } finally {
        ocrAbortRef.current = undefined
      }
    },
    [pages, ocrStatus, ocrConfig.defaultLanguage, ocrCacheKey, serverOcr, application],
  )

  const cancelOcr = useCallback(() => {
    ocrAbortRef.current?.abort()
  }, [])

  const copyExtractedText = useCallback(() => {
    if (!extractedPages) {
      return
    }
    const text = joinPageTexts(extractedPages)
    if (text.length > 0) {
      copyTextToClipboard(text, () => i18n.t('files:copiedExtractedText'))
    }
  }, [extractedPages, i18n])

  const activeMatchPage = matches[activeMatchIndex]?.pageNumber

  const goToMatch = useCallback(
    (delta: number) => {
      if (matches.length === 0) {
        return
      }
      const next = wrapMatchIndex(activeMatchIndex, delta, matches.length)
      setActiveMatchIndex(next)
      scrollToPage(matches[next].pageNumber)
    },
    [matches, activeMatchIndex, scrollToPage],
  )

  const openSearch = useCallback(() => {
    setShowSearch(true)
    // Focus the input on the next tick (after it mounts / re-renders).
    window.setTimeout(() => {
      searchInputRef.current?.focus()
      searchInputRef.current?.select()
    }, 0)
  }, [])

  const closeSearch = useCallback(() => {
    setShowSearch(false)
    setSearchQuery('')
    setCommittedQuery('')
  }, [])

  // Ctrl/Cmd+F opens (or re-focuses) the in-document find bar. The listener is
  // scoped to the PDF view's root, so it does not hijack the global app find
  // shortcut anywhere else. We only preventDefault when actually inside the PDF.
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if ((event.metaKey || event.ctrlKey) && (event.key === 'f' || event.key === 'F')) {
        event.preventDefault()
        event.stopPropagation()
        openSearch()
        return
      }
      if (event.key === 'Escape' && showSearch) {
        // Let Escape close the find bar without bubbling to the modal's own
        // Escape-to-dismiss handler.
        event.stopPropagation()
        closeSearch()
      }
    },
    [openSearch, closeSearch, showSearch],
  )

  const zoomIn = () => setScale((s) => Math.min(MAX_SCALE, Math.round((s + SCALE_STEP) * 100) / 100))
  const zoomOut = () => setScale((s) => Math.max(MIN_SCALE, Math.round((s - SCALE_STEP) * 100) / 100))

  const fitWidth = useCallback(() => {
    const container = scrollContainerRef.current
    const firstPage = pages[0]
    if (!container || !firstPage) {
      return
    }
    const viewport = firstPage.getViewport({ scale: 1 })
    const available = container.clientWidth - 32
    if (viewport.width > 0 && available > 0) {
      setScale(Math.max(MIN_SCALE, Math.min(MAX_SCALE, available / viewport.width)))
    }
  }, [pages])

  const commitPageInput = useCallback(() => {
    const value = parseInt(pageInput, 10)
    if (Number.isFinite(value) && value >= 1 && value <= numPages) {
      setCurrentPage(value)
      scrollToPage(value)
    } else {
      setPageInput(String(currentPage))
    }
  }, [pageInput, numPages, currentPage, scrollToPage])

  const goToPage = useCallback(
    (pageNumber: number) => {
      const clamped = Math.min(Math.max(pageNumber, 1), numPages)
      setCurrentPage(clamped)
      setPageInput(String(clamped))
      scrollToPage(clamped)
    },
    [numPages, scrollToPage],
  )

  const copyPageLink = useCallback(() => {
    if (!fileUuid) {
      return
    }
    const link = formatPdfDeepLink(fileUuid, { page: currentPage })
    copyTextToClipboard(link, () => i18n.t('files:copiedLinkToPage', { page: currentPage }))
  }, [fileUuid, currentPage, i18n])

  const copyQuoteLink = useCallback(() => {
    if (!fileUuid) {
      return
    }
    const selection = window.getSelection()?.toString().trim()
    if (!selection) {
      return
    }
    const link = formatPdfDeepLink(fileUuid, { page: currentPage, quote: selection })
    copyTextToClipboard(link, () => i18n.t('files:copiedLinkToSelectedText'))
  }, [fileUuid, currentPage, i18n])

  if (loadError) {
    return (
      <div className="flex flex-grow flex-col items-center justify-center p-4 text-center" role="alert">
        <Icon type="file-pdf" size="large" className="text-passive-1 mb-3" />
        <div className="text-base font-bold">{t('unableToRenderPdf')}</div>
        <p className="text-passive-0 mt-1 max-w-[40ch] text-sm">{t(loadError)}</p>
      </div>
    )
  }

  if (!pdfjs || pages.length === 0) {
    return (
      <div className="flex flex-grow flex-col items-center justify-center">
        <Spinner className="h-6 w-6" />
        <span className="text-passive-0 mt-3 text-sm">{t('loadingPdf')}</span>
      </div>
    )
  }

  return (
    <div className="flex h-full w-full flex-col" onKeyDown={handleKeyDown}>
      {/* Toolbar */}
      <div className="border-border bg-default flex flex-shrink-0 flex-wrap items-center gap-1 border-b px-2 py-1.5">
        <div className="flex items-center gap-1">
          <StyledTooltip label={t('previousPage')} className="!z-modal">
            <button
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1.5 disabled:opacity-40"
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              aria-label={t('previousPage')}
            >
              <Icon type="chevron-left" className="text-neutral" />
            </button>
          </StyledTooltip>
          <div className="text-neutral flex items-center text-sm">
            <input
              className="border-border bg-default text-text w-10 rounded border px-1 py-0.5 text-center text-sm"
              value={pageInput.replace(/[0-9]/g, (digit) => pageNumberFormat.format(Number(digit)))}
              inputMode="numeric"
              aria-label={t('pageNumber')}
              onChange={(e) => setPageInput(normalizePageInput(e.target.value))}
              onBlur={commitPageInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitPageInput()
                  ;(e.target as HTMLInputElement).blur()
                }
              }}
            />
            <span className="text-passive-1 mx-1 whitespace-nowrap">/ {pageNumberFormat.format(numPages)}</span>
          </div>
          <StyledTooltip label={t('nextPage')} className="!z-modal">
            <button
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1.5 disabled:opacity-40"
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage >= numPages}
              aria-label={t('nextPage')}
            >
              <Icon type="chevron-right" className="text-neutral" />
            </button>
          </StyledTooltip>
        </div>

        <div className="bg-border mx-1 h-5 w-px" />

        <div className="flex items-center gap-1">
          <StyledTooltip label={t('zoomOut')} className="!z-modal">
            <button
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1.5 disabled:opacity-40"
              onClick={zoomOut}
              disabled={scale <= MIN_SCALE}
              aria-label={t('zoomOut')}
            >
              <Icon type="subtract" className="text-neutral" />
            </button>
          </StyledTooltip>
          <span className="text-passive-1 w-12 text-center text-sm">
            {new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'percent' }).format(scale)}
          </span>
          <StyledTooltip label={t('zoomIn')} className="!z-modal">
            <button
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1.5 disabled:opacity-40"
              onClick={zoomIn}
              disabled={scale >= MAX_SCALE}
              aria-label={t('zoomIn')}
            >
              <Icon type="add" className="text-neutral" />
            </button>
          </StyledTooltip>
          <StyledTooltip label={t('fitWidth')} className="!z-modal">
            <button
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1.5"
              onClick={fitWidth}
              aria-label={t('fitWidth')}
            >
              <Icon type="arrows-vertical" className="text-neutral rotate-90" />
            </button>
          </StyledTooltip>
        </div>

        <div className="bg-border mx-1 h-5 w-px" />

        <div className="flex items-center gap-1">
          <StyledTooltip label={t('searchInDocumentShortcut')} className="!z-modal">
            <button
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1.5"
              onClick={() => (showSearch ? closeSearch() : openSearch())}
              aria-label={t('searchInDocument')}
            >
              <Icon type="search" className="text-neutral" />
            </button>
          </StyledTooltip>
          {fileUuid && (
            <>
              <StyledTooltip label={t('copyLinkToPage', { page: currentPage })} className="!z-modal">
                <button
                  className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1.5"
                  onClick={copyPageLink}
                  aria-label={t('copyLinkToThisPage')}
                >
                  <Icon type="link" className="text-neutral" />
                </button>
              </StyledTooltip>
              <StyledTooltip label={t('copyLinkToSelectedText')} className="!z-modal">
                <button
                  className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1.5"
                  onClick={copyQuoteLink}
                  aria-label={t('copyLinkToSelectedText')}
                >
                  <Icon type="copy" className="text-neutral" />
                </button>
              </StyledTooltip>
            </>
          )}
        </div>

        {/* Client-side OCR (only when the server operator has enabled it). */}
        {ocrConfig.enabled && (
          <>
            <div className="bg-border mx-1 h-5 w-px" />
            <div className="flex items-center gap-1">
              {ocrStatus === 'running' ? (
                <div className="flex items-center gap-2 px-1">
                  <Spinner className="h-4 w-4" />
                  <span className="text-passive-1 text-xs whitespace-nowrap">
                    {ocrProgress && ocrProgress.totalPages > 0
                      ? t('ocrProgress', {
                          current: ocrProgress.completedPages + (ocrProgress.pageProgress < 1 ? 1 : 0),
                          total: ocrProgress.totalPages,
                          percent: ocrProgress.pageProgress,
                        })
                      : t('preparingOcr')}
                  </span>
                  <button
                    className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1"
                    onClick={cancelOcr}
                    aria-label={t('cancelOcr')}
                  >
                    <Icon type="close" className="text-neutral" size="small" />
                  </button>
                </div>
              ) : (
                <>
                  <StyledTooltip
                    label={
                      ocrStatus === 'done'
                        ? ocrFromCache
                          ? t('ocrCachedReRunTooltip')
                          : t('ocrExtractedReRunTooltip')
                        : t('ocrExtractTooltip')
                    }
                    className="!z-modal"
                  >
                    <button
                      className="text-neutral hover:bg-contrast flex cursor-pointer items-center gap-1 rounded border-0 bg-transparent px-2 py-1.5 text-sm"
                      onClick={() => runOcr('browser')}
                      aria-label={t('extractTextWithOcrBrowser')}
                    >
                      <Icon type="plain-text" className="text-neutral" />
                      <span className="whitespace-nowrap">
                        {ocrStatus === 'done' ? t('reRunOcrBrowser') : t('extractTextOcr')}
                      </span>
                    </button>
                  </StyledTooltip>
                  {/* OPT-IN server OCR. Offered only when the server reports it
                      available for this user. It uploads decrypted page images to
                      the server — an E2E downgrade — so it carries a warning icon
                      and is NEVER the default. */}
                  {serverOcr?.available && (
                    <StyledTooltip label={t('serverOcrTooltip')} className="!z-modal">
                      <button
                        className="text-warning hover:bg-contrast flex cursor-pointer items-center gap-1 rounded border-0 bg-transparent px-2 py-1.5 text-sm"
                        onClick={() => runOcr('server')}
                        aria-label={t('runOcrOnServerAria')}
                      >
                        <Icon type="warning" className="text-warning" />
                        <span className="whitespace-nowrap">{t('runOcrOnServer')}</span>
                      </button>
                    </StyledTooltip>
                  )}
                </>
              )}
              {ocrStatus === 'done' && extractedPages && (
                <StyledTooltip label={t('copyAllExtractedText')} className="!z-modal">
                  <button
                    className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1.5"
                    onClick={copyExtractedText}
                    aria-label={t('copyExtractedTextAria')}
                  >
                    <Icon type="copy" className="text-neutral" />
                  </button>
                </StyledTooltip>
              )}
              {ocrStatus === 'error' && (
                <div className="text-danger min-w-0 text-xs">
                  <span role="alert">
                    {ocrFailure instanceof PdfOcrPageRenderError
                      ? t('ocrPageRenderFailed', { page: ocrFailure.pageNumber })
                      : serverIssue
                        ? t(serverIssue.key, { ...serverIssue.values })
                        : t(ocrMode === 'server' ? 'serverOcrFailed' : 'ocrFailed')}
                  </span>
                  {ocrErrorDetail && (
                    <details>
                      <summary className="cursor-pointer">{t('fileTechnicalDetails')}</summary>
                      <bdi className="break-words">{ocrErrorDetail}</bdi>
                    </details>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {showSearch && (
          <div className="ml-auto flex items-center gap-1">
            <input
              ref={searchInputRef}
              className="border-border bg-default text-text w-40 rounded border px-2 py-0.5 text-sm"
              placeholder={t('findInDocument')}
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  // Commit immediately (skip the debounce) and jump to next match.
                  if (committedQuery === searchQuery && matches.length > 0) {
                    goToMatch(e.shiftKey ? -1 : 1)
                  } else {
                    setCommittedQuery(searchQuery)
                  }
                }
              }}
            />
            <StyledTooltip label={t('matchCase')} className="!z-modal">
              <button
                className={`flex cursor-pointer rounded border-0 p-1 text-sm font-bold ${
                  matchCase ? 'bg-info text-info-contrast' : 'text-neutral hover:bg-contrast bg-transparent'
                }`}
                onClick={() => setMatchCase((m) => !m)}
                aria-label={t('matchCase')}
                aria-pressed={matchCase}
              >
                Aa
              </button>
            </StyledTooltip>
            <span className="text-passive-1 min-w-[4.5rem] text-center text-xs">
              {committedQuery
                ? matches.length === 0
                  ? t('noResults')
                  : t('matchOfTotal', { current: activeMatchIndex + 1, total: matches.length })
                : ''}
            </span>
            <button
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1 disabled:opacity-40"
              onClick={() => goToMatch(-1)}
              disabled={matches.length === 0}
              aria-label={t('previousMatch')}
            >
              <Icon type="chevron-up" className="text-neutral" size="small" />
            </button>
            <button
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1 disabled:opacity-40"
              onClick={() => goToMatch(1)}
              disabled={matches.length === 0}
              aria-label={t('nextMatch')}
            >
              <Icon type="chevron-down" className="text-neutral" size="small" />
            </button>
            <button
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1"
              onClick={closeSearch}
              aria-label={t('closeSearch')}
            >
              <Icon type="close" className="text-neutral" size="small" />
            </button>
          </div>
        )}
      </div>

      {/* Persistent privacy disclosure whenever SERVER OCR is even offered: it is
          an end-to-end-encryption downgrade, so the tradeoff must be visible
          before the user clicks, not only while running. */}
      {ocrConfig.enabled && serverOcr?.available && ocrStatus === 'idle' && (
        <div className="border-border bg-warning-faded text-warning flex-shrink-0 border-b px-3 py-1.5 text-xs">
          {t('serverOcrDisclosurePrefix')} <strong>{t('serverOcrDisclosureBold')}</strong>
          {t('serverOcrDisclosureSuffix')}
        </div>
      )}

      {/* Honest OCR caveat banner: distinguishes the E2E-safe browser path from
          the server path (which leaves end-to-end encryption). */}
      {ocrConfig.enabled && (ocrStatus === 'running' || (ocrStatus === 'done' && !ocrFromCache)) && (
        <div className="border-border bg-warning-faded text-warning flex-shrink-0 border-b px-3 py-1.5 text-xs">
          {ocrStatus === 'running'
            ? ocrMode === 'server'
              ? t('ocrRunningServer')
              : t('ocrRunningBrowser')
            : ocrMode === 'server'
              ? t('ocrDoneServer')
              : t('ocrDoneBrowser')}
        </div>
      )}

      {/* Pages */}
      <div ref={scrollContainerRef} data-pdf-scroll-container className="bg-passive-5 flex-grow overflow-auto p-2">
        {pages.map((page, index) => (
          <PdfPage
            key={index}
            pdfjs={pdfjs}
            page={page}
            pageNumber={index + 1}
            scale={scale}
            searchQuery={committedQuery}
            matchCase={matchCase}
            isActiveMatchPage={activeMatchPage === index + 1}
            registerContainer={registerContainer}
          />
        ))}
      </div>
    </div>
  )
}

export default PdfPreview
