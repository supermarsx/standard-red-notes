import { CHECKLIST_DUE_SHELL_ATTR } from './ChecklistDueControls'

/**
 * Standard Red Notes: touch gestures on Super checklist rows (phones and tablets).
 *
 * - Long-press (CHECKLIST_LONG_PRESS_MS, cancelled by moving more than
 *   CHECKLIST_TAP_SLOP_PX or by any scroll) opens the row's context menu instead
 *   of the iOS callout and magnifier. While a press is pending the row carries
 *   CHECKLIST_PRESSING_ATTR, which the stylesheet turns into `user-select: none`
 *   so the press cannot start a native text selection; the attribute is gone
 *   again before the tap that ends a short press places its caret.
 * - Double-tap (two taps within CHECKLIST_DOUBLE_TAP_MS and CHECKLIST_TAP_SLOP_PX)
 *   toggles the row. The second tap's `touchend` is cancelled, so it neither
 *   moves the caret nor selects a word. The first tap is an ordinary tap.
 * - A single tap is reported to `onTap`, which may claim it (returning true
 *   cancels the native caret placement) — used where the native placement is
 *   wrong, e.g. past the end of a collapsed row's ellipsis.
 *
 * Only touch events are observed, so mouse and pen input keep the desktop
 * behaviour exactly. The checkbox and the row's own controls (due-date shell
 * buttons and inputs) are left to their existing handlers.
 */
export const CHECKLIST_LONG_PRESS_MS = 500
export const CHECKLIST_DOUBLE_TAP_MS = 300
export const CHECKLIST_TAP_SLOP_PX = 10
export const CHECKLIST_PRESSING_ATTR = 'data-checklist-pressing'
export const CHECKLIST_EXPANDED_ATTR = 'data-checklist-expanded'

const CONTROL_SELECTOR = 'button, input, select, textarea, label, a[href]'

type Point = { x: number; y: number }

export type ChecklistTouchHandlers = {
  /** Gestures only run while this is true (the editor is editable). */
  isEnabled: () => boolean
  onTap?: (item: HTMLElement, target: Element, point: Point) => boolean | void
  onDoubleTap?: (item: HTMLElement, target: Element, point: Point) => void
  onLongPress?: (item: HTMLElement, target: Element, point: Point) => void
}

export type ChecklistTouchClock = {
  now: () => number
  setTimeout: (callback: () => void, ms: number) => unknown
  clearTimeout: (handle: unknown) => void
}

const defaultClock: ChecklistTouchClock = {
  now: () => performance.now(),
  setTimeout: (callback, ms) => window.setTimeout(callback, ms),
  clearTimeout: (handle) => window.clearTimeout(handle as number),
}

function elementOf(target: EventTarget | null): Element | null {
  return target instanceof Element ? target : target instanceof Node ? target.parentElement : null
}

export function isChecklistItemElement(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement) || element.tagName !== 'LI') {
    return false
  }
  // @ts-expect-error internal field set by @lexical/list on the list element
  if (element.parentElement?.__lexicalListType !== 'check') {
    return false
  }
  // The wrapper row of a nested list has no checkbox and no text of its own.
  const first = element.firstElementChild
  return !(first && (first.tagName === 'UL' || first.tagName === 'OL'))
}

/** The checklist row a touch on `target` belongs to, or null for controls and non-checklist content. */
export function checklistItemFromTarget(target: EventTarget | null, root: HTMLElement): HTMLElement | null {
  const element = elementOf(target)
  if (!element || !root.contains(element)) {
    return null
  }
  const control = element.closest(CONTROL_SELECTOR)
  if (control && root.contains(control)) {
    return null
  }
  const item = element.closest('li')
  return isChecklistItemElement(item) && root.contains(item) ? item : null
}

/**
 * True when the point lies on the row's checkbox. The checkbox is the row's
 * `::before`, so this is geometry: the inline-start padding (or the checkbox
 * width) of the first line.
 */
