import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { SerializedLexicalNode } from 'lexical'
import {
  buildDiffHunks,
  buildSplitRows,
  changedTextRange,
  computeLineDiff,
} from '@/Components/RevisionHistoryModal/RevisionDiff'
import Icon from '@/Components/Icon/Icon'
import { reviewChangeKinds, type ReviewChange, type ReviewChangeKind } from './trackedChanges'

const statusLabels = {
  pending: 'trackedChangesPending',
  accepted: 'trackedChangesAccepted',
  rejected: 'trackedChangesRejected',
  merged: 'trackedChangesMerged',
} as const

const kindLabels = {
  text: 'trackedChangesText',
  formatting: 'trackedChangesFormatting',
  media: 'trackedChangesMedia',
  insertion: 'trackedChangesInsertion',
  deletion: 'trackedChangesDeletion',
  comments: 'trackedChangesComments',
} as const satisfies Record<ReviewChangeKind, string>

const actionClass =
  'border-border bg-default text-text hover:bg-contrast rounded border px-2 py-1 text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed'
const selectClass = 'border-border bg-default text-text w-full min-w-0 rounded border px-2 py-1 text-xs'

export type TrackedChangesPanelProps = {
  tracking: boolean
  locked: boolean
  editable: boolean
  canLock: boolean
  changes: readonly ReviewChange[]
  authorNames?: ReadonlyMap<string, string>
  onToggleTracking: () => void
  onToggleLock: () => void
  onClose: () => void
  onClearResolved?: () => void
  onAccept: (id: string) => void
  onReject: (id: string) => void
  onAcceptSelected?: (ids: string[]) => void
  onRejectSelected?: (ids: string[]) => void
  onAmend: (id: string, text: string) => void
  onMerge: (ids: string[]) => void
  getAmendableText?: (id: string) => string | undefined
  onLocate?: (id: string) => void
  error?: string
  commentActivity?: ReactNode
  options?: {
    kinds: readonly ReviewChangeKind[]
    excludedAuthorIds: readonly string[]
    authors: readonly { id: string; name: string }[]
    update: (config: { kinds: ReviewChangeKind[]; excludedAuthorIds: string[] }) => void
  }
}

/** Render text using text nodes only. Serialized URLs, style strings and embedded HTML stay out of the preview. */
function previewText(blocks: readonly SerializedLexicalNode[]) {
  let budget = 16_000
  let nodesToRead = 4_000
  const fragments: string[] = []
  const append = (value: string) => {
    const preview = value.slice(0, budget)
    fragments.push(preview)
    budget -= preview.length
  }
  const walk = (node: SerializedLexicalNode, depth: number) => {
    if (!node || budget <= 0 || nodesToRead-- <= 0 || depth > 48) {
      return
    }
    const serialized = node as SerializedLexicalNode & {
      text?: unknown
      altText?: unknown
      title?: unknown
      children?: SerializedLexicalNode[]
    }
    if (typeof serialized.text === 'string') {
      append(serialized.text)
    } else if (typeof serialized.altText === 'string' && serialized.altText) {
      append(serialized.altText)
    } else if (typeof serialized.title === 'string' && serialized.title) {
      append(serialized.title)
    }
    if (Array.isArray(serialized.children)) {
      for (const child of serialized.children) {
        if (budget <= 0 || nodesToRead <= 0) {
          break
        }
        walk(child, depth + 1)
      }
    }
    if (node.type === 'linebreak' || node.type === 'listitem' || node.type === 'tablerow') {
      append('\n')
    }
  }
  for (const [index, block] of blocks.entries()) {
    if (budget <= 0 || nodesToRead <= 0) {
      break
    }
    if (index > 0) {
      append('\n')
    }
    walk(block, 0)
  }
  return { text: fragments.join(''), clipped: budget <= 0 || nodesToRead <= 0 }
}

