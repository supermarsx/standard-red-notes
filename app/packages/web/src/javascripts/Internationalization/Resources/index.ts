import type { Resource } from 'i18next'
import en, { type LocaleResource } from './en'
import enGB from './en-GB'
import ptPT from './pt-PT'
import ptBR from './pt-BR'
import es from './es'
import fr from './fr'
import de from './de'
import it from './it'
import nl from './nl'
import pl from './pl'
import ru from './ru'
import uk from './uk'
import tr from './tr'
import ja from './ja'
import ko from './ko'
import zhCN from './zh-CN'
import ar from './ar'
import { researchReportHeadings } from './researchReportHeadings'
import startupRecovery from './startupRecovery.json'

export type { LocaleResource }

/**
 * The namespaces exposed by the app. `common` is the default namespace. The
 * first four are available immediately in every locale. Additional translations
 * for the active locale are loaded by loadLocaleTranslations.
 */
export const NAMESPACES = [
  'common',
  'navigation',
  'account',
  'preferences',
  'editor',
  'notes',
  'files',
  'search',
  'dialogs',
  'auth',
  'sharing',
  'settings',
  'errors',
  'onboarding',
  'tooltips',
] as const
export const DEFAULT_NAMESPACE = 'common'

type Namespace = (typeof NAMESPACES)[number]
type StartupRecoveryCatalog = Partial<Record<Namespace, Readonly<Record<string, string>>>>
const startupRecoveryCatalogs: Readonly<Partial<Record<string, StartupRecoveryCatalog>>> = startupRecovery

/**
 * Built-in locale resources keyed by BCP-47 code. Surface namespaces can be
 * supplemented at runtime.
 */
export const LOCALE_RESOURCES: Record<string, LocaleResource> = {
  en,
  'en-US': en,
  'en-GB': enGB,
  'pt-PT': ptPT,
  'pt-BR': ptBR,
  es,
  fr,
  de,
  it,
  nl,
  pl,
  ru,
  uk,
  tr,
  ja,
  ko,
  'zh-CN': zhCN,
  ar,
}

/** Recovery text must work before i18next starts or when a supplemental bundle fails to load. */
export function getStartupRecoveryText(locale: string, namespace: Namespace, key: string): string | undefined {
  const authored = LOCALE_RESOURCES[locale]?.[namespace] as Record<string, string> | undefined
  return authored?.[key] ?? startupRecoveryCatalogs[locale]?.[namespace]?.[key]
}

/**
 * Builds the i18next-shaped resource tree, splitting each flat locale object
 * into the declared namespaces:
 *   { en: { common: {...}, navigation: {...}, ... }, 'pt-PT': { ... } }
 */
export const buildI18nResources = (): Resource => {
  const resources: Resource = {}
  for (const [code, resource] of Object.entries(LOCALE_RESOURCES)) {
    resources[code] = {}
    for (const namespace of NAMESPACES) {
      // The English fallback is available while supplemental messages load.
      const value = (resource as Record<string, unknown>)[namespace]
      const recovery = startupRecoveryCatalogs[code]?.[namespace]
      if (namespace === 'editor' && researchReportHeadings[code]) {
        resources[code][namespace] = {
          ...((value ?? {}) as Record<string, string>),
          ...researchReportHeadings[code],
        }
      } else if (recovery) {
        resources[code][namespace] = { ...recovery, ...((value ?? {}) as Record<string, string>) }
      } else if (value !== undefined) {
        resources[code][namespace] = value as Resource[string][string]
      }
    }
  }
  return resources
}
