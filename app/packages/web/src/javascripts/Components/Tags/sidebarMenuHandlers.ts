import { KeyboardEvent, MouseEvent } from 'react'

type Open = (x: number, y: number, button: HTMLElement) => void

export function sidebarMenuHandlers(open: Open) {
  return {
    'aria-haspopup': 'menu' as const,
    onContextMenu(event: MouseEvent<HTMLElement>) {
      if (event.target instanceof HTMLInputElement) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      open(event.clientX, event.clientY, event.currentTarget)
    },
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (
        event.target !== event.currentTarget ||
        !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
      ) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const rect = event.currentTarget.getBoundingClientRect()
      open(rect.right, rect.top, event.currentTarget)
    },
  }
}
