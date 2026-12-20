import { safeHtml } from '@standardrednotes/common'
import type { EmailLocale } from '@standardrednotes/domain-core'
import { backupEmailCopy } from './BackupEmailCopy'

export function getEmailBackupFailedSubject(locale: EmailLocale = 'en-US'): string {
  return backupEmailCopy(locale)?.failure ?? 'Your email backup could not be created'
}

export function getEmailBackupFailedBody(locale: EmailLocale = 'en-US'): string {
  const copy = backupEmailCopy(locale)
  if (copy) {
    const direction = locale === 'ar' ? 'rtl' : 'ltr'
    return safeHtml`<p lang="${locale}" dir="${direction}">${copy.recovery}</p>`
  }
  return [
    '<p>Your encrypted data backup could not be attached because at least one item is larger than the',
    'configured email attachment limit.</p>',
    '<p>No partial backup was sent. Export your data from the app, reduce the oversized item, or ask your',
    'server administrator to raise the email attachment limit before the next scheduled attempt.</p>',
  ].join(' ')
}
