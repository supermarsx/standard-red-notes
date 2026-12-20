import { useTranslation } from 'react-i18next'
import type { SNNote } from '@standardrednotes/snjs'
import { useVaultRoster } from '@/Components/NoteView/useVaultRoster'
import { TrackedChangesPanel } from './TrackedChangesPanel'
import { SharedCommentActivity } from './SharedCommentActivity'
import type { TrackedChangesControls } from './useTrackedChanges'

export function TrackedChangesDock({ note, controls }: { note: SNNote; controls: TrackedChangesControls }) {
  const { t } = useTranslation('editor')
  const { members } = useVaultRoster(note, 0)
  const authors = new Map<string, string>()
  for (const id of controls.policy.excludedAuthorIds) {
    authors.set(id, t('trackedChangesAuthorFallback', { id: id.slice(0, 8) }))
  }
  for (const { author } of controls.changes) {
    authors.set(author.id, author.name || t('trackedChangesAuthorFallback', { id: author.id.slice(0, 8) }))
  }
  for (const member of members) {
    if (member.contactName || !authors.has(member.userUuid)) {
      authors.set(
        member.userUuid,
        member.contactName ?? t('trackedChangesAuthorFallback', { id: member.userUuid.slice(0, 8) }),
      )
    }
  }
  authors.set(controls.authorId, t('trackedChangesYou'))
  return (
    <div className="absolute inset-0 z-30 min-h-0 sm:relative sm:shrink-0">
      <TrackedChangesPanel
        {...controls}
        authorNames={authors}
        onClose={() => controls.setOpen(false)}
        error={controls.error ? t(controls.error) : undefined}
        commentActivity={
          controls.policy.kinds.includes('comments') && (
            <SharedCommentActivity
              note={note}
              authors={authors}
              excludedAuthors={controls.policy.excludedAuthorIds}
              close={() => controls.setOpen(false)}
            />
          )
        }
        options={
          controls.canLock
            ? {
                kinds: controls.policy.kinds,
                excludedAuthorIds: controls.policy.excludedAuthorIds,
                authors: [...authors].map(([id, name]) => ({ id, name })),
                update: controls.onUpdateOptions,
              }
            : undefined
        }
      />
    </div>
  )
}
