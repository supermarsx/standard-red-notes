import { FunctionComponent, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import StyledTooltip from '@/Components/StyledTooltip/StyledTooltip'
import {
  centerTransform,
  clampScale,
  MAX_IMAGE_SCALE,
  MIN_IMAGE_SCALE,
  panBy,
  touchDistance,
  wheelDeltaToFactor,
  zoomByFactor,
  zoomToPoint,
  ZoomTransform,
} from '@/Components/FilePreview/imageZoomTransform'
import {
  DEFAULT_MERMAID_ZOOM_PAN,
  MermaidBackground,
  MermaidFitMode,
  DEFAULT_MERMAID_BACKGROUND,
  mermaidViewportBackgroundStyle,
} from './MermaidSettings'

/**
 * Standard Red Notes — bug fix: rendered mermaid/gantt/timing diagrams did not
 * fit their container (a wide diagram just ran past the note's width, with
 * only a bare scrollbar to see the rest) and had no way to zoom or pan.
 *
 * This reuses the exact pan/zoom/fit MATH already shipped for the full-screen
 * image lightbox (`imageZoomTransform.ts`, driving `ZoomableImage.tsx` — see
 * `FileComponent.tsx` -> `FilePreview.tsx` -> `ImagePreview.tsx` for how that's
 * wired for images) rather than inventing a new interaction language: mouse
 * wheel zooms centred on the cursor, pointer-drag pans (touch included, since
 * Pointer Events unify mouse/touch/pen), two-finger pinch zooms on touch, and
 * +/- / percentage-reset / fit buttons mirror the lightbox's control row.
 *
 * The one addition ZoomableImage's full-screen viewer doesn't need: this is an
 * INLINE embed, so on mount (and on every new render / viewport resize, until
 * the user takes over by panning or zooming) it auto-fits to the container's
 * width and sizes itself to the diagram's fitted height, capped at
 * MAX_PREVIEW_HEIGHT so one huge diagram can't push the rest of the note off
 * screen — see `computeFitBoxHeight`.
 *
 * ---
 * Standard Red Notes — follow-up fix (t113): the diagram still did not fill its
 * box. Measured in headless Chrome against a real `mermaid.render()` of the
 * editor's own default flowchart, in a 700px column:
 *
 *   natural 263x363 -> box 700x480, drawn 263x363 at scale(1): 37.6% of the
 *   box width, 28.5% of its area.
 *   natural 1339x94 -> box 700x80,  drawn 157x11  at scale(0.52): 22.4% of the
 *   box width, 3.1% of its area.
 *
 * Two independent causes, both now fixed:
 *
 *  1. `fitTransform`'s `Math.min(..., 1)` — correct for photos (upscaling
 *     blurs), wrong for vector SVG — refused to scale a diagram UP, so any
 *     diagram narrower than its column sat at mermaid's intrinsic size. Replaced
 *     here by `diagramFitTransform` / `computeFitScale`, which upscale up to
 *     MAX_FIT_UPSCALE. `imageZoomTransform.fitTransform` is left alone: the
 *     image lightbox still wants the 1:1 ceiling.
 *  2. mermaid stamps `width="100%"` + `style="max-width:<natural>px"` on the
 *     root `<svg>`, and this host was absolutely positioned with no width —
 *     shrink-to-fit — so that `100%` had no definite containing block and
 *     collapsed to the 300px CSS default for replaced elements. Every diagram
 *     wider than 300px was therefore drawn at 300px while the transform scale
 *     assumed the viewBox width. See `pinSvgToNaturalSize`.
 *
 * ---
 * Standard Red Notes — follow-up fix (t111/M1): the fit was correct only by
 * luck. It is measured from the viewport's `clientWidth`, which excludes a
 * classic scrollbar, and the measurement happened while the box still carried
 * the pre-measurement `overflow: auto` with the just-pinned SVG overflowing it —
 * so the first fit read 685 of a 700px column (and 319 of 334) in 10 of 10
 * headless-Chrome runs, and only a later, frame-dependent ResizeObserver
 * delivery ever corrected it. See `resolveViewportOverflowBeforeMeasuring`.
 *
 * ---
 * Standard Red Notes — follow-up (t118): the fit is now PARAMETERISED instead of
 * hardcoded. `MAX_PREVIEW_HEIGHT` used to be the thing that bound the fit — a
 * tall diagram in a 700px-wide column filled 480px of height and only 49.7% of
 * the width — so the cap became a configurable maximum (`maxHeightPx`, resolved
 * from the node's own setting by `MermaidSettings.resolveMermaidMaxHeightPx`) and
 * the fit became a mode (`fitMode`). 480 survives only as these functions'
 * SIGNATURE default, for the callers that never configured one (the gantt-chart
 * preview) and for the pure-arithmetic tests; nothing in the mermaid block reads
 * it any more.
 *
 * The `overflow` rule is deliberately UNCHANGED — still a function of `hasSize`
 * alone — because making it depend on whether the fitted diagram overflows its
 * box would reintroduce exactly the measurement the fix above removes: a
 * scrollbar whose presence depends on the fit, and a fit measured from a
 * `clientWidth` that the scrollbar has already narrowed. `fitWidth` therefore
 * reaches content past the box's bottom through pan/zoom, and degrades to
 * `fitBoth` when pan/zoom is switched off (see `effectiveFitMode`), rather than
 * ever growing a scrollbar.
 */

type Props = {
  /** Raw SVG markup produced by `mermaid.render()`. */
  svg: string
  /**
   * An explicit preview-box height (px) that overrides the auto-fit height —
   * what the block's resize handle persists. Omit for auto-fit.
   */
  heightOverride?: number
  /** How the diagram is fitted into the box. See MermaidSettings. */
  fitMode?: MermaidFitMode
  /**
   * The ceiling on the auto-fit box height, in px, or `null` for "no ceiling".
   * Resolved by the caller from the node's own setting; the default here is the
   * legacy constant, for callers that have no setting of their own.
   */
  maxHeightPx?: number | null
  /** Whether wheel-zoom / drag-pan / pinch and the zoom controls are available. */
  zoomPan?: boolean
  /** Whether the preview box paints a surface colour behind the diagram. */
  background?: MermaidBackground
  /**
   * WHICH surface colour a painting `background` uses, when the caller has
   * resolved one. The caller knows two things this component cannot: whether
   * the diagram follows the application's theme or is pinned to one of
   * mermaid's own — and therefore whether "the surface this diagram belongs on"
   * is the app's or that theme's — and, for `auto`, whether the box should be
   * painted at all.
   *
   * So the two painting values treat an omitted colour differently, and
   * deliberately: `themed` falls back to the app's own surface variable (what
   * every caller got before the pinned distinction existed), while `auto`
   * paints nothing, because for `auto` "no colour" is the caller's answer that
   * this diagram already agrees with the app. See
   * `mermaidViewportBackgroundStyle`.
   */
  backgroundColor?: string
  /** Extra controls (e.g. a resize handle) rendered over the viewport. */
  children?: React.ReactNode
}

const ZOOM_BUTTON_FACTOR = 1.25
const DOUBLE_CLICK_ZOOM = 2

/**
 * The LEGACY ceiling on the inline preview's height.
 *
 * This was the hardcoded cap that bound the fit. It is now only the default
 * argument of the pure functions below, for a caller that configures nothing
 * (the gantt-chart preview, whose geometry therefore stays exactly as shipped).
 * The mermaid block always passes a resolved `maxHeightPx` instead — see
 * MermaidSettings.resolveMermaidMaxHeightPx.
 */
export const MAX_PREVIEW_HEIGHT = 480
export const MIN_PREVIEW_HEIGHT = 80

/**
 * Parse the natural (unscaled) pixel size of a rendered mermaid SVG from its
 * markup string. Mermaid's `configureSvgSize` (src/setupGraphViewbox.js)
 * stamps `width="100%"` plus a `max-width` style on the root <svg> for most
 * diagrams — so the raw `width`/`height` attributes are rarely a plain pixel
 * number — but every diagram type sets a `viewBox="0 0 W H"`, which is the
 * diagram's true unscaled size and the primary source here. The width/height
 * attributes are a fallback for a diagram type that only sets those.
 *
 * Returns null when neither is found/parseable, so the caller can fall back to
 * the pre-fix behaviour (render at intrinsic size, scrollable, no controls)
 * rather than guess and risk clipping the diagram.
 */
export function parseSvgNaturalSize(svgMarkup: string): { width: number; height: number } | null {
  const viewBoxMatch = svgMarkup.match(/\bviewBox=["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/)
  if (viewBoxMatch) {
    const width = parseFloat(viewBoxMatch[1])
    const height = parseFloat(viewBoxMatch[2])
    if (width > 0 && height > 0) {
      return { width, height }
    }
  }
  const widthMatch = svgMarkup.match(/\bwidth=["']([\d.]+)(?:px)?["']/)
  const heightMatch = svgMarkup.match(/\bheight=["']([\d.]+)(?:px)?["']/)
  if (widthMatch && heightMatch) {
    const width = parseFloat(widthMatch[1])
    const height = parseFloat(heightMatch[1])
    if (width > 0 && height > 0) {
      return { width, height }
    }
  }
  return null
}

/**
 * How far a diagram is allowed to be scaled UP when the user has EXPLICITLY
 * asked for `fitWidth` — "span the box's full width, whatever that costs".
 *
 * Unlike the image lightbox this math came from, a mermaid diagram is vector
 * art, so upscaling costs no sharpness and `fitTransform`'s "never exceed 1:1"
 * rule is too strict for a deliberate "fill the column" request. There is still
 * a ceiling, because mermaid bakes its label font sizes into the SVG: past
 * roughly 3x the labels dwarf the note's body text.
 */
export const MAX_FIT_UPSCALE = 3

/**
 * How far a diagram is allowed to be scaled UP when NOBODY asked — the ceiling
 * for `fitBoth`, which is the default mode.
 *
 * Standard Red Notes — bug fix: "the mermaid chart is rendered way too wide,
 * like it is trying to adapt to a gigantic container".
 *
 * It was. Measured in headless Chrome (real LexicalComposer, real MermaidNode,
 * freshly compiled editor.scss + Tailwind), the default 263x363 flowchart in a
 * 668px note column, whose preview viewport is 650px:
 *
 *   before 768b9a14:  box 480, scale 132%, drawn 347.8 x 480
 *   at 768b9a14+:     box 897, scale 247%, drawn 650   x 897.1
 *
 * `768b9a14` made `fitWidth` the default AND replaced the 480px box cap with
 * 0.9 x `window.innerHeight`. Under `fitWidth` that cap was the ONLY brake on
 * the upscale, and a window-derived number is no brake at all on a real screen:
 * a four-box flowchart grew to 650 x 897 — the whole viewport — with its baked-in
 * 16px labels rendering at 40px beside 16px body text. Restoring the `fitBoth`
 * default alone does not help, because `fitBoth` with a 897px-tall box resolves
 * to exactly the same 247%: the cap, not the mode, was doing the work.
 *
 * So the automatic fit is bounded HERE instead, by the one quantity that is
 * actually about the content: the diagram's own natural size. An un-configured
 * diagram is shrunk to fit its container and otherwise drawn at the size mermaid
 * chose, so its label sizes stay in proportion to the note's text and NO window
 * dimension can reach the result at all. The configurable maximum height
 * (`maxHeightPx`) survives as a ceiling for genuinely tall diagrams, where it is
 * the honest stand-in for a container that has no height — it simply stops being
 * the thing that sets a normal diagram's scale.
 *
 * A user who does want the diagram to span the column still has `fitWidth`,
 * which still upscales up to MAX_FIT_UPSCALE.
 */
export const AUTO_FIT_MAX_UPSCALE = 1

/**
 * The upscale ceiling for a mode. `fitWidth` is a deliberate request to fill the
 * width; `fitBoth` is what an un-configured diagram gets. Exported as one
 * function so `computeFitScale` and `computeFitBoxHeight` cannot disagree about
 * it — if they did, the box would be taller than the diagram drawn inside it.
 */
export function fitUpscaleCeiling(fitMode: MermaidFitMode): number {
  return fitMode === 'fitWidth' ? MAX_FIT_UPSCALE : AUTO_FIT_MAX_UPSCALE
}

/**
 * The scale the diagram is drawn at.
 *
 *  - `fitBoth`  (the default, and what every caller got before fit modes existed)
 *    — the largest scale at which the WHOLE diagram is inside the box. A diagram
 *    taller than it is wide therefore leaves the box's width partly empty.
 *  - `fitWidth` — spans the box's full WIDTH, whatever that costs in height. This
 *    is "fit the parent container", and it is what the default now is.
 *  - `actual`   — mermaid's own intrinsic size, 1:1.
 */
export function computeFitScale(
  viewportWidth: number,
  viewportHeight: number,
  naturalWidth: number,
  naturalHeight: number,
  fitMode: MermaidFitMode = 'fitBoth',
): number {
  if (viewportWidth <= 0 || viewportHeight <= 0 || naturalWidth <= 0 || naturalHeight <= 0) {
    return 1
  }
  if (fitMode === 'actual') {
    return 1
  }
  if (fitMode === 'fitWidth') {
    return clampScale(Math.min(viewportWidth / naturalWidth, fitUpscaleCeiling('fitWidth')))
  }
  return clampScale(
    Math.min(viewportWidth / naturalWidth, viewportHeight / naturalHeight, fitUpscaleCeiling('fitBoth')),
  )
}

/**
 * Centred transform at the fitting scale — upscaling included.
 *
 * The offsets are clamped at zero so a diagram LARGER than its box is anchored
 * top-left (its beginning visible, the rest reachable by panning) instead of
 * being centred with its top and left edges pushed outside the box. For a
 * diagram that fits, both clamps are inert — the centring arithmetic is already
 * non-negative — which is why every pre-existing expectation is unchanged.
 */
export function diagramFitTransform(
  viewportWidth: number,
  viewportHeight: number,
  naturalWidth: number,
  naturalHeight: number,
  fitMode: MermaidFitMode = 'fitBoth',
): ZoomTransform {
  if (viewportWidth <= 0 || viewportHeight <= 0 || naturalWidth <= 0 || naturalHeight <= 0) {
    return { scale: 1, offsetX: 0, offsetY: 0 }
  }
  const scale = computeFitScale(viewportWidth, viewportHeight, naturalWidth, naturalHeight, fitMode)
  const centered = centerTransform(viewportWidth, viewportHeight, naturalWidth, naturalHeight, scale)
  return { scale, offsetX: Math.max(0, centered.offsetX), offsetY: Math.max(0, centered.offsetY) }
}

/**
 * The inline preview box's height: as tall as the diagram needs to be once
 * scaled to fit the viewport's width, capped at `maxHeight` (`null` = uncapped).
 *
 * The width-fit scale is taken with the SAME ceiling `computeFitScale` applies
 * (`fitUpscaleCeiling`), so the box is exactly as tall as the diagram drawn in
 * it. Before that ceiling was per-mode, the default `fitBoth` box was sized for
 * an upscale it would then refuse to perform, which is what left a 263x363
 * flowchart in an 897px-tall box.
 */
export function computeFitBoxHeight(
  viewportWidth: number,
  naturalWidth: number,
  naturalHeight: number,
  maxHeight: number | null = MAX_PREVIEW_HEIGHT,
  fitMode: MermaidFitMode = 'fitBoth',
): number {
  if (viewportWidth <= 0 || naturalWidth <= 0 || naturalHeight <= 0) {
    return MIN_PREVIEW_HEIGHT
  }
  const candidate =
    fitMode === 'actual'
      ? naturalHeight
      : naturalHeight * Math.min(viewportWidth / naturalWidth, fitUpscaleCeiling(fitMode))
  const capped = maxHeight === null ? candidate : Math.min(candidate, maxHeight)
  return Math.max(MIN_PREVIEW_HEIGHT, capped)
}

/**
 * The fit mode actually applied.
 *
 * `fitWidth` spans the box's width and reaches anything past the box's bottom
 * through pan/zoom (never through a scrollbar — see the header). With pan/zoom
 * switched off there is no way to reach it, so the mode degrades to `fitBoth`,
 * which keeps the whole diagram inside the box. Exported so the one rule is
 * asserted once rather than restated by each caller.
 */
export function effectiveFitMode(fitMode: MermaidFitMode, zoomPan: boolean): MermaidFitMode {
  return fitMode === 'fitWidth' && !zoomPan ? 'fitBoth' : fitMode
}

/**
 * Give the injected `<svg>` a definite pixel size.
 *
 * mermaid's `configureSvgSize` stamps `width="100%"` plus `style="max-width:
 * <natural>px"` on the root `<svg>`. Our SVG host is absolutely positioned with
 * no width, i.e. shrink-to-fit, so that `100%` has no definite containing-block
 * width to resolve against and Chrome falls back to the CSS default width for a
 * replaced element — 300px — then applies mermaid's own max-width. The diagram
 * therefore laid out at `min(300, naturalWidth)` px while the transform scale
 * was computed from the viewBox's true natural width: a 1339px-wide flowchart
 * "fitted" to a 700px column was drawn 157px wide. Pinning the element to its
 * natural size (and clearing the max-width) makes the laid-out size the size
 * the fit math assumes.
 */
export function pinSvgToNaturalSize(host: HTMLElement, naturalWidth: number, naturalHeight: number): void {
  const svg = host.firstElementChild
  if (!(svg instanceof SVGElement) || naturalWidth <= 0 || naturalHeight <= 0) {
    return
  }
  svg.setAttribute('width', `${naturalWidth}`)
  svg.setAttribute('height', `${naturalHeight}`)
  svg.style.width = `${naturalWidth}px`
  svg.style.height = `${naturalHeight}px`
  svg.style.maxWidth = 'none'
  svg.style.display = 'block'
}

/**
 * The viewport box's own `overflow`, as a function of whether the diagram's
 * natural size is known.
 *
 *  - known: `hidden`. The diagram is transformed to fit, so there is nothing to
 *    scroll, and a scrollbar would only eat into the box.
 *  - unknown: `auto`. The graceful fallback — show the diagram at its intrinsic
 *    size and let the user scroll to the rest rather than clip it.
 *
 * Exists as one function so the rendered style and
 * `resolveViewportOverflowBeforeMeasuring` below cannot drift apart: if they
 * did, the measurement would again be taken against an overflow the imminent
 * render does not commit, which is exactly the bug that function fixes.
 */
export function viewportOverflowFor(hasSize: boolean): 'hidden' | 'auto' {
  return hasSize ? 'hidden' : 'auto'
}

/**
 * Put the viewport into the `overflow` state this render will commit, BEFORE the
 * fit is measured from it.
 *
 * Standard Red Notes — bug fix (t111/M1), the measurement that was never
 * revised. The fit is computed from the viewport's `clientWidth`, and
 * `clientWidth` EXCLUDES a classic scrollbar's gutter. On mount — and on every
 * new diagram — the box is still carrying the previous render's `overflow:
 * auto` (`hasSize` has only just been set, and React has not committed yet)
 * while the freshly injected `<svg>` has already been pinned to its natural
 * size inside it. The content therefore overflows a box that is allowed to
 * scroll, Chrome puts a scrollbar up, and the `clientWidth` read inside
 * `fitToViewport` — which forces layout, so the scrollbar is real and resolved,
 * not a timing accident — reports 15px LESS than the box actually offers. The
 * diagram is then fitted to 685px of a 700px column and nothing recomputes it.
 *
 * Measured in headless Chrome (10 runs per case, fresh browser per run,
 * freshly compiled CSS): the first fit read 685 of an offsetWidth of 700 — and
 * 319 of 334 — in 10 of 10 runs, with the inline overflow still `auto`. The
 * only thing that ever corrected it was a later ResizeObserver delivery, which
 * needs a rendering frame and so is not guaranteed: it arrived in 6-7 runs of
 * 10. In the runs where it did not, the diagram stayed exactly one scrollbar
 * width short of its box (0.979 and 0.955 of the width) and, where the fit was
 * height-bound instead, 7.5px off centre.
 *
 * Resolving the overflow first is what makes the ONE synchronous,
 * before-paint measurement correct. The alternatives were worse: re-measuring
 * in a second pass can paint a visibly wrong size and then jump, and
 * subtracting `offsetWidth - clientWidth` would silently mis-measure the moment
 * this box ever gains a border or padding.
 */
export function resolveViewportOverflowBeforeMeasuring(viewport: HTMLElement | null, hasSize: boolean): void {
  if (!viewport) {
    return
  }
  viewport.style.overflow = viewportOverflowFor(hasSize)
}

const MermaidSvgViewport: FunctionComponent<Props> = ({
  svg,
  heightOverride,
  fitMode = 'fitBoth',
  maxHeightPx = MAX_PREVIEW_HEIGHT,
  zoomPan = DEFAULT_MERMAID_ZOOM_PAN,
  background = DEFAULT_MERMAID_BACKGROUND,
  backgroundColor,
  children,
}) => {
  const { t, i18n } = useTranslation('files')
  const locale = i18n.resolvedLanguage
  const percentFormat = useMemo(() => new Intl.NumberFormat(locale, { style: 'percent' }), [locale])
  const appliedFitMode = effectiveFitMode(fitMode, zoomPan)
  const viewportRef = useRef<HTMLDivElement>(null)
  const contentHostRef = useRef<HTMLDivElement>(null)
  const naturalSize = useRef<{ width: number; height: number }>({ width: 0, height: 0 })

  const [transform, setTransform] = useState<ZoomTransform>({ scale: 1, offsetX: 0, offsetY: 0 })
  const [boxHeight, setBoxHeight] = useState(MIN_PREVIEW_HEIGHT)
  const [hasSize, setHasSize] = useState(false)
  const [isPanning, setIsPanning] = useState(false)

  const panState = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null)
  const pinchState = useRef<{ lastDistance: number } | null>(null)
  // Becomes true once the user pans/zooms, so auto-fit-on-resize/-on-reload stops.
  const hasInteracted = useRef(false)

  const viewportWidth = useCallback(() => viewportRef.current?.clientWidth ?? 0, [])
  const viewportHeight = useCallback(() => viewportRef.current?.clientHeight ?? 0, [])

  // Always resolves to a definite transform + box height (even the "can't
  // determine the diagram's size" case), so a state update — and re-render —
  // happens on every call. Without that, switching from a fittable diagram to
  // an unfittable one would leave the old (now stale) box height/transform on
  // screen after the SVG markup underneath had already changed.
  const fitToViewport = useCallback(() => {
    const vw = viewportWidth()
    const { width: nw, height: nh } = naturalSize.current
    if (nw <= 0 || nh <= 0 || vw <= 0) {
      setBoxHeight(heightOverride ?? MIN_PREVIEW_HEIGHT)
      setTransform({ scale: 1, offsetX: 0, offsetY: 0 })
      return
    }
    // An explicitly resized box wins over the auto-fit height; the diagram then
    // fits that box instead of dictating it.
    const vh = heightOverride ?? computeFitBoxHeight(vw, nw, nh, maxHeightPx, appliedFitMode)
    setBoxHeight(vh)
    setTransform(diagramFitTransform(vw, vh, nw, nh, appliedFitMode))
  }, [viewportWidth, heightOverride, maxHeightPx, appliedFitMode])

  // Explicit "Fit" button: refit and resume auto-fit-on-resize.
  const fitAndResume = useCallback(() => {
    hasInteracted.current = false
    fitToViewport()
  }, [fitToViewport])

  // Insert the SVG markup imperatively (mirrors BlockZoomOverlay's DOM-clone
  // pattern) so we can measure its natural size and fit it synchronously,
  // before paint. Runs whenever the source markup changes (a new render from
  // the code/theme/reload).
  useLayoutEffect(() => {
    const host = contentHostRef.current
    if (!host) {
      return
    }
    host.innerHTML = svg
    const parsed = parseSvgNaturalSize(svg)
    naturalSize.current = parsed ?? { width: 0, height: 0 }
    if (parsed) {
      pinSvgToNaturalSize(host, parsed.width, parsed.height)
    }
    setHasSize(parsed != null)
    hasInteracted.current = false
    // The box must be in its final overflow state before anything measures its
    // clientWidth, or the fit is computed against a scrollbar gutter that this
    // very render is about to remove. See
    // resolveViewportOverflowBeforeMeasuring.
    resolveViewportOverflowBeforeMeasuring(viewportRef.current, parsed != null)
    fitToViewport()
    // Re-running only on `svg` / `heightOverride` / the fit policy is
    // intentional: a new fit is owed when the markup, the box size or the policy
    // changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svg, heightOverride, maxHeightPx, appliedFitMode])

  // Re-fit on viewport resize while the user hasn't taken over the view. jsdom
  // (and older browsers) have no ResizeObserver — degrade to "no auto-refit on
  // resize" rather than throwing.
  useLayoutEffect(() => {
    const el = viewportRef.current
    if (!el || typeof ResizeObserver === 'undefined') {
      return
    }
    const observer = new ResizeObserver(() => {
      if (!hasInteracted.current) {
        fitToViewport()
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [fitToViewport])

  const localPoint = useCallback((clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect()
    return { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) }
  }, [])

  // Wheel zoom centred on the cursor. Only wired once the diagram's size is
  // known (otherwise there is nothing meaningful to zoom); registered
  // non-passively so we can preventDefault and stop the note from scrolling
  // while zooming.
  useLayoutEffect(() => {
    const el = viewportRef.current
    // Pan/zoom switched off: the listener is never registered at all, so a wheel
    // over the diagram scrolls the note exactly as it does over plain text.
    if (!el || !zoomPan) {
      return
    }
    const onWheel = (event: WheelEvent) => {
      if (naturalSize.current.width <= 0) {
        return
      }
      event.preventDefault()
      hasInteracted.current = true
      const { x, y } = localPoint(event.clientX, event.clientY)
      const factor = wheelDeltaToFactor(event.deltaY)
      setTransform((current) => zoomByFactor(current, factor, x, y))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [localPoint, zoomPan])

  const zoomAtCenter = useCallback(
    (factor: number) => {
      hasInteracted.current = true
      const vw = viewportWidth()
      const vh = viewportHeight()
      setTransform((current) => zoomByFactor(current, factor, vw / 2, vh / 2))
    },
    [viewportWidth, viewportHeight],
  )

  const resetToActualSize = useCallback(() => {
    hasInteracted.current = true
    const vw = viewportWidth()
    const vh = viewportHeight()
    const { width: nw, height: nh } = naturalSize.current
    setTransform({ scale: 1, offsetX: (vw - nw) / 2, offsetY: (vh - nh) / 2 })
  }, [viewportWidth, viewportHeight])

  const onDoubleClick = useCallback(
    (event: React.MouseEvent) => {
      if (naturalSize.current.width <= 0) {
        return
      }
      hasInteracted.current = true
      const { x, y } = localPoint(event.clientX, event.clientY)
      setTransform((current) => {
        const vw = viewportWidth()
        const vh = viewportHeight()
        const { width: nw, height: nh } = naturalSize.current
        const fit = diagramFitTransform(vw, vh, nw, nh, appliedFitMode)
        const isZoomed = current.scale > fit.scale + 0.01
        return isZoomed ? fit : zoomToPoint(current, DOUBLE_CLICK_ZOOM, x, y)
      })
    },
    [localPoint, viewportWidth, viewportHeight, appliedFitMode],
  )

  // --- Pointer-based panning (unifies mouse/touch/pen; the editor also runs on
  // touch devices, so drag-to-pan must not be a mouse-only handler). ---
  const onPointerDown = useCallback((event: React.PointerEvent) => {
    if (naturalSize.current.width <= 0) {
      return
    }
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return
    }
    if (event.pointerType === 'touch' && pinchState.current) {
      return
    }
    ;(event.target as Element).setPointerCapture?.(event.pointerId)
    panState.current = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY }
    hasInteracted.current = true
    setIsPanning(true)
  }, [])

  const onPointerMove = useCallback((event: React.PointerEvent) => {
    const state = panState.current
    if (!state || state.pointerId !== event.pointerId || pinchState.current) {
      return
    }
    const deltaX = event.clientX - state.lastX
    const deltaY = event.clientY - state.lastY
    state.lastX = event.clientX
    state.lastY = event.clientY
    setTransform((current) => panBy(current, deltaX, deltaY))
  }, [])

  const endPan = useCallback((event: React.PointerEvent) => {
    if (panState.current?.pointerId === event.pointerId) {
      panState.current = null
      setIsPanning(false)
    }
  }, [])

  // --- Touch pinch-to-zoom ---
  const onTouchStart = useCallback((event: React.TouchEvent) => {
    if (event.touches.length === 2) {
      hasInteracted.current = true
      panState.current = null
      setIsPanning(false)
      const [a, b] = [event.touches[0], event.touches[1]]
      pinchState.current = { lastDistance: touchDistance(a.clientX, a.clientY, b.clientX, b.clientY) }
    }
  }, [])

  const onTouchMove = useCallback(
    (event: React.TouchEvent) => {
      const pinch = pinchState.current
      if (pinch && event.touches.length === 2) {
        event.preventDefault()
        const [a, b] = [event.touches[0], event.touches[1]]
        const distance = touchDistance(a.clientX, a.clientY, b.clientX, b.clientY)
        const center = localPoint((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2)
        if (pinch.lastDistance > 0) {
          const factor = distance / pinch.lastDistance
          setTransform((current) => zoomByFactor(current, factor, center.x, center.y))
        }
        pinch.lastDistance = distance
      }
    },
    [localPoint],
  )

  const onTouchEnd = useCallback((event: React.TouchEvent) => {
    if (event.touches.length < 2) {
      pinchState.current = null
    }
  }, [])

  const percent = percentFormat.format(transform.scale)

  return (
    <div
      className="group/mermaid-viewport relative"
      data-mermaid-viewport="true"
      data-mermaid-fit-mode={appliedFitMode}
      data-mermaid-zoom-pan={zoomPan ? 'true' : 'false'}
      data-mermaid-background={background}
    >
      <div
        ref={viewportRef}
        className={(zoomPan ? 'touch-none ' : '') + 'relative overflow-hidden select-none'}
        style={{
          height: `${boxHeight}px`,
          overflow: viewportOverflowFor(hasSize),
          cursor: hasSize && zoomPan ? (isPanning ? 'grabbing' : 'grab') : 'default',
          // `themed` paints the surface the diagram belongs on, which is what
          // makes a light mermaid theme legible inside a dark app theme; `auto`
          // paints that same surface only when the diagram's theme disagrees
          // with the app's. The caller resolves WHICH surface that is, and
          // whether there is one at all (see `backgroundColor`); the rule for
          // turning the pair into a paint lives in MermaidSettings.ts so this
          // box and `resolveMermaidSurfaceColor` cannot drift apart.
          background: mermaidViewportBackgroundStyle(background, backgroundColor),
        }}
        onDoubleClick={zoomPan ? onDoubleClick : undefined}
        onPointerDown={zoomPan ? onPointerDown : undefined}
        onPointerMove={zoomPan ? onPointerMove : undefined}
        onPointerUp={zoomPan ? endPan : undefined}
        onPointerCancel={zoomPan ? endPan : undefined}
        onPointerLeave={zoomPan ? endPan : undefined}
        onTouchStart={zoomPan ? onTouchStart : undefined}
        onTouchMove={zoomPan ? onTouchMove : undefined}
        onTouchEnd={zoomPan ? onTouchEnd : undefined}
      >
        <div
          ref={contentHostRef}
          data-mermaid-svg-host="true"
          className="absolute top-0 left-0 origin-top-left"
          style={{
            // A DEFINITE size, not shrink-to-fit: mermaid's root <svg> carries
            // `width="100%"`, which silently collapsed to the 300px CSS default
            // for replaced elements while this host had no width. See
            // pinSvgToNaturalSize.
            width: hasSize ? `${naturalSize.current.width}px` : undefined,
            height: hasSize ? `${naturalSize.current.height}px` : undefined,
            transform: hasSize
              ? `translate(${transform.offsetX}px, ${transform.offsetY}px) scale(${transform.scale})`
              : 'none',
          }}
        />
      </div>

      {hasSize && zoomPan ? (
        <div
          className="border-border bg-default shadow-main invisible absolute end-2 bottom-2 flex items-center gap-1 rounded border border-solid px-1.5 py-1 group-focus-within/mermaid-viewport:visible group-hover/mermaid-viewport:visible"
          data-mermaid-viewport-controls="true"
        >
          <StyledTooltip label={t('zoomOut')} localizeLabel={false}>
            <button
              type="button"
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1 disabled:opacity-40"
              onClick={() => zoomAtCenter(1 / ZOOM_BUTTON_FACTOR)}
              disabled={transform.scale <= MIN_IMAGE_SCALE}
              aria-label={t('zoomOut')}
            >
              <Icon type="subtract" className="text-neutral" size="small" />
            </button>
          </StyledTooltip>
          <button
            type="button"
            className="text-neutral hover:bg-contrast min-w-[3rem] rounded px-1 py-0.5 text-center text-xs"
            onClick={resetToActualSize}
            aria-label={t('resetToActualSize')}
            title={t('resetTo100', { scale: percentFormat.format(1) })}
          >
            {percent}
          </button>
          <StyledTooltip label={t('zoomIn')} localizeLabel={false}>
            <button
              type="button"
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1 disabled:opacity-40"
              onClick={() => zoomAtCenter(ZOOM_BUTTON_FACTOR)}
              disabled={transform.scale >= MAX_IMAGE_SCALE}
              aria-label={t('zoomIn')}
            >
              <Icon type="add" className="text-neutral" size="small" />
            </button>
          </StyledTooltip>
          <div className="bg-border mx-0.5 h-4 w-px" />
          <StyledTooltip label={t('fitWidth')} localizeLabel={false}>
            <button
              type="button"
              className="hover:bg-contrast flex cursor-pointer rounded border-0 bg-transparent p-1"
              onClick={fitAndResume}
              aria-label={t('fitWidth')}
            >
              <Icon type="arrows-vertical" className="text-neutral rotate-45" size="small" />
            </button>
          </StyledTooltip>
        </div>
      ) : null}

      {/* Rendered OUTSIDE the clipping viewport so a handle sitting on the
          box's edge is not cut in half by `overflow: hidden`. */}
      {children}
    </div>
  )
}

export default MermaidSvgViewport
