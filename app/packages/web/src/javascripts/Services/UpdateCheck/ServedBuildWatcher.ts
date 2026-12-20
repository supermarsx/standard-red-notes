import { ToastType } from '@standardrednotes/toast'
import type { WebDeploymentAnnouncement } from '@/Services/SyncTransport/syncTransportProtocol'
import { WebBuildRevision } from '@/Constants/BuildRevision'
import type { WebApplication } from '@/Application/WebApplication'
import { refreshApplication } from '@/Utils/refreshApplication'
import { addAppUpdateToast, appUpdateNoticeText } from '@/Utils/appUpdateToast'

const REVISION = /^[0-9a-f]{40}$/
let updateToastShown = false
const MIN_PROBE_INTERVAL_MS = 15_000
export const SERVED_BUILD_CHECK_EVENT = 'srn-check-served-build'
const SERVED_BUILD_CONNECTION_EVENT = 'srn-served-build-connection'

export function requestServedBuildCheck(): void {
  window.dispatchEvent(new Event(SERVED_BUILD_CHECK_EVENT))
}

export function reportServedBuildConnection(
  endpoint: string,
  apiHost: string,
  deployment?: WebDeploymentAnnouncement,
): void {
  try {
    const socket = new URL(endpoint)
    if (socket.protocol !== 'ws:' && socket.protocol !== 'wss:') {
      return
    }
    const socketOrigin = `${socket.protocol === 'wss:' ? 'https:' : 'http:'}//${socket.host}`
    if (socketOrigin !== window.location.origin || new URL(apiHost).origin !== window.location.origin) {
      return
    }
  } catch {
    return
  }
  window.dispatchEvent(new CustomEvent(SERVED_BUILD_CONNECTION_EVENT, { detail: deployment }))
}

type ServedBuildApplication = Pick<
  WebApplication,
  'serverGetJsonRequest' | 'syncTransportStatus' | 'getHost' | 'sessions'
>

function servedRevision(marker: unknown): string | undefined {
  const revision = marker && typeof marker === 'object' ? (marker as { revision?: unknown }).revision : undefined
  return typeof revision === 'string' && REVISION.test(revision) ? revision : undefined
}

function canReadDeploymentThroughSocket(
  application: ServedBuildApplication | undefined,
): application is ServedBuildApplication {
  try {
    return Boolean(
      application?.sessions.getUser() &&
      application.syncTransportStatus?.state === 'READY' &&
      application.syncTransportStatus.operations.includes('API_RPC') &&
      new URL(application.getHost.execute().getValue()).origin === window.location.origin,
    )
  } catch {
    return false
  }
}

export function showAppUpdateToast(refresh: () => void): void {
  if (updateToastShown) {
    return
  }
  updateToastShown = true
  addAppUpdateToast(ToastType.Regular, () => ({
    message: appUpdateNoticeText('servedBuildUpdateNotice'),
    actions: [{ label: appUpdateNoticeText('servedBuildRefresh'), handler: refresh }],
  }))
}

export const BUILD_GRACE_MS = 7 * 24 * 60 * 60 * 1000
const BUILD_POLL_MS = 60 * 60 * 1000

function requireRefresh(refresh: () => void): HTMLDialogElement {
  const dialog = document.createElement('dialog')
  dialog.className = 'bg-default text-text m-auto max-w-sm rounded-lg p-6 shadow-lg backdrop:bg-black/50'
  const heading = document.createElement('h2')
  heading.className = 'mb-2 font-semibold'
  heading.textContent = appUpdateNoticeText('staleBuildTitle')
  dialog.setAttribute('aria-label', heading.textContent)
  const detail = document.createElement('p')
  detail.textContent = appUpdateNoticeText('servedBuildUpdateNotice')
  const button = document.createElement('button')
  button.className = 'bg-info mt-4 rounded px-4 py-2 text-white'
  button.textContent = appUpdateNoticeText('servedBuildRefresh')
  button.onclick = refresh
  dialog.addEventListener('cancel', (event) => event.preventDefault())
  dialog.append(heading, detail, button)
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}

