import { useSyncExternalStore } from 'react'
import { isStaticDemo } from '@/Application/StaticDemo'
import i18n from '@/Internationalization/i18n'
import { DEFAULT_LOCALE, getLocaleDescriptor } from '@/Internationalization/Locales'
import browserMetadata from '@/Internationalization/Resources/browserMetadata.json'
import { readAppThemeIsDark, subscribeToAppThemeSignals } from '@/View/AppTheme'
import {
  DEFAULT_BRANDING,
  bundledBrandAsset,
  deploymentManifestUrl,
  getDeploymentBranding,
  hasDeploymentBranding,
  loadDeploymentBranding,
  setNativeBrandingServer,
  subscribeToBranding,
} from './DeploymentBranding'

let dark = true
const listeners = new Set<() => void>()
function subscribeToScheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useDarkBranding(): boolean {
  return useSyncExternalStore(
    subscribeToScheme,
    () => dark,
    () => true,
  )
}

// A button with the configured accent as its background needs 4.5:1 text contrast.
function readableAccentText(hex: string): string {
  const [red, green, blue] = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue
  return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) ? '#000' : '#fff'
}

function applyAccent(accent?: string) {
  const root = document.documentElement
  if (root.style.getPropertyValue('--srn-deployment-accent') === (accent ?? '')) {
    return
  }
  if (accent) {
    root.style.setProperty('--srn-deployment-accent', accent)
    root.style.setProperty('--srn-deployment-accent-text', readableAccentText(accent))
    root.setAttribute('data-srn-brand-accent', '')
  } else {
    root.removeAttribute('data-srn-brand-accent')
    root.style.removeProperty('--srn-deployment-accent')
    root.style.removeProperty('--srn-deployment-accent-text')
  }
}

