import i18n from '@/Internationalization/i18n'
import { sanitizeFileName } from '@standardnotes/utils'

export function exportNoteBaseName({ title }: { title: string }): string {
  return sanitizeFileName(title) || sanitizeFileName(i18n.t('editor:exportUntitledNote'))
}

type ArchiveName =
  | 'exportArchiveName'
  | 'exportMarkdownArchiveName'
  | 'exportStorageArchiveName'
  | 'exportEncryptedBackupName'
  | 'exportDecryptedBackupName'

export function localizedArchiveFileName(name: ArchiveName, date: string): string {
  const extension = name === 'exportEncryptedBackupName' ? 'txt' : 'zip'
  return `${sanitizeFileName(i18n.t(`editor:${name}`, { date }))}.${extension}`
}
