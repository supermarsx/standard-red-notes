import { useTranslation } from 'react-i18next'
import { ContentType } from '@standardrednotes/snjs'
import type { ImportFilePreview } from './ImportModalController'
import { describeImportFailure, describeImportFailureName } from './importFailureCopy'

export function ImportPreview({ files, topic }: { files: ImportFilePreview[]; topic?: string }) {
  const { t } = useTranslation('settings')
  const typeLabel = (contentType: string) => {
    if (contentType === ContentType.TYPES.Note) {
      return t('importPlanNote')
    }
    if (contentType === ContentType.TYPES.Tag) {
      return t('importPlanTopic')
    }
    if (contentType === ContentType.TYPES.File) {
      return t('importPlanFile')
    }
    return contentType
  }

  return (
    <section aria-label={t('importPlanTitle')} className="space-y-3">
      <h2 className="text-sm font-semibold">{t('importPlanTitle')}</h2>
      {topic && <p className="text-sm">{t('importPlanDestination', { topic })}</p>}
      {files.map((file) => {
        const sameName = file.entries.filter((entry) => entry.sameName).length
        return (
          <div className="border-border space-y-2 rounded border p-3" key={file.id}>
            <h3 className="text-sm font-medium break-all">
              <bdi>{file.name}</bdi>
            </h3>
            {file.error !== undefined ? (
              <p className="text-danger text-sm break-words">
                {t('importPlanUnreadable', { reason: describeImportFailure(file.error, t) })}
              </p>
            ) : file.backup ? (
              <>
                <p className="text-sm">
                  {t('importPlanBackupEntries', { total: file.backup.entryCount, existing: file.backup.existingCount })}
                </p>
                <p className="text-passive-0 text-xs">{t('importPlanBackupUndo')}</p>
                {file.backup.hasEncryption && (
                  <p className="text-passive-0 text-xs">{t('importPlanBackupEncrypted')}</p>
                )}
              </>
            ) : (
              <>
                <p className="text-sm">
                  {t('importPlanSummary', { created: file.entries.length, skipped: file.skipped.length, sameName })}
                </p>
                {file.entries.length === 0 && <p className="text-passive-0 text-xs">{t('importPlanNoItems')}</p>}
                <ul className="space-y-1">
                  {file.entries.slice(0, 40).map((entry, index) => (
                    <li key={index} className="flex flex-wrap gap-x-2 gap-y-1 text-sm">
                      <span className="text-passive-0">{typeLabel(entry.contentType)}</span>
                      <bdi className="break-all">{entry.title || t('importPlanUntitled')}</bdi>
                      {entry.sameName && <span className="text-warning">{t('importPlanNameMatch')}</span>}
                    </li>
                  ))}
                  {file.entries.length > 40 && (
                    <li className="text-xs">{t('importPlanMore', { count: file.entries.length - 40 })}</li>
                  )}
                </ul>
                {!!file.links?.length && (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-medium">
                      {t('importPlanLinks', { count: file.links.length })}
                    </summary>
                    <ul className="space-y-1 py-1">
                      {file.links.slice(0, 20).map((link, index) => (
                        <li key={index} className="break-all">
                          <bdi>{link.item || t('importPlanUntitled')}</bdi>
                          {' → '}
                          <bdi>{link.target || t('importPlanUntitled')}</bdi>
                          {' · '}
                          {typeLabel(link.targetType)}
                        </li>
                      ))}
                      {file.links.length > 20 && <li>{t('importPlanMore', { count: file.links.length - 20 })}</li>}
                    </ul>
                  </details>
                )}
                {file.skipped.length > 0 && (
                  <ul className="text-danger space-y-1 text-xs">
                    {file.skipped.slice(0, 10).map((entry, index) => (
                      <li key={index} className="break-all">
                        {t('importPlanSkipped', {
                          name: describeImportFailureName(entry, t),
                          reason: describeImportFailure(entry.error, t),
                        })}
                      </li>
                    ))}
                    {file.skipped.length > 10 && <li>{t('importPlanMore', { count: file.skipped.length - 10 })}</li>}
                  </ul>
                )}
              </>
            )}
          </div>
        )
      })}
    </section>
  )
}
