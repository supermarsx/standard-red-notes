import { addToast, toastStore, updateToast, type ToastOptions } from '@standardnotes/toast'
import i18n from 'i18next'
import english from '@/Internationalization/Resources/en/appUpdateNotice'

export function appUpdateNoticeText(key: keyof typeof english): string {
  return i18n.isInitialized ? i18n.t(`settings:${key}`, { defaultValue: english[key] }) : english[key]
}

type UpdateNoticeCopy = Pick<ToastOptions, 'title' | 'message' | 'actions'>

/** Update the existing notice when translation becomes available, until it is dismissed. */
export function addAppUpdateToast(type: ToastOptions['type'], copy: () => UpdateNoticeCopy): string {
  const id = addToast({ type, ...copy(), autoClose: false })
  const localize = () => updateToast(id, copy())
  i18n.on('initialized', localize)
  i18n.on('languageChanged', localize)
  const unlisten = toastStore.listen((toasts) => {
    if (toasts.some((toast) => toast.id === id && !toast.dismissed)) {
      return
    }
    i18n.off('initialized', localize)
    i18n.off('languageChanged', localize)
    unlisten()
  })
  return id
}
