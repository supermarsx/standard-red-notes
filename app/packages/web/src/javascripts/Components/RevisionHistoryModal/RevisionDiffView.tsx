import { NoteContent, NoteType, classNames } from '@standardrednotes/snjs'
import { CSSProperties, FunctionComponent, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  buildDiffHunks,
  buildSplitRows,
  changedTextRange,
  computeDiffStats,
  computeLineDiff,
  DiffLine,
  getDiffableTextFromContent,
} from './RevisionDiff'

type DiffViewMode = 'unified' | 'split'
type Highlight = ReturnType<typeof changedTextRange>
const ROWS_PER_PAGE = 1000

type Props = {
  /** The older revision's content (rendered as the "removed"/left side). */
  oldContent: NoteContent
  /** The newer revision (or current note) content (the "added"/right side). */
  newContent: NoteContent
  oldLabel: string
  newLabel: string
}

/**
 * Theme-adaptive subtle backgrounds. We blend the semantic stylekit colors with
 * the editor background using color-mix so additions/removals read correctly in
 * both light and dark themes without hardcoding any color values.
 */
const ADDED_BACKGROUND: CSSProperties = {
  backgroundColor: 'color-mix(in srgb, var(--sn-stylekit-success-color) 16%, transparent)',
}
const REMOVED_BACKGROUND: CSSProperties = {
  backgroundColor: 'color-mix(in srgb, var(--sn-stylekit-danger-color) 16%, transparent)',
}

const lineBackgroundStyle = (type: DiffLine['type']): CSSProperties | undefined => {
  switch (type) {
    case 'added':
      return ADDED_BACKGROUND
    case 'removed':
      return REMOVED_BACKGROUND
    default:
      return undefined
  }
}

const lineTextColor = (type: DiffLine['type']): string => {
  switch (type) {
    case 'added':
      return 'text-success'
    case 'removed':
      return 'text-danger'
    default:
      return 'text-foreground'
  }
}

const lineSign = (type: DiffLine['type']): string => {
  switch (type) {
    case 'added':
      return '+'
    case 'removed':
      return '-'
    default:
      return ' '
  }
}

function LineText({ line, highlight }: { line: DiffLine; highlight?: Highlight }) {
  const [start, end] = highlight ?? [0, 0]
  return (
    <span dir="auto" className={classNames('min-w-0 break-words whitespace-pre-wrap', lineTextColor(line.type))}>
      {start < end ? (
        <>
          {line.text.slice(0, start)}
          <mark
            className="rounded-sm bg-transparent text-inherit underline decoration-2 underline-offset-2"
            style={lineBackgroundStyle(line.type)}
          >
            {line.text.slice(start, end)}
          </mark>
          {line.text.slice(end)}
        </>
      ) : (
        line.text || ' '
      )}
    </span>
  )
}

const SplitCell: FunctionComponent<{ line: DiffLine | null; side: 'old' | 'new'; highlight?: Highlight }> = ({
  line,
  side,
  highlight,
}) => {
  if (!line) {
    return (
      <td className="border-border bg-passive-5 border-r align-top">
        <div>&nbsp;</div>
      </td>
    )
  }

  const number = side === 'old' ? line.oldNumber : line.newNumber

  return (
    <td className="border-border border-r align-top" style={lineBackgroundStyle(line.type)}>
      <div className="flex">
        <span className="border-border text-passive-1 inline-block w-10 flex-shrink-0 border-r px-2 text-right select-none">
          {number ?? ''}
        </span>
        <span className={classNames('w-4 flex-shrink-0 text-center select-none', lineTextColor(line.type))}>
          {lineSign(line.type)}
        </span>
        <LineText line={line} highlight={highlight} />
      </div>
    </td>
  )
}

