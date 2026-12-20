import { escapeHtmlString, sanitizeHtmlString } from '@standardrednotes/utils'
import { SKAlert } from '@standardrednotes/styles'

type AlertActionLabels = { confirm: string; cancel: string; acknowledge: string; close: string }
export type DialogText = string | (() => string)
type SubscribeToLanguageChanges = (refresh: () => void) => () => void
type AlertOptions = ConstructorParameters<typeof SKAlert>[0]

let getAlertActionLabels = (): AlertActionLabels => ({
  confirm: 'Confirm',
  cancel: 'Cancel',
  acknowledge: 'OK',
  close: 'Close',
})
let subscribeToLanguageChanges: SubscribeToLanguageChanges | undefined

export function configureAlertActionLabels(
  resolve: () => AlertActionLabels,
  subscribe?: SubscribeToLanguageChanges,
): void {
  getAlertActionLabels = resolve
  subscribeToLanguageChanges = subscribe
}

function resolveText(value: DialogText): string {
  return typeof value === 'function' ? value() : value
}

function resolveButtonLabel(value: DialogText | undefined, defaultLabel: string): string {
  return typeof value === 'string' ? value : escapeHtmlString(value?.() ?? defaultLabel)
}

function presentLocalizedAlert(
  text: DialogText,
  title?: DialogText,
  getButtons?: (labels: AlertActionLabels) => AlertOptions['buttons'],
  onDismiss?: () => void,
): () => void {
  const getCopy = () => {
    const labels = getAlertActionLabels()
    return {
      title: title === undefined ? undefined : sanitizeHtmlString(resolveText(title)),
      text: sanitizeHtmlString(resolveText(text)),
      closeButtonLabel: labels.close,
      buttons: getButtons?.(labels),
    }
  }
  const alert = new SKAlert({
    ...getCopy(),
    onDismiss: () => {
      unsubscribe?.()
      onDismiss?.()
    },
  })
  const unsubscribe = subscribeToLanguageChanges?.(() => {
    const { buttons, ...copy } = getCopy()
    alert.updateCopy({ ...copy, buttonLabels: buttons?.map((button) => button.text) ?? [] })
  })
  try {
    alert.present()
  } catch (error) {
    unsubscribe?.()
    throw error
  }
  return () => alert.dismiss()
}

export function blockingDialog({ text, title }: { text: DialogText; title?: DialogText }): () => void {
  return presentLocalizedAlert(text, title)
}

/** @returns a promise resolving to true if the user confirmed, false if they canceled */
export function confirmDialog({
  text,
  title,
  confirmButtonText,
  cancelButtonText,
  confirmButtonStyle = 'info',
}: {
  text: DialogText
  title?: DialogText
  confirmButtonText?: DialogText
  cancelButtonText?: DialogText
  confirmButtonStyle?: 'danger' | 'info'
}) {
  return new Promise<boolean>((resolve) => {
    presentLocalizedAlert(
      text,
      title,
      (labels) => [
        {
          text: resolveButtonLabel(cancelButtonText, labels.cancel),
          style: 'default',
        },
        {
          text: resolveButtonLabel(confirmButtonText, labels.confirm),
          style: confirmButtonStyle,
          primary: true,
          action: () => resolve(true),
        },
      ],
      () => resolve(false),
    )
  })
}

export function alertDialog({
  title,
  text,
  closeButtonText,
}: {
  title?: DialogText
  text: DialogText
  closeButtonText?: DialogText
}) {
  return new Promise<void>((resolve) => {
    presentLocalizedAlert(
      text,
      title,
      (labels) => [{ text: resolveButtonLabel(closeButtonText, labels.acknowledge), style: 'default' }],
      resolve,
    )
  })
}
