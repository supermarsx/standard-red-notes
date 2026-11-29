type RefreshEnvironment = {
  serviceWorker?: Pick<
    ServiceWorkerContainer,
    'getRegistration' | 'addEventListener' | 'removeEventListener' | 'controller'
  >
  reload: () => void
}

const UPDATE_TIMEOUT_MS = 8_000
let pendingRefresh: Promise<void> | undefined

/** Finish the worker handoff before navigating, so an old worker cannot serve that navigation. */
export function refreshApplication(environment?: RefreshEnvironment): Promise<void> {
  if (pendingRefresh) {
    return pendingRefresh
  }
  const workerContainer = environment
    ? environment.serviceWorker
    : typeof navigator !== 'undefined'
      ? navigator.serviceWorker
      : undefined
  const reload = environment?.reload ?? (() => window.location.reload())
  const cleanups: Array<() => void> = []
  let finished = false
  const update = async () => {
    if (!workerContainer?.getRegistration) {
      return
    }
    const registration = await workerContainer.getRegistration('/')
    if (!registration || finished) {
      return
    }
    // A marker may notice the deployment before the browser's own worker check.
    if (!registration.waiting && !registration.installing) {
      await registration.update()
    }
    if (finished) {
      return
    }
    const worker = registration.waiting ?? registration.installing
    if (
      !worker ||
      worker === workerContainer.controller ||
      worker.state === 'activated' ||
      worker.state === 'redundant'
    ) {
      return
    }
    await new Promise<void>((resolve) => {
      const complete = () => {
        worker.removeEventListener('statechange', changed)
        workerContainer.removeEventListener('controllerchange', controllerChanged)
        resolve()
      }
      const controllerChanged = () => {
        if (workerContainer.controller === worker) {
          complete()
        }
      }
      const changed = () => {
        if (worker.state === 'installed') {
          worker.postMessage('SKIP_WAITING')
        } else if (worker.state === 'activated' || worker.state === 'redundant') {
          complete()
        }
      }
      worker.addEventListener('statechange', changed)
      workerContainer.addEventListener('controllerchange', controllerChanged)
      cleanups.push(complete)
      changed()
    })
  }
  let timeout: ReturnType<typeof setTimeout>
  pendingRefresh = Promise.race([
    update().catch(() => undefined),
    new Promise<void>((resolve) => {
      timeout = setTimeout(resolve, UPDATE_TIMEOUT_MS)
    }),
  ])
    .then(() => {
      finished = true
      clearTimeout(timeout)
      cleanups.forEach((cleanup) => cleanup())
      // Keep the normal beforeunload/save guards. Never touch account storage.
      reload()
    })
    .finally(() => {
      pendingRefresh = undefined
    })
  return pendingRefresh
}
