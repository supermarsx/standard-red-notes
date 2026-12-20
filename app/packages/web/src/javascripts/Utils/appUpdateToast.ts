import type { ToastOptions } from '@standardrednotes/toast'
import i18n from 'i18next'
import { getStartupRecoveryText } from '@/Internationalization/Resources'
import english from '@/Internationalization/Resources/en/appUpdateNotice'
import { resolveStartupInterfaceLanguage } from '@/Internationalization/deviceLanguage'
import { addLocalizedToast } from './addLocalizedToast'

export function appUpdateNoticeText(key: keyof typeof english): string {
  return i18n.isInitialized
    ? i18n.t(`settings:${key}`, { defaultValue: english[key] })
    : (getStartupRecoveryText(resolveStartupInterfaceLanguage(), 'settings', key) ?? english[key])
}

type UpdateNoticeCopy = Pick<ToastOptions, 'title' | 'message' | 'actions'>

/** Update the existing notice when translation becomes available, until it is dismissed. */
export function addAppUpdateToast(type: ToastOptions['type'], copy: () => UpdateNoticeCopy): string {
  return addLocalizedToast({ type, autoClose: false }, copy)
}
