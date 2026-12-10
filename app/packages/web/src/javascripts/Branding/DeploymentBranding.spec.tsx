import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { BrandLockup } from './BrandMark'
import {
  applyDeploymentBranding,
  bundledBrandAsset,
  DEFAULT_BRANDING,
  getDeploymentBranding,
  loadDeploymentBranding,
  setNativeBrandingServer,
  validBrandAssetUrl,
} from './DeploymentBranding'
import { startDeploymentBranding } from './DeploymentBrandingDocument'

const originalFetch = global.fetch
const originalHost = window.defaultSyncServer
const settings = {
  name: 'Paper & Ink',
  shortName: 'Paper',
  lightLogo: '/light.svg',
  darkLogo: '/dark.svg',
  lightFavicon: '/day.png',
  darkFavicon: '/night.png',
  lightAppIcon: '/day-install.png',
  darkAppIcon: '/night-install.png',
  lightAccent: '#151515',
  darkAccent: '#EEEEEE',
}

afterEach(() => {
  global.fetch = originalFetch
  window.defaultSyncServer = originalHost
  applyDeploymentBranding({})
  document.head.innerHTML = ''
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('style')
})

it.each([
  '//other.site/a',
  '/%2fother.site/a',
  'javascript:void(0)',
  'data:image/svg+xml,test',
  'https://me:pw@example.org/a',
  'https://other.site/%0Alogo',
  '/logo#frag',
  'http://other.site/logo',
])('does not use %s as a brand image', (candidate) => expect(validBrandAssetUrl(candidate)).toBeUndefined())

it('allows a site path and an external HTTPS image, and scopes saves to the displayed deployment', () => {
  expect(validBrandAssetUrl('/icons/a.svg?version=1')).toBe('/icons/a.svg?version=1')
  expect(validBrandAssetUrl('https://cdn.example.org/logo.png')).toBe('https://cdn.example.org/logo.png')
  window.defaultSyncServer = location.origin + '/api/'
  applyDeploymentBranding(settings, 'https://other.example')
  expect(getDeploymentBranding()).toEqual(DEFAULT_BRANDING)
  applyDeploymentBranding(settings, location.origin + '/api')
  expect(getDeploymentBranding()).toEqual(settings)
})

it('cannot replace an admin save with a stale startup response', async () => {
  let resolve!: (response: Response) => void
  global.fetch = jest.fn(
    () =>
      new Promise<Response>((done) => {
        resolve = done
      }),
  )
  const pending = loadDeploymentBranding()
  applyDeploymentBranding(settings)
  resolve({ ok: true, json: async () => ({ name: 'Old name' }) } as Response)
  await pending
  expect(getDeploymentBranding().name).toBe(settings.name)
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/\/v1\/admin\/branding$/),
    expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' }),
  )
})

it.each([
  ['browserNotesTitle', 'Notes - Standard Red Notes', 'Notes - Paper & Ink', 'メモ - Paper & Ink'],
  ['demoName', 'Standard Red Notes Demo', 'Paper & Ink Demo', 'Paper & Ink デモ'],
  ['clipperTitle', 'Capture web pour Standard Red Notes', 'Paper & Ink Clipper', 'Paper & Ink ウェブクリッパー'],
])('updates %s on a language change and preserves the deployment name', async (key, original, english, japanese) => {
  initializeI18n()
  await changeLanguage('en-US')
  document.head.innerHTML = `<title data-localized-title="${key}">${original}</title>`
  global.fetch = jest.fn(async () => ({ ok: false }) as Response)
  applyDeploymentBranding(settings)
  const stop = startDeploymentBranding()
  try {
    expect(document.title).toBe(english)
    await changeLanguage('ja')
    expect(document.title).toBe(japanese)
  } finally {
    stop()
    await changeLanguage('en-US')
  }
  expect(document.title).toBe(original)
})

