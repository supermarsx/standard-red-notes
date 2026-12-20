export function settingsScrollBehavior(): ScrollBehavior {
  return window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant'
}

// Keep the surrounding workspace still, including when a sticky tab row is offscreen.
export function revealSettingsItem(container: HTMLElement, item: HTMLElement, axis: 'x' | 'y') {
  const bounds = container.getBoundingClientRect()
  const rect = item.getBoundingClientRect()
  const start = axis === 'x' ? rect.left - bounds.left : rect.top - bounds.top
  const end = axis === 'x' ? rect.right - bounds.right : rect.bottom - bounds.bottom
  const delta = start < 0 ? start : Math.max(0, end)
  if (delta && !(start <= 0 && end >= 0)) {
    container.scrollBy({ [axis === 'x' ? 'left' : 'top']: delta, behavior: settingsScrollBehavior() })
  }
}
