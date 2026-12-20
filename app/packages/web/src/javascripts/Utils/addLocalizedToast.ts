import { addToast, toastStore, updateToast, type ToastOptions } from '@standardrednotes/toast'
import i18n from 'i18next'

type ToastCopy = Pick<ToastOptions, 'title' | 'message' | 'actions'>

/** Re-label the displayed toast until it is dismissed or expires. */
export function addLocalizedToast(options: Omit<ToastOptions, keyof ToastCopy>, copy: () => ToastCopy): string {
  const id = addToast({ ...options, ...copy() })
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
