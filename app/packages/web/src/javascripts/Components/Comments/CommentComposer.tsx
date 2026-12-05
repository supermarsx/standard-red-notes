import { useTranslation } from 'react-i18next'
import { FunctionComponent, KeyboardEvent, useCallback, useMemo, useRef, useState } from 'react'
import Icon from '@/Components/Icon/Icon'
import { useEditorControlsState } from '@/Components/SuperEditor/EditorControlsContext'
import { buildMentionToken, detectMentionQuery, filterMentionCandidates, MentionCandidate } from '@/Comments/mentions'

type Props = {
  candidates: MentionCandidate[]
  placeholder?: string
  autoFocus?: boolean
  submitLabel?: string
  onSubmit: (text: string, notifyOthers: boolean) => void | Promise<boolean>
  showNotifyOthers?: boolean
  defaultNotifyOthers?: boolean
  onCancel?: () => void
  draftKey?: string
}

/**
 * A comment composer textarea with inline @mention autocomplete.
 *
 * Typing `@` after whitespace (or at the start) opens a menu of the note's
 * shared-vault members; choosing one inserts a `@[Name](uuid)` token (see
 * mentions.ts), so the persisted/relayed text carries the member uuid. The menu
 * is keyboard-navigable (arrow keys, Enter to choose, Escape to close). Enter
 * (without Shift) submits the comment; Shift+Enter inserts a newline.
 */
export const CommentComposer: FunctionComponent<Props> = ({
  candidates,
  placeholder,
  autoFocus,
  submitLabel,
  onSubmit,
  onCancel,
  draftKey,
  showNotifyOthers = false,
  defaultNotifyOthers = false,
}) => {
  const { t } = useTranslation('sharing')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const controls = useEditorControlsState()
  const [value, setLocalValue] = useState(() => (draftKey ? (controls.drafts.get(draftKey) ?? '') : ''))
  const setValue = useCallback(
    (next: string) => {
      setLocalValue(next)
      if (draftKey) {
        if (next) {
          controls.drafts.set(draftKey, next)
        } else {
          controls.drafts.delete(draftKey)
        }
      }
    },
    [controls, draftKey],
  )
  const [query, setQuery] = useState<{ query: string; replaceStart: number; replaceEnd: number } | null>(null)
  const submitting = useRef(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [highlighted, setHighlighted] = useState(0)
  const [notifyOverride, setNotifyOverride] = useState<boolean>()
  const notifyOthers = notifyOverride ?? defaultNotifyOthers

  const filtered = useMemo(() => {
    if (!query) {
      return []
    }
    return filterMentionCandidates(candidates, query.query).slice(0, 8)
  }, [candidates, query])

  const menuOpen = query !== null && filtered.length > 0

  const recomputeQuery = useCallback(
    (nextValue: string, caret: number) => {
      if (candidates.length === 0) {
        setQuery(null)
        return
      }
      const detected = detectMentionQuery(nextValue, caret)
      setQuery(detected)
      setHighlighted(0)
    },
    [candidates.length],
  )

  const handleChange = useCallback(
    (event: { target: HTMLTextAreaElement }) => {
      const nextValue = event.target.value
      setValue(nextValue)
      recomputeQuery(nextValue, event.target.selectionStart ?? nextValue.length)
    },
    [recomputeQuery, setValue],
  )

  const insertMention = useCallback(
    (candidate: MentionCandidate) => {
      if (!query) {
        return
      }
      const token = buildMentionToken(candidate)
      const before = value.slice(0, query.replaceStart)
      const after = value.slice(query.replaceEnd)
      // Add a trailing space so the user keeps typing after the chip.
      const nextValue = `${before}${token} ${after}`
      setValue(nextValue)
      setQuery(null)
      // Restore focus + place caret right after the inserted token.
      const caret = before.length + token.length + 1
      requestAnimationFrame(() => {
        const el = textareaRef.current
        if (el) {
          el.focus()
          el.setSelectionRange(caret, caret)
        }
      })
    },
    [query, value, setValue],
  )

  const submit = useCallback(() => {
    const trimmed = value.trim()
    if (!trimmed || submitting.current) {
      return
    }
    const clear = () => {
      setValue('')
      setQuery(null)
    }
    const result = onSubmit(trimmed, showNotifyOthers && notifyOthers)
    if (result) {
      submitting.current = true
      setIsSubmitting(true)
      void result
        .then((saved) => {
          if (saved) {
            clear()
          }
        })
        .catch(() => undefined)
        .finally(() => {
          submitting.current = false
          setIsSubmitting(false)
        })
    } else {
      clear()
    }
  }, [value, onSubmit, setValue, showNotifyOthers, notifyOthers])

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (menuOpen) {
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          setHighlighted((h) => (h + 1) % filtered.length)
          return
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault()
          setHighlighted((h) => (h - 1 + filtered.length) % filtered.length)
          return
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          event.preventDefault()
          insertMention(filtered[highlighted])
          return
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          setQuery(null)
          return
        }
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        submit()
        return
      }
      if (event.key === 'Escape' && onCancel) {
        event.preventDefault()
        onCancel()
      }
    },
    [menuOpen, filtered, highlighted, insertMention, submit, onCancel],
  )

  return (
    <div className="relative">
      <textarea
        ref={textareaRef}
        value={value}
        disabled={isSubmitting}
        autoFocus={autoFocus}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onClick={(event) => recomputeQuery(value, event.currentTarget.selectionStart ?? 0)}
        dir="auto"
        aria-label={placeholder ?? t('editor:blockComment')}
        placeholder={placeholder ?? t('commentPlaceholder')}
        rows={2}
        className="border-border bg-default text-text focus:border-info w-full resize-y rounded border px-2 py-1.5 text-sm focus:outline-none"
      />
      {menuOpen && (
        <ul
          className="border-border bg-default shadow-main absolute right-0 left-0 z-10 mt-1 max-h-44 overflow-y-auto rounded border py-1"
          role="listbox"
          aria-label={t('commentMentions')}
        >
          {filtered.map((candidate, index) => (
            <li key={candidate.userUuid} role="option" aria-selected={index === highlighted}>
              <button
                type="button"
                onMouseDown={(event) => {
                  // mousedown (not click) so the textarea doesn't blur first.
                  event.preventDefault()
                  insertMention(candidate)
                }}
                onMouseEnter={() => setHighlighted(index)}
                className={`flex w-full items-center gap-2 px-2 py-1 text-start text-sm ${
                  index === highlighted ? 'bg-info-backdrop text-info' : 'text-text'
                }`}
              >
                <Icon type="user" className="text-passive-1" size="small" />
                <span className="truncate">{candidate.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1.5 flex items-center justify-end gap-2">
        {showNotifyOthers && (
          <label className="text-passive-1 me-auto flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              checked={notifyOthers}
              onChange={(event) => setNotifyOverride(event.target.checked)}
            />
            {t('commentNotify')}
          </label>
        )}
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-passive-1 hover:bg-contrast rounded px-2 py-1 text-xs"
          >
            {t('common:cancel')}
          </button>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={isSubmitting || value.trim().length === 0}
          className="bg-info text-info-contrast rounded px-3 py-1 text-xs font-semibold disabled:opacity-50"
        >
          {submitLabel ?? t('editor:blockComment')}
        </button>
      </div>
    </div>
  )
}

export default CommentComposer
