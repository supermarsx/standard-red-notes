import i18n from '@/Internationalization/i18n'
import english from '@/Internationalization/Resources/en/exportNotes'
import { sanitizeFileName } from '@standardrednotes/utils'

export function exportNoteBaseName(
  { title }: { title: string },
  locale = i18n.resolvedLanguage ?? i18n.language,
): string {
  const t = i18n.isInitialized ? i18n.getFixedT(locale, 'editor') : undefined
  return sanitizeFileName(title) || sanitizeFileName(t?.('exportUntitledNote') ?? english.exportUntitledNote)
}

type ArchiveName =
  | 'exportArchiveName'
  | 'exportMarkdownArchiveName'
  | 'exportStorageArchiveName'
  | 'exportEncryptedBackupName'
  | 'exportDecryptedBackupName'

export function localizedBackupEntryNames(locale = i18n.resolvedLanguage ?? i18n.language) {
  const t = i18n.getFixedT(locale, 'editor')
  return {
    importFileTitle: t('exportBackupImportEntryName'),
    untitledNoteTitle: t('exportUntitledNote'),
    unknownDate: t('exportBackupUnknownDate'),
  }
}

export function localizedArchiveFileName(
  name: ArchiveName,
  date = new Date(),
  locale = i18n.resolvedLanguage ?? i18n.language,
): string {
  const extension = name === 'exportEncryptedBackupName' ? 'txt' : 'zip'
  const dateLabel = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'long',
  }).format(date)
  const t = i18n.getFixedT(locale, 'editor')
  return `${sanitizeFileName(t(name, { date: dateLabel }))}.${extension}`
}
