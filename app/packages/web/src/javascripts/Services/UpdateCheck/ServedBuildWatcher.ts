import { addToast, ToastType } from '@standardnotes/toast'
import i18n from 'i18next'
import type { WebDeploymentAnnouncement } from '@/Services/SyncTransport/syncTransportProtocol'
import { WebBuildRevision } from '@/Constants/BuildRevision'
import type { WebApplication } from '@/Application/WebApplication'
import { refreshApplication } from '@/Utils/refreshApplication'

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
  const message = 'The server is serving a different app build. Refresh the app to update.'
  const label = 'Refresh app'
  addToast({
    type: ToastType.Regular,
    message: i18n.isInitialized ? i18n.t('settings:servedBuildUpdateNotice', { defaultValue: message }) : message,
    actions: [
      {
        label: i18n.isInitialized ? i18n.t('settings:servedBuildRefresh', { defaultValue: label }) : label,
        handler: refresh,
      },
    ],
    autoClose: false,
  })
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
  if (!REVISION.test(revision)) {
    return () => undefined
  }
  let stopped = false
  let checking = false
  let notified = false
  let controller: AbortController | undefined
  let lastStarted = -Infinity
  let wakeTimer: ReturnType<typeof setTimeout> | undefined
  let pendingAnnouncement: string | undefined
  const check = async () => {
    if (stopped || checking || notified || document.visibilityState === 'hidden' || navigator.onLine === false) {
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
      const application = announcedRevision ? undefined : resolveApplication()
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
      if (!stopped && served && served !== revision) {
        notified = true
        notify(refresh)
      }
    } catch {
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
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', wake)
  window.addEventListener('focus', wake)
  window.addEventListener(SERVED_BUILD_CHECK_EVENT, wake)
  window.addEventListener(SERVED_BUILD_CONNECTION_EVENT, onConnection)
  void check()
  return () => {
    stopped = true
    clearTimeout(wakeTimer)
    controller?.abort()
    document.removeEventListener('visibilitychange', wake)
    window.removeEventListener('online', wake)
    window.removeEventListener('focus', wake)
    window.removeEventListener(SERVED_BUILD_CHECK_EVENT, wake)
    window.removeEventListener(SERVED_BUILD_CONNECTION_EVENT, onConnection)
  }
}
