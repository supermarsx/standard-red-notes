import { addToast, ToastType } from '@standardnotes/toast'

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

type ClipboardMessage = string | (() => string)

export async function copyTextToClipboard(
  text: string,
  successMessage: ClipboardMessage = 'Copied to clipboard',
  failureMessage: ClipboardMessage = "Couldn't copy to clipboard",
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
  addToast({
    type: succeeded ? ToastType.Success : ToastType.Error,
    message: typeof message === 'function' ? message() : message,
  })
  return succeeded
}
