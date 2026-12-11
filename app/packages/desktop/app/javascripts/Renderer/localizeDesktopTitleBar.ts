import { detectInterfaceLanguage, SUPPORTED_LOCALE_CODES } from '@web/Internationalization/Locales'
import { resolveStartupInterfaceLanguage } from '@web/Internationalization/deviceLanguage'
import titleBarCatalogs from './titleBarCatalogs.json'

const catalogs: Readonly<Partial<Record<string, (typeof titleBarCatalogs)['en-US']>>> = titleBarCatalogs

export function localizeDesktopTitleBar(document: Pick<Document, 'getElementById'>, language: string): void {
  const copy = catalogs[detectInterfaceLanguage([language])] ?? titleBarCatalogs['en-US']
  for (const [id, label] of [
    ['menu-btn', copy.menu],
    ['min-btn', copy.minimize],
    ['max-btn', copy.toggleMaximize],
    ['close-btn', copy.close],
  ] as const) {
    const button = document.getElementById(id)
    button?.setAttribute('aria-label', label)
    button?.setAttribute('title', label)
  }
}

/** Use the device startup language until the web app resolves the active account and policy. */
export function observeDesktopTitleBarLanguage(
  document: Document,
  setNativeLanguage: (locale: string) => void,
  startupLanguage = resolveStartupInterfaceLanguage(),
): () => void {
  const root = document.documentElement
  let lastLocale: string | undefined
  const update = () => {
    const locale = SUPPORTED_LOCALE_CODES.includes(root.lang) ? root.lang : (lastLocale ?? startupLanguage)
    if (locale === lastLocale) {
      return
    }
    lastLocale = locale
    localizeDesktopTitleBar(document, locale)
    setNativeLanguage(locale)
  }
  const observer = document.defaultView && new document.defaultView.MutationObserver(update)
  observer?.observe(root, { attributeFilter: ['lang'] })
  update()
  return () => observer?.disconnect()
}
