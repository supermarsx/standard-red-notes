/**
 * Perceived luminance via the YIQ formula, the same test
 * `Preferences/.../CustomTheme.ts` already uses to decide whether a theme is a
 * dark one. Accepts the two spellings `getComputedStyle` can hand back for a
 * custom property — a hex literal or an `rgb()` triple — and returns null for
 * anything it cannot read, so the caller can fall back rather than guess.
 */
export function parseCssColorLuminance(value: unknown): number | null {
  if (typeof value !== 'string') {
    return null
  }
  const text = value.trim().toLowerCase()
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text)
  if (hex) {
    const digits = hex[1]
    const expanded =
      digits.length === 3
        ? digits
            .split('')
            .map((character) => character + character)
            .join('')
        : digits
    const r = parseInt(expanded.slice(0, 2), 16)
    const g = parseInt(expanded.slice(2, 4), 16)
    const b = parseInt(expanded.slice(4, 6), 16)
    return (r * 299 + g * 587 + b * 114) / 1000
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(text)
  if (rgb) {
    const r = Number(rgb[1])
    const g = Number(rgb[2])
    const b = Number(rgb[3])
    if ([r, g, b].every((channel) => Number.isFinite(channel))) {
      return (r * 299 + g * 587 + b * 114) / 1000
    }
  }
  return null
}

/** Luminance at or below this counts as a dark surface (as `isDarkColor` does). */
export const DARK_SURFACE_LUMINANCE_THRESHOLD = 128

/** The active app stylesheet can differ from the operating system scheme. A light third-party
 * theme can inherit the base theme's dark type, so the actual background takes precedence. */
export function readAppThemeIsDark(): boolean {
  const styles = getComputedStyle(document.documentElement)
  const brightness = parseCssColorLuminance(styles.getPropertyValue('--sn-stylekit-background-color'))
  if (brightness !== null) {
    return brightness <= DARK_SURFACE_LUMINANCE_THRESHOLD
  }
  const type = styles.getPropertyValue('--sn-stylekit-theme-type').trim()
  return type === 'dark' || (type !== 'light' && (window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ?? true))
}

/** Observe stylesheet loads, DOM changes and the OS setting. Callers compare their previous value. */
export function subscribeToAppThemeSignals(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => undefined
  }

  let disposed = false
  let deferred: number | undefined

  const refresh = (): void => {
    if (disposed) {
      return
    }
    onChange()
  }

  // A `<head>` insertion is reported before the new stylesheet has applied, so
  // read again once the browser has had a frame to apply it.
  const refreshSoon = (): void => {
    refresh()
    if (deferred !== undefined) {
      return
    }
    const schedule =
      typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame.bind(window)
        : (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 16)
    deferred = schedule(() => {
      deferred = undefined
      refresh()
    }) as unknown as number
  }

  refresh()

  // (1) A stylesheet finished loading. `load` does not bubble; the capture
  // phase still delivers it.
  document.addEventListener('load', refresh, true)

  // (2) A theme stylesheet added to, or removed from, `<head>`.
  const headObserver = typeof MutationObserver === 'undefined' ? null : new MutationObserver(refreshSoon)
  if (document.head) {
    headObserver?.observe(document.head, { childList: true })
  }

  // (3) An inline-style or class-switched palette on the root or the body.
  const attributeObserver = typeof MutationObserver === 'undefined' ? null : new MutationObserver(refresh)
  attributeObserver?.observe(document.documentElement, { attributes: true })
  if (document.body) {
    attributeObserver?.observe(document.body, { attributes: true })
  }

  // (4) The OS preference, which still decides when nothing else can.
  const media = window.matchMedia?.('(prefers-color-scheme: dark)')
  media?.addEventListener?.('change', refresh)

  return () => {
    disposed = true
    document.removeEventListener('load', refresh, true)
    headObserver?.disconnect()
    attributeObserver?.disconnect()
    media?.removeEventListener?.('change', refresh)
    if (deferred !== undefined && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(deferred)
    }
  }
}