/** Observe this deployment, independently of optional upstream release checks and admin diagnostics. */
export function watchServedBuild(
  revision = WebBuildRevision,
  fetchMarker: typeof fetch = (...args) => fetch(...args),
  notify: (refresh: () => void) => void = showAppUpdateToast,
  refresh: () => void = () => {
    void refreshApplication()
  },
  resolveApplication: () => ServedBuildApplication | undefined = () =>
    window.mainApplicationGroup?.primaryApplication as WebApplication | undefined,
): () => void {
  if (!REVISION.test(revision) || !['http:', 'https:'].includes(window.location.protocol)) {
    return () => undefined
  }
  let stopped = false
  let checking = false
  let notified = false
  let dialog: HTMLDialogElement | undefined
  const release = () => {
    dialog?.remove()
    dialog = undefined
  }
  const key = 'srn-stale-since-' + revision
  let since = 0
  try {
    const saved = Number(localStorage.getItem(key))
    if (saved > 0 && saved <= Date.now()) since = saved
  } catch {
    /* Private windows still get the session deadline. */
  }
  let controller: AbortController | undefined
  let lastStarted = -Infinity
  let wakeTimer: ReturnType<typeof setTimeout> | undefined
  let pendingAnnouncement: string | undefined
  const check = async () => {
    if (stopped || checking || document.visibilityState === 'hidden' || navigator.onLine === false) {
      return
    }
    const delay = MIN_PROBE_INTERVAL_MS - (Date.now() - lastStarted)
    if (delay > 0 && !pendingAnnouncement) {
      wakeTimer ??= setTimeout(() => {
        wakeTimer = undefined
        void check()
      }, delay)
      return
    }
    if (wakeTimer !== undefined) {
      clearTimeout(wakeTimer)
      wakeTimer = undefined
    }
    const announcedRevision = pendingAnnouncement
    pendingAnnouncement = undefined
    checking = true
    lastStarted = Date.now()
    controller = new AbortController()
    const timeout = setTimeout(() => controller?.abort(), 10_000)
    try {
      let served: string | undefined
      // The watcher starts before the application. Resolve it anew for each
      // probe, and only ask this deployment's already-negotiated socket lane.
      // Confirm an announcement against the browser-facing origin during a rolling deployment.
      // Only the public browser-facing marker can confirm a mandatory update.
      const overdue = since > 0 && Date.now() - since >= BUILD_GRACE_MS
      const application = announcedRevision || overdue ? undefined : resolveApplication()
      if (canReadDeploymentThroughSocket(application)) {
        try {
          const response = await application.serverGetJsonRequest<unknown>('/v1/deployment/web', controller.signal)
          if (response.ok) {
            served = servedRevision(response.data)
          }
        } catch {
          // Older backends and unavailable socket reads retain the public
          // same-origin marker path used before authentication/bootstrap.
        }
      }
      if (!served && !stopped && !controller.signal.aborted) {
        const response = await fetchMarker('/.well-known/srn-deployment.json', {
          cache: 'no-store',
          credentials: 'same-origin',
          redirect: 'error',
          signal: controller.signal,
        })
        if (response.ok) {
          served = servedRevision(await response.json())
        }
      }
      if (stopped || controller.signal.aborted || !served || !navigator.onLine) {
        release()
        return
      }
      if (served === revision) {
        release()
        since = 0
        try {
          localStorage.removeItem(key)
        } catch {
          /* optional storage */
        }
        return
      }
      if (!since) {
        since = Date.now()
        try {
          localStorage.setItem(key, String(since))
        } catch {
          /* optional storage */
        }
      }
      if (!notified) {
        notified = true
        notify(refresh)
      }
      if (overdue && !dialog && document.visibilityState === 'visible') {
        dialog = requireRefresh(refresh)
      }
    } catch {
      release()
      /* Offline and failed probes do not mean a newer deployment exists. */
    } finally {
      clearTimeout(timeout)
      checking = false
      controller = undefined
      if (pendingAnnouncement) {
        void check()
      }
    }
  }
  const wake = () => void check()
  const onConnection = (event: Event) => {
    const announced = servedRevision((event as CustomEvent<unknown>).detail)
    if (announced === revision) {
      pendingAnnouncement = undefined
      return
    }
    if (announced) {
      pendingAnnouncement = announced
    }
    wake()
  }
  const poll = setInterval(wake, BUILD_POLL_MS)
  window.addEventListener('offline', release)
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', wake)
  window.addEventListener('focus', wake)
  window.addEventListener(SERVED_BUILD_CHECK_EVENT, wake)
  window.addEventListener(SERVED_BUILD_CONNECTION_EVENT, onConnection)
  void check()
  return () => {
    stopped = true
    clearInterval(poll)
    window.removeEventListener('offline', release)
    release()
    clearTimeout(wakeTimer)
    controller?.abort()
    document.removeEventListener('visibilitychange', wake)
    window.removeEventListener('online', wake)
    window.removeEventListener('focus', wake)
    window.removeEventListener(SERVED_BUILD_CHECK_EVENT, wake)
    window.removeEventListener(SERVED_BUILD_CONNECTION_EVENT, onConnection)
  }
}
