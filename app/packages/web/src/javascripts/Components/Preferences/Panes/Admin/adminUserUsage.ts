import type { AdminUserTokenUsageWindow, AdminUserUsageResponse } from '@standardrednotes/snjs'
import english from '@/Internationalization/Resources/en/adminUserMetering'

export type AdminUsageText = (
  key: keyof typeof english | 'adminUserUsageEventsCount',
  values?: Record<string, string | number>,
) => string

const englishText: AdminUsageText = (key, values) => {
  const resolvedKey = key === 'adminUserUsageEventsCount' ? `${key}_${values?.count === 1 ? 'one' : 'other'}` : key
  const copy = english[resolvedKey as keyof typeof english]
  return copy.replace(/\{\{(\w+)\}\}/g, (original, name: string) => String(values?.[name] ?? original))
}

export const formatAdminTokenCount = (tokens: number, t = englishText, language?: string): string =>
  t('adminUserUsageTokens', { count: Math.max(0, tokens).toLocaleString(language) })

export const describeAdminTokenWindow = (
  window: AdminUserTokenUsageWindow,
  t = englishText,
  language?: string,
): string => {
  const limit = formatAdminTokenCount(window.limitTokens, t, language)
  if (window.usedTokens === null || window.unavailable) {
    return window.limitTokens > 0
      ? t('adminUserUsageUnavailableLimit', { limit })
      : t('adminUserUsageUnavailableUnlimited')
  }

  const used = formatAdminTokenCount(window.usedTokens, t, language)
  return window.limitTokens > 0
    ? t('adminUserUsageUsedOf', { used, limit })
    : t('adminUserUsageUsedUnlimited', { used })
}

export const describeAdminTokenRollOff = (
  window: AdminUserTokenUsageWindow,
  t = englishText,
  language?: string,
): string => {
  if (window.usedTokens === null || window.unavailable) {
    return t('adminUserUsageRollOffUnavailable')
  }
  if (window.usedTokens === 0) {
    return t('adminUserUsageRollOffNone')
  }
  if (!window.resetsAt) {
    return t('adminUserUsageRollOffUnavailable')
  }
  const rollOff = new Date(window.resetsAt)
  if (Number.isNaN(rollOff.getTime())) {
    return t('adminUserUsageRollOffUnavailable')
  }
  return t('adminUserUsageRollOff', { date: rollOff.toLocaleString(language) })
}

export const adminTokenUsageProgress = (window: AdminUserTokenUsageWindow): number | null => {
  if (window.usedTokens === null || window.unavailable || window.limitTokens <= 0) {
    return null
  }
  return Math.min(100, Math.max(0, (window.usedTokens / window.limitTokens) * 100))
}

export const describeAdminUsageHistory = (
  history: AdminUserUsageResponse['history'],
  t = englishText,
  language?: string,
): string => {
  if (history.totalEvents === null) {
    return t('adminUserUsageEventsUnavailable')
  }
  if (history.totalEvents === 0) {
    return t('adminUserUsageEventsNone')
  }
  if (history.truncated) {
    return t('adminUserUsageEventsTruncated', {
      visible: history.events.length.toLocaleString(language),
      total: history.totalEvents.toLocaleString(language),
    })
  }
  return t('adminUserUsageEventsCount', {
    count: history.totalEvents,
    number: history.totalEvents.toLocaleString(language),
  })
}
