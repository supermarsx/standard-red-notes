import { hasOnlyKeys, isBoundedString } from '../../Infra/SecureJsonFileStore'

export interface InstanceBranding {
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

export type BrandingSettings = Partial<InstanceBranding>

const fields = [
  'name',
  'shortName',
  'lightLogo',
  'darkLogo',
  'lightFavicon',
  'darkFavicon',
  'lightAppIcon',
  'darkAppIcon',
  'lightAccent',
  'darkAccent',
] as const satisfies readonly (keyof InstanceBranding)[]

const defaultName = 'Standard Red Notes'
const defaultShortName = 'Red Notes'
const localOrigin = 'https://srn-branding.invalid'

function isImageUrl(value: unknown): value is string {
  if (!isBoundedString(value, 1, 2048) || /[\p{Cc}\p{Cf}\s\\<>#"'\x60]/u.test(value)) {
    return false
  }
  const local = value.startsWith('/') && !value.startsWith('//')
  const https = /^https:\/\/([^/?#]+)/iu.exec(value)
  if (!local && (!https || https[1].includes('@'))) {
    return false
  }
  try {
    const url = new URL(value, localOrigin)
    if (/[\p{Cc}\p{Cf}\\]/u.test(decodeURIComponent(value)) || url.username || url.password) {
      return false
    }
    return local
      ? url.origin === localOrigin && !url.pathname.startsWith('//') && !/%2f/iu.test(url.pathname)
      : url.protocol === 'https:' && url.hostname.length > 0
  } catch {
    return false
  }
}

export function parseBrandingSettings(value: unknown): BrandingSettings | undefined {
  if (!hasOnlyKeys(value, fields)) {
    return undefined
  }
  const parsed: BrandingSettings = {}
  for (const field of fields) {
    if (!Object.hasOwn(value, field)) {
      continue
    }
    const entry = value[field]
    if (field === 'name' || field === 'shortName') {
      if (
        !isBoundedString(entry, 1, field === 'name' ? 80 : 32) ||
        !entry.trim() ||
        /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(entry)
      ) {
        return undefined
      }
      parsed[field] = entry.trim()
    } else if (field === 'lightAccent' || field === 'darkAccent') {
      if (typeof entry !== 'string' || !/^#[0-9a-f]{6}$/iu.test(entry)) {
        return undefined
      }
      parsed[field] = entry.toUpperCase()
    } else {
      if (!isImageUrl(entry)) {
        return undefined
      }
      parsed[field] = entry
    }
  }
  return parsed
}

/** Project only validated public values, independent of other instance settings. */
export function effectiveInstanceBranding(settings?: BrandingSettings): InstanceBranding {
  return { name: defaultName, shortName: defaultShortName, ...parseBrandingSettings(settings) }
}

export function instanceBrandingManifest(branding: InstanceBranding, dark: boolean) {
  const icon = dark ? branding.darkAppIcon : branding.lightAppIcon
  const bundledPath = (size: number) =>
    `/favicon/android-chrome-${size}x${size}${dark ? '-dark' : ''}.png`
  // An override uses a scalable SVG or a square raster image of at least 512 px.
  // The raster hint lets clients use that single source at both installation sizes.
  const icons = icon
    ? [
        /\.svg$/iu.test(icon.split('?', 1)[0])
          ? { src: icon, sizes: 'any', type: 'image/svg+xml', purpose: 'any' }
          : { src: icon, sizes: '192x192 512x512', purpose: 'any' },
      ]
    : [
        { src: bundledPath(192), sizes: '192x192', type: 'image/png' },
        { src: bundledPath(512), sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      ]
  const background = dark ? '#20191E' : '#FFFFFF'
  return {
    name: branding.name,
    short_name: branding.shortName,
    description: 'A self-hosted-first encrypted note-taking app for private notes, documents, and files.',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: (dark ? branding.darkAccent : branding.lightAccent) ?? background,
    background_color: background,
    icons,
  }
}
