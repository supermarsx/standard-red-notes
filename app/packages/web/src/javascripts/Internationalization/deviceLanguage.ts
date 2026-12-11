import { detectInterfaceLanguage, getLocaleDescriptor, normalizeInterfaceLanguageChoice } from './Locales'

declare global {
  interface Window {
    ReactNativeWebView?: {
      postMessage: (message: string) => void
    }
  }
}

/** Explicit device language for guests and clients upgrading from the previous language picker. */
export const LANGUAGE_STORAGE_KEY = 'sn-language'

export function readDeviceLanguageChoice(): string {
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY)
    return normalizeInterfaceLanguageChoice(stored ?? undefined) ?? 'auto'
  } catch {
    return 'auto'
  }
}

export function setDeviceLanguageChoice(value: string): void {
  try {
    if (value === 'auto') {
      window.localStorage.removeItem(LANGUAGE_STORAGE_KEY)
    } else {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, value)
    }
  } catch {
    // Device storage can be unavailable in private browsing.
  }
}

export function resolveInterfaceLanguage(choice: string, languages: readonly string[]): string {
  const explicit = normalizeInterfaceLanguageChoice(choice)
  return explicit && explicit !== 'auto' ? explicit : detectInterfaceLanguage(languages)
}

export function browserLanguages(): readonly string[] {
  const entryLocale = typeof document === 'undefined' ? undefined : document.documentElement.dataset.entryLocale
  if (typeof navigator === 'undefined') {
    return entryLocale ? [entryLocale] : []
  }
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language]
  return entryLocale ? [entryLocale, ...languages] : languages
}

export function resolveStartupInterfaceLanguage(): string {
  return resolveInterfaceLanguage(readDeviceLanguageChoice(), browserLanguages())
}

export function applyDocumentLanguage(language: string): void {
  if (typeof document === 'undefined') {
    return
  }
  const descriptor = getLocaleDescriptor(language)
  document.documentElement.lang = descriptor.code
  document.documentElement.dir = descriptor.dir
  window.ReactNativeWebView?.postMessage(JSON.stringify({ messageType: 'interfaceLanguage', locale: descriptor.code }))
}
