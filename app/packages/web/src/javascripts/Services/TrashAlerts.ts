import type { WebApplication } from '@/Application/WebApplication'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { POLICY_CHANGED, policyFor, refreshEditorBehavior } from '@/View/editorBehavior'
import { PrefKey } from '@standardrednotes/models'
import { ApplicationEvent, ContentType, type FileItem, type SNNote } from '@standardrednotes/snjs'
import { dismissToast, ToastType } from '@standardrednotes/toast'
import i18n from 'i18next'

export const trashDefaults = { trashAlertItems: 500, trashAlertMiB: 100 }
export const trashMaximum = 1_000_000
const MiB = 1024 * 1024

export function trashThreshold(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isInteger(value) && value >= 0 && value <= trashMaximum ? value : fallback
}

function size(item: SNNote | FileItem): number {
  if ('decryptedSize' in item) {
    return Number.isSafeInteger(item.decryptedSize) && item.decryptedSize > 0 ? item.decryptedSize : 0
  }
  return new Blob([item.title, item.text]).size
}

// Keep just the byte count per trashed UUID. Bulk sync and rapid edits coalesce
// before reading the latest item, and ordinary active-note edits cost no scan.
export function observeTrashAlerts(application: WebApplication): () => void {
  const sizes = new Map<string, number>()
  const pending = new Set<string>()
  const types = [ContentType.TYPES.Note, ContentType.TYPES.File]
  let bytes = 0
  let initialized = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let toast: string | undefined
  let warned = false
  let generation = 0

  function clearWarning() {
    if (toast) {
      dismissToast(toast)
      toast = undefined
    }
    warned = false
  }

  function evaluate() {
    for (const uuid of pending) {
      bytes -= sizes.get(uuid) ?? 0
      sizes.delete(uuid)
      const item = application.items.findItem<SNNote | FileItem>(uuid)
      if (item?.trashed) {
        const length = size(item)
        sizes.set(uuid, length)
        bytes += length
      }
    }
    pending.clear()
    const policy = policyFor(application)
    const limit = trashThreshold(
      application.getPreference(PrefKey.TrashAlertItems),
      trashThreshold(policy?.trashAlertItems, trashDefaults.trashAlertItems),
    )
    const mib = trashThreshold(
      application.getPreference(PrefKey.TrashAlertMiB),
      trashThreshold(policy?.trashAlertMiB, trashDefaults.trashAlertMiB),
    )
    const count = sizes.size
    if (!(limit && count >= limit) && !(mib && bytes >= mib * MiB)) {
      clearWarning()
      return
    }
    if (!warned) {
      warned = true
      const amount = Number((bytes / MiB).toFixed(2))
      toast = addLocalizedToast({ type: ToastType.Regular, duration: 12_000 }, () => ({
        title: i18n.t('settings:trashAlertTitle'),
        message: i18n.t('settings:trashAlertMessage', { items: count, size: amount }),
      }))
    }
  }

  function schedule() {
    if (initialized) {
      clearTimeout(timer)
      timer = setTimeout(evaluate, 800)
    }
  }

  function reset() {
    generation++
    initialized = false
    clearTimeout(timer)
    pending.clear()
    sizes.clear()
    bytes = 0
    clearWarning()
  }

  const stopItems = application.items.addObserver<SNNote | FileItem>(
    types,
    ({ inserted, changed, removed, unerrored }) => {
      if (!initialized) {
        return
      }
      for (const group of [inserted, changed, unerrored, removed]) {
        for (const item of group) {
          if (sizes.has(item.uuid) || ('trashed' in item && item.trashed)) {
            pending.add(item.uuid)
          }
        }
      }
      if (pending.size) {
        schedule()
      }
    },
  )
  const stopEvents = application.addEventObserver(async (event) => {
    if (event === ApplicationEvent.SignedOut || event === ApplicationEvent.SignedIn) {
      reset()
    }
    if (event === ApplicationEvent.PreferencesChanged) {
      schedule()
    }
    if (
      !initialized &&
      (event === ApplicationEvent.LocalDataLoaded ||
        event === ApplicationEvent.CompletedFullSync ||
        event === ApplicationEvent.SignedIn)
    ) {
      const current = ++generation
      void refreshEditorBehavior(application).then(() => {
        if (generation !== current) {
          return
        }
        initialized = true
        for (const item of application.items.getItems<SNNote | FileItem>(types)) {
          if (item.trashed) {
            pending.add(item.uuid)
          }
        }
        schedule()
      })
    }
  })
  window.addEventListener(POLICY_CHANGED, schedule)
  return () => {
    reset()
    stopEvents()
    stopItems()
    window.removeEventListener(POLICY_CHANGED, schedule)
  }
}