it('uses the selected locale for the install manifest and preview metadata', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  document.head.innerHTML =
    '<link rel="manifest" href="manifest.webmanifest" data-localized-manifest><meta property="og:title" data-localized-copy="socialTitle" content="English preview">'
  window.defaultSyncServer = location.origin
  global.fetch = jest.fn(async (url: RequestInfo | URL) => {
    if (!String(url).includes('/manifest?')) {
      return { ok: false } as Response
    }
    return {
      ok: true,
      headers: new Headers({ 'Content-Type': 'application/manifest+json' }),
      json: async () => ({ icons: [] }),
    } as Response
  })
  const manifest = document.querySelector('link[rel="manifest"]')!
  const preview = document.querySelector('meta[property="og:title"]')!
  const stop = startDeploymentBranding()
  try {
    await changeLanguage('fr')
    expect(manifest.getAttribute('href')).toBe('manifest.fr.webmanifest')
    expect(preview.getAttribute('content')).toBe(
      'Standard Red Notes, une application de notes chiffrée de bout en bout.',
    )

    await act(async () => applyDeploymentBranding(settings))
    expect(manifest.getAttribute('href')).toMatch(/\/manifest\?theme=(?:dark|light)&locale=fr$/)
    expect(preview.getAttribute('content')).toBe('Paper & Ink, une application de notes chiffrée de bout en bout.')
  } finally {
    stop()
    await changeLanguage('en-US')
  }
  expect(manifest.getAttribute('href')).toBe('manifest.webmanifest')
  expect(preview.getAttribute('content')).toBe('English preview')
})

