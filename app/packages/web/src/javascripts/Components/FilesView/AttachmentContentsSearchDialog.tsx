import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApplicationEvent, ContentType, FileItem, FolderContentType, VaultLockServiceEvent } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { FileItemActionType } from '../AttachedFilesPopover/PopoverFileItemAction'
import Modal from '../Modal/Modal'
import ModalOverlay from '../Modal/ModalOverlay'
import {
  currentSearchFile,
  MAX_ATTACHMENT_SEARCH_QUERY,
  searchAttachmentContents,
  type AttachmentMatch,
  type AttachmentSearchReport,
} from './attachmentContentsSearch'

export default function AttachmentContentsSearchDialog({
  application,
  files,
  initialQuery,
  close,
}: {
  application: WebApplication
  files: FileItem[]
  initialQuery: string
  close: () => void
}) {
  const { t } = useTranslation(['files', 'common'])
  const [query, setQuery] = useState(initialQuery.slice(0, MAX_ATTACHMENT_SEARCH_QUERY))
  const [report, setReport] = useState<AttachmentSearchReport>()
  const [progress, setProgress] = useState<{ completed: number; total: number }>()
  const [openFailed, setOpenFailed] = useState(false)
  const request = useRef<AbortController | null>(null)

  const clear = useCallback(() => {
    request.current?.abort()
    request.current = null
    setProgress(undefined)
    setReport(undefined)
    setOpenFailed(false)
  }, [])

  useEffect(() => {
    const disposeApplication = application.addEventObserver(async (event) => {
      if (
        event === ApplicationEvent.UnprotectedSessionExpired ||
        event === ApplicationEvent.PreparingForSignOut ||
        event === ApplicationEvent.SignedOut ||
        event === ApplicationEvent.KeyStatusChanged ||
        event === ApplicationEvent.ApplicationStageChanged
      ) {
        clear()
      }
    })
    const disposeLocks = application.vaultLocks.addEventObserver((event) => {
      if (event === VaultLockServiceEvent.VaultLocked) {
        clear()
      }
    })
    const removeInaccessibleResults = () => {
      setReport((previous) => {
        if (!previous) {
          return previous
        }
        const matches = previous.matches.filter(({ fileUuid, remoteIdentifier }) =>
          currentSearchFile(application, fileUuid, remoteIdentifier),
        )
        return matches.length === previous.matches.length ? previous : { ...previous, matches }
      })
    }
    const disposeVaults = application.items.streamItems(ContentType.TYPES.VaultListing, removeInaccessibleResults)
    const disposeFolders = application.items.streamItems(FolderContentType, removeInaccessibleResults)
    const disposeFiles = application.items.streamItems(ContentType.TYPES.File, removeInaccessibleResults)
    return () => {
      disposeApplication()
      disposeLocks()
      disposeVaults()
      disposeFolders()
      disposeFiles()
      request.current?.abort()
    }
  }, [application, clear])

  function search() {
    const phrase = query.trim()
    if (!phrase || request.current) {
      return
    }
    const controller = new AbortController()
    request.current = controller
    setReport(undefined)
    setOpenFailed(false)
    setProgress({ completed: 0, total: 0 })
    void searchAttachmentContents(application, files, phrase, controller.signal, (completed, total) => {
      if (!controller.signal.aborted) {
        setProgress({ completed, total })
      }
    })
      .then((result) => {
        if (!controller.signal.aborted) {
          setReport({
            ...result,
            matches: result.matches.filter(({ fileUuid, remoteIdentifier }) =>
              currentSearchFile(application, fileUuid, remoteIdentifier),
            ),
          })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setReport({ matches: [], searched: 0, skipped: 0, limited: true })
        }
      })
      .finally(() => {
        if (request.current === controller) {
          request.current = null
          setProgress(undefined)
        }
      })
  }

  async function openMatch(match: AttachmentMatch) {
    const file = currentSearchFile(application, match.fileUuid, match.remoteIdentifier)
    if (file) {
      try {
        const result = await application.filesController.handleFileAction({
          type: FileItemActionType.PreviewFile,
          payload: { file, pdfTarget: match.page ? { page: match.page, quote: match.snippet.match } : undefined },
        })
        if (result.didHandleAction) {
          close()
          return
        }
      } catch {
        // A removed or relocked file must never open from a stale search result.
      }
    }
    setOpenFailed(true)
  }

  const results = report?.matches.flatMap((match) => {
    const file = currentSearchFile(application, match.fileUuid, match.remoteIdentifier)
    return file ? [{ match, file }] : []
  })

  return (
    <ModalOverlay isOpen close={close} aria-label={t('searchAttachmentContents')}>
      <Modal
        title={t('searchAttachmentContents')}
        close={close}
        actions={[
          { label: t('common:close'), type: 'cancel', onClick: close },
          {
            label: progress ? t('attachmentSearchStop') : t('attachmentSearchSubmit'),
            type: 'primary',
            disabled: !progress && !query.trim(),
            onClick: progress ? clear : search,
          },
        ]}
      >
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4">
          <label className="text-text flex flex-col gap-1 text-sm">
            {t('attachmentSearchQuery')}
            <input
              type="search"
              maxLength={MAX_ATTACHMENT_SEARCH_QUERY}
              value={query}
              disabled={Boolean(progress)}
              className="border-border bg-default text-text rounded border px-3 py-2"
              onChange={(event) => {
                clear()
                setQuery(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  search()
                }
              }}
            />
          </label>
          <p className="text-passive-1 text-xs">{t('attachmentSearchScope')}</p>
          {progress && (
            <p className="text-passive-1 text-sm" role="status">
              {progress.total > 0
                ? t('attachmentSearchProgress', { completed: progress.completed, total: progress.total })
                : t('attachmentSearchStarting')}
            </p>
          )}
          {report && results && (
            <>
              <p className="text-passive-1 text-sm" role="status">
                {results.length
                  ? t('attachmentSearchSummary', { count: results.length, searched: report.searched })
                  : t('attachmentSearchNoMatches', { searched: report.searched })}
              </p>
              {(report.skipped > 0 || report.limited) && (
                <p className="text-passive-1 text-xs">{t('attachmentSearchLimits')}</p>
              )}
              {results.length > 0 && (
                <ul
                  className="divide-border max-h-[45vh] divide-y overflow-y-auto"
                  aria-label={t('attachmentSearchResults')}
                >
                  {results.map(({ match, file }) => (
                    <li key={JSON.stringify([file.uuid, match.page])}>
                      <button
                        type="button"
                        className="hover:bg-contrast flex w-full flex-col gap-1 rounded px-2 py-2 text-start"
                        onClick={() => void openMatch(match)}
                      >
                        <span className="flex flex-wrap gap-2 text-sm font-medium">
                          <bdi>{file.name}</bdi>
                          {match.page && (
                            <span className="text-passive-1">{t('attachmentSearchPage', { page: match.page })}</span>
                          )}
                        </span>
                        <bdi className="text-passive-1 block text-xs break-words">
                          {match.snippet.before}
                          <mark className="bg-warning/20 text-text">{match.snippet.match}</mark>
                          {match.snippet.after}
                        </bdi>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {openFailed && (
            <p role="alert" className="text-danger text-sm">
              {t('attachmentSearchUnavailable')}
            </p>
          )}
        </div>
      </Modal>
    </ModalOverlay>
  )
}
