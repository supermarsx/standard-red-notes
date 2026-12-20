import { type ReactNode, useLayoutEffect, useRef } from 'react'

type Props = { x: number; y: number; children: ReactNode }

// Prefer opening after the anchor. Flip when there is room on the other side,
// otherwise shift the whole menu into the available space.
function place(anchor: number, size: number, start: number, available: number) {
  const last = start + available - size
  const preferred = anchor > last && anchor - size >= start ? anchor - size : anchor
  return Math.max(start, Math.min(preferred, last))
}

export function AssistantChatMenu({ x, y, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const menu = ref.current!
    const win = menu.ownerDocument.defaultView!
    const viewport = win.visualViewport
    // The top layer escapes transformed or clipped assistant panes while
    // keeping the menu in its original DOM and theme. Older shells use fixed.
    if (menu.isConnected && menu.showPopover) {
      menu.showPopover()
    }

    const position = () => {
      const width = viewport?.width ?? win.innerWidth
      const height = viewport?.height ?? win.innerHeight
      const gap = Math.min(8, width / 4, height / 4)
      const availableWidth = width - gap * 2
      const availableHeight = height - gap * 2
      menu.style.minWidth = `min(10rem, ${availableWidth}px)`
      menu.style.maxWidth = `min(22rem, ${availableWidth}px)`
      menu.style.maxHeight = `${availableHeight}px`
      const bounds = menu.getBoundingClientRect()
      menu.style.left = `${place(x, bounds.width, (viewport?.offsetLeft ?? 0) + gap, availableWidth)}px`
      menu.style.top = `${place(y, bounds.height, (viewport?.offsetTop ?? 0) + gap, availableHeight)}px`
    }

    position()
    // Locale changes and the optional close action can resize an open menu.
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(position) : undefined
    observer?.observe(menu)
    win.addEventListener('resize', position)
    viewport?.addEventListener('resize', position)
    viewport?.addEventListener('scroll', position)
    return () => {
      observer?.disconnect()
      win.removeEventListener('resize', position)
      viewport?.removeEventListener('resize', position)
      viewport?.removeEventListener('scroll', position)
      menu.hidePopover?.()
    }
  }, [x, y])

  return (
    <div
      ref={ref}
      role="menu"
      popover="manual"
      className="srn-compact-menu-surface border-border bg-default fixed inset-auto z-[10000] m-0 box-border w-max overflow-auto overscroll-contain rounded border py-1 text-sm [overflow-wrap:anywhere] shadow-md"
      onClick={(event) => event.stopPropagation()}
    >
      {children}
    </div>
  )
}
