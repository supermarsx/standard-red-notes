import i18n from '@/Internationalization/i18n'
import english from '@/Internationalization/Resources/en/exportNotes'

export function getAttachmentExportCopy(locale = i18n.resolvedLanguage ?? i18n.language) {
  const t = i18n.isInitialized ? i18n.getFixedT(locale, 'editor') : undefined
  return {
    file: t?.('exportFilePlaceholder') ?? english.exportFilePlaceholder,
    image: t?.('exportImagePlaceholder') ?? english.exportImagePlaceholder,
    namedFile: (name: string) =>
      t?.('exportNamedFilePlaceholder', { name }) ?? english.exportNamedFilePlaceholder.replace('{{name}}', () => name),
  }
}

export type AttachmentExportCopy = ReturnType<typeof getAttachmentExportCopy>
