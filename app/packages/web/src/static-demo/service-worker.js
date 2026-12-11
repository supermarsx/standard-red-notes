// GitHub Pages shares one origin across projects. Only this demo's static files and cache belong to this worker.
const scope = new URL(self.registration.scope)
const prefix = 'srn-demo-shell-' + encodeURIComponent(scope.pathname) + '-'
const cacheName = prefix + '__SW_VERSION__'
const shell = ['', 'index.html', 'demo-bootstrap.js', 'app.js', 'app.css', 'manifest.webmanifest', 'sandbox.html']
const shellUrls = shell.map((path) => new URL(path, scope).href)
const sandboxPath = new URL('sandbox.html', scope).pathname

function isDemoAsset(value) {
  const url = new URL(value)
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return false
  if (url.search) return url.pathname === sandboxPath && sandboxLocale(url) !== undefined
  const path = url.pathname.slice(scope.pathname.length)
  return (
    shell.includes(path) ||
    /^index\.[a-z]{2}(?:-[A-Z]{2})?\.html$/.test(path) ||
    /^(?:assets|components|excalidraw|favicon)\//.test(path) ||
    /^[^/]+\.(?:js|css|wasm|woff2?|png|svg|webmanifest)$/.test(path)
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName)
      await cache.addAll(shellUrls.map((url) => new Request(url, { cache: 'reload' })))
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names.filter((name) => name.startsWith(prefix) && name !== cacheName).map((name) => caches.delete(name)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('Range') || !isDemoAsset(request.url)) return
  event.respondWith(
    (async () => {
      const url = new URL(request.url)
      const isSandbox = url.pathname === sandboxPath
      const locale = isSandbox ? sandboxLocale(url) : undefined
      const cacheKey = locale ? url.origin + url.pathname : request
      const cache = await caches.open(cacheName)
      const immutable = /[./][0-9a-f]{20}\.(?:(?:shared)?worker\.js|app\.(?:js|css)|wasm)$/.test(url.pathname)
      const cached = await cache.match(cacheKey)
      if (cached && immutable) return cached
      try {
        const response = await fetch(request)
        if (response.ok && response.type === 'basic' && !response.redirected) {
          event.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}))
        }
        return response
      } catch (error) {
        if (cached) return cached
        if (isSandbox) return unavailableSandboxResponse(locale)
        throw error
      }
    })(),
  )
})