function Comparison({ change }: { change: ReviewChange }) {
  const { t } = useTranslation('editor')
  const [lines, truncated] = useMemo(() => {
    const before = previewText(change.before)
    const after = previewText(change.after)
    const lines = buildDiffHunks(computeLineDiff(before.text, after.text)).flatMap((hunk) => {
      const textByLine = new Map<(typeof hunk)[number], string>()
      for (const { left, right } of buildSplitRows(hunk)) {
        if (left && right && left !== right) {
          textByLine.set(left, right.text)
          textByLine.set(right, left.text)
        }
      }
      return hunk.map((line) => {
        const paired = textByLine.get(line)
        const range = paired === undefined ? undefined : changedTextRange(line.text, paired)
        return { ...line, range }
      })
    })
    return [lines.slice(0, 180), lines.length > 180 || before.clipped || after.clipped] as const
  }, [change])
  return (
    <section aria-label={t('trackedChangesComparison')} className="border-border bg-contrast rounded-md border p-2">
      <h3 className="mb-2 text-xs font-semibold">{t('trackedChangesComparison')}</h3>
      {lines.length === 0 ? (
        <p className="text-passive-1 text-xs">{t('trackedChangesNoTextDifference')}</p>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap gap-2 text-xs">
            <span className="text-danger">{t('trackedChangesRemovedText')}</span>
            <span className="text-success">{t('trackedChangesAddedText')}</span>
          </div>
          <ol className="border-border bg-default text-text max-h-60 overflow-auto rounded border font-mono text-xs">
            {lines.map((line, index) => (
              <li
                key={index}
                className={
                  'flex gap-2 px-2 py-0.5 ' +
                  (line.type === 'added'
                    ? 'bg-success/10 text-success'
                    : line.type === 'removed'
                      ? 'bg-danger/10 text-danger'
                      : '')
                }
              >
                <span aria-hidden="true" className="select-none">
                  {line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' '}
                </span>
                {line.type !== 'context' && (
                  <span className="sr-only">
                    {t(line.type === 'added' ? 'trackedChangesAddedText' : 'trackedChangesRemovedText')}
                  </span>
                )}
                <span dir="auto" className="min-w-0 break-words whitespace-pre-wrap">
                  {line.range ? (
                    <>
                      {line.text.slice(0, line.range[0])}
                      <strong className="underline">{line.text.slice(...line.range)}</strong>
                      {line.text.slice(line.range[1])}
                    </>
                  ) : (
                    line.text || '\u00a0'
                  )}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      {truncated && <p className="text-passive-1 mt-2 text-xs">{t('trackedChangesPreviewTruncated')}</p>}
    </section>
  )
}

function TrackingOptions({ options }: { options: NonNullable<TrackedChangesPanelProps['options']> }) {
  const { t } = useTranslation('editor')
  const toggleKind = (kind: ReviewChangeKind) => {
    const kinds = options.kinds.includes(kind)
      ? options.kinds.filter((value) => value !== kind)
      : [...options.kinds, kind]
    options.update({ kinds, excludedAuthorIds: [...options.excludedAuthorIds] })
  }
  const toggleAuthor = (id: string) => {
    const excludedAuthorIds = options.excludedAuthorIds.includes(id)
      ? options.excludedAuthorIds.filter((value) => value !== id)
      : [...options.excludedAuthorIds, id]
    options.update({ kinds: [...options.kinds], excludedAuthorIds })
  }
  return (
    <details className="border-border rounded border p-2 text-xs">
      <summary className="cursor-pointer font-medium">{t('trackedChangesOptions')}</summary>
      <fieldset className="mt-2 grid grid-cols-2 gap-2">
        <legend className="text-passive-1 mb-1">{t('trackedChangesCategories')}</legend>
        {(Object.keys(kindLabels) as ReviewChangeKind[]).map((kind) => (
          <label key={kind} className="flex items-center gap-1.5">
            <input type="checkbox" checked={options.kinds.includes(kind)} onChange={() => toggleKind(kind)} />
            {t(kindLabels[kind])}
          </label>
        ))}
      </fieldset>
      {options.authors.length > 0 && (
        <fieldset className="mt-3 flex flex-col gap-1.5">
          <legend className="text-passive-1 mb-1">{t('trackedChangesTrackedAuthors')}</legend>
          {options.authors.map((author) => (
            <label key={author.id} className="flex min-w-0 items-center gap-1.5">
              <input
                type="checkbox"
                checked={!options.excludedAuthorIds.includes(author.id)}
                onChange={() => toggleAuthor(author.id)}
              />
              <span dir="auto" className="min-w-0 break-words">
                {author.name || t('trackedChangesUnknownAuthor')}
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </details>
  )
}

export function TrackedChangesPanel({
  tracking,
  locked,
  editable,
  canLock,
  changes,
  authorNames,
  onToggleTracking,
  onToggleLock,
  onClose,
  onClearResolved,
  onAccept,
  onReject,
  onAcceptSelected,
  onRejectSelected,
  onAmend,
  onMerge,
  getAmendableText,
  onLocate,
  error,
  options,
  commentActivity,
}: TrackedChangesPanelProps) {
  const { t, i18n } = useTranslation('editor')
  const [status, setStatus] = useState<'all' | ReviewChange['status']>('pending')
  const [author, setAuthor] = useState('')
  const [activeId, setActiveId] = useState<string>()
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const [amendment, setAmendment] = useState<{ id: string; original: string; text: string }>()
  const closeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeButton.current?.focus()
  }, [])
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }),
    [i18n.resolvedLanguage],
  )
  const authors = useMemo(
    () => [...new Map(changes.map(({ author }) => [author.id, authorNames?.get(author.id) || author.name]))],
    [authorNames, changes],
  )
  const visible = useMemo(
    () =>
      changes
        .filter((change) => (status === 'all' || change.status === status) && (!author || change.author.id === author))
        .sort((left, right) => right.timestamp - left.timestamp),
    [changes, status, author],
  )
  const active = visible.find((change) => change.id === activeId) ?? visible[0]
  const activeIndex = active ? visible.indexOf(active) : -1
  const pending = changes.filter((change) => change.status === 'pending').length
  const visiblePending = visible.filter((change) => change.status === 'pending')
  const selection = visible
    .filter((change) => change.status === 'pending' && selected.has(change.id))
    .map((change) => change.id)
  const amendableText = active?.status === 'pending' ? getAmendableText?.(active.id) : undefined
  const activeAmendment = amendment?.id === active?.id && amendment?.original === amendableText ? amendment : undefined
  const toggleSelected = (id: string) => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }
  const select = (id: string) => {
    setActiveId(id)
    setAmendment(undefined)
  }

  return (
    <aside
      aria-label={t('trackedChanges')}
      className="border-border bg-default text-text flex h-full max-h-full w-full max-w-full shrink-0 flex-col overflow-hidden border-s sm:w-80"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <header className="border-border flex items-center justify-between gap-2 border-b p-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold">{t('trackedChanges')}</h2>
          <p className="text-passive-1 mt-0.5 text-xs" role="status">
            {t('trackedChangesPendingCount', { count: pending })}
          </p>
        </div>
        <button
          ref={closeButton}
          type="button"
          className={actionClass}
          aria-label={t('trackedChangesClose')}
          onClick={onClose}
        >
          <Icon type="close" size="small" aria-hidden="true" />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={actionClass}
            aria-pressed={tracking}
            disabled={!editable || locked}
            onClick={onToggleTracking}
          >
            {t(tracking ? 'trackedChangesOn' : 'trackedChangesOff')}
          </button>
          {canLock && (
            <button
              type="button"
              className={actionClass}
              aria-pressed={locked}
              disabled={!editable}
              onClick={onToggleLock}
            >
              {t(locked ? 'trackedChangesUnlock' : 'trackedChangesLock')}
            </button>
          )}
        </div>
        {locked && <p className="text-passive-1 text-xs">{t('trackedChangesLocalLockHelp')}</p>}
        {error && (
          <p role="alert" className="text-danger text-xs">
            {error}
          </p>
        )}
        {editable && options && <TrackingOptions options={options} />}
        {commentActivity}
        {canLock && onClearResolved && changes.some((change) => change.status !== 'pending') && (
          <button type="button" className={actionClass} onClick={onClearResolved}>
            {t('trackedChangesClearResolved')}
          </button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            {t('trackedChangesStatusFilter')}
            <select
              className={selectClass}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as typeof status)
                setSelected(new Set())
              }}
            >
              <option value="all">{t('trackedChangesAllStatuses')}</option>
              {(Object.keys(statusLabels) as ReviewChange['status'][]).map((value) => (
                <option key={value} value={value}>
                  {t(statusLabels[value])}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs">
            {t('trackedChangesAuthorFilter')}
            <select
              className={selectClass}
              value={author}
              onChange={(event) => {
                setAuthor(event.target.value)
                setSelected(new Set())
              }}
            >
              <option value="">{t('trackedChangesAllAuthors')}</option>
              {authors.map(([id, name]) => (
                <option key={id} value={id}>
                  {name || t('trackedChangesUnknownAuthor')}
                </option>
              ))}
            </select>
          </label>
        </div>
        {active ? (
          <>
            <div className="flex flex-wrap items-center gap-1">
              {editable && visiblePending.length > 1 && (
                <button
                  type="button"
                  className={actionClass}
                  aria-pressed={selection.length === visiblePending.length}
                  onClick={() =>
                    setSelected(
                      new Set(selection.length === visiblePending.length ? [] : visiblePending.map(({ id }) => id)),
                    )
                  }
                >
                  {t('trackedChangesSelectVisible')}
                </button>
              )}
              <button
                type="button"
                className={actionClass}
                disabled={activeIndex <= 0}
                onClick={() => select(visible[activeIndex - 1].id)}
              >
                {t('trackedChangesPrevious')}
              </button>
              <span className="text-passive-1 px-1 text-xs">
                {t('trackedChangesPosition', { position: activeIndex + 1, total: visible.length })}
              </span>
              <button
                type="button"
                className={actionClass}
                disabled={activeIndex >= visible.length - 1}
                onClick={() => select(visible[activeIndex + 1].id)}
              >
                {t('trackedChangesNext')}
              </button>
              {onLocate && (
                <button type="button" className={actionClass} onClick={() => onLocate(active.id)}>
                  {t('trackedChangesLocate')}
                </button>
              )}
            </div>
            <ul
              aria-label={t('trackedChangesResults')}
              className="border-border max-h-52 shrink-0 divide-y overflow-y-auto rounded border"
            >
              {visible.map((change, index) => {
                const date = new Date(change.timestamp)
                const validDate = Number.isFinite(date.getTime())
                return (
                  <li className="border-border flex items-center gap-1 px-2" key={change.id}>
                    {editable && change.status === 'pending' && (
                      <input
                        type="checkbox"
                        aria-label={t('trackedChangesSelectChange', { number: index + 1 })}
                        checked={selected.has(change.id)}
                        onChange={() => toggleSelected(change.id)}
                      />
                    )}
                    <button
                      type="button"
                      aria-current={change.id === active.id || undefined}
                      className={`hover:bg-contrast min-w-0 flex-1 rounded px-2 py-1.5 text-start text-xs ${change.id === active.id ? 'bg-contrast' : ''}`}
                      onClick={() => select(change.id)}
                    >
                      <span dir="auto" className="block truncate font-medium">
                        {authorNames?.get(change.author.id) || change.author.name || t('trackedChangesUnknownAuthor')}
                      </span>
                      <span className="text-passive-1 flex flex-wrap gap-x-2">
                        <span>{t(statusLabels[change.status])}</span>
                        {validDate && <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            {editable && selection.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {onAcceptSelected && (
                  <button type="button" className={actionClass} onClick={() => onAcceptSelected(selection)}>
                    {t('trackedChangesAcceptSelected')}
                  </button>
                )}
                {onRejectSelected && (
                  <button type="button" className={actionClass} onClick={() => onRejectSelected(selection)}>
                    {t('trackedChangesRejectSelected')}
                  </button>
                )}
                <button
                  type="button"
                  className={actionClass}
                  disabled={selection.length < 2}
                  onClick={() => onMerge(selection)}
                >
                  {t('trackedChangesMergeSelected', { count: selection.length })}
                </button>
              </div>
            )}
            <div className="flex flex-wrap gap-1" aria-label={t('trackedChangesCategories')}>
              {reviewChangeKinds(active).map((kind) => (
                <span key={kind} className="bg-contrast text-passive-1 rounded px-1.5 py-0.5 text-xs">
                  {t(kindLabels[kind])}
                </span>
              ))}
            </div>
            <Comparison change={active} />
            {editable && active.status === 'pending' && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={actionClass} onClick={() => onAccept(active.id)}>
                  {t('trackedChangesAccept')}
                </button>
                <button type="button" className={actionClass} onClick={() => onReject(active.id)}>
                  {t('trackedChangesReject')}
                </button>
                {amendableText !== undefined && !activeAmendment && (
                  <button
                    type="button"
                    className={actionClass}
                    onClick={() => setAmendment({ id: active.id, original: amendableText, text: amendableText })}
                  >
                    {t('trackedChangesAmend')}
                  </button>
                )}
              </div>
            )}
            {editable && activeAmendment && (
              <form
                className="flex flex-col gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (activeAmendment.text !== activeAmendment.original) {
                    onAmend(activeAmendment.id, activeAmendment.text)
                  }
                }}
              >
                <label className="flex flex-col gap-1 text-xs">
                  {t('trackedChangesAmendText')}
                  <input
                    type="text"
                    className={selectClass}
                    dir="auto"
                    value={activeAmendment.text}
                    onChange={(event) => {
                      setAmendment({ ...activeAmendment, text: event.target.value })
                    }}
                  />
                </label>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className={actionClass}
                    disabled={activeAmendment.text === activeAmendment.original}
                  >
                    {t('trackedChangesApplyAmendment')}
                  </button>
                  <button type="button" className={actionClass} onClick={() => setAmendment(undefined)}>
                    {t('trackedChangesCancel')}
                  </button>
                </div>
              </form>
            )}
          </>
        ) : (
          <p className="text-passive-1 text-xs">
            {t(changes.length ? 'trackedChangesNoResults' : 'trackedChangesEmpty')}
          </p>
        )}
      </div>
    </aside>
  )
}
