import { useEffect, useRef, useState } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import { useTranslation } from 'react-i18next'
import { confirmDialog } from '@standardrednotes/ui-services'
import { HISTORY_MERGE_TAG } from 'lexical'
import type { SNNote } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { noteCommentOwner } from '@/Comments/CommentPermissions'
import {
  $acceptReviewChange,
  $amendReviewChange,
  $clearResolvedReviewChanges,
  $locateReviewChange,
  $mergeReviewChanges,
  $readReview,
  $rejectReviewChange,
  $rejectReviewChanges,
  $reviewChange,
  $writeReviewPolicy,
  amendableReviewText,
  registerReviewCapture,
  type ReviewPolicy,
} from './reviewEditor'
import type { ReviewChange } from './trackedChanges'
import { useReviewMarkup } from './useReviewMarkup'

function readTracking(key: string | undefined) {
  try {
    return !!key && localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

export function useTrackedChanges({
  application,
  note,
  ready,
  readonly,
  name,
}: {
  application?: WebApplication
  note?: SNNote
  ready: boolean
  readonly?: boolean
  name?: string
}) {
  const [editor] = useLexicalComposerContext()
  const { t, i18n } = useTranslation('editor')
  const lexicalEditable = useLexicalEditable()
  const user = application?.sessions.getUser()
  const authorId = user?.uuid ?? 'offline'
  const key = application && note && JSON.stringify(['srn.review.enabled', application.identifier, authorId, note.uuid])
  const [setting, setSetting] = useState(() => ({ key, enabled: readTracking(key) }))
  const enabled = setting.key === key ? setting.enabled : readTracking(key)
  const actor = {
    id: authorId,
    name: name || (user ? '' : t('trackedChangesOfflineAuthor')),
    enabled,
    editable: ready && !readonly && lexicalEditable,
  }
  const actorRef = useRef(actor)
  actorRef.current = actor

  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string>()
  const [state, setState] = useState(() => editor.getEditorState().read($readReview, { editor }))
  const isReady = Boolean(application && note && ready)
  const markupKey = key ? key + ':markup' : undefined
  const [markupSetting, setMarkupSetting] = useState(() => ({ key: markupKey, enabled: readTracking(markupKey) }))
  const markup = markupSetting.key === markupKey ? markupSetting.enabled : readTracking(markupKey)
  useReviewMarkup(editor, isReady && markup)

  useEffect(() => {
    if (!isReady) {
      return
    }
    return registerReviewCapture(editor, () => actorRef.current)
  }, [editor, isReady])

  useEffect(() => {
    if (!isReady) {
      return
    }
    const update = () => {
      const next = editor.getEditorState().read($readReview, { editor })
      setState((prior) => {
        return prior.policy === next.policy &&
          prior.limited === next.limited &&
          prior.changes.length === next.changes.length &&
          prior.changes.every((entry, index) => entry === next.changes[index])
          ? prior
          : next
      })
    }
    update()
    return editor.registerUpdateListener(({ dirtyElements }) => {
      if (dirtyElements.get('root')) {
        update()
      }
    })
  }, [editor, isReady])

  function editableNow() {
    if (!application || !note || !ready || readonly || !editor.isEditable()) {
      return false
    }
    const current = application.items.findItem<SNNote>(note.uuid)
    return Boolean(
      current &&
      application.isAuthorizedToRenderItem(current) &&
      !current.trashed &&
      !current.locked &&
      !application.sessions.isCurrentSessionReadOnly() &&
      (application.sessions.getUser()?.uuid ?? 'offline') === authorId,
    )
  }

  function canManagePolicy() {
    return (
      !!application &&
      !!note &&
      editableNow() &&
      (user ? noteCommentOwner(application, note) === user.uuid : !note.shared_vault_uuid && !note.user_uuid)
    )
  }

  function writePolicy(update: (current: ReviewPolicy) => ReviewPolicy) {
    if (!canManagePolicy()) {
      return
    }
    editor.update(
      () => {
        if (canManagePolicy()) {
          $writeReviewPolicy(update($readReview().policy))
        }
      },
      { tag: HISTORY_MERGE_TAG, discrete: true },
    )
  }

  function toggleTracking() {
    if (!key || !editableNow() || state.policy.locked || state.policy.excludedAuthorIds.includes(authorId)) {
      return
    }
    const next = !actorRef.current.enabled
    actorRef.current.enabled = next
    setSetting({ key, enabled: next })
    try {
      localStorage.setItem(key, next ? '1' : '0')
    } catch {
      // Tracking can still be enabled for the current editor.
    }
    if (next && canManagePolicy()) {
      writePolicy((prior) => ({ ...prior }))
    }
  }

  function decide(id: string, action: (change: ReviewChange) => boolean) {
    decideSelected([id], ([change]) => action(change))
  }

  function decideSelected(ids: string[], action: (changes: ReviewChange[]) => boolean) {
    if (!editableNow() || !ids.length) {
      return
    }
    editor.update(
      () => {
        if (!editableNow()) {
          return
        }
        const changes = [...new Set(ids)]
          .map($reviewChange)
          .filter((entry): entry is ReviewChange => entry?.status === 'pending')
        if (changes.length !== ids.length) {
          return
        }
        try {
          setError(action(changes) ? undefined : 'trackedChangesConflict')
        } catch {
          setError('trackedChangesConflict')
        }
      },
      { tag: HISTORY_MERGE_TAG, discrete: true },
    )
  }

  return {
    open: open && isReady,
    markup,
    onToggleMarkup: () => {
      if (!markupKey || !isReady) {
        return
      }
      setMarkupSetting({ key: markupKey, enabled: !markup })
      try {
        localStorage.setItem(markupKey, markup ? '0' : '1')
      } catch {
        // The current editor can still show markup with storage unavailable.
      }
    },
    setOpen,
    locked: state.policy.locked,
    tracking: (state.policy.locked || enabled) && !state.policy.excludedAuthorIds.includes(authorId),
    excluded: state.policy.excludedAuthorIds.includes(authorId),
    editable: editableNow(),
    canLock: canManagePolicy(),
    policy: state.policy,
    authorId,
    changes: state.changes,
    error: error ?? (state.limited ? 'trackedChangesLimit' : undefined),
    onToggleTracking: toggleTracking,
    onToggleLock: () => writePolicy((prior) => ({ ...prior, locked: !prior.locked })),
    onUpdateOptions: (config: Pick<ReviewPolicy, 'kinds' | 'excludedAuthorIds'>) =>
      writePolicy((prior) => ({ ...prior, ...config })),
    onClearResolved: async () => {
      if (!canManagePolicy() || !application) {
        return
      }
      const confirmed = await confirmDialog({
        text: () => i18n.t('editor:trackedChangesClearResolvedConfirm'),
        title: () => i18n.t('editor:trackedChangesClearResolved'),
      })
      if (!confirmed || !canManagePolicy()) {
        return
      }
      editor.update(
        () => {
          if (canManagePolicy()) {
            $clearResolvedReviewChanges()
          }
        },
        { tag: HISTORY_MERGE_TAG, discrete: true },
      )
    },
    onAccept: (id: string) =>
      decide(id, (change) => {
        $acceptReviewChange(change)
        return true
      }),
    onReject: (id: string) => decide(id, $rejectReviewChange),
    onAcceptSelected: (ids: string[]) =>
      decideSelected(ids, (changes) => {
        changes.forEach($acceptReviewChange)
        return true
      }),
    onRejectSelected: (ids: string[]) => decideSelected(ids, $rejectReviewChanges),
    onAmend: (id: string, text: string) => decide(id, (change) => $amendReviewChange(change, text)),
    getAmendableText: (id: string) => {
      const change = state.changes.find((entry) => entry.id === id)
      return change ? amendableReviewText(change) : undefined
    },
    onLocate: (id: string) => {
      const nodeKey = editor.getEditorState().read(
        () => {
          const change = $reviewChange(id)
          return change ? $locateReviewChange(change) : undefined
        },
        { editor },
      )
      const element = nodeKey && editor.getElementByKey(nodeKey)
      if (element) {
        setError(undefined)
        element.scrollIntoView({ block: 'center', inline: 'nearest' })
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          element.animate?.([{ outline: '2px solid currentColor' }, { outline: '2px solid transparent' }], {
            duration: 900,
          })
        }
      } else {
        setError('trackedChangesConflict')
      }
    },
    onMerge: (ids: string[]) => decideSelected(ids, $mergeReviewChanges),
  }
}

export type TrackedChangesControls = ReturnType<typeof useTrackedChanges>