it('updates the visible mark, title, favicon, contrast and install manifest when the app theme changes', async () => {
  document.head.innerHTML =
    '<title>Notes - Standard Red Notes</title><link rel="icon" href="/favicon.svg"><link rel="manifest" href="/manifest.json"><link rel="apple-touch-icon" href="/apple.png"><meta name="application-name" content="Standard Red Notes">'
  document.documentElement.style.setProperty('--sn-stylekit-background-color', '#111111')
  window.defaultSyncServer = location.origin
  global.fetch = jest.fn(
    async (url: RequestInfo | URL) =>
      ({
        ok: true,
        headers: new Headers({ 'Content-Type': 'application/json' }),
        json: async () => {
          return String(url).includes('/manifest?') ? { name: settings.name, icons: [{ src: '/test.png' }] } : settings
        },
      }) as Response,
  )
  const container = document.body.appendChild(document.createElement('main'))
  const root = createRoot(container)
  const stop = startDeploymentBranding()
  try {
    await act(async () => {
      root.render(<BrandLockup size={24} />)
      await loadDeploymentBranding()
    })
    expect(container.textContent).toBe('Paper & Ink')
    expect(document.title).toBe('Notes - Paper & Ink')
    const mark = container.querySelector('img')!
    expect(mark.getAttribute('src')).toBe('/dark.svg')
    expect(mark.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(document.head.querySelector('link[href="/night.png"]')).not.toBeNull()
    expect(document.querySelector('[rel="apple-touch-icon"]')?.getAttribute('href')).toBe('/night-install.png')
    expect(document.querySelector<HTMLLinkElement>('[rel="manifest"]')?.href).toMatch(/manifest\?theme=dark$/)
    expect(document.documentElement.style.getPropertyValue('--srn-deployment-accent-text')).toBe('#000')
    await act(async () => {
      document.documentElement.style.setProperty('--sn-stylekit-background-color', '#eeeeee')
    })
    expect(mark.getAttribute('src')).toBe('/light.svg')
    expect(document.head.querySelector('link[href="/day.png"]')).not.toBeNull()
    expect(document.querySelector('[rel="apple-touch-icon"]')?.getAttribute('href')).toBe('/day-install.png')
    expect(document.querySelector<HTMLLinkElement>('[rel="manifest"]')?.href).toMatch(/manifest\?theme=light$/)
    expect(document.documentElement.style.getPropertyValue('--srn-deployment-accent-text')).toBe('#fff')
    await act(async () => {
      mark.dispatchEvent(new Event('error'))
    })
    expect(mark.getAttribute('src')).toBe('favicon/brand/icon-light.svg')
    await act(async () => {
      applyDeploymentBranding({})
    })
    expect(document.title).toBe('Notes - Standard Red Notes')
    expect(document.head.querySelector('link[href="/day.png"]')).toBeNull()
    expect(document.head.querySelector('link[href="favicon/brand/icon-light.svg"]')).not.toBeNull()
    expect(document.querySelector('[rel="manifest"]')?.getAttribute('href')).toBe('/manifest.json')
    expect(document.querySelector('[rel="apple-touch-icon"]')?.getAttribute('href')).toBe('/apple.png')
    expect(document.head.querySelector('style')).toBeNull()
    expect(document.documentElement.hasAttribute('data-srn-brand-accent')).toBe(false)
    await act(async () => {
      document.documentElement.style.setProperty('--sn-stylekit-background-color', '#111111')
    })
    expect(document.head.querySelector('link[href="favicon/brand/icon-dark.svg"]')).not.toBeNull()
    expect(document.querySelector('[rel="apple-touch-icon"]')?.getAttribute('href')).toBe(
      'favicon/apple-touch-icon-dark.png',
    )
    expect(document.querySelector<HTMLLinkElement>('[rel="manifest"]')?.href).toMatch(/manifest\?theme=dark$/)
  } finally {
    await act(async () => {
      root.unmount()
    })
    stop()
  }
})

it('keeps the bundled install manifest for an unavailable endpoint or remote API', async () => {
  document.head.innerHTML = '<link rel="manifest" href="favicon/site.webmanifest">'
  window.defaultSyncServer = location.origin
  applyDeploymentBranding(settings)
  const fetcher = jest.fn(async () => ({ ok: false, status: 404 }) as Response)
  global.fetch = fetcher
  const stop = startDeploymentBranding()
  await loadDeploymentBranding()
  expect(document.querySelector('[rel="manifest"]')?.getAttribute('href')).toBe('favicon/site.webmanifest')
  stop()
  fetcher.mockClear()
  window.defaultSyncServer = 'https://remote.example'
  const stopRemote = startDeploymentBranding()
  await loadDeploymentBranding()
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(document.querySelector('[rel="manifest"]')?.getAttribute('href')).toBe('favicon/site.webmanifest')
  stopRemote()
})

it('selects the installed asset directory for Electron and the React Native web view', () => {
  window.electronRemoteBridge = {}
  try {
    expect(bundledBrandAsset('favicon.svg')).toBe('web/favicon/favicon.svg')
  } finally {
    delete window.electronRemoteBridge
  }
  window.ReactNativeWebView = { postMessage: jest.fn() }
  try {
    expect(bundledBrandAsset('favicon.svg')).toBe('web-src/favicon/favicon.svg')
  } finally {
    delete window.ReactNativeWebView
  }
})

it('drops the previous native workspace identity immediately and ignores its late response', async () => {
  window.electronRemoteBridge = {}
  try {
    let finishOld!: (value: Response) => void
    global.fetch = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finishOld = resolve
          }),
      )
      .mockResolvedValueOnce({ ok: true, json: async () => ({ name: 'New workspace', darkLogo: '/new.png' }) })
    setNativeBrandingServer('https://old.example')
    applyDeploymentBranding({ name: 'Old workspace' })
    const old = loadDeploymentBranding()
    setNativeBrandingServer('https://new.example')
    expect(getDeploymentBranding()).toEqual(DEFAULT_BRANDING)
    await loadDeploymentBranding()
    finishOld({ ok: true, json: async () => ({ name: 'Stale name' }) } as Response)
    await old
    expect(getDeploymentBranding()).toMatchObject({ name: 'New workspace', darkLogo: 'https://new.example/new.png' })
    expect(global.fetch).toHaveBeenLastCalledWith('https://new.example/v1/admin/branding', expect.anything())
  } finally {
    setNativeBrandingServer('')
    delete window.electronRemoteBridge
  }
})
