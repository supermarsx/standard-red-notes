import i18n from '@/Internationalization/i18n'

export type FooterStatusCopy =
  | {
      key:
        | 'footerSyncing'
        | 'footerSyncUnavailable'
        | 'footerDownloadComplete'
        | 'footerSyncDelayed'
        | 'footerBackupSaving'
        | 'footerBackupSaved'
        | 'footerBackupFailed'
    }
  | { key: 'footerDownloading'; total: number }
  | { key: 'footerUploading'; total: number; completion: number }
  | {
      key: 'footerDecryptingData' | 'footerLoadingData' | 'footerDecryptingNotes' | 'footerLoadingNotes'
      current: number
      total: number
    }

export function formatFooterStatus(copy: FooterStatusCopy): string {
  if (copy.key === 'footerUploading') {
    return i18n.t('settings:footerUploading', {
      total: copy.total,
      percentage: new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'percent' }).format(copy.completion),
    })
  }
  const { key, ...values } = copy
  return i18n.t(`settings:${key}`, values)
}
