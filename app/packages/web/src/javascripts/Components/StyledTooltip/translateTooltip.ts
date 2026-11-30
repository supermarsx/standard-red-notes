import type { i18n } from 'i18next'
import { DEFAULT_LOCALE } from '@/Internationalization/Locales'
import { LOCALE_RESOURCES } from '@/Internationalization/Resources'
import { portugueseTooltips } from '@/Internationalization/Resources/pt-PT/tooltips'

const keysByText = new Map<string, string[]>()
const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')

function indexEnglishStrings() {
  for (const [namespace, resources] of Object.entries(LOCALE_RESOURCES.en)) {
    for (const [key, value] of Object.entries(resources)) {
      if (typeof value !== 'string' || !value || value.includes('{{')) {
        continue
      }
      const text = normalize(value)
      const keys = keysByText.get(text) ?? []
      keys.push(`${namespace}:${key}`)
      keysByText.set(text, keys)
    }
  }
}

/** Reuses existing interface translations for built-in tooltip text. */
export function translateTooltip(text: string, instance: i18n): string {
  const language = instance.resolvedLanguage || instance.language
  if (!language || language === DEFAULT_LOCALE) {
    return text
  }

  if (keysByText.size === 0) {
    indexEnglishStrings()
  }
  const normalized = normalize(text)
  if (language === 'pt-PT' && Object.hasOwn(portugueseTooltips, normalized)) {
    return portugueseTooltips[normalized]
  }

  for (const qualifiedKey of keysByText.get(normalized) ?? []) {
    const [namespace, key] = qualifiedKey.split(':')
    const translated = instance.getResource(language, namespace, key)
    if (typeof translated === 'string' && normalize(translated) !== normalized) {
      return translated
    }
  }
  return text
}
