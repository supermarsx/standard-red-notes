export type MenuPoint = { x: number; y: number }
export type CellMenuTarget = { cell: HTMLElement; open: (point: MenuPoint) => void }

/** Keep the target from touch-down: a browser may move the caret during a hold. */
export function registerCellContextMenu(
  root: HTMLElement,
  resolve: (target: Element, keyboard: boolean) => CellMenuTarget | undefined,
) {
  const view = root.ownerDocument.defaultView!
  let press: { id: number; x: number; y: number; timer: number; target: CellMenuTarget } | undefined
  let suppressClick: HTMLElement | undefined
  let releaseTimer: number | undefined

  function release() {
    view.clearTimeout(releaseTimer)
    suppressClick = undefined
    view.removeEventListener('click', swallow, true)
    view.removeEventListener('contextmenu', swallow, true)
    view.removeEventListener('pointerdown', release, true)
  }

  function hold(target: CellMenuTarget, point: MenuPoint) {
    cancel()
    if (!root.contains(target.cell)) {
      return
    }
    // Intercept the synthetic click before the popover's document-level
    // outside-click listener. A fresh pointer gesture always wins.
    suppressClick = target.cell
    view.addEventListener('click', swallow, true)
    view.addEventListener('contextmenu', swallow, true)
    view.addEventListener('pointerdown', release, true)
    releaseTimer = view.setTimeout(release, 1000)
    target.open(point)
  }

  const cancel = () => {
    if (press) {
      view.clearTimeout(press.timer)
      press = undefined
      view.removeEventListener('pointerdown', cancel, true)
      view.removeEventListener('pointermove', move, true)
      view.removeEventListener('pointercancel', cancel, true)
      view.removeEventListener('pointerup', cancel, true)
      view.removeEventListener('scroll', cancel, true)
      view.removeEventListener('blur', cancel)
    }
  }
  const targetFor = (event: Event, keyboard = false) => {
    if (
      event.defaultPrevented ||
      !(event.target instanceof Element) ||
      event.target.closest('input,textarea,select,a[href]')
    ) {
      return
    }
    return resolve(event.target, keyboard)
  }
  const open = (event: MouseEvent | KeyboardEvent, keyboard: boolean) => {
    const target = targetFor(event, keyboard)
    if (!target) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    if (event instanceof MouseEvent && !keyboard && (event.clientX || event.clientY)) {
      target.open({ x: event.clientX, y: event.clientY })
    } else {
      const rect = target.cell.getBoundingClientRect()
      target.open({ x: rect.left, y: rect.bottom })
    }
  }
  const context = (event: MouseEvent) => {
    if (press && event.target instanceof Node && press.target.cell.contains(event.target)) {
      event.preventDefault()
      event.stopPropagation()
      hold(press.target, { x: press.x, y: press.y })
      return
    }
    cancel()
    open(event, false)
  }
  const keyboard = (event: KeyboardEvent) => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      cancel()
      open(event, true)
    }
  }
  const mouse = (event: MouseEvent) => {
    // Keep the browser from collapsing a multi-cell selection before contextmenu.
    if ((event.button === 2 || (event.ctrlKey && event.button === 0)) && targetFor(event)) {
      event.preventDefault()
    }
  }
  const down = (event: PointerEvent) => {
    cancel()
    if (event.pointerType !== 'touch' || event.isPrimary === false) {
      return
    }
    const target = targetFor(event)
    if (!target) {
      return
    }
    const { clientX: x, clientY: y, pointerId: id } = event
    const timer = view.setTimeout(() => hold(target, { x, y }), 550)
    press = { id, x, y, timer, target }
    view.addEventListener('pointerdown', cancel, true)
    view.addEventListener('pointermove', move, true)
    view.addEventListener('pointercancel', cancel, true)
    view.addEventListener('pointerup', cancel, true)
    view.addEventListener('scroll', cancel, true)
    view.addEventListener('blur', cancel)
  }
  const move = (event: PointerEvent) => {
    if (press && (event.pointerId !== press.id || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10)) {
      cancel()
    }
  }
  function swallow(event: MouseEvent) {
    if (suppressClick && event.target instanceof Node && suppressClick.contains(event.target)) {
      event.preventDefault()
      event.stopPropagation()
      return true
    }
    return false
  }
  root.addEventListener('contextmenu', context, true)
  root.addEventListener('keydown', keyboard, true)
  root.addEventListener('mousedown', mouse, true)
  root.addEventListener('pointerdown', down, true)
  return () => {
    cancel()
    root.removeEventListener('contextmenu', context, true)
    root.removeEventListener('keydown', keyboard, true)
    root.removeEventListener('mousedown', mouse, true)
    root.removeEventListener('pointerdown', down, true)
    release()
  }
}
