import { requestServedBuildCheck, watchServedBuild } from './Services/UpdateCheck/ServedBuildWatcher'
import { staticAssetBase } from './Constants/StaticAssetBase'

/**
 * Registers the app-shell service worker (see /service-worker.js) so the app
 * loads when offline. Data still lives in IndexedDB and syncs separately — the
 * SW only caches same-origin static assets + the app HTML, never API/sync.
 *
 * Worker changes request a served-build check. Only a real revision mismatch
 * offers Refresh app; activation alone never interrupts editing or asks a
 * freshly updated tab to refresh again.
 */
export function registerServiceWorker(): void {
  if (process.env.SRN_DEMO_MODE === 'true') {
    if (window.isSecureContext && 'serviceWorker' in navigator) {
      void navigator.serviceWorker
        .register(staticAssetBase + 'service-worker.js', {
          scope: staticAssetBase,
          updateViaCache: 'none',
        })
        .catch(console.warn)
    }
    return
  }
  watchServedBuild()
  if (!('serviceWorker' in navigator)) {
    return
  }

  // Service workers require a secure context. localhost is treated as secure,
  // but http:// on any other host is not — skip there to avoid a console error.
  if (!window.isSecureContext) {
    return
  }

  const register = () => {
    navigator.serviceWorker
      .register('/service-worker.js', { scope: '/', updateViaCache: 'none' })
      .then((registration) => {
        // A new SW found while a controller already exists => an update.
        const promptIfWaiting = (worker: ServiceWorker | null) => {
          if (!worker) {
            return
          }
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              requestServedBuildCheck()
            }
          })
        }

        // Already waiting at registration time (installed before this load).
        if (registration.waiting && navigator.serviceWorker.controller) {
          requestServedBuildCheck()
        }

        registration.addEventListener('updatefound', () => {
          promptIfWaiting(registration.installing)
        })
        promptIfWaiting(registration.installing)
      })
      .catch((error) => {
        console.error('Service worker registration failed:', error)
      })

    // Activation may happen automatically to evict an outdated shell cache.
    // Keep the running editor intact until the user chooses to refresh.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // A new controller can belong to the build this page ALREADY loaded.
      // Only a deployment/entry revision mismatch warrants another refresh.
      requestServedBuildCheck()
    })
  }
  if (document.readyState === 'complete') {
    register()
  } else {
    window.addEventListener('load', register, { once: true })
  }
}