const RevisionDiffView: FunctionComponent<Props> = ({ oldContent, newContent, oldLabel, newLabel }) => {
  const { t } = useTranslation('notes')
  const [viewMode, setViewMode] = useState<DiffViewMode>('split')
  const [showUnchanged, setShowUnchanged] = useState(false)
  const [visibleRows, setVisibleRows] = useState(ROWS_PER_PAGE)

  const diffLines = useMemo(() => {
    const oldText = getDiffableTextFromContent(oldContent)
    const newText = getDiffableTextFromContent(newContent)
    return computeLineDiff(oldText, newText)
  }, [oldContent, newContent])

  const stats = useMemo(() => computeDiffStats(diffLines), [diffLines])
  const hunks = useMemo(() => buildDiffHunks(diffLines), [diffLines])
  const sections = useMemo(() => {
    let remaining = visibleRows
    let hiddenRows = false
    const visible = (showUnchanged ? [diffLines] : hunks).flatMap((lines) => {
      if (remaining <= 0) {
        hiddenRows = true
        return []
      }
      const splitRows = buildSplitRows(lines)
      const size = viewMode === 'split' ? splitRows.length : lines.length
      const visibleLines = lines.slice(0, remaining)
      const visibleSplitRows = splitRows.slice(0, remaining)
      const unifiedLines = viewMode === 'unified' ? new Set(visibleLines) : undefined
      const highlights = new Map<DiffLine, Highlight>()
      for (const { left, right } of unifiedLines ? splitRows : visibleSplitRows) {
        if (
          left?.type === 'removed' &&
          right?.type === 'added' &&
          (!unifiedLines || unifiedLines.has(left) || unifiedLines.has(right))
        ) {
          highlights.set(left, changedTextRange(left.text, right.text))
          highlights.set(right, changedTextRange(right.text, left.text))
        }
      }
      const section = {
        first: lines[0],
        oldStart: lines.find((line) => line.oldNumber !== null)?.oldNumber ?? 0,
        newStart: lines.find((line) => line.newNumber !== null)?.newNumber ?? 0,
        oldLength: lines.filter((line) => line.oldNumber !== null).length,
        newLength: lines.filter((line) => line.newNumber !== null).length,
        highlights,
        lines: visibleLines,
        rows: visibleSplitRows,
      }
      hiddenRows ||= remaining < size
      remaining -= size
      return [section]
    })
    return { visible, hiddenRows }
  }, [diffLines, hunks, showUnchanged, viewMode, visibleRows])

  const hasChanges = stats.added > 0 || stats.removed > 0
  const hasOtherChanges =
    oldContent.noteType !== newContent.noteType ||
    (oldContent.noteType === NoteType.Super && oldContent.text !== newContent.text)

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="border-border bg-contrast flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="text-danger font-semibold" title={oldLabel}>
            &minus; {oldLabel}
          </span>
          <span className="text-success font-semibold" title={newLabel}>
            + {newLabel}
          </span>
          <span className="text-passive-1">
            <span className="text-success">
              +{stats.added} {t('diffAdded')}
            </span>{' '}
            <span className="text-danger">
              &minus;{stats.removed} {t('diffRemoved')}
            </span>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            aria-pressed={showUnchanged}
            className="border-border bg-default text-text hover:bg-contrast focus-visible:ring-info rounded border px-3 py-1 focus-visible:ring-2"
            onClick={() => setShowUnchanged(!showUnchanged)}
          >
            {showUnchanged ? t('diffShowChanges') : t('diffShowAll')}
          </button>
          <div className="border-border flex items-center overflow-hidden rounded border">
            <button
              type="button"
              aria-pressed={viewMode === 'split'}
              className={classNames(
                'px-3 py-1 focus:shadow-none focus:outline-none',
                viewMode === 'split' ? 'bg-info text-info-contrast' : 'bg-default text-text hover:bg-contrast',
              )}
              onClick={() => setViewMode('split')}
            >
              {t('diffSplit')}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'unified'}
              className={classNames(
                'border-border border-l px-3 py-1 focus:shadow-none focus:outline-none',
                viewMode === 'unified' ? 'bg-info text-info-contrast' : 'bg-default text-text hover:bg-contrast',
              )}
              onClick={() => setViewMode('unified')}
            >
              {t('diffUnified')}
            </button>
          </div>
        </div>
      </div>

      <div className="bg-default text-editor min-h-0 flex-grow overflow-auto font-mono">
        {!hasChanges ? (
          <div className="text-passive-0 p-4 text-sm">
            {hasOtherChanges ? t('diffNonTextChanges') : t('diffNoChanges')}
          </div>
        ) : (
          <table dir="ltr" className={classNames('w-full border-collapse', viewMode === 'split' && 'table-fixed')}>
            {sections.visible.map((section) => (
              <tbody key={`${section.first?.oldNumber}:${section.first?.newNumber}`}>
                {!showUnchanged && (
                  <tr>
                    <th
                      colSpan={viewMode === 'split' ? 2 : 4}
                      scope="rowgroup"
                      className="bg-contrast text-passive-1 border-border border-y px-2 py-1 text-left font-normal"
                    >
                      @@ -{section.oldStart},{section.oldLength} +{section.newStart},{section.newLength} @@
                    </th>
                  </tr>
                )}
                {viewMode === 'split'
                  ? section.rows.map(({ left, right }, index) => (
                      <tr key={index}>
                        <SplitCell line={left} side="old" highlight={left ? section.highlights.get(left) : undefined} />
                        <SplitCell
                          line={right}
                          side="new"
                          highlight={right ? section.highlights.get(right) : undefined}
                        />
                      </tr>
                    ))
                  : section.lines.map((line, index) => (
                      <tr key={index} style={lineBackgroundStyle(line.type)}>
                        <td className="border-border text-passive-1 border-r px-2 text-right align-top select-none">
                          {line.oldNumber ?? ''}
                        </td>
                        <td className="border-border text-passive-1 border-r px-2 text-right align-top select-none">
                          {line.newNumber ?? ''}
                        </td>
                        <td
                          className={classNames('w-4 px-1 text-center align-top select-none', lineTextColor(line.type))}
                        >
                          {lineSign(line.type)}
                        </td>
                        <td className="px-2">
                          <LineText line={line} highlight={section.highlights.get(line)} />
                        </td>
                      </tr>
                    ))}
              </tbody>
            ))}
          </table>
        )}
        {sections.hiddenRows && hasChanges && (
          <button
            type="button"
            className="bg-contrast text-info w-full py-2 text-sm"
            onClick={() => setVisibleRows(visibleRows + ROWS_PER_PAGE)}
          >
            {t('diffShowMore')}
          </button>
        )}
      </div>
    </div>
  )
}

export default RevisionDiffView