/** Reflect the active app palette, including manual and third-party themes, in the chrome. */
export function startDeploymentBranding(server = ''): () => void {
  setNativeBrandingServer(server)
  const originalTitle = document.title
  const titleKey = document.querySelector('title[data-localized-title]')?.getAttribute('data-localized-title')
  const icon = document.createElement('link')
  const hasShellIcon = Boolean(document.querySelector('link[rel~="icon"]'))
  icon.rel = 'icon'
  icon.setAttribute('sizes', 'any')
  icon.referrerPolicy = 'no-referrer'
  const metadata = [
    ...document.querySelectorAll<HTMLMetaElement>(
      'meta[name="application-name"], meta[name="apple-mobile-web-app-title"], meta[data-localized-copy]',
    ),
  ].map((element) => ({ element, original: element.content }))
  const touchIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"][href]')
  const originalTouchIcon = touchIcon?.getAttribute('href')
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"][href]')
  const originalManifest = manifest?.getAttribute('href')
  let manifestKey = ''
  let manifestRequest: AbortController | undefined
  const setManifest = (href: string) => {
    if (manifest && manifest.getAttribute('href') !== href) {
      manifest.setAttribute('href', href)
    }
  }
  const updateManifest = (locale: string) => {
    if (!manifest || !originalManifest) {
      return
    }
    const localized = manifest.hasAttribute('data-localized-manifest') && locale !== DEFAULT_LOCALE
    const bundled = localized ? originalManifest.replace(/\.webmanifest$/, `.${locale}.webmanifest`) : originalManifest
    const { name, shortName, lightAppIcon, darkAppIcon, lightAccent, darkAccent } = getDeploymentBranding()
    const accent = dark ? darkAccent : lightAccent
    const appIcon = dark ? darkAppIcon : lightAppIcon
    const custom =
      dark || name !== DEFAULT_BRANDING.name || shortName !== DEFAULT_BRANDING.shortName || appIcon || accent
    const url = !isStaticDemo && hasDeploymentBranding() && custom ? deploymentManifestUrl(dark) : undefined
    if (url && localized) {
      url.searchParams.set('locale', locale)
    }
    const key = JSON.stringify([bundled, url?.href, name, shortName, appIcon, accent])
    if (key === manifestKey) {
      return
    }
    manifestKey = key
    manifestRequest?.abort()
    setManifest(bundled)
    if (!url) {
      return
    }
    const controller = new AbortController()
    manifestRequest = controller
    void fetch(url.href, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.ok && response.headers.get('Content-Type')?.toLowerCase().includes('json')) {
          const value: unknown = await response.json()
          if (
            !controller.signal.aborted &&
            value &&
            typeof value === 'object' &&
            'icons' in value &&
            Array.isArray(value.icons)
          ) {
            setManifest(url.href)
          }
        }
      })
      .catch(() => undefined)
  }
  const render = () => {
    const branding = getDeploymentBranding()
    const locale = getLocaleDescriptor(i18n.language).code as keyof typeof browserMetadata
    const nextDark = readAppThemeIsDark()
    if (dark !== nextDark) {
      dark = nextDark
      for (const listener of listeners) {
        listener()
      }
    }
    updateManifest(locale)

    const customFavicon = dark ? branding.darkFavicon : branding.lightFavicon
    const favicon = customFavicon ?? bundledBrandAsset(`brand/icon-${dark ? 'dark' : 'light'}.svg`)
    if (touchIcon && originalTouchIcon) {
      const touchHref = dark
        ? (branding.darkAppIcon ?? bundledBrandAsset('apple-touch-icon-dark.png'))
        : (branding.lightAppIcon ?? originalTouchIcon)
      if (touchIcon.getAttribute('href') !== touchHref) {
        touchIcon.referrerPolicy = 'no-referrer'
        touchIcon.setAttribute('href', touchHref)
      }
    }
    if (hasShellIcon) {
      if (icon.getAttribute('href') !== favicon) {
        icon.setAttribute('href', favicon)
      }
      if (!icon.isConnected) {
        document.head.append(icon)
      }
    }
    applyAccent(dark ? branding.darkAccent : branding.lightAccent)
    const brandedTitle = originalTitle.replace(DEFAULT_BRANDING.name, () => branding.name)
    const titleTemplate =
      titleKey === 'browserNotesTitle'
        ? browserMetadata[locale].notesTitle
        : titleKey === 'demoName' || titleKey === 'clipperTitle'
          ? browserMetadata[locale][titleKey]
          : undefined
    const title = titleTemplate?.replace('{{appName}}', () => branding.name) ?? brandedTitle
    if (document.title !== title) {
      document.title = title
    }
    for (const { element, original } of metadata) {
      const key = element.dataset.localizedCopy as keyof (typeof browserMetadata)[typeof DEFAULT_LOCALE] | undefined
      if (key) {
        const copy = browserMetadata[locale]?.[key]?.replace('{{appName}}', () => branding.name) ?? original
        if (element.content !== copy) {
          element.content = copy
        }
        continue
      }
      const name = element.name === 'application-name' ? branding.name : branding.shortName
      const defaultName = element.name === 'application-name' ? DEFAULT_BRANDING.name : DEFAULT_BRANDING.shortName
      const content = name === defaultName ? original : name
      if (element.content !== content) {
        element.content = content
      }
    }
  }
  const stopTheme = subscribeToAppThemeSignals(render)
  const stopBranding = subscribeToBranding(render)
  i18n.on('languageChanged', render)
  if (!isStaticDemo) {
    void loadDeploymentBranding()
  }
  return () => {
    stopBranding()
    stopTheme()
    i18n.off('languageChanged', render)
    icon.remove()
    applyAccent()
    manifestRequest?.abort()
    if (originalManifest) {
      setManifest(originalManifest)
    }
    if (touchIcon && originalTouchIcon) {
      touchIcon.setAttribute('href', originalTouchIcon)
    }
    document.title = originalTitle
    for (const { element, original } of metadata) {
      element.content = original
    }
  }
}
