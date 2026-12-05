import type { i18n } from 'i18next'
import { DEFAULT_LOCALE, SUPPORTED_LOCALE_CODES } from './Locales'
import { NAMESPACES } from './Resources'

type TranslationBundle = Partial<Record<(typeof NAMESPACES)[number], Record<string, string>>>

const ready = new WeakMap<i18n, Set<string>>()
const loading = new WeakMap<i18n, Map<string, Promise<boolean>>>()

/** Supplement the selected locale without downloading translations for other languages. */
export function loadLocaleTranslations(instance: i18n, language: string): Promise<boolean> {
  if ([DEFAULT_LOCALE, 'en-GB', 'pt-PT'].includes(language) || !SUPPORTED_LOCALE_CODES.includes(language)) {
    return Promise.resolve(false)
  }
  const installed = ready.get(instance) ?? new Set<string>()
  if (installed.has(language)) {
    return Promise.resolve(false)
  }
  ready.set(instance, installed)

  const requests = loading.get(instance) ?? new Map<string, Promise<boolean>>()
  const existing = requests.get(language)
  if (existing) {
    return existing
  }
  loading.set(instance, requests)

  const request = import(/* webpackChunkName: "locale-[request]" */ `./Resources/supplemental/${language}.json`)
    .then(({ default: resources }: { default: TranslationBundle }) => {
      for (const namespace of NAMESPACES) {
        const values = resources[namespace]
        if (values) {
          const authored = instance.getResourceBundle(language, namespace) as Record<string, string> | undefined
          instance.addResourceBundle(language, namespace, { ...values, ...authored })
        }
      }
      installed.add(language)
      return true
    })
    .finally(() => requests.delete(language))
  requests.set(language, request)
  return request
}
