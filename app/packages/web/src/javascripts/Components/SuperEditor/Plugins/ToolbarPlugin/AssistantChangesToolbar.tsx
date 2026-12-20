import {
  getMcpChanges,
  acceptAssistantChange,
  AssistantChangeRecord,
  dismissAssistantChange,
  undoAssistantChange,
} from '@/Assistant/assistantChangeLedger'
import { useAssistantChangeLedger } from '@/Assistant/useAssistantChangeLedger'
import {
  assistantChangeActionErrorKey,
  type AssistantChangeActionErrorKey,
} from '@/Assistant/assistantChangeActionError'
import { assistantReviewOperation } from '@/Assistant/assistantReviewOperation'
import { ASSISTANT_DIFF_TRUNCATION_MARKER } from '@/Assistant/assistantNoteChanges'
import { useApplication } from '@/Components/ApplicationProvider'
import Icon from '@/Components/Icon/Icon'
import Popover from '@/Components/Popover/Popover'
import { classNames } from '@standardrednotes/snjs'
import { ToolbarItem } from '@ariakit/react'
import { LexicalEditor } from 'lexical'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { jumpToAssistantChange } from '../AssistantChangeDecorationsPlugin'
import { superEditorPortalTarget } from '../../ownSuperEditorElements'

type ActionName = 'accept' | 'dismiss' | 'undo'

type ActionError = {
  changeId: string
  key: AssistantChangeActionErrorKey | 'assistantReviewDeletedOnly' | 'assistantReviewTargetMoved'
  reviewSuggested: boolean
}

const actionClassName =
  'border-border hover:bg-contrast focus-visible:border-info rounded border px-2 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40'

function Diff({ record }: { record: AssistantChangeRecord }) {
  const { t, i18n } = useTranslation('editor')
  const number = new Intl.NumberFormat(i18n.resolvedLanguage ?? i18n.language)
  if (!record.undo.patch) {
    return <p className="text-passive-1 mt-2 text-xs">{t('assistantReviewNoDiff')}</p>
  }
  const title = record.undo.after.title || record.undo.before.title || t('assistantUntitledNote')

  return (
    <details className="mt-2">
      <summary className="text-passive-0 cursor-pointer text-xs font-medium select-none">
        {t('assistantReviewDiff')} · <bdi className="text-success">+{number.format(record.undo.addedLines)}</bdi>{' '}
        <bdi className="text-danger">−{number.format(record.undo.removedLines)}</bdi>
      </summary>
      <pre
        className="border-border bg-default mt-1 max-h-64 overflow-auto rounded border p-2 font-mono text-[11px] leading-4"
        aria-label={t('assistantReviewDiffTitle', { title })}
        dir="ltr"
      >
        {record.undo.patch.split('\n').map((line, index) => (
          <span
            key={`${index}-${line.slice(0, 24)}`}
            className={classNames(
              'block min-w-max whitespace-pre',
              line.startsWith('+') && !line.startsWith('+++') && 'bg-success/10 text-success',
              line.startsWith('-') && !line.startsWith('---') && 'bg-danger/10 text-danger',
              line.startsWith('@@') && 'text-info',
              (line.startsWith('diff --git') || line.startsWith('---') || line.startsWith('+++')) &&
                'text-passive-0 font-semibold',
            )}
          >
            {record.undo.truncated && line === ASSISTANT_DIFF_TRUNCATION_MARKER ? (
              <bdi>{t('assistantReviewFragmentTruncated')}</bdi>
            ) : (
              line || ' '
            )}
          </span>
        ))}
      </pre>
    </details>
  )
}

