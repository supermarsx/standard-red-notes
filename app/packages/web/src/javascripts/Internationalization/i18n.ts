import i18n, { type i18n as I18nInstance } from 'i18next'
import { configureAlertActionLabels } from '@standardnotes/ui-services'
import { initReactI18next } from 'react-i18next'
import { buildI18nResources, DEFAULT_NAMESPACE, NAMESPACES } from './Resources'
import {
  DEFAULT_LOCALE,
  detectInterfaceLanguage,
  getLocaleDescriptor,
  normalizeInterfaceLanguageChoice,
  SUPPORTED_LOCALE_CODES,
} from './Locales'
import { loadLocaleTranslations } from './loadLocaleTranslations'

/**
 * Explicit device language for guests and clients upgrading from the previous
 * language picker. Automatic detection never writes to this key.
 */
export const LANGUAGE_STORAGE_KEY = 'sn-language'

let initialized = false
let latestLanguageRequest = 0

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
  if (typeof navigator === 'undefined') {
    return []
  }
  return navigator.languages?.length ? navigator.languages : [navigator.language]
}

/**
 * Reflects the active language onto the document: sets <html lang> and, for
 * RTL languages (e.g. Arabic), <html dir="rtl">. This is the document-level
 * RTL handling for `ar`.
 */
export const applyDocumentLanguage = (language: string): void => {
  if (typeof document === 'undefined') {
    return
  }
  const descriptor = getLocaleDescriptor(language)
  document.documentElement.lang = descriptor.code
  document.documentElement.dir = descriptor.dir
}

/**
 * Initializes i18next exactly once at app bootstrap.
 *  - US English (`en-US`) is the fallback for any missing key.
 *  - Browser language is used unless a device language was explicitly saved.
 *  - Interpolation, pluralization and namespaces are all enabled by i18next.
 */
export const initializeI18n = (): I18nInstance => {
  if (initialized) {
    return i18n
  }
  initialized = true
  const initialLanguage = resolveInterfaceLanguage(readDeviceLanguageChoice(), browserLanguages())

  i18n
    .use(initReactI18next)
    .init({
      resources: buildI18nResources(),
      supportedLngs: [...SUPPORTED_LOCALE_CODES, 'en'],
      fallbackLng: DEFAULT_LOCALE,
      ns: NAMESPACES as unknown as string[],
      defaultNS: DEFAULT_NAMESPACE,
      load: 'currentOnly',
      lng: initialLanguage,
      interpolation: {
        // React already escapes values, so i18next must not double-escape.
        escapeValue: false,
      },
      returnNull: false,
    })
    .then(() => {
      if (latestLanguageRequest === 0) {
        void changeLanguage(initialLanguage)
      }
    })
    .catch((error) => {
      // i18n must never crash the app; English keys remain available regardless.
      console.error('Failed to initialize i18n', error)
    })

  applyDocumentLanguage(i18n.language || DEFAULT_LOCALE)

  i18n.on('languageChanged', (language) => {
    applyDocumentLanguage(language)
  })

  return i18n
}

/** Switches the active language and updates the document. */
export const changeLanguage = async (requestedLanguage: string): Promise<void> => {
  const language = requestedLanguage === 'en' ? DEFAULT_LOCALE : requestedLanguage
  const request = ++latestLanguageRequest
  const loaded = await loadLocaleTranslations(i18n, language).catch((error: unknown) => {
    // The core catalog and English fallback are available even if a chunk fails.
    console.error('Could not load additional interface translations', error)
    return false
  })
  if (request !== latestLanguageRequest) {
    return
  }
  if (loaded || i18n.language !== language) {
    await i18n.changeLanguage(language)
  } else {
    applyDocumentLanguage(language)
  }
}

export default i18n

export function localizeAlertActions(): void {
  configureAlertActionLabels(() => ({
    confirm: i18n.t('common:confirm'),
    cancel: i18n.t('common:cancel'),
    acknowledge: i18n.t('dialogs:acknowledge'),
  }))
}
