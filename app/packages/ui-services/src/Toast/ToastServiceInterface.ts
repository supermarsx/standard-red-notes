import { ToastType } from '@standardrednotes/toast'

export interface ToastServiceInterface {
  showToast(type: ToastType, message: string): string
  hideToast(toastId: string): void
}