function OperationFragments({ record }: { record: AssistantChangeRecord }) {
  const { t } = useTranslation('editor')
  return (
    <details className="mt-2">
      <summary className="text-passive-0 cursor-pointer text-xs font-medium select-none">
        {t('trackedChangesComparison')}
      </summary>
      <div className="mt-1 space-y-2">
        {record.operations.map((operation) => (
          <section className="border-border rounded border p-2" key={operation.operationId}>
            <div className="text-xs font-semibold">
              {assistantReviewOperation(operation, (key, values) => t(key, { ...values }))}
            </div>
            <div className="mt-1 grid grid-cols-1 gap-1.5 md:grid-cols-2">
              <div>
                <div className="text-passive-1 text-[10px] font-semibold tracking-wide uppercase">
                  {t('assistantReviewBefore')}
                </div>
                <pre
                  dir="auto"
                  className="bg-default mt-0.5 max-h-28 overflow-auto rounded p-1.5 text-[10px] whitespace-pre-wrap"
                >
                  {operation.beforeFragment ?? t('assistantReviewNotPresent')}
                </pre>
              </div>
              <div>
                <div className="text-passive-1 text-[10px] font-semibold tracking-wide uppercase">
                  {t('assistantReviewAfter')}
                </div>
                <pre
                  dir="auto"
                  className="bg-default mt-0.5 max-h-28 overflow-auto rounded p-1.5 text-[10px] whitespace-pre-wrap"
                >
                  {operation.deleted
                    ? t('assistantReviewDeletedFragment')
                    : (operation.afterFragment ?? t('assistantReviewNotPresent'))}
                </pre>
              </div>
            </div>
            {operation.truncated && (
              <div className="text-passive-1 mt-1 text-[10px]">{t('assistantReviewFragmentTruncated')}</div>
            )}
          </section>
        ))}
      </div>
    </details>
  )
}

