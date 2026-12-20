import { FunctionComponent, ReactNode, useCallback, useMemo, useState } from 'react'
import { FileItem } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import i18n, { type TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import type { WebApplication } from '@/Application/WebApplication'
import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { BulkFileFailure, BulkFileProgress, describeBulkFileError } from './bulkFileOperation'
import { fileDeletionCopy, fileDownloadCopy, sanitizeFileErrorDetail } from '@/Utils/FileErrorMessage'

type Props = {
  application: WebApplication
  selectedFiles: FileItem[]
  totalFileCount: number
  onSelectAll: () => void
  onClearSelection: () => void
  /**
   * Receives the files that genuinely completed, so the caller can drop them from
   * the selection and leave only the failures behind for a retry.
   */
  onFilesProcessed: (files: FileItem[]) => void
  /** Slot for selection-wide options that are not batched here (tags, vaults, archive). */
  moreActions?: ReactNode
}

const actionCopy = {
  download: { progress: 'bulkFilesDownloading', outcome: 'bulkFilesDownloaded' },
  delete: { progress: 'bulkFilesDeleting', outcome: 'bulkFilesDeleted' },
  protect: { progress: 'bulkFilesUpdatingProtection', outcome: 'bulkFilesProtected' },
  unprotect: { progress: 'bulkFilesUpdatingProtection', outcome: 'bulkFilesUnprotected' },
} as const

type BulkAction = keyof typeof actionCopy

type ActionSummary = {
  action: BulkAction
  succeededCount: number
  failures: BulkFileFailure[]
}

const buttonClass = 'border-border hover:bg-contrast rounded border px-2 py-1 text-sm disabled:opacity-50'

const outcomeText = ({ action, succeededCount, failures }: ActionSummary, t: TFunction<'files'>) =>
  t(actionCopy[action].outcome, { completed: succeededCount, total: succeededCount + failures.length })

function bulkFailureCopy(failure: BulkFileFailure, t: TFunction<'files'>) {
  if (failure.deletionFailure) {
    const { message, detail } = fileDeletionCopy(failure.deletionFailure, t)
    return { message, detail: detail ? t('fileDeletionServerDetail', { detail }) : undefined }
  }
  if (failure.downloadFailure) {
    return fileDownloadCopy(failure.downloadFailure.error, t)
  }
  if (failure.reason === 'unavailable') {
    return { message: t('bulkFilesUnavailable') }
  }
  if (failure.storageErrorKey) {
    return { message: t(failure.storageErrorKey) }
  }
  return { message: t('bulkFilesUnknownError'), detail: sanitizeFileErrorDetail(failure.message) }
}

const reportOutcome = (summary: ActionSummary) => {
  addLocalizedToast({ type: summary.failures.length === 0 ? ToastType.Success : ToastType.Error }, () => {
    const t = i18n.getFixedT(null, 'files')
    const outcome = outcomeText(summary, t)
    if (summary.failures.length === 0) {
      return { message: outcome }
    }
    const names = new Intl.ListFormat(i18n.resolvedLanguage, { type: 'unit' }).format(
      summary.failures.map((failure) => failure.name),
    )
    return { message: `${outcome} ${t('bulkFilesFailedList', { names })}` }
  })
}

/**
 * Standard Red Notes: the bulk management bar for the Files table.
 *
 * Every action here reports a per-file verdict. Nothing is ever announced as a
 * clean success while some of the selection silently failed — the failures are
 * listed by name with their reason and stay selected so a retry hits only them.
 */
const BulkFileActionBar: FunctionComponent<Props> = ({
  application,
  selectedFiles,
  totalFileCount,
  onSelectAll,
  onClearSelection,
  onFilesProcessed,
  moreActions,
}) => {
  const { t } = useTranslation('files')
  const [runningAction, setRunningAction] = useState<BulkAction>()
  const [progress, setProgress] = useState<BulkFileProgress>()
  const [summary, setSummary] = useState<ActionSummary>()

  const selectedCount = selectedFiles.length
  const allSelected = totalFileCount > 0 && selectedCount === totalFileCount
  const isRunning = runningAction !== undefined

  const anyProtected = useMemo(() => selectedFiles.some((file) => file.protected), [selectedFiles])
  const anyUnprotected = useMemo(() => selectedFiles.some((file) => !file.protected), [selectedFiles])

  const runAction = useCallback(
    async (
      action: BulkAction,
      targets: FileItem[],
      run: (onProgress: (progress: BulkFileProgress) => void) => Promise<{
        succeeded: FileItem[]
        failed: BulkFileFailure[]
      } | void>,
    ) => {
      setRunningAction(action)
      setSummary(undefined)
      setProgress({ completed: 0, total: targets.length })

      try {
        const result = await run(setProgress)
        if (!result) {
          // The action was declined or cancelled; leave the selection untouched.
          return
        }
        const summary = { action, succeededCount: result.succeeded.length, failures: result.failed }
        setSummary(summary)
        reportOutcome(summary)
        if (result.succeeded.length > 0) {
          // The bar unmounts once the selection empties, so the outcome is also
          // announced outside it — a completed batch must never pass silently.
          onFilesProcessed(result.succeeded)
        }
      } catch (error) {
        const failures = targets.map((file) => ({
          uuid: file.uuid,
          name: file.name,
          ...describeBulkFileError(error),
        }))
        const summary = { action, succeededCount: 0, failures }
        setSummary(summary)
        reportOutcome(summary)
      } finally {
        setRunningAction(undefined)
        setProgress(undefined)
      }
    },
    [onFilesProcessed],
  )

  const onDownload = useCallback(() => {
    void runAction('download', selectedFiles, (onProgress) =>
      application.filesController.downloadFiles(selectedFiles, { onProgress }),
    )
  }, [application, runAction, selectedFiles])

  const onDelete = useCallback(() => {
    void runAction('delete', selectedFiles, (onProgress) =>
      application.filesController.deleteFilesPermanently(selectedFiles, { onProgress }),
    )
  }, [application, runAction, selectedFiles])

  const onSetProtection = useCallback(
    (protect: boolean) => {
      const targets = selectedFiles.filter((file) => file.protected !== protect)
      void runAction(protect ? 'protect' : 'unprotect', targets, async () => {
        await application.filesController.setProtectionForFiles(protect, targets)
        // Protection is applied as one atomic local mutation, so reaching here
        // means every targeted file changed.
        return { succeeded: targets, failed: [] }
      })
    },
    [application, runAction, selectedFiles],
  )

  return (
    <section
      aria-label={t('bulkFilesRegion', { count: selectedCount })}
      className="border-border border-b px-4 py-2"
      data-testid="bulk-file-action-bar"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold" data-testid="bulk-selection-count">
          {t('bulkFilesSelected', { count: selectedCount })}
        </span>
        <button className={buttonClass} onClick={onSelectAll} disabled={isRunning || allSelected}>
          {t('bulkFilesSelectAll', { count: totalFileCount })}
        </button>
        <button className={buttonClass} onClick={onClearSelection} disabled={isRunning}>
          {t('common:clear')}
        </button>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button className={buttonClass} onClick={onDownload} disabled={isRunning}>
            <span className="flex items-center gap-1">
              <Icon type="download" size="medium" />
              {t('common:download')}
            </span>
          </button>
          {anyUnprotected && (
            <button className={buttonClass} onClick={() => onSetProtection(true)} disabled={isRunning}>
              <span className="flex items-center gap-1">
                <Icon type="lock" size="medium" />
                {t('common:protect')}
              </span>
            </button>
          )}
          {anyProtected && (
            <button className={buttonClass} onClick={() => onSetProtection(false)} disabled={isRunning}>
              <span className="flex items-center gap-1">
                <Icon type="lock" size="medium" />
                {t('common:unprotect')}
              </span>
            </button>
          )}
          <button
            className={classNames(buttonClass, 'text-danger border-danger')}
            onClick={onDelete}
            disabled={isRunning}
          >
            <span className="flex items-center gap-1">
              <Icon type="trash" size="medium" />
              {t('common:delete')}
            </span>
          </button>
          {moreActions}
        </div>
      </div>

      {progress && runningAction && (
        <div role="status" aria-live="polite" className="text-passive-1 mt-2 text-xs" data-testid="bulk-progress">
          {t(actionCopy[runningAction].progress, progress)}
        </div>
      )}

      {summary && (
        <div role="alert" className="mt-2 text-xs" data-testid="bulk-summary">
          {summary.failures.length === 0 ? (
            <span className="text-passive-1">{outcomeText(summary, t)}</span>
          ) : (
            <div className="text-danger">
              <div className="font-semibold" data-testid="bulk-failure-headline">
                {outcomeText(summary, t)} {t('bulkFilesFailedSelection', { count: summary.failures.length })}
              </div>
              <ul className="mt-1 list-disc pl-5">
                {summary.failures.map((failure) => {
                  const { message, detail } = bulkFailureCopy(failure, t)
                  return (
                    <li key={failure.uuid} data-testid="bulk-failure-item">
                      <bdi className="font-medium">{failure.name}</bdi> — <bdi>{message}</bdi>
                      {detail && (
                        <details>
                          <summary className="cursor-pointer">{t('fileTechnicalDetails')}</summary>
                          <bdi className="break-words">{detail}</bdi>
                        </details>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

export default BulkFileActionBar
