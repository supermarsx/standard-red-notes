import type { WebApplication } from '@/Application/WebApplication'
import { LOCAL_STORAGE_HEALTH_EVENT, type LocalStorageHealthEventDetail } from './LocalStorageHealthEvents'
import { addToast, dismissToast, ToastType, updateToast } from '@standardrednotes/toast'
import { getStartupRecoveryText } from '@/Internationalization/Resources'
import englishSettings from '@/Internationalization/Resources/en/settings'
import { resolveStartupInterfaceLanguage } from '@/Internationalization/deviceLanguage'
import i18n from '@/Internationalization/i18n'
import { HIGH_USAGE_THRESHOLD, type StorageEstimateResult } from './StorageQuotaTypes'

export type LocalStorageHealthCode = 'quota-exceeded' | 'database-unavailable' | 'write-ok'
type StorageSource = 'items' | 'outbox'
const failures = new Map<StorageSource, Exclude<LocalStorageHealthCode, 'write-ok'>>()
let nearQuota = false
let shown: keyof typeof messageKeys | undefined
let toastId: string | undefined

const messageKeys = {
  'quota-exceeded': 'storageHealthQuotaExceeded',
  'database-unavailable': 'storageHealthDatabaseUnavailable',
  'near-quota': 'storageHealthNearQuota',
} as const

function storageWarningText(key: (typeof messageKeys)[keyof typeof messageKeys] | 'storageHealthSettings'): string {
  const defaultValue = englishSettings[key]
  return i18n.isInitialized
    ? i18n.t(`settings:${key}`, { defaultValue })
    : (getStartupRecoveryText(resolveStartupInterfaceLanguage(), 'settings', key) ?? defaultValue)
}

function warningContent(code: keyof typeof messageKeys) {
  return {
    message: storageWarningText(messageKeys[code]),
    actions: [
      {
        label: storageWarningText('storageHealthSettings'),
        handler: () => {
          const application = window.mainApplicationGroup?.primaryApplication as WebApplication | undefined
          application?.openPreferences('storage')
        },
      },
    ],
  }
}

function renderWarning(): void {
  const failure = [...failures.values()].includes('quota-exceeded')
    ? 'quota-exceeded'
    : failures.size
      ? 'database-unavailable'
      : undefined
  const code = failure ?? (nearQuota ? 'near-quota' : undefined)
  if (shown === code) {
    return
  }
  if (toastId) {
    dismissToast(toastId)
    toastId = undefined
  }
  if (!code) {
    shown = undefined
    return
  }
  toastId = addToast({
    type: ToastType.Error,
    ...warningContent(code),
    autoClose: false,
  })
  shown = code
}

/** Closed codes only: worker errors must never carry notes, tokens or raw messages. */
export function reportLocalStorageHealth(code: LocalStorageHealthCode, source: StorageSource = 'outbox'): void {
  if (!['quota-exceeded', 'database-unavailable', 'write-ok'].includes(code)) {
    return
  }
  if (code === 'write-ok') {
    failures.delete(source)
  } else if (code === 'quota-exceeded' || failures.get(source) !== 'quota-exceeded') {
    failures.set(source, code)
  }
  try {
    renderWarning()
  } catch {
    /* Warnings never change storage outcomes. */
  }
}

/** Advisory origin-quota pressure is not a measurement of OS disk capacity. */
export function reportStorageEstimate(estimate: StorageEstimateResult | undefined): void {
  if (!estimate || !Number.isFinite(estimate.usedFraction) || !Number.isFinite(estimate.quota) || estimate.quota <= 0) {
    return
  }
  nearQuota = estimate.usedFraction >= HIGH_USAGE_THRESHOLD
  try {
    renderWarning()
  } catch {
    /* Advisory UI must not break launch. */
  }
}

/** Reuse the existing estimate API without repeated persistence prompts or tight polls. */
export function watchStoragePressure(
  estimate: () => Promise<StorageEstimateResult | undefined>,
  report: (estimate: StorageEstimateResult | undefined) => void = reportStorageEstimate,
): () => void {
  let stopped = false
  let checking = false
  // Launch already estimates storage; subsequent wake events are rate-limited.
  let lastProbe = Date.now()
  const check = async () => {
    if (
      stopped ||
      checking ||
      document.visibilityState === 'hidden' ||
      navigator.onLine === false ||
      Date.now() - lastProbe < 60_000
    ) {
      return
    }
    checking = true
    lastProbe = Date.now()
    try {
      const result = await estimate()
      if (!stopped) {
        report(result)
      }
    } catch {
      // A missing estimate is not evidence of a full or healthy disk.
    } finally {
      checking = false
    }
  }
  const wake = () => void check()
  const timer = setInterval(wake, 5 * 60_000)
  window.addEventListener('focus', wake)
  window.addEventListener('online', wake)
  document.addEventListener('visibilitychange', wake)
  return () => {
    stopped = true
    clearInterval(timer)
    window.removeEventListener('focus', wake)
    window.removeEventListener('online', wake)
    document.removeEventListener('visibilitychange', wake)
  }
}

// Database is also bundled into Electron's renderer. Keep its storage
// reporting independent of this web-only toast and application dependency graph.
if (typeof window !== 'undefined') {
  i18n.on('languageChanged', () => {
    if (toastId && shown) {
      try {
        updateToast(toastId, warningContent(shown))
      } catch {
        /* Advisory UI must not interrupt a language switch. */
      }
    }
  })

  window.addEventListener(LOCAL_STORAGE_HEALTH_EVENT, (event) => {
    const detail = (event as CustomEvent<LocalStorageHealthEventDetail>).detail
    if (detail?.source === 'items') {
      reportLocalStorageHealth(detail.code, detail.source)
    }
  })
}
