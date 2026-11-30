import { isStaticDemo } from './StaticDemo'

// GitHub Pages shares its origin between a user's projects. Use a prefix outside
// the installed application's key patterns, including during a last-workspace reset.
export const demoStoragePrefix = 'pages-demo-standard-red-notes:'

export function scopedDemoStorage(storage: Storage): Storage {
  const keys = () =>
    Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(
      (key): key is string => key !== null && key.startsWith(demoStoragePrefix),
    )
  return {
    get length() {
      return keys().length
    },
    key: (index: number) => keys()[index]?.slice(demoStoragePrefix.length) ?? null,
    getItem: (key: string) => storage.getItem(demoStoragePrefix + key),
    setItem: (key: string, value: string) => storage.setItem(demoStoragePrefix + key, value),
    removeItem: (key: string) => storage.removeItem(demoStoragePrefix + key),
    clear: () => keys().forEach((key) => storage.removeItem(key)),
  }
}

export function scopedDemoDatabases(factory: IDBFactory): IDBFactory {
  return new Proxy(factory, {
    get(target, property) {
      if (property === 'open') {
        return (name: string, version?: number) => target.open(demoStoragePrefix + name, version)
      }
      if (property === 'deleteDatabase') {
        return (name: string) => target.deleteDatabase(demoStoragePrefix + name)
      }
      if (property === 'databases' && target.databases) {
        return async () =>
          (await target.databases())
            .filter((db) => db.name?.startsWith(demoStoragePrefix))
            .map((db) => ({ ...db, name: db.name!.slice(demoStoragePrefix.length) }))
      }
      const value = Reflect.get(target, property, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

export function allowsDemoRequest(method: string, url: URL, base: URL): boolean {
  if (!['GET', 'HEAD'].includes(method.toUpperCase())) {
    return false
  }
  if (url.protocol === 'data:' || (url.protocol === 'blob:' && url.origin === base.origin)) {
    return true
  }
  return url.origin === base.origin && url.pathname.startsWith(base.pathname) && !url.username && !url.password
}

function installStaticDemoEnvironment() {
  const base = new URL(process.env.SRN_DEMO_BASE_PATH!, window.location.origin)
  const local = window.localStorage
  const session = window.sessionStorage
  Object.defineProperties(window, {
    localStorage: { configurable: true, value: scopedDemoStorage(local) },
    sessionStorage: { configurable: true, value: scopedDemoStorage(session) },
    indexedDB: { configurable: true, value: scopedDemoDatabases(window.indexedDB) },
  })
  // Legacy listeners expect unprefixed keys. Keep another project's events out
  // and deliver the matching local event to the existing language/keychain listeners.
  window.addEventListener(
    'storage',
    (event) => {
      if (!event.isTrusted) {
        return
      }
      event.stopImmediatePropagation()
      if (event.key !== null && !event.key.startsWith(demoStoragePrefix)) {
        return
      }
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: event.key?.slice(demoStoragePrefix.length) ?? null,
          newValue: event.newValue,
          oldValue: event.oldValue,
          url: event.url,
        }),
      )
    },
    true,
  )
  if (window.BroadcastChannel) {
    window.BroadcastChannel = class extends BroadcastChannel {
      constructor(name: string) {
        super(demoStoragePrefix + name)
      }
    }
  }

  // Asset reads, embedded local blobs, and exports remain available. Legacy
  // editors and SDK code use both transports, so constrain both before import.
  const allowed = (method: string, input: string | URL) => allowsDemoRequest(method, new URL(input, base), base)
  const fetchAsset = window.fetch.bind(window)
  window.fetch = async (input, init) => {
    const request = input instanceof Request ? input : undefined
    if (!allowed(init?.method ?? request?.method ?? 'GET', request?.url ?? String(input))) {
      throw new TypeError('Server access is unavailable in the local demo.')
    }
    return fetchAsset(input, { ...init, credentials: 'omit', redirect: 'error' })
  }
  window.XMLHttpRequest = class extends XMLHttpRequest {
    override open(method: string, url: string | URL, async = true, username?: string | null, password?: string | null) {
      if (!allowed(method, url) || username || password) {
        throw new DOMException('Local demo request blocked', 'SecurityError')
      }
      super.open(method, url, async)
    }
  }
  // Public invite, share, sign-in and session-token routes require a backend.
  // Never hand such a URL to the installed app's route and session handlers.
  if (window.location.search || window.location.hash) {
    window.history.replaceState(null, '', window.location.pathname)
  }
}

if (isStaticDemo) {
  installStaticDemoEnvironment()
}