export function isPointInChecklistCheckbox(item: HTMLElement, clientX: number, clientY: number): boolean {
  const rect = item.getBoundingClientRect()
  const styles = getComputedStyle(item)
  const rtl = styles.direction === 'rtl'
  const padding = parseFloat(styles.paddingInlineStart) || 0
  const lineHeight = parseFloat(styles.lineHeight) || 0
  const checkWidth = parseFloat(getComputedStyle(item, ':before').width) || 0
  const zoom = item.offsetWidth ? rect.width / item.offsetWidth : 1
  const distanceFromStart = rtl ? rect.right - clientX : clientX - rect.left
  return (
    distanceFromStart >= 0 &&
    distanceFromStart < (checkWidth || padding) * zoom &&
    clientY >= rect.top &&
    clientY < rect.top + lineHeight * zoom
  )
}

/** True while the row is shown on one line with an ellipsis (narrow coarse-pointer layouts only). */
export function isChecklistItemCollapsed(item: HTMLElement): boolean {
  return getComputedStyle(item).textOverflow === 'ellipsis' && item.scrollWidth > item.clientWidth + 1
}

/**
 * Decide whether a tap at `point` should put the caret at the END of the row's
 * text rather than wherever the engine would put it:
 *
 * - a tap past the visible text of a collapsed row (on or after the ellipsis):
 *   the characters there are hidden, so the end is the only honest target;
 * - a tap that hits the row itself or its non-editable schedule shell rather
 *   than any text: WebKit's touch caret placement resolves "after the
 *   non-editable shell" to a position in the NEXT row.
 */
export function shouldPlaceChecklistCaretAtEnd(item: HTMLElement, target: Element, point: Point): boolean {
  if (isChecklistItemCollapsed(item)) {
    const rect = item.getBoundingClientRect()
    const styles = getComputedStyle(item)
    const rtl = styles.direction === 'rtl'
    const ellipsisZone = (parseFloat(styles.fontSize) || 16) * 1.5
    const contentEnd = rtl
      ? rect.left + (parseFloat(styles.paddingInlineEnd) || 0)
      : rect.right - (parseFloat(styles.paddingInlineEnd) || 0)
    if (rtl ? point.x <= contentEnd + ellipsisZone : point.x >= contentEnd - ellipsisZone) {
      return true
    }
  }
  if (target !== item && !target.closest(`[${CHECKLIST_DUE_SHELL_ATTR}]`)) {
    return false
  }
  const position = caretPositionAt(point)
  if (!position) {
    return true
  }
  const container = position.node
  return !(
    container.nodeType === Node.TEXT_NODE &&
    item.contains(container) &&
    !container.parentElement?.closest(`[${CHECKLIST_DUE_SHELL_ATTR}]`)
  )
}

function caretPositionAt({ x, y }: Point): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  }
  if (typeof doc.caretPositionFromPoint === 'function') {
    const position = doc.caretPositionFromPoint(x, y)
    return position ? { node: position.offsetNode, offset: position.offset } : null
  }
  if (typeof document.caretRangeFromPoint === 'function') {
    const range = document.caretRangeFromPoint(x, y)
    return range ? { node: range.startContainer, offset: range.startOffset } : null
  }
  return null
}

/**
 * Mark exactly `items` as expanded. Collapsing is CSS-only and media-gated, so
 * on desktop the attribute changes nothing.
 */
export function setExpandedChecklistItems(root: HTMLElement, items: Iterable<HTMLElement>): void {
  const keep = new Set(items)
  for (const element of Array.from(root.querySelectorAll<HTMLElement>(`[${CHECKLIST_EXPANDED_ATTR}]`))) {
    if (!keep.has(element)) {
      element.removeAttribute(CHECKLIST_EXPANDED_ATTR)
    }
  }
  for (const element of keep) {
    if (element.getAttribute(CHECKLIST_EXPANDED_ATTR) !== 'true') {
      element.setAttribute(CHECKLIST_EXPANDED_ATTR, 'true')
    }
  }
}

type Press = {
  item: HTMLElement
  target: Element
  start: Point
  timer: unknown
  fired: boolean
}

