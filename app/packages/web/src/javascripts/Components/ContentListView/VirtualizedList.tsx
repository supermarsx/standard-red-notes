import {
  forwardRef,
  memo,
  ReactElement,
  ReactNode,
  RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

/**
 * Standard Red Notes: a manually-implemented windowed (virtualized) list.
 *
 * The notes/files list historically rendered EVERY displayed row into the DOM
 * (`items.map(...)`) and grew the displayed set as the user scrolled, never
 * unmounting rows above. At large note counts this accumulates tens of
 * thousands of DOM nodes, degrading scroll and growing heap linearly.
 *
 * This component renders ONLY the rows intersecting the scroll viewport (plus a
 * small overscan), wrapped in a top + bottom spacer so the scrollbar still
 * represents the full list. The live DOM row count therefore stays roughly
 * CONSTANT (~viewport rows + overscan) no matter how many items exist.
 *
 * Rows are VARIABLE height (with/without snippet, tags, metadata, vault info),
 * so we keep a per-uuid measured-height cache and start from an estimate,
 * correcting it from real measurements after each render via the rendered
 * elements' offsetHeight.
 *
 * Offsets (top-of-row prefix sums) are stored in a hand-rolled Fenwick tree
 * (Binary Indexed Tree) over per-row heights rather than a plain prefix-sum
 * array. The reason: when a freshly-revealed row's measured height differs from
 * the estimate (which happens on essentially every scroll into new territory),
 * a plain prefix-sum array must be fully recomputed — O(N), i.e. ~500k
 * iterations per scroll step at large note counts. With a BIT, a single row's
 * height change is an O(log N) POINT UPDATE, `offsetForIndex(i)` (top of row i)
 * is an O(log N) prefix query, `totalHeight` is O(log N), and `findStartIndex`
 * (largest index whose prefix-sum <= scrollTop) is an O(log N) Fenwick walk.
 * The full O(N) BIT rebuild only happens when the `items` set itself changes,
 * never on scroll/measure. This keeps scrolling responsive at 500k notes.
 *
 * No external dependency is added — windowing is implemented by hand.
 */

type Props<T extends { uuid: string }> = {
  items: T[]
  indexByUuid?: ReadonlyMap<string, number>
  /** The scroll container element that owns the scrollbar (id = notes-scrollable). */
  scrollContainerRef: RefObject<HTMLElement | null>
  /**
   * Row height to assume BEFORE this list has measured anything at all. Once
   * even a handful of rows have been measured the list uses their running mean
   * instead (see `currentEstimate`), so this value only governs the very first
   * render — but that is the render that sizes the scrollbar, so a caller that
   * knows its row shape (e.g. whether the date/preview lines are hidden)
   * should still pass a matching value.
   */
  estimatedItemHeight?: number
  /** Extra rows to render above/below the visible window to avoid blank edges. */
  overscan?: number
  /** Render a single row. The returned element MUST carry id={item.uuid}. */
  renderItem: (item: T, index: number) => ReactNode
  /** Called when the user nears the end (parity with the old paginate-on-scroll). */
  onNearEnd?: () => void
  onVisibleRange?: (start: number, end: number) => void
}

/**
 * Last-resort row height for a caller that passes no `estimatedItemHeight` and
 * before this list has measured a single row.
 *
 * Standard Red Notes: this was 60, which was measurably wrong. Real notes-list
 * rows were measured in Chrome (real CSS, real Tailwind, 420px column, 300
 * notes with a realistic mix of titles/previews): 60.5px at the absolute floor
 * and 113.5px at the top, MEAN 79.3px. 60 is therefore not a central estimate
 * at all, it is the FLOOR, and it under-predicted the list's total height by
 * 23% — the scrollbar lied by that much, the list visibly grew during a scroll,
 * and a drag to the bottom landed 375px short. 79 is the measured mean of the
 * default configuration. `ContentList` passes a configuration-derived value
 * instead (the date and preview lines are optional and shift the mean by
 * ~32px), and the running mean below supersedes both as soon as rows are
 * measured — so this constant only has to be in the right neighbourhood.
 */
const DEFAULT_ESTIMATED_HEIGHT = 79
const DEFAULT_OVERSCAN = 6
const NEAR_END_THRESHOLD_PX = 400
// How close to the true bottom counts as "at the bottom" for pinning purposes.
const BOTTOM_PIN_EPSILON_PX = 1.5
/**
 * How many measured rows the running mean needs before it is trusted over the
 * caller's `estimatedItemHeight`. One rendered viewport is already ~8-12 rows,
 * so this is reached on the first measure pass; it exists only to stop a single
 * freak row (a 200px wrapping title) from becoming the estimate for 500k rows.
 */
const MIN_ESTIMATE_SAMPLES = 3
/** Re-estimate only when the running mean has actually moved. */
const ESTIMATE_EPSILON_PX = 0.5
/**
 * Cap on how many times one `scrollToUuid` request may re-aim itself from fresh
 * measurements. Each pass strictly improves (a row's height is corrected once),
 * so this converges in two or three; the cap is only there so a pathological
 * oscillation cannot keep writing scrollTop forever.
 */
const MAX_SCROLL_REFINEMENTS = 8

export type VirtualizedListInterface = {
  /** Scroll so the row with this uuid is brought into view (expanding the window). */
  scrollToUuid: (uuid: string, behavior?: ScrollBehavior, block?: 'center' | 'nearest') => void
  /** Whether a uuid currently exists in the backing item set. */
  hasUuid: (uuid: string) => boolean
}

/**
 * Fenwick tree (Binary Indexed Tree) over per-index row heights.
 *
 * Standard Red Notes: the tree deliberately does NOT bake the estimate into the
 * per-row values. It keeps TWO parallel Fenwick trees over the same index
 * space:
 *
 * - `heightTree` sums the MEASURED heights (0 contributed by a row that has
 *   never been measured), and
 * - `countTree` sums the number of measured rows.
 *
 * Every read combines them as `heightTree[k] + estimate * (nodeWidth - countTree[k])`, so the
 * estimate is a multiplier applied at read time rather than a value stored N
 * times. That is what makes `setEstimate` O(1): the list learns a better row
 * height from its own measurements and every not-yet-measured row picks the new
 * value up instantly, with no O(N) re-seed of the tree. (Baking the estimate in
 * would mean a full rebuild on every refinement — exactly the O(N)-per-scroll
 * cost this tree exists to avoid.)
 *
 * `prefix(i)` returns the sum of heights of rows [0, i) — i.e. the TOP of row i.
 * `prefix(n)` is the total height. `set(i, h)` records a real measurement for a
 * single row in O(log N). `findLargestPrefixLE(value)` returns the largest index
 * i such that prefix(i) <= value, via a Fenwick binary lift in O(log N).
 */
class HeightFenwick {
  readonly size: number
  /** Measured height per row; 0 for a row that has never been measured. */
  private readonly measured: Float64Array
  private readonly heightTree: Float64Array
  private readonly countTree: Uint32Array
  private readonly logHi: number
  private estimateValue: number

  constructor(
    items: readonly { uuid: string }[],
    cache: ReadonlyMap<string, number>,
    estimate: number,
    indexByUuid?: ReadonlyMap<string, number>,
  ) {
    const n = items.length
    this.size = n
    this.estimateValue = estimate
    this.measured = new Float64Array(n)
    this.heightTree = new Float64Array(n + 1)
    this.countTree = new Uint32Array(n + 1)

    let p = 1
    while (p << 1 <= (n || 1)) {
      p <<= 1
    }
    this.logHi = p

    // Zero-filled trees already represent an entirely estimated list.
    if (!cache.size || !n) {
      return
    }
    if (indexByUuid && cache.size * (1 + Math.floor(Math.log2(n))) < n) {
      for (const [uuid, height] of cache) {
        const index = indexByUuid.get(uuid)
        if (index !== undefined) {
          this.set(index, height)
        }
      }
      return
    }

    // Dense cache or unindexed caller: build both trees in one linear pass.
    for (let i = 0; i < n; i++) {
      const height = cache.get(items[i].uuid)
      if (height !== undefined) {
        this.measured[i] = height
        this.heightTree[i + 1] += height
        this.countTree[i + 1]++
      }
      const parent = i + 1 + ((i + 1) & -(i + 1))
      if (parent <= n) {
        this.heightTree[parent] += this.heightTree[i + 1]
        this.countTree[parent] += this.countTree[i + 1]
      }
    }
  }

  /** The height currently assumed for every not-yet-measured row. */
  get estimate(): number {
    return this.estimateValue
  }

  /**
   * O(1) re-estimate of EVERY not-yet-measured row. Cheap precisely because the
   * estimate is a read-time multiplier over `countTree`, never stored per row.
   */
  setEstimate(value: number): void {
    this.estimateValue = value
  }

  /** Whether row `index` is still carried at the estimate (never measured). */
  isEstimated(index: number): boolean {
    return this.measured[index] === 0
  }

  /** Current height contributing to row `index` — measured, or the estimate. */
  heightAt(index: number): number {
    return this.measured[index] === 0 ? this.estimateValue : this.measured[index]
  }

  /** O(log N) point update: record a real measurement for row `index`. */
  set(index: number, value: number): void {
    const wasEstimated = this.measured[index] === 0
    const delta = value - this.measured[index]
    if (!wasEstimated && delta === 0) {
      return
    }
    this.measured[index] = value
    for (let i = index + 1; i <= this.size; i += i & -i) {
      this.heightTree[i] += delta
      if (wasEstimated) {
        this.countTree[i] += 1
      }
    }
  }

  /** Combined value of Fenwick node k: measured heights plus estimated rows. */
  private node(k: number): number {
    return this.heightTree[k] + this.estimateValue * ((k & -k) - this.countTree[k])
  }

  /** O(log N) prefix sum of rows [0, count) — i.e. the top offset of row `count`. */
  prefix(count: number): number {
    let sum = 0
    for (let i = count; i > 0; i -= i & -i) {
      sum += this.node(i)
    }
    return sum
  }

  /** Total height of all rows. */
  total(): number {
    return this.prefix(this.size)
  }

  /**
   * Largest index `i` in [0, size] such that prefix(i) <= value.
   *
   * Equivalent to the old binary search "first row whose bottom is below top":
   * the old search returned the first index `lo` with offsets[lo+1] > top, i.e.
   * the largest `lo` with offsets[lo] <= top among in-range rows. prefix(i) is
   * offsets[i], so the largest i with prefix(i) <= value is exactly that index
   * (clamped to a valid row below by the caller). O(log N) Fenwick binary lift.
   */
  findLargestPrefixLE(value: number): number {
    let pos = 0
    let remaining = value
    for (let step = this.logHi; step > 0; step >>= 1) {
      const next = pos + step
      if (next <= this.size) {
        const nodeValue = this.node(next)
        if (nodeValue <= remaining) {
          pos = next
          remaining -= nodeValue
        }
      }
    }
    return pos
  }
}

// A scroll changes the window, not the contents of every overlapping row.
// The list reference also invalidates related data (tags, badges) on reload.
function WindowRow<T extends { uuid: string }>({
  items,
  index,
  renderItem,
}: Pick<Props<T>, 'items' | 'renderItem'> & { index: number }) {
  return <>{renderItem(items[index], index)}</>
}
const MemoRow = memo(WindowRow) as typeof WindowRow

function VirtualizedListInner<T extends { uuid: string }>(
  {
    items,
    indexByUuid,
    scrollContainerRef,
    estimatedItemHeight,
    overscan,
    renderItem,
    onNearEnd,
    onVisibleRange,
  }: Props<T>,
  ref: React.ForwardedRef<VirtualizedListInterface>,
): ReactElement {
  const fallbackEstimate = estimatedItemHeight ?? DEFAULT_ESTIMATED_HEIGHT
  const over = overscan ?? DEFAULT_OVERSCAN

  // Per-uuid measured heights (source of truth across item-set changes). A ref
  // (not state) so updating it during measure does not itself trigger a render
  // loop; we bump `measureVersion` (state) only when a height actually changed
  // AND we have applied the corresponding Fenwick point update.
  const heightCache = useRef<Map<string, number>>(new Map())
  const [measureVersion, setMeasureVersion] = useState(0)
  // An external resize needs fresh row measurements. Publishing measurements
  // only changes the spacers, so it must not trigger a second read of every row.
  const [resizeVersion, setResizeVersion] = useState(0)

  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)

  // The actual scroll extent includes padding, fractional pixels and margins
  // outside the Fenwick estimates. Keep a pin only while the live offset still
  // matches the user's last arrival at the physical end of this exact list.
  const tailId = items[items.length - 1]?.uuid
  const bottomRef = useRef<{ top: number; tail: string } | null>(null)

  /**
   * Standard Red Notes: an in-flight `scrollToUuid` whose target row had not
   * been measured when the scroll was aimed, so the aim has to be refined from
   * the real measurement once the row has rendered.
   */
  const pendingScrollRef = useRef<{
    uuid: string
    behavior: ScrollBehavior
    block: 'center' | 'nearest'
    attempts: number
  } | null>(null)

  /**
   * Standard Red Notes: the estimate for not-yet-measured rows is the RUNNING
   * MEAN of the rows this list has actually measured, not a constant.
   *
   * A constant cannot help going stale: it has to be chosen for one row shape
   * (date shown? preview shown? tags? how often do titles wrap?) and silently
   * mis-predicts every other one, and nothing in the build would ever notice. A
   * mean taken from the list's own measurements has no such failure mode —
   * whatever the rows actually are, after one rendered viewport the estimate is
   * their average. `measuredHeightSumRef` is kept in step with `heightCache`
   * (whose `size` is the sample count) so the mean is O(1) to read.
   */
  const measuredHeightSumRef = useRef(0)
  // Re-estimating preceding rows while scrolling moves the viewport by
  // (change in mean) * (unseen rows above). Retain the calibrated estimate
  // across list refreshes until we can recalibrate at the top.
  const calibratedEstimate = useRef<number | undefined>(undefined)

  const currentEstimate = useCallback(() => {
    const samples = heightCache.current.size
    return samples >= MIN_ESTIMATE_SAMPLES ? measuredHeightSumRef.current / samples : fallbackEstimate
  }, [fallbackEstimate])

  const rememberMeasuredHeight = useCallback((uuid: string, height: number) => {
    const previous = heightCache.current.get(uuid)
    measuredHeightSumRef.current += height - (previous ?? 0)
    heightCache.current.set(uuid, height)
  }, [])

  // Fenwick tree over per-row heights. Rebuilt O(N) ONLY when the items set
  // changes (or the estimatedItemHeight prop changes); per-row measure
  // corrections are applied as O(log N) point updates in the layout effect
  // below — never a full re-sum on scroll — and a refined estimate is applied
  // with the O(1) setEstimate, not by re-seeding the tree.
  // The controller reuses its immutable position map only when every UUID
  // is still in the same slot. A body edit can then keep all three height
  // arrays. Without a position map, the array itself identifies the order.
  const orderIdentity = indexByUuid ?? items
  const fenwick = useMemo(() => {
    return new HeightFenwick(items, heightCache.current, calibratedEstimate.current ?? currentEstimate(), indexByUuid)
    // measureVersion is intentionally NOT a dependency: measure corrections are
    // applied as in-place point updates, so the tree must NOT be rebuilt on a
    // bump (that would re-introduce the O(N) cost we are eliminating). Neither
    // is the running mean: it is pushed into the existing tree with the O(1)
    // `setEstimate` instead. `currentEstimate` only changes identity when the
    // `estimatedItemHeight` PROP changes, which does warrant a rebuild.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderIdentity, items.length, currentEstimate])

  const indexOfUuid = useCallback(
    (uuid: string) => (indexByUuid ? (indexByUuid.get(uuid) ?? -1) : items.findIndex((item) => item.uuid === uuid)),
    [items, indexByUuid],
  )

  // `measureVersion` is the render-invalidation token: when a measured height
  // is applied to the tree via an in-place point update (below), we bump it so
  // these offset reads recompute against the now-mutated `fenwick`. It is keyed
  // here so the dependency is explicit rather than relying on the state setter's
  // implicit re-render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const totalHeight = useMemo(() => fenwick.total(), [fenwick, measureVersion])

  // Top of row `index` (offsets[index] in the old prefix-sum array). O(log N).
  const offsetForIndex = useCallback(
    (index: number) => fenwick.prefix(index),
    // measureVersion: re-bind after a point update so callers read fresh offsets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fenwick, measureVersion],
  )

  // First row whose bottom is below `top`. Equivalent to the old binary search:
  // it returned the first `lo` with offsets[lo+1] > top, i.e. the largest index
  // whose top (prefix) is <= top. O(log N) Fenwick walk instead of O(log N)
  // binary search over an O(N)-rebuilt array.
  const findStartIndex = useCallback(
    (top: number): number => {
      if (items.length <= 0) {
        return 0
      }
      const idx = fenwick.findLargestPrefixLE(top)
      // Clamp to a valid row (the old search returned an index in [0, len-1]).
      return Math.min(idx, items.length - 1)
    },
    // measureVersion: re-bind after a point update so the visible range recomputes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items.length, fenwick, measureVersion],
  )

  const firstVisible = findStartIndex(scrollTop)
  const startIndex = Math.max(0, firstVisible - over)
  const viewportBottom = scrollTop + (viewportHeight || currentEstimate())
  // Locate the other edge in one tree walk instead of summing a prefix for
  // every row in the viewport. A row starting exactly at the edge is excluded.
  const bottomIndex = fenwick.findLargestPrefixLE(viewportBottom)
  const visibleEnd =
    bottomIndex < items.length && offsetForIndex(bottomIndex) < viewportBottom ? bottomIndex + 1 : bottomIndex
  const endIndex = Math.min(items.length, visibleEnd + over)

  useEffect(() => {
    if (!onVisibleRange || !viewportHeight) {
      return
    }
    // Avoid storage writes while scrolling, measuring rows or loading a new list.
    const timer = setTimeout(() => onVisibleRange(firstVisible, visibleEnd), 250)
    return () => clearTimeout(timer)
  }, [firstVisible, visibleEnd, viewportHeight, onVisibleRange])

  const visibleItems = useMemo(() => {
    const rows: ReactElement[] = []
    for (let index = startIndex; index < endIndex; index++) {
      rows.push(<MemoRow key={items[index].uuid} items={items} index={index} renderItem={renderItem} />)
    }
    return rows
  }, [items, startIndex, endIndex, renderItem])
  const topSpacer = offsetForIndex(startIndex)
  const bottomSpacer = Math.max(0, totalHeight - offsetForIndex(endIndex))

  // Keep scrollTop/viewportHeight in sync with the container.
  useEffect(() => {
    const container = scrollContainerRef.current
    if (!container) {
      return
    }

    const onScroll = () => {
      const top = container.scrollTop
      const max = container.scrollHeight - container.clientHeight
      bottomRef.current =
        tailId && max > 0 && Math.abs(max - top) <= BOTTOM_PIN_EPSILON_PX ? { top, tail: tailId } : null
      setScrollTop(top)
      if (onNearEnd && max - top < NEAR_END_THRESHOLD_PX) {
        onNearEnd()
      }
    }

    const measureViewport = () => setViewportHeight(container.clientHeight)

    // Reading clientHeight/scrollTop forces a synchronous layout flush. The
    // app mounts on DOMContentLoaded, so during boot this effect can run
    // BEFORE the page has fully loaded — a pre-load flush triggers Firefox's
    // "Layout was forced before the page was fully loaded" FOUC warning and
    // would measure against possibly not-yet-final styling. Until the load
    // event, rows render from the height ESTIMATE (the list's designed
    // fallback for unmeasured rows); the load-triggered measure below then
    // updates state, re-rendering with real measurements. On every later
    // mount (readyState === 'complete') we measure immediately, as before.
    const initialMeasure = () => {
      measureViewport()
      setScrollTop(container.scrollTop)
    }
    if (document.readyState === 'complete') {
      initialMeasure()
    } else {
      window.addEventListener('load', initialMeasure, { once: true })
    }

    const takeControl = (event: Event) => {
      pendingScrollRef.current = null
      if (event.type !== 'wheel' || (event as WheelEvent).deltaY < 0) {
        bottomRef.current = null
      }
    }
    container.addEventListener('wheel', takeControl, { passive: true })
    container.addEventListener('touchstart', takeControl, { passive: true })
    container.addEventListener('pointerdown', takeControl, { passive: true })
    container.addEventListener('scroll', onScroll, { passive: true })

    let resizeObserver: ResizeObserver | undefined
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(measureViewport)
      resizeObserver.observe(container)
    } else {
      window.addEventListener('resize', measureViewport)
    }

    return () => {
      container.removeEventListener('wheel', takeControl)
      container.removeEventListener('touchstart', takeControl)
      container.removeEventListener('pointerdown', takeControl)
      container.removeEventListener('scroll', onScroll)
      window.removeEventListener('load', initialMeasure)
      if (resizeObserver) {
        resizeObserver.disconnect()
      } else {
        window.removeEventListener('resize', measureViewport)
      }
    }
  }, [scrollContainerRef, onNearEnd, tailId])

  // After render, measure the rendered rows and update the height cache. If any
  // height changed materially, apply the change to the Fenwick tree as an
  // O(log N) POINT UPDATE (not a full rebuild) and bump the version so offsets
  // recompute. `startIndex` maps each rendered child back to its absolute row
  // index for the point update.
  const sliceRef = useRef<HTMLDivElement | null>(null)
  const measuredSliceHeight = useRef(0)
  useLayoutEffect(() => {
    // Skip measuring while the page is still loading: offsetHeight forces a
    // synchronous layout flush (pre-load, that is exactly the forced-layout /
    // FOUC condition Firefox warns about) and could cache heights measured
    // against not-yet-final styling. Rows keep their estimates until the
    // load-triggered viewport measure (above) re-renders, which re-runs this
    // effect with readyState === 'complete' and full styling in place.
    if (document.readyState !== 'complete') {
      return
    }
    const sliceEl = sliceRef.current
    if (!sliceEl) {
      return
    }

    measuredSliceHeight.current = sliceEl.getBoundingClientRect().height
    const container = scrollContainerRef.current
    let changed = false
    const children = sliceEl.children
    for (let i = 0; i < children.length; i++) {
      const el = children[i] as HTMLElement
      const uuid = el.id
      if (!uuid) {
        continue
      }
      const measured = el.getBoundingClientRect().height || el.offsetHeight
      if (measured > 0 && Math.abs((heightCache.current.get(uuid) ?? -1) - measured) > 0.5) {
        rememberMeasuredHeight(uuid, measured)
        const absoluteIndex = startIndex + i
        // Guard against a stale slice racing an items change; only point-update
        // when the index/uuid still line up with the current tree.
        if (absoluteIndex < items.length && items[absoluteIndex]?.uuid === uuid) {
          // Keep the sample even if the estimate was exact. Only a geometry
          // change or a pending navigation needs another commit to refine it.
          changed ||= fenwick.heightAt(absoluteIndex) !== measured || pendingScrollRef.current !== null
          fenwick.set(absoluteIndex, measured)
        }
      }
    }

    // Feed what we just learned back into the estimate for every row still
    // unmeasured. O(1) — the estimate is a read-time multiplier in the tree, so
    // this is not a re-seed (see HeightFenwick).
    const nextEstimate = startIndex === 0 && container?.scrollTop === 0 ? currentEstimate() : fenwick.estimate
    if (Math.abs(nextEstimate - fenwick.estimate) > ESTIMATE_EPSILON_PX) {
      fenwick.setEstimate(nextEstimate)
      changed = true
    }

    if (startIndex === 0 && container?.scrollTop === 0) {
      calibratedEstimate.current = fenwick.estimate
    }
    if (changed) {
      setMeasureVersion((v) => v + 1)
    }
    // Pixel scrolls inside one window do not require new DOM measurements.
    // The slice observer below schedules a pass when row geometry changes.
  }, [
    visibleItems,
    resizeVersion,
    viewportHeight,
    scrollContainerRef,
    startIndex,
    currentEstimate,
    fenwick,
    tailId,
    endIndex,
    items,
    rememberMeasuredHeight,
  ])

  // Recheck the physical bottom after spacer corrections, including when
  // the window itself did not change and requires no further measurement.
  useLayoutEffect(() => {
    if (document.readyState !== 'complete') {
      return
    }
    const container = scrollContainerRef.current
    const bottom = bottomRef.current
    if (bottom && container) {
      // Compositor scrolling can precede its scroll event. Never pull a user
      // back down if the live offset has already moved away from the pin.
      if (bottom.tail !== tailId || Math.abs(container.scrollTop - bottom.top) > 0.5 || pendingScrollRef.current) {
        bottomRef.current = null
      } else if (endIndex === items.length) {
        const max = Math.max(0, container.scrollHeight - container.clientHeight)
        if (Math.abs(max - bottom.top) > 0.5) {
          container.scrollTop = max
          bottom.top = container.scrollTop
          setScrollTop(bottom.top)
        }
      }
    }
  }, [measureVersion, resizeVersion, visibleItems, viewportHeight, scrollContainerRef, tailId, endIndex, items.length])

  // Row contents (previews, fonts and vault badges) can resize after the
  // parent commit. Observe one slice, not thousands of individual rows.
  useLayoutEffect(() => {
    const slice = sliceRef.current
    if (!slice || typeof ResizeObserver === 'undefined') {
      return
    }
    const observer = new ResizeObserver(() => {
      const height = slice.getBoundingClientRect().height
      if (height !== measuredSliceHeight.current) {
        measuredSliceHeight.current = height
        setResizeVersion((v) => v + 1)
      }
    })
    observer.observe(slice)
    return () => observer.disconnect()
  }, [])

  /**
   * The scrollTop that brings row `index` into view, or null if it is already
   * there and no scroll is needed.
   *
   * Heights come from the Fenwick tree, which is what the rendered spacers are
   * built from, so for rows the window has rendered this is exact. For a row it
   * has NOT rendered the row's own height is still the estimate — which is why
   * the caller must treat the result as a first approximation and let the
   * refinement effect below re-aim once the row has really been measured.
   */
  const targetScrollTopFor = useCallback(
    (index: number, block: 'center' | 'nearest', container: HTMLElement): number | null => {
      const rowTop = offsetForIndex(index)
      const rowHeight = fenwick.heightAt(index)
      if (block === 'center') {
        return Math.max(0, rowTop - container.clientHeight / 2 + rowHeight / 2)
      }
      const viewTop = container.scrollTop
      const viewBottom = viewTop + container.clientHeight
      // Only a MEASURED row may be declared already-visible. Concluding it from
      // the estimate is how a selection- or keyboard-driven scroll used to
      // decide no scroll was needed for a row that was nowhere near the screen.
      if (!fenwick.isEstimated(index) && rowTop >= viewTop - 0.5 && rowTop + rowHeight <= viewBottom + 0.5) {
        return null
      }
      return Math.max(0, rowTop < viewTop ? rowTop : rowTop - container.clientHeight + rowHeight)
    },
    // measureVersion, via offsetForIndex: re-bind so the aim uses fresh heights.
    [offsetForIndex, fenwick],
  )

  // Scroll the container so the row at `index` is brought into view.
  const scrollToIndex = useCallback(
    (index: number, behavior: ScrollBehavior = 'auto', block: 'center' | 'nearest' = 'nearest') => {
      const container = scrollContainerRef.current
      if (!container || index < 0 || index >= items.length) {
        return
      }
      const target = targetScrollTopFor(index, block, container)
      if (target === null) {
        pendingScrollRef.current = null
        return
      }
      // Standard Red Notes: an aim at a row the window has never rendered is
      // built on that row's ESTIMATED height, so it lands short of the row —
      // measured in Chrome at 297px short of a row 250 notes down, i.e. the
      // target row ended up entirely below the viewport. Record the request so
      // the refinement effect below can re-aim from the real measurement once
      // this scroll has actually rendered the row.
      pendingScrollRef.current = { uuid: items[index].uuid, behavior, block, attempts: 0 }
      bottomRef.current = null
      container.scrollTo({ top: target, behavior })
      // Update the slice immediately rather than waiting for the scroll event,
      // so the target row mounts and can then be focused by callers.
      setScrollTop(target)
    },
    [scrollContainerRef, items, targetScrollTopFor],
  )

  /**
   * Re-aims an in-flight `scrollToUuid` once its target row has been measured.
   *
   * This is the structural half of the estimate problem: a better estimate
   * narrows the error but cannot remove it, because the aim is computed before
   * the row exists in the DOM and the row's real height is only knowable after.
   * Each pass here re-computes the target from the now-measured heights, and
   * stops as soon as the container is already where it should be.
   */
  useLayoutEffect(() => {
    const request = pendingScrollRef.current
    if (!request) {
      return
    }
    const container = scrollContainerRef.current
    const index = indexOfUuid(request.uuid)
    if (!container || index < 0) {
      pendingScrollRef.current = null
      return
    }
    if (request.attempts >= MAX_SCROLL_REFINEMENTS) {
      pendingScrollRef.current = null
      return
    }
    request.attempts++
    if (fenwick.isEstimated(index)) {
      // Not measured yet: re-aiming now would reuse the same estimate and land
      // in the same wrong place. Wait for the pass that renders and measures it.
      return
    }
    const target = targetScrollTopFor(index, request.block, container)
    if (target === null || Math.abs(target - container.scrollTop) <= 0.5) {
      pendingScrollRef.current = null
      return
    }
    container.scrollTo({ top: target, behavior: request.behavior })
    setScrollTop(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measureVersion])

  useImperativeHandle(
    ref,
    () => ({
      scrollToUuid: (uuid, behavior, block) => {
        const index = indexOfUuid(uuid)
        if (index >= 0) {
          scrollToIndex(index, behavior ?? 'auto', block ?? 'nearest')
        }
      },
      hasUuid: (uuid) => indexOfUuid(uuid) >= 0,
    }),
    [indexOfUuid, scrollToIndex],
  )

  return (
    <div style={{ position: 'relative', overflowAnchor: endIndex === items.length ? 'none' : undefined }}>
      {/* At the tail, the bottom pin owns corrections. A second native anchor would undo them. */}
      {/* Spacer heights change during measurement. Only actual rows should anchor the viewport. */}
      <div style={{ height: topSpacer, overflowAnchor: 'none' }} aria-hidden />
      <div ref={sliceRef}>{visibleItems}</div>
      <div style={{ height: bottomSpacer, overflowAnchor: 'none' }} aria-hidden />
    </div>
  )
}

// React.forwardRef erases the generic type parameter; re-assert it so callers
// keep their item type T.
export const VirtualizedList = forwardRef(VirtualizedListInner) as <T extends { uuid: string }>(
  props: Props<T> & { ref?: React.Ref<VirtualizedListInterface> },
) => ReactElement
