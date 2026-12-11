import { I18nManager, Platform, Settings } from 'react-native'
import messages from './nativeAlertMessages.json'

export type NativeAlertCopy = (typeof messages)['en-US']

const catalogs = Object.entries(messages)

export function getInterfaceLanguageAlertCopy(locale: unknown): NativeAlertCopy | undefined {
  return catalogs.find(([code]) => code === locale)?.[1]
}

export function getNativeAlertLanguage(copy: NativeAlertCopy) {
  const locale = catalogs.find(([, catalog]) => catalog === copy)?.[0] ?? 'en-US'
  return {
    accessibilityLanguage: locale,
    writingDirection: locale === 'ar' ? 'rtl' : 'ltr',
  } as const
}

export function isolateNativeAlertValue(value: string, direction: 'rtl' | 'ltr'): string {
  return direction === 'rtl' ? `\u2068${value}\u2069` : value
}

/** Match regional locale identifiers first, then the closest supported language. */
export function resolveNativeAlertCopy(languages: readonly unknown[]): NativeAlertCopy {
  for (const language of languages) {
    if (typeof language !== 'string') {
      continue
    }

    // Android may append a script to a Java locale identifier (pt_BR_#Latn).
    const [primary, ...subtags] = language.trim().toLowerCase().split(/_#|@/, 1)[0].split(/[-_]/)
    const region = subtags.find((subtag) => /^[a-z]{2}$|^\d{3}$/.test(subtag))
    const exact = region && catalogs.find(([code]) => code.toLowerCase() === `${primary}-${region}`)
    const match = exact || catalogs.find(([code]) => code === primary || code.startsWith(`${primary}-`))
    if (match) {
      return match[1]
    }
  }
  return messages['en-US']
}

export function getNativeAlertCopy(): NativeAlertCopy {
  const languages: unknown[] = []
  try {
    if (Platform.OS === 'ios') {
      const preferred: unknown = Settings.get('AppleLanguages')
      if (Array.isArray(preferred)) {
        languages.push(...preferred)
      }
      languages.push(Settings.get('AppleLocale'))
    } else {
      languages.push(I18nManager.getConstants().localeIdentifier)
    }
  } catch {
    // A native settings module can be unavailable before app startup.
  }

  if (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function') {
    languages.push(Intl.DateTimeFormat().resolvedOptions().locale)
  }
  return resolveNativeAlertCopy(languages)
}
