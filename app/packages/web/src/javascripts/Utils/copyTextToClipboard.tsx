import { ToastType } from '@standardrednotes/toast'
import i18n from 'i18next'
import englishSharing from '@/Internationalization/Resources/en/sharing'
import { addLocalizedToast } from './addLocalizedToast'

export function fallbackCopyTextToClipboard(text: string) {
  const textArea = document.createElement('textarea')
  textArea.value = text
  textArea.style.top = '0'
  textArea.style.left = '0'
  textArea.style.position = 'fixed'
  document.body.appendChild(textArea)
  textArea.focus()
  textArea.select()
  let succeeded = false
  try {
    succeeded = document.execCommand('copy')
  } catch (err) {
    console.error('Unable to copy', err)
  }

  document.body.removeChild(textArea)
  return succeeded
}

function clipboardMessage(key: 'copiedToClipboard' | 'failedToCopyToClipboard') {
  const defaultValue = englishSharing[key]
  return i18n.isInitialized ? i18n.t(key, { ns: 'sharing', defaultValue }) : defaultValue
}

export async function copyTextToClipboard(
  text: string,
  successMessage = () => clipboardMessage('copiedToClipboard'),
  failureMessage = () => clipboardMessage('failedToCopyToClipboard'),
): Promise<boolean> {
  let succeeded = false
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      succeeded = true
    } else {
      succeeded = fallbackCopyTextToClipboard(text)
    }
  } catch (error) {
    console.error(error)
  }

  const message = succeeded ? successMessage : failureMessage
  addLocalizedToast({ type: succeeded ? ToastType.Success : ToastType.Error }, () => ({ message: message() }))
  return succeeded
}
