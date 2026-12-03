import { useSyncExternalStore } from 'react'
import { isStaticDemo } from '@/Application/StaticDemo'

export type DeploymentBranding = {
  name: string
  shortName: string
  lightLogo?: string
  darkLogo?: string
  lightFavicon?: string
  darkFavicon?: string
  lightAppIcon?: string
  darkAppIcon?: string
  lightAccent?: string
  darkAccent?: string
}

export const DEFAULT_BRANDING: Readonly<DeploymentBranding> = { name: 'Standard Red Notes', shortName: 'Red Notes' }
export function bundledBrandAsset(file: string): string {
  const prefix = window.electronRemoteBridge ? 'web/' : window.ReactNativeWebView ? 'web-src/' : ''
  return prefix + 'favicon/' + file
}
const listeners = new Set<() => void>()
let branding = DEFAULT_BRANDING
let loaded = false
let nativeDeployment = ''
let generation = 0
let pending: Promise<void> | undefined

function deploymentBase(): string {
  const nativeHost = window.electronRemoteBridge || window.ReactNativeWebView ? nativeDeployment : ''
  return (nativeHost || window.defaultSyncServer || window.location.origin).replace(/\/+$/, '')
}

export function setNativeBrandingServer(host: string): boolean {
  const normalized = host.replace(/\/+$/, '')
  if ((!window.electronRemoteBridge && !window.ReactNativeWebView) || nativeDeployment === normalized) {
    return false
  }
  nativeDeployment = normalized
  generation++
  pending = undefined
  loaded = false
  branding = DEFAULT_BRANDING
  for (const listener of listeners) {
    listener()
  }
  return true
}

export function deploymentManifestUrl(dark: boolean): URL | undefined {
  try {
    const url = new URL(deploymentBase() + '/v1/admin/branding/manifest', window.location.href)
    if (url.origin === window.location.origin && /^https?:$/.test(url.protocol)) {
      url.searchParams.set('theme', dark ? 'dark' : 'light')
      return url
    }
  } catch {
    // Native file-based shells have no same-origin HTTP manifest.
  }
  return undefined
}

function cleanName(value: unknown, limit: number): string | undefined {
  if (typeof value !== 'string' || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value)) {
    return undefined
  }
  const text = value.trim()
  return text && text.length <= limit ? text : undefined
}

export function validBrandAssetUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048 || /[\\\p{Cc}\p{Cf}\s<>#"'\x60]/u.test(value)) {
    return undefined
  }
  const text = value.trim()
  if (!/^\/(?!\/)|^https:\/\//i.test(text)) {
    return undefined
  }
  try {
    const nativeShell = Boolean(window.electronRemoteBridge || window.ReactNativeWebView)
    const base = nativeShell && /^https?:\/\//i.test(deploymentBase()) ? deploymentBase() : window.location.href
    const url = new URL(text, base)
    if (/[\\\p{Cc}\p{Cf}]/u.test(decodeURIComponent(text)) || url.username || url.password) {
      return undefined
    }
    if (
      text.startsWith('/') &&
      (url.origin !== new URL(base).origin || url.pathname.startsWith('//') || /%2f/i.test(url.pathname))
    ) {
      return undefined
    }
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.origin === new URL(base).origin)) {
      return undefined
    }
    return nativeShell && text.startsWith('/') ? url.href : text
  } catch {
    return undefined
  }
}

export function normalizeDeploymentBranding(value: unknown): DeploymentBranding {
  const input = value && typeof value === 'object' && 'branding' in value ? value.branding : value
  const data = (input && typeof input === 'object' ? input : {}) as Partial<Record<keyof DeploymentBranding, unknown>>
  const name = cleanName(data.name, 80)
  const result: DeploymentBranding = {
    name: name ?? DEFAULT_BRANDING.name,
    shortName: cleanName(data.shortName, 32) ?? DEFAULT_BRANDING.shortName,
  }
  for (const key of ['lightLogo', 'darkLogo', 'lightFavicon', 'darkFavicon', 'lightAppIcon', 'darkAppIcon'] as const) {
    const url = validBrandAssetUrl(data[key])
    if (url) {
      result[key] = url
    }
  }
  for (const key of ['lightAccent', 'darkAccent'] as const) {
    const color = data[key]
    if (typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)) {
      result[key] = color
    }
  }
  return result
}

export function applyDeploymentBranding(value: unknown, serverHost?: string): void {
  if (serverHost) {
    try {
      const saved = new URL(serverHost, window.location.href).href.replace(/\/+$/, '')
      const displayed = new URL(deploymentBase(), window.location.href).href.replace(/\/+$/, '')
      if (saved !== displayed) {
        return
      }
    } catch {
      return
    }
  }
  generation++
  loaded = true
  branding = normalizeDeploymentBranding(value)
  for (const listener of listeners) {
    listener()
  }
}

export function loadDeploymentBranding(): Promise<void> {
  if (isStaticDemo || !/^https?:\/\//i.test(deploymentBase())) {
    return Promise.resolve()
  }
  if (pending) {
    return pending
  }
  const started = generation
  const request = (async () => {
    try {
      const response = await fetch(deploymentBase() + '/v1/admin/branding', {
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(4000),
      })
      if (response.ok) {
        const value: unknown = await response.json()
        if (started === generation) {
          applyDeploymentBranding(value)
        }
      }
    } catch {
      // Older and offline deployments keep their current branding.
    }
  })().finally(() => {
    if (pending === request) {
      pending = undefined
    }
  })
  pending = request
  return request
}

export const getDeploymentBranding = () => branding
export const hasDeploymentBranding = () => loaded
export function subscribeToBranding(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useDeploymentBranding(): Readonly<DeploymentBranding> {
  return useSyncExternalStore(subscribeToBranding, getDeploymentBranding, () => DEFAULT_BRANDING)
}
