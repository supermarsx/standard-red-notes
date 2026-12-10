import { getStartupRecoveryText } from '@/Internationalization/Resources'
import { componentRecovery } from '@/Internationalization/Resources/en/componentRecovery'
import { resolveStartupInterfaceLanguage } from '@/Internationalization/deviceLanguage'
import i18n from '@/Internationalization/i18n'
import { useTranslation } from 'react-i18next'

const regions = {
  editor: ['errors', 'recoveryRegionEditor', componentRecovery.recoveryRegionEditor],
  pdf: ['errors', 'recoveryRegionPdf', componentRecovery.recoveryRegionPdf],
  drawing: ['errors', 'recoveryRegionDrawing', componentRecovery.recoveryRegionDrawing],
  clipper: ['errors', 'recoveryRegionClipper', componentRecovery.recoveryRegionClipper],
  navigation: ['errors', 'recoveryRegionNavigation', componentRecovery.recoveryRegionNavigation],
  notes: ['errors', 'recoveryRegionNoteList', componentRecovery.recoveryRegionNoteList],
  assistant: ['settings', 'assistant', 'Assistant'],
  constellation: ['settings', 'constellation', 'Constellation'],
  dashboard: ['navigation', 'dashboard', 'Dashboard'],
  home: ['settings', 'home', 'Home'],
  reminders: ['settings', 'reminders', 'Reminders'],
  calendar: ['settings', 'calendar', 'Calendar'],
  todos: ['settings', 'todos', 'Todos'],
  research: ['settings', 'research', 'Research'],
  bookmarks: ['settings', 'bookmarks', 'Bookmarks'],
  workflows: ['settings', 'workflows', 'Workflows'],
} as const

export type ErrorBoundaryRegion = keyof typeof regions
type RecoveryMessage = keyof typeof componentRecovery

export function englishRecoveryRegion(region: ErrorBoundaryRegion | undefined, label: string | undefined) {
  return region ? regions[region][2] : (label ?? componentRecovery.recoveryRegionDefault)
}

export function recoveryRegion(region: ErrorBoundaryRegion | undefined, label: string | undefined) {
  if (region) {
    const [namespace, key, defaultValue] = regions[region]
    return i18n.isInitialized
      ? i18n.t(`${namespace}:${key}`, { defaultValue })
      : (getStartupRecoveryText(resolveStartupInterfaceLanguage(), namespace, key) ?? defaultValue)
  }
  return label ?? translateRecovery('recoveryRegionDefault')
}

export function translateRecovery(key: RecoveryMessage, region?: string): string {
  const defaultValue = componentRecovery[key]
  if (!i18n.isInitialized) {
    const template = getStartupRecoveryText(resolveStartupInterfaceLanguage(), 'errors', key) ?? defaultValue
    return region === undefined ? template : template.replace('{{region}}', () => region)
  }
  return i18n.t(`errors:${key}`, { defaultValue, region })
}

export function useRecoveryCopy() {
  // Error recovery must remain renderable if initial localization or a lazy
  // locale bundle is the part of startup that failed.
  useTranslation(['errors', 'settings', 'navigation'], { i18n, useSuspense: false })
  return translateRecovery
}
