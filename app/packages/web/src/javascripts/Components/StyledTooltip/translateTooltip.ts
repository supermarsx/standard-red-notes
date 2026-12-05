import type { i18n } from 'i18next'
import { DEFAULT_LOCALE } from '@/Internationalization/Locales'
import { LOCALE_RESOURCES } from '@/Internationalization/Resources'

const keysByText = new Map<string, string[]>()
const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')

function indexEnglishStrings() {
  for (const [namespace, resources] of Object.entries(LOCALE_RESOURCES.en)) {
    if (namespace === 'tooltips') {
      continue
    }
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
function lookupTooltip(text: string, instance: i18n, language: string): string | undefined {
  if (keysByText.size === 0) {
    indexEnglishStrings()
  }
  const normalized = normalize(text)
  const legacy = instance.getResourceBundle(language, 'tooltips')?.[normalized]
  if (typeof legacy === 'string') {
    return legacy
  }

  for (const qualifiedKey of keysByText.get(normalized) ?? []) {
    const [namespace, key] = qualifiedKey.split(':')
    const translated = instance.getResource(language, namespace, key)
    if (typeof translated === 'string' && normalize(translated) !== normalized) {
      return translated
    }
  }
  return undefined
}

export function translateTooltip(text: string, instance?: i18n): string {
  const language = instance?.resolvedLanguage || instance?.language
  if (!instance || !language || language === DEFAULT_LOCALE || language === 'en') {
    return text
  }
  const translated = lookupTooltip(text, instance, language)
  if (translated) {
    return translated
  }
  // Keyboard shortcuts are locale-independent. Only translate the action name.
  const shortcut = /^(.*?)( \((?:Ctrl|Alt|Shift|Meta|Cmd|Fn|Esc|Enter|⌘|⌥|⇧|⌃)[^()]*\))$/u.exec(text)
  if (shortcut) {
    return `${lookupTooltip(shortcut[1], instance, language) ?? shortcut[1]}${shortcut[2]}`
  }
  return text
}
