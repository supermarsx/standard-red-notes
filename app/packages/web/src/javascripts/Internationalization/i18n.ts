import i18n, { type i18n as I18nInstance } from 'i18next'
import { configureAlertActionLabels } from '@standardrednotes/ui-services'
import { initReactI18next } from 'react-i18next'
import { buildI18nResources, DEFAULT_NAMESPACE, NAMESPACES } from './Resources'
import { DEFAULT_LOCALE, SUPPORTED_LOCALE_CODES } from './Locales'
import { loadLocaleTranslations } from './loadLocaleTranslations'
import { applyDocumentLanguage, resolveStartupInterfaceLanguage } from './deviceLanguage'

export {
  LANGUAGE_STORAGE_KEY,
  applyDocumentLanguage,
  browserLanguages,
  readDeviceLanguageChoice,
  resolveInterfaceLanguage,
  setDeviceLanguageChoice,
} from './deviceLanguage'

let initialInterfaceLanguage: Promise<void> | undefined
let latestLanguageRequest = 0

/**
 * Initializes i18next exactly once at app bootstrap.
 *  - US English (`en-US`) is the fallback for any missing key.
 *  - Browser language is used unless a device language was explicitly saved.
 *  - Interpolation, pluralization and namespaces are all enabled by i18next.
 */
export const initializeI18n = (): I18nInstance => {
  if (initialInterfaceLanguage) {
    return i18n
  }
  const initialLanguage = resolveStartupInterfaceLanguage()

  initialInterfaceLanguage = i18n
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
        return changeLanguage(initialLanguage)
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

export function waitForInitialInterfaceLanguage(): Promise<void> {
  if (!initialInterfaceLanguage) {
    initializeI18n()
  }
  return initialInterfaceLanguage!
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
  configureAlertActionLabels(
    () => ({
      confirm: i18n.t('common:confirm'),
      cancel: i18n.t('common:cancel'),
      acknowledge: i18n.t('dialogs:acknowledge'),
      close: i18n.t('common:close'),
    }),
    (refresh) => {
      i18n.on('languageChanged', refresh)
      return () => i18n.off('languageChanged', refresh)
    },
  )
}