export function AssistantChangesToolbar({ noteUuid, editor }: { noteUuid?: string; editor?: LexicalEditor }) {
  const application = useApplication()
  const { t, i18n } = useTranslation('editor')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const { authorized, note, records } = useAssistantChangeLedger(noteUuid)
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<{ changeId: string; action: ActionName }>()
  const [actionError, setActionError] = useState<ActionError>()
  const anchorRef = useRef<HTMLButtonElement>(null)

  const runAction = useCallback(
    async (record: AssistantChangeRecord, action: ActionName): Promise<void> => {
      if (!noteUuid || pending) {
        return
      }
      setPending({ changeId: record.changeId, action })
      setActionError(undefined)
      try {
        if (action === 'accept') {
          await acceptAssistantChange(application, noteUuid, record.changeId)
        } else if (action === 'dismiss') {
          await dismissAssistantChange(application, noteUuid, record.changeId)
        } else {
          await undoAssistantChange(application, noteUuid, record.changeId)
        }
      } catch (error) {
        setActionError({
          changeId: record.changeId,
          key: assistantChangeActionErrorKey(error),
          reviewSuggested: action === 'undo',
        })
      } finally {
        setPending(undefined)
      }
    },
    [application, noteUuid, pending],
  )

  const jump = useCallback(
    (record: AssistantChangeRecord): void => {
      setActionError(undefined)
      if (editor && !jumpToAssistantChange(editor, record, note)) {
        setActionError({
          changeId: record.changeId,
          key: record.operations.every((operation) => operation.deleted)
            ? 'assistantReviewDeletedOnly'
            : 'assistantReviewTargetMoved',
          reviewSuggested: false,
        })
      }
    },
    [editor, note],
  )

  if (!noteUuid || !authorized) {
    return null
  }

  const mcpChanges = note ? getMcpChanges(note) : []
  const count = records.length + mcpChanges.length
  if (!editor && !count) return null
  const Trigger = editor ? ToolbarItem : 'button'
  const title = t('assistantReviewTitle')
  const buttonTitle = t('assistantReviewCount', { count })
  const number = new Intl.NumberFormat(locale)

  return (
    <>
      <Trigger
        ref={anchorRef}
        type="button"
        className="hover:bg-passive-4 focus-visible:bg-passive-4 flex flex-shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus:outline-none"
        aria-label={buttonTitle}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={title}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon type="sparkle" size="custom" className="super-toolbar-icon" />
        <span className="whitespace-nowrap">{buttonTitle}</span>
      </Trigger>
      <Popover
        title={title}
        anchorElement={anchorRef}
        open={open}
        togglePopover={() => setOpen((value) => !value)}
        side="bottom"
        align="end"
        className="max-h-[70vh] overflow-y-auto p-3"
        containerClassName="md:!w-[40rem] md:!max-w-2xl"
        // Clamp against THIS note's own Super editor, walked up from its own Lexical root.
        // Left unset, the popover is positioned against the whole document instead, so with
        // more than one note open it is sized and flipped against the wrong box.
        documentElement={editor ? superEditorPortalTarget(editor.getRootElement()) : undefined}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">{title}</h2>
            <p className="text-passive-1 text-xs">{t('assistantReviewEncrypted')}</p>
          </div>
          <span className="bg-contrast rounded-full px-2 py-0.5 text-xs font-semibold">{number.format(count)}</span>
        </div>

        {count === 0 ? (
          <p className="text-passive-1 border-border rounded border border-dashed p-3 text-sm">
            {t('assistantReviewEmpty')}
          </p>
        ) : (
          <ol className="space-y-2">
            {[...records, ...mcpChanges]
              .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
              .map((record) => {
                if ('tool' in record)
                  return (
                    <li className="border-border bg-contrast rounded border p-2.5" key={'mcp:' + record.id}>
                      <div className="text-sm font-semibold" dir="auto">
                        {record.changeTitle}
                      </div>
                      <div className="text-passive-1 text-[11px]">
                        MCP · {record.tool} · {new Date(record.createdAt).toLocaleString(locale)}
                      </div>
                    </li>
                  )
                const isPending = pending?.changeId === record.changeId
                const error = actionError?.changeId === record.changeId ? actionError : undefined
                return (
                  <li className="border-border bg-contrast rounded border p-2.5" key={record.changeId}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold">
                          {record.changeTitle || t('assistantReviewOperations', { count: record.operations.length })}
                        </div>
                        <div className="text-passive-1 text-[11px]">
                          {new Date(record.createdAt).toLocaleString(locale)} ·{' '}
                          {t(`assistantReviewStatus_${record.status}`)}
                        </div>
                      </div>
                      {editor && (
                        <button type="button" className={actionClassName} onClick={() => jump(record)}>
                          {t('assistantReviewJump')}
                        </button>
                      )}
                    </div>

                    <ul className="mt-2 list-disc space-y-0.5 ps-4 text-xs">
                      {record.operations.map((operation) => (
                        <li key={operation.operationId}>{operation.summary}</li>
                      ))}
                    </ul>

                    <OperationFragments record={record} />
                    <Diff record={record} />

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {record.status === 'applied' && (
                        <>
                          <button
                            type="button"
                            className={actionClassName}
                            disabled={Boolean(pending)}
                            onClick={() => void runAction(record, 'accept')}
                          >
                            {t('assistantReviewAccept')}
                          </button>
                          <button
                            type="button"
                            className={actionClassName}
                            disabled={Boolean(pending)}
                            onClick={() => void runAction(record, 'dismiss')}
                          >
                            {t('assistantReviewDismiss')}
                          </button>
                        </>
                      )}
                      {record.status !== 'undone' && (
                        <button
                          type="button"
                          className={actionClassName}
                          disabled={Boolean(pending)}
                          onClick={() => void runAction(record, 'undo')}
                        >
                          {t('undo')}
                        </button>
                      )}
                      {isPending && (
                        <span className="text-passive-1 text-xs" role="status">
                          {t(pending.action === 'undo' ? 'assistantReviewUndoing' : 'assistantReviewSaving')}
                        </span>
                      )}
                    </div>

                    {error && (
                      <div className="text-danger mt-2 text-xs" role="alert">
                        <p>{t(error.key)}</p>
                        {editor && error.reviewSuggested && (
                          <button
                            type="button"
                            className="border-danger mt-1 rounded border px-2 py-1 font-medium"
                            onClick={() => jump(record)}
                          >
                            {t('assistantReviewCurrentNote')}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
          </ol>
        )}
      </Popover>
    </>
  )
}

export default AssistantChangesToolbar
