import type { WebApplication } from '@/Application/WebApplication'
import { WebBuildRevision } from '@/Constants/BuildRevision'
import { useEffect } from 'react'
import { Environment } from '@standardrednotes/snjs'

export const change = 'srn-client-health-setting'
const renderError = 'srn-client-health-render'
const regions = new Set([
  'editor',
  'assistant',
  'navigation',
  'notes',
  'pdf',
  'drawing',
  'constellation',
  'dashboard',
  'home',
  'reminders',
  'calendar',
  'todos',
  'research',
  'bookmarks',
  'workflows',
])
function category(error: unknown) {
  try {
    if (error instanceof Error) {
      switch (error.name) {
        case 'TypeError':
          return 'type'
        case 'SyntaxError':
          return 'syntax'
        case 'ReferenceError':
          return 'reference'
        case 'RangeError':
          return 'range'
        case 'ChunkLoadError':
          return 'chunk'
      }
    }
  } catch {
    /* Cross-realm and rejected proxy objects can throw during inspection. */
  }
  return 'other'
}
export function reportRenderError(region: string | undefined, error: unknown) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(renderError, {
        detail: 'error-' + (region && regions.has(region) ? region : 'other') + '-' + category(error),
      }),
    )
  }
}
function preference(app: WebApplication) {
  const user = app.sessions?.getUser?.()?.uuid
  return user ? 'srn.clientHealth.v1.' + app.identifier + '.' + user : undefined
}
export function reportingEnabled(app: WebApplication) {
  try {
    const key = preference(app)
    if (!key) {
      return false
    }
    const value = localStorage.getItem(key)
    return value === null || value === 'yes'
  } catch {
    return false
  }
}
export function setReporting(app: WebApplication, enabled: boolean) {
  try {
    const key = preference(app)
    if (!key) {
      return false
    }
    localStorage.setItem(key, enabled ? 'yes' : 'no')
    window.dispatchEvent(new Event(change))
    return true
  } catch {
    return false
  }
}
const categories: Record<string, string> = {
  'full-sync-completed': 'sync-ok',
  'sync-failed': 'sync-failed',
  'conflict-copy-created': 'conflict-copy',
  'startup-failed': 'startup',
  'database-stalled': 'database',
  'local-read-failed': 'database',
  'local-write-failed': 'database',
  'session-invalid': 'session-invalid',
  'rate-limited': 'rate-limit',
  'conflict-items': 'conflict-items',
  timeout: 'timeout',
  network: 'network',
  server: 'server',
  'sync-409': 'sync-409',
  'sync-rejected': 'sync-rejected',
}
export function startReporting(app: WebApplication) {
  if (!app.clientSyncDiagnostics?.subscribeHealth || typeof window === 'undefined') {
    return () => {}
  }
  const version = String(app.version).match(/^\d{1,5}\.\d{1,5}\.\d{1,5}/)?.[0]
  if (!version || app.environment === Environment.Clipper) {
    return () => {}
  }
  const platform =
    app.isNativeMobileWeb() || app.environment === Environment.Mobile
      ? 'mobile'
      : app.environment === Environment.Desktop
        ? 'desktop'
        : 'web'
  const build = /^[0-9a-f]{40}$/.test(WebBuildRevision) ? WebBuildRevision.slice(0, 10) : 'unknown'
  let owner: string | undefined
  let pending: Record<string, number> = {}
  let request: AbortController | undefined
  let disposed = false
  let next = 0
  let urgent: ReturnType<typeof setTimeout> | undefined
  let heartbeat = 0
  function enabled() {
    const id = reportingEnabled(app) ? preference(app) : undefined
    if (owner !== id) {
      owner = id
      pending = {}
      heartbeat = 0
      next = 0
      request?.abort()
    }
    return !!owner
  }
  async function flush() {
    if (disposed || !enabled() || request || !navigator.onLine || Date.now() < next) {
      return
    }
    if (!Object.keys(pending).length && (document.hidden || Date.now() < heartbeat)) {
      return
    }
    const counts = pending
    pending = {}
    const current = owner
    const controller = new AbortController()
    request = controller
    const timeout = setTimeout(() => controller.abort(), 8000)
    next = Date.now() + 10000
    try {
      const result = await app.httpOnlyJsonRequest(
        'POST',
        '/v1/client-health/report',
        { version, platform, build, counts },
        controller.signal,
      )
      if (!result.ok) {
        throw new Error()
      }
      if (owner === current) {
        heartbeat = Date.now() + 900000
      }
    } catch {
      if (!disposed && enabled() && current === owner) {
        next = Date.now() + 300000
        for (const [key, value] of Object.entries(counts)) {
          pending[key] = Math.min(1000, (pending[key] ?? 0) + value)
        }
      }
    } finally {
      clearTimeout(timeout)
      request = undefined
    }
  }
  function record(key: string, n = 1) {
    if (disposed || !enabled()) {
      return
    }
    pending[key] = Math.min(1000, (pending[key] ?? 0) + n)
    if (key !== 'sync-ok' && !urgent) {
      urgent = setTimeout(() => {
        urgent = undefined
        void flush()
      }, 2500)
    }
  }
  const unsubscribe = app.clientSyncDiagnostics.subscribeHealth((event, n) => {
    if (event === 'signed-out') {
      owner = undefined
      pending = {}
      request?.abort()
      return
    }
    if (Object.hasOwn(categories, event)) {
      record(categories[event], n)
    }
  })
  const onError = (event: ErrorEvent) => record('error-uncaught-' + category(event.error))
  const onPromise = (event: PromiseRejectionEvent) => record('error-promise-' + category(event.reason))
  const onRender = (event: Event) => {
    const key = (event as CustomEvent).detail
    if (
      typeof key === 'string' &&
      /^error-(editor|assistant|navigation|notes|pdf|drawing|constellation|dashboard|home|reminders|calendar|todos|research|bookmarks|workflows|other)-(type|range|syntax|reference|chunk|other)$/.test(
        key,
      )
    ) {
      record(key)
    }
  }
  const wake = () => void flush()
  const settings = () => {
    enabled()
    wake()
  }
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onPromise)
  window.addEventListener(renderError, onRender)
  window.addEventListener(change, settings)
  const storage = (e: StorageEvent) => {
    if (!e.key || e.key === preference(app)) {
      settings()
    }
  }
  window.addEventListener('storage', storage)
  window.addEventListener('online', wake)
  document.addEventListener('visibilitychange', wake)
  const interval = setInterval(wake, 60000)
  wake()
  return () => {
    disposed = true
    request?.abort()
    clearInterval(interval)
    clearTimeout(urgent)
    unsubscribe()
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onPromise)
    window.removeEventListener(renderError, onRender)
    window.removeEventListener(change, settings)
    window.removeEventListener('storage', storage)
    window.removeEventListener('online', wake)
    document.removeEventListener('visibilitychange', wake)
  }
}
export function useClientHealth(app: WebApplication) {
  useEffect(() => startReporting(app), [app])
}
