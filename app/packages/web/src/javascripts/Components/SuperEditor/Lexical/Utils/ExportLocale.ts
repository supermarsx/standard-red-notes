import i18n, { type Namespace } from 'i18next'
import { getLocaleDescriptor } from '@/Internationalization/Locales'
import { loadLocaleTranslations } from '@/Internationalization/loadLocaleTranslations'

let exportLocale: string | undefined

export async function loadExportTranslations(locale: string): Promise<void> {
  if (i18n.isInitialized) {
    await loadLocaleTranslations(i18n, getLocaleDescriptor(locale).code).catch((error: unknown) => {
      console.error('Could not load additional export translations', error)
    })
  }
}

/** Scope the locale to a synchronous Lexical serialization, including reentrant calls. */
export function withExportLocale<T>(locale: string | undefined, serialize: () => T): T {
  const previous = exportLocale
  exportLocale = locale
  try {
    return serialize()
  } finally {
    exportLocale = previous
  }
}

export function getExportLocale(): string {
  return exportLocale ?? i18n.resolvedLanguage ?? i18n.language
}

export function getExportTranslator<Ns extends Namespace>(namespace: Ns) {
  return i18n.isInitialized ? i18n.getFixedT(getLocaleDescriptor(getExportLocale()).code, namespace) : undefined
}
