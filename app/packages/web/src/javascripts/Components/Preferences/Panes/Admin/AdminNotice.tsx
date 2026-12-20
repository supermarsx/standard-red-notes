import { useEffect, useRef } from 'react'
import { type ToastAction, addToast, ToastType, updateToast } from '@standardrednotes/toast'
import i18n from 'i18next'

/** One toast per continuous condition, even during polling and React effect replay.
 * The parent translates the message on each locale change. Update that toast in place.
 */
export function AdminNotice({
  message,
  info = false,
  action,
}: {
  message?: string | null
  info?: boolean
  action?: ToastAction
}) {
  const last = useRef<{ id: string; language?: string; message: string } | null>(null)
  useEffect(() => {
    if (!message) {
      last.current = null
      return
    }
    const previous = last.current
    const language = i18n.language
    if (previous?.message === message) {
      previous.language = language
      return
    }
    const options = {
      type: info ? ToastType.Regular : ToastType.Error,
      message,
      actions: action ? [action] : undefined,
    }
    if (previous && previous.language !== language) {
      updateToast(previous.id, options)
      last.current = { ...previous, message, language }
    } else {
      last.current = { id: addToast(options), message, language }
    }
  }, [message, info, action])
  return null
}
