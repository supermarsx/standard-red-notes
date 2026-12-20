import { safeHtml } from '@standardrednotes/common'
import type { EmailLocale } from '@standardrednotes/domain-core'
import { backupEmailCopy, interpolateBackupEmail } from './BackupEmailCopy'
import { html } from './email-backup-attachment-created.html'

export function getSubject(
  fileIndex: number,
  numberOfFiles: number,
  date: string,
  locale: EmailLocale = 'en-US',
): string {
  const copy = backupEmailCopy(locale)
  if (copy) {
    const formattedDate = Number.isFinite(Date.parse(date))
      ? new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date))
      : date
    const subject = interpolateBackupEmail(copy.subject, { date: formattedDate })
    return numberOfFiles > 1
      ? interpolateBackupEmail(copy.part, {
          subject,
          part: fileIndex.toLocaleString(locale),
          total: numberOfFiles.toLocaleString(locale),
        })
      : subject
  }

  let subject = `Data Backup for ${date}`
  if (numberOfFiles > 1) {
    subject = `Data Backup for ${date} - Part ${fileIndex} Of ${numberOfFiles}`
  }

  return subject
}

export function getBody(email: string, locale: EmailLocale = 'en-US'): string {
  const copy = backupEmailCopy(locale)
  if (!copy) {
    return html(email)
  }
  const direction = locale === 'ar' ? 'rtl' : 'ltr'
  return safeHtml`
<div lang="${locale}" dir="${direction}">
  <p>${interpolateBackupEmail(copy.intro, { email })}</p>
  <ol>
    <li>${copy.fileAdvice}</li>
    <li>${copy.linkAdvice}</li>
  </ol>
  <hr />
  <p><i>${copy.disable}</i></p>
</div>
`
}
