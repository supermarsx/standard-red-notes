import { escapeHtmlString, sanitizeHtmlString } from '@standardnotes/utils'
import { SKAlert } from '@standardnotes/styles'

type AlertActionLabels = { confirm: string; cancel: string; acknowledge: string }

let getAlertActionLabels = (): AlertActionLabels => ({ confirm: 'Confirm', cancel: 'Cancel', acknowledge: 'OK' })

export function configureAlertActionLabels(resolve: () => AlertActionLabels): void {
  getAlertActionLabels = resolve
}

/** @returns a promise resolving to true if the user confirmed, false if they canceled */
export function confirmDialog({
  text,
  title,
  confirmButtonText,
  cancelButtonText,
  confirmButtonStyle = 'info',
}: {
  text: string
  title?: string
  confirmButtonText?: string
  cancelButtonText?: string
  confirmButtonStyle?: 'danger' | 'info'
}) {
  const actionLabels = getAlertActionLabels()
  return new Promise<boolean>((resolve) => {
    const alert = new SKAlert({
      title: title && sanitizeHtmlString(title),
      text: sanitizeHtmlString(text),
      buttons: [
        {
          text: cancelButtonText ?? escapeHtmlString(actionLabels.cancel),
          style: 'default',
          action() {
            resolve(false)
          },
        },
        {
          text: confirmButtonText ?? escapeHtmlString(actionLabels.confirm),
          style: confirmButtonStyle,
          primary: true,
          action() {
            resolve(true)
          },
        },
      ],
    })
    alert.present()
  })
}

export function alertDialog({
  title,
  text,
  closeButtonText,
}: {
  title?: string
  text: string
  closeButtonText?: string
}) {
  return new Promise<void>((resolve) => {
    const alert = new SKAlert({
      title: title && sanitizeHtmlString(title),
      text: sanitizeHtmlString(text),
      buttons: [
        {
          text: closeButtonText ?? escapeHtmlString(getAlertActionLabels().acknowledge),
          style: 'default',
          action: resolve,
        },
      ],
    })
    alert.present()
  })
}