export function registerChecklistTouchGestures(
  root: HTMLElement,
  handlers: ChecklistTouchHandlers,
  clock: ChecklistTouchClock = defaultClock,
): () => void {
  let press: Press | null = null
  let lastTap: { item: HTMLElement; point: Point; time: number } | null = null

  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

  const endPress = () => {
    if (!press) {
      return
    }
    clock.clearTimeout(press.timer)
    press.item.removeAttribute(CHECKLIST_PRESSING_ATTR)
    press = null
  }

  const touchStart = (event: TouchEvent) => {
    endPress()
    if (event.touches.length !== 1 || !handlers.isEnabled()) {
      lastTap = null
      return
    }
    const touch = event.touches[0]
    const point = { x: touch.clientX, y: touch.clientY }
    const item = checklistItemFromTarget(event.target, root)
    const target = elementOf(event.target)
    if (!item || !target || isPointInChecklistCheckbox(item, point.x, point.y)) {
      lastTap = null
      return
    }
    const current: Press = { item, target, start: point, timer: undefined, fired: false }
    const onLongPress = handlers.onLongPress
    if (onLongPress) {
      current.timer = clock.setTimeout(() => {
        if (press !== current) {
          return
        }
        current.fired = true
        lastTap = null
        if (handlers.isEnabled() && item.isConnected) {
          onLongPress(item, target, point)
        }
      }, CHECKLIST_LONG_PRESS_MS)
      item.setAttribute(CHECKLIST_PRESSING_ATTR, 'true')
    }
    press = current
  }

  const touchMove = (event: TouchEvent) => {
    const touch = event.touches[0]
    if (
      press &&
      !press.fired &&
      touch &&
      distance(press.start, { x: touch.clientX, y: touch.clientY }) > CHECKLIST_TAP_SLOP_PX
    ) {
      lastTap = null
      endPress()
    }
  }

  const touchEnd = (event: TouchEvent) => {
    const current = press
    if (!current) {
      return
    }
    endPress()
    if (current.fired) {
      // The menu is open: the release must not also place a caret or click.
      event.preventDefault()
      return
    }
    const touch = event.changedTouches[0]
    const point = touch ? { x: touch.clientX, y: touch.clientY } : current.start
    if (distance(current.start, point) > CHECKLIST_TAP_SLOP_PX || !handlers.isEnabled()) {
      lastTap = null
      return
    }
    const now = clock.now()
    if (
      handlers.onDoubleTap &&
      lastTap &&
      now - lastTap.time <= CHECKLIST_DOUBLE_TAP_MS &&
      distance(lastTap.point, point) <= CHECKLIST_TAP_SLOP_PX &&
      lastTap.item.isConnected
    ) {
      // The FIRST tap's row: the first tap may have expanded or collapsed rows
      // and moved this one under the finger.
      const item = lastTap.item
      lastTap = null
      event.preventDefault()
      handlers.onDoubleTap(item, current.target, point)
      return
    }
    lastTap = { item: current.item, point, time: now }
    if (handlers.onTap?.(current.item, current.target, point)) {
      event.preventDefault()
    }
  }

  const cancel = () => {
    lastTap = null
    endPress()
  }

  // Scrolling cancels a pending press; once the menu is open the release still
  // has to be swallowed, so a fired press survives the menu's own scrolling.
  const scroll = () => {
    if (!press?.fired) {
      cancel()
    }
  }

  // A native context menu (a mouse or trackpad long-press on a tablet) wins.
  const nativeContextMenu = () => {
    if (press && !press.fired) {
      endPress()
    }
  }

  root.addEventListener('touchstart', touchStart, { passive: true })
  root.addEventListener('touchmove', touchMove, { passive: true })
  root.addEventListener('touchend', touchEnd, { passive: false })
  root.addEventListener('touchcancel', cancel)
  root.addEventListener('contextmenu', nativeContextMenu, true)
  window.addEventListener('scroll', scroll, true)
  return () => {
    cancel()
    root.removeEventListener('touchstart', touchStart)
    root.removeEventListener('touchmove', touchMove)
    root.removeEventListener('touchend', touchEnd)
    root.removeEventListener('touchcancel', cancel)
    root.removeEventListener('contextmenu', nativeContextMenu, true)
    window.removeEventListener('scroll', scroll, true)
  }
}
