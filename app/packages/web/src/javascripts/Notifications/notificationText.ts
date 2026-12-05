import i18n from 'i18next'
import { englishNotificationCopy, NotificationCopyKey } from '@/Internationalization/Resources/notificationCopy'

export function notificationText(
  key: NotificationCopyKey,
  values?: { author: string } | { count: number; total: string },
): string {
  if (i18n.isInitialized) {
    return i18n.t(key, { ns: 'settings', ...values })
  }
  if (values && 'count' in values) {
    const message =
      values.count === 1
        ? englishNotificationCopy.notificationReminderMessage_one
        : englishNotificationCopy.notificationReminderMessage_other
    return message.replace('{{total}}', () => values.total)
  }
  const message = englishNotificationCopy[key]
  return values && 'author' in values ? message.replace('{{author}}', () => values.author) : message
}
