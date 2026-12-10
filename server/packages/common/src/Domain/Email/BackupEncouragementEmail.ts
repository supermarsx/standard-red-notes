import { safeHtml } from '../Html/SafeHtml'

import { backupEncouragementCopy, englishBackupEncouragement } from './BackupEncouragementCopy'

export function renderBackupEncouragementEmail(locale: string, helpUrl?: string): { subject: string; body: string } {
  const translation = backupEncouragementCopy.get(locale)
  const copy = translation ?? englishBackupEncouragement
  const language = translation ? locale : 'en-US'
  const direction = language === 'ar' ? 'rtl' : 'ltr'
  const link =
    helpUrl && /^https?:\/\/[^\s]+$/i.test(helpUrl) ? safeHtml`<p><a href="${helpUrl}">${copy.learnMore}</a></p>` : ''
  const content = safeHtml`<div lang="${language}" dir="${direction}">
  <p>${copy.intro}</p>
  <p>${copy.restore}</p>
  <p>${copy.setup}</p>`

  return { subject: copy.subject, body: content + link + '</div>' }
}
