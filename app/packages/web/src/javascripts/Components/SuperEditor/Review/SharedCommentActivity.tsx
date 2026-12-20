import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ContentType, type SNNote } from '@standardrednotes/snjs'
import { useApplication } from '@/Components/ApplicationProvider'
import { readVerifiedCommentMutationState } from '@/Comments/CommentAuthorship'
import { useEditorControlsState } from '../EditorControlsContext'

export function SharedCommentActivity({
  note,
  authors,
  excludedAuthors,
  close,
}: {
  note: SNNote
  authors: ReadonlyMap<string, string>
  excludedAuthors: readonly string[]
  close: () => void
}) {
  const application = useApplication()
  const { t } = useTranslation('editor')
  const editorControls = useEditorControlsState()
  const [current, setCurrent] = useState<SNNote>()
  useEffect(() => {
    const refresh = () => {
      const item = application.items.findItem<SNNote>(note.uuid)
      setCurrent(item && application.isAuthorizedToRenderItem(item) ? item : undefined)
    }
    refresh()
    return application.items.addObserver([ContentType.TYPES.Note], ({ changed, inserted, removed, unerrored }) => {
      if ([...changed, ...inserted, ...removed, ...unerrored].some((item) => item.uuid === note.uuid)) {
        refresh()
      }
    })
  }, [application, note.uuid])

  const mutations = useMemo(
    () => (current ? (readVerifiedCommentMutationState(application, current.uuid, current)?.mutations ?? []) : []),
    [application, current],
  )
  const activity = mutations
    .filter(({ stamp }) => !excludedAuthors.includes(stamp.actorUuid))
    .slice(-25)
    .reverse()
  if (!activity.length) {
    return null
  }

  return (
    <details className="border-border rounded border p-2 text-xs">
      <summary className="text-text cursor-pointer font-medium">{t('reviewSharedCommentActivity')}</summary>
      <ul className="mt-2 space-y-1">
        {activity.map(({ operation, stamp, resolved }) => (
          <li key={stamp.eventId} className="flex flex-wrap justify-between gap-1">
            <span>
              {authors.get(stamp.actorUuid) ?? t('trackedChangesAuthorFallback', { id: stamp.actorUuid.slice(0, 8) })}
            </span>
            <span className="text-passive-1">
              {t(
                operation === 'upsert'
                  ? 'reviewCommentSaved'
                  : operation === 'remove'
                    ? 'reviewCommentRemoved'
                    : resolved
                      ? 'reviewCommentResolved'
                      : 'reviewCommentReopened',
              )}
            </span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="text-info mt-2 underline underline-offset-2"
        onClick={() => {
          close()
          editorControls.openComments()
        }}
      >
        {t('reviewManageCommentThreads')}
      </button>
    </details>
  )
}
