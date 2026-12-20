import { useAssistantCopy } from './useAssistantCopy'
import { memo, useState } from 'react'
import { classNames } from '@standardrednotes/utils'
import { ASSISTANT_DIFF_TRUNCATION_MARKER } from '@/Assistant/assistantNoteChanges'

/** Collapsed changes must not allocate a DOM row for every line of a large note. */
export default memo(function AssistantChangeDiff({
  patch,
  noteTitle,
  truncated,
}: {
  patch: string
  noteTitle: string
  truncated?: boolean
}) {
  const copy = useAssistantCopy()
  const [expanded, setExpanded] = useState(false)
  return (
    <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary className="text-passive-0 cursor-pointer select-none">{copy('assistantGitStyleDiff')}</summary>
      {expanded && (
        <pre
          className="border-border bg-default mt-1 max-w-full overflow-x-auto rounded border p-2 font-mono text-[11px] leading-4"
          aria-label={copy('assistantNoteChanges', { title: noteTitle || copy('assistantUntitledNote') })}
          dir="ltr"
        >
          {patch.split('\n').map((line, index) => (
            <span
              key={`${index}-${line.slice(0, 16)}`}
              className={classNames(
                'block min-w-max whitespace-pre',
                line.startsWith('+') && !line.startsWith('+++') && 'bg-success/10 text-success',
                line.startsWith('-') && !line.startsWith('---') && 'bg-danger/10 text-danger',
                line.startsWith('@@') && 'text-info',
                (line.startsWith('diff --git') || line.startsWith('---') || line.startsWith('+++')) &&
                  'text-passive-0 font-semibold',
              )}
            >
              {truncated && line === ASSISTANT_DIFF_TRUNCATION_MARKER ? (
                <bdi>{copy('assistantReviewFragmentTruncated')}</bdi>
              ) : (
                line || ' '
              )}
            </span>
          ))}
        </pre>
      )}
    </details>
  )
})
