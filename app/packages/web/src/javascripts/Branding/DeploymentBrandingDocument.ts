import { useSyncExternalStore } from 'react'
import { isStaticDemo } from '@/Application/StaticDemo'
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
  const icon = document.createElement('link')
  const hasShellIcon = Boolean(document.querySelector('link[rel~="icon"]'))
  icon.rel = 'icon'
  icon.setAttribute('sizes', 'any')
  icon.referrerPolicy = 'no-referrer'
  const metadata = [
    ...document.querySelectorAll<HTMLMetaElement>(
      'meta[name="application-name"], meta[name="apple-mobile-web-app-title"]',
    ),
  ].map((element) => ({ element, original: element.content }))
  const touchIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"][href]')
  const originalTouchIcon = touchIcon?.getAttribute('href')
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"][href]')
  const originalManifest = manifest?.getAttribute('href')
  let manifestKey = ''
  let manifestRequest: AbortController | undefined
  const restoreManifest = () => {
    if (originalManifest && manifest?.getAttribute('href') !== originalManifest) {
      manifest?.setAttribute('href', originalManifest)
    }
  }
  const updateManifest = () => {
    if (!manifest || !originalManifest || isStaticDemo) {
      return
    }
    const { name, shortName, lightAppIcon, darkAppIcon, lightAccent, darkAccent } = getDeploymentBranding()
    const accent = dark ? darkAccent : lightAccent
    const appIcon = dark ? darkAppIcon : lightAppIcon
    const custom =
      dark || name !== DEFAULT_BRANDING.name || shortName !== DEFAULT_BRANDING.shortName || appIcon || accent
    const url = hasDeploymentBranding() && custom ? deploymentManifestUrl(dark) : undefined
    const key = url ? JSON.stringify([url.href, name, shortName, appIcon, accent]) : ''
    if (key === manifestKey) {
      return
    }
    manifestKey = key
    manifestRequest?.abort()
    restoreManifest()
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
            manifest.href = url.href
          }
        }
      })
      .catch(() => undefined)
  }
  const render = () => {
    const branding = getDeploymentBranding()
    const nextDark = readAppThemeIsDark()
    if (dark !== nextDark) {
      dark = nextDark
      for (const listener of listeners) {
        listener()
      }
    }
    updateManifest()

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
    const title = originalTitle.replace(DEFAULT_BRANDING.name, () => branding.name)
    if (document.title !== title) {
      document.title = title
    }
    for (const { element, original } of metadata) {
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
  if (!isStaticDemo) {
    void loadDeploymentBranding()
  }
  return () => {
    stopBranding()
    stopTheme()
    icon.remove()
    applyAccent()
    manifestRequest?.abort()
    restoreManifest()
    if (touchIcon && originalTouchIcon) {
      touchIcon.setAttribute('href', originalTouchIcon)
    }
    document.title = originalTitle
    for (const { element, original } of metadata) {
      element.content = original
    }
  }
}
