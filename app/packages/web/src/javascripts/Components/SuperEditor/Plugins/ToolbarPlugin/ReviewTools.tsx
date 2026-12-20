import { ComponentProps, useRef, useState } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useTranslation } from 'react-i18next'
import { SNNote } from '@standardrednotes/snjs'
import { confirmDialog } from '@standardrednotes/ui-services'
import { useApplication } from '@/Components/ApplicationProvider'
import usePreference from '@/Hooks/usePreference'
import { COMMENT_INDICATORS_PREF_KEY, showCommentIndicators } from '@/Comments/CommentPreferences'
import { canPurgeAllNoteComments } from '@/Comments/CommentPermissions'
import { mutatePrivateNoteComments } from '@/Comments/PrivateNoteComments'
import { useEditorControlsState } from '../../EditorControlsContext'
import { CAPTURE_COMMENT_ANCHOR_COMMAND } from '../CommentsPlugin/CommentsPlugin'
import ToolbarButton from './ToolbarButton'
import { resolveNoteEncryptionIdentity } from '../../Collaboration/CollaborationKeyDerivation'
import Icon from '@/Components/Icon/Icon'
import DeferredNoteDialogs from '@/Components/NotesOptions/DeferredNoteDialogs'
import type { TrackedChangesControls } from '../../Review/useTrackedChanges'
import { ForkNoteTools } from '../../Review/ForkNoteTools'
import { ProofreadingTools } from '../../Review/ProofreadingTools'
import { CaptionManager } from '../../Captions/CaptionManager'
import { CrossReferenceTools } from '../../References/CrossReferenceTools'

type SharingDialog = 'noteAccess' | 'share'
type ReviewError = 'reviewPurgeFailed' | 'reviewCommentIndicatorsFailed'

function ReviewActionLabel({ icon, label }: { icon: ComponentProps<typeof Icon>['type']; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-xs whitespace-nowrap">
      <Icon type={icon} size="custom" className="super-toolbar-icon shrink-0 !text-current [&>path]:!text-current" />
      <span>{label}</span>
    </span>
  )
}

/** Review actions use the same compact, labelled groups as the rest of the ribbon. */
export function ReviewTools({
  note,
  editable = true,
  trackedChanges,
}: {
  note: SNNote
  editable?: boolean
  trackedChanges?: TrackedChangesControls
}) {
  const application = useApplication()
  const { t, i18n } = useTranslation(['notes', 'sharing', 'editor', 'settings'])
  const [editor] = useLexicalComposerContext()
  const controls = useEditorControlsState()
  const indicators = showCommentIndicators(usePreference(COMMENT_INDICATORS_PREF_KEY))
  const [busy, setBusy] = useState(false)
  const canEdit = useRef(editable)
  canEdit.current = editable
  const [error, setError] = useState<ReviewError>()
  const [sharing, setSharing] = useState<{ noteUuid: string; dialog: SharingDialog }>()
  const canOpenSharing = (current: SNNote, dialog: SharingDialog) => {
    if (
      current.trashed ||
      application.sessions.isCurrentSessionReadOnly() ||
      !application.isAuthorizedToRenderItem(current)
    ) {
      return false
    }
    const vault = application.vaults.getItemVault(current)
    return (
      dialog === 'noteAccess' ||
      !vault?.isSharedVaultListing() ||
      !application.vaultUsers.isCurrentUserReadonlyVaultMember(vault)
    )
  }
  const openSharing = (dialog: SharingDialog) => {
    const current = application.items.findItem<SNNote>(note.uuid)
    if (current && canOpenSharing(current, dialog)) {
      setSharing({ noteUuid: current.uuid, dialog })
    }
  }
  const currentNote = application.items.findItem<SNNote>(note.uuid)
  const revisionsLabel = t('revisionsGroup')
  const historyLabel = t('openRevisionHistory')
  const compareLabel = t('compareNoteChanges')
  const canReview = Boolean(currentNote && application.isAuthorizedToRenderItem(currentNote))
  const openRevisions = (startComparing: boolean) => {
    const current = application.items.findItem<SNNote>(note.uuid)
    if (current && application.isAuthorizedToRenderItem(current)) {
      application.historyModalController.openModal(current, startComparing)
    }
  }
  const sharingLabel = t('shareMenu')
  const accessLabel = t('sharing:manageNoteAccessMenu')
  const linkLabel = t('createShareLink')
  const commentIndicatorsLabel = t('settings:settingsCommentIndicators')
  const owner = canPurgeAllNoteComments(application, note)
  const purge = async (scope: 'mine' | 'all') => {
    if (busy || !canEdit.current) {
      return
    }
    setBusy(true)
    setError(undefined)
    try {
      const sessionUser = application.sessions.getUser()
      const warningKey = scope === 'all' ? 'reviewPurgeAllWarning' : 'reviewPurgeOwnWarning'
      const titleKey = scope === 'all' ? 'reviewPurgeAllTitle' : 'reviewPurgeOwnTitle'
      const confirmed = await confirmDialog({
        text: () => i18n.t(warningKey, { ns: 'notes' }),
        title: () => i18n.t(titleKey, { ns: 'notes' }),
        confirmButtonText: () => i18n.t('notes:reviewPurgeConfirm'),
        confirmButtonStyle: 'danger',
      })
      if (!confirmed || !canEdit.current || !editor.isEditable()) {
        return
      }
      const current = application.items.findItem<SNNote>(note.uuid)
      if (
        !current ||
        !sessionUser ||
        application.sessions.getUser() !== sessionUser ||
        !application.isAuthorizedToRenderItem(current) ||
        current.trashed ||
        current.locked ||
        application.sessions.isCurrentSessionReadOnly() ||
        (scope === 'all' && !canPurgeAllNoteComments(application, current))
      ) {
        throw new Error('Comments cannot be purged with the current note permissions.')
      }
      const identity = resolveNoteEncryptionIdentity(application, current)
      if (!identity) {
        throw new Error('Comments cannot be purged until the note is unlocked.')
      }
      // Private deletion is deliberately independent of the shared room or relay.
      await mutatePrivateNoteComments(application, current.uuid, () => [])
      await application.notesController.purgeNoteComments(current, scope, identity)
    } catch {
      setError('reviewPurgeFailed')
    } finally {
      setBusy(false)
    }
  }
  const group = 'super-toolbar-group bg-contrast flex flex-shrink-0 flex-col rounded-lg px-1 py-0.5'
  const caption =
    'text-passive-1 mt-px hidden whitespace-nowrap px-1 text-center text-[10px] leading-none font-medium tracking-wide uppercase select-none md:block'
  return (
    <>
      {trackedChanges && (
        <div role="group" aria-label={t('editor:trackedChanges')} className={group}>
          <div className="super-ribbon-commands grid grid-cols-1 items-start justify-items-start gap-y-0.5">
            <ToolbarButton
              name={t('editor:trackedChangesOpen')}
              aria-label={t('editor:trackedChangesOpen')}
              aria-pressed={trackedChanges.open}
              active={trackedChanges.open}
              onSelect={() => trackedChanges.setOpen(!trackedChanges.open)}
            >
              <ReviewActionLabel icon="list-bulleted" label={t('editor:trackedChanges')} />
            </ToolbarButton>
            <ToolbarButton
              name={t(trackedChanges.tracking ? 'editor:trackedChangesOn' : 'editor:trackedChangesOff')}
              aria-pressed={trackedChanges.tracking}
              active={trackedChanges.tracking}
              disabled={!trackedChanges.editable || trackedChanges.locked || trackedChanges.excluded}
              onSelect={trackedChanges.onToggleTracking}
            >
              <ReviewActionLabel
                icon="pencil-filled"
                label={t(trackedChanges.tracking ? 'editor:trackedChangesOn' : 'editor:trackedChangesOff')}
              />
            </ToolbarButton>
            {trackedChanges.canLock && (
              <ToolbarButton
                name={t(trackedChanges.locked ? 'editor:trackedChangesUnlock' : 'editor:trackedChangesLock')}
                aria-pressed={trackedChanges.locked}
                active={trackedChanges.locked}
                onSelect={trackedChanges.onToggleLock}
              >
                <ReviewActionLabel
                  icon="lock"
                  label={t(trackedChanges.locked ? 'editor:trackedChangesUnlock' : 'editor:trackedChangesLock')}
                />
              </ToolbarButton>
            )}
            <ToolbarButton
              name={t('editor:trackedChangesMarkup')}
              aria-pressed={trackedChanges.markup}
              active={trackedChanges.markup}
              onSelect={trackedChanges.onToggleMarkup}
            >
              <ReviewActionLabel icon="eye" label={t('editor:trackedChangesMarkup')} />
            </ToolbarButton>
          </div>
          <span aria-hidden className={caption}>
            {t('editor:trackedChanges')}
          </span>
        </div>
      )}
      <CaptionManager editable={editable} />
      <CrossReferenceTools note={note} editable={editable} />
      <div role="group" aria-label={revisionsLabel} className={group}>
        <div className="super-ribbon-commands grid grid-cols-1 items-start justify-items-start gap-x-1.5 gap-y-0.5">
          <ToolbarButton
            name={historyLabel}
            aria-label={historyLabel}
            disabled={!canReview}
            onSelect={() => openRevisions(false)}
          >
            <ReviewActionLabel icon="clock" label={historyLabel} />
          </ToolbarButton>
          <ToolbarButton
            name={compareLabel}
            aria-label={compareLabel}
            disabled={!canReview}
            onSelect={() => openRevisions(true)}
          >
            <ReviewActionLabel icon="list-bulleted" label={compareLabel} />
          </ToolbarButton>
        </div>
        <span aria-hidden className={caption}>
          {revisionsLabel}
        </span>
      </div>
      <ForkNoteTools note={note} />
      <ProofreadingTools />
      <div role="group" aria-label={t('editor:viewCommentsTitle')} className={group}>
        <div className="super-ribbon-commands grid grid-cols-1 items-start justify-items-start gap-x-1.5 gap-y-0.5 sm:grid-flow-col sm:grid-cols-none sm:grid-rows-3">
          <ToolbarButton
            name={t('editor:viewOpenComments')}
            aria-label={t('editor:viewOpenComments')}
            onSelect={() => controls.openComments()}
          >
            <ReviewActionLabel icon="comment" label={t('editor:viewOpenComments')} />
          </ToolbarButton>
          <ToolbarButton
            name={t('reviewNewSelectionComment')}
            aria-label={t('reviewNewSelectionComment')}
            disabled={!editable}
            onSelect={() =>
              editor.dispatchCommand(CAPTURE_COMMENT_ANCHOR_COMMAND, (anchor) =>
                controls.openComments(anchor ?? undefined),
              )
            }
          >
            <ReviewActionLabel icon="pencil-filled" label={t('reviewNewComment')} />
          </ToolbarButton>
          <ToolbarButton
            name={commentIndicatorsLabel}
            aria-label={commentIndicatorsLabel}
            aria-pressed={indicators}
            active={indicators}
            onSelect={() => {
              void application
                .setPreference(COMMENT_INDICATORS_PREF_KEY, !indicators)
                .catch(() => setError('reviewCommentIndicatorsFailed'))
            }}
          >
            <ReviewActionLabel icon={indicators ? 'eye' : 'eye-off'} label={t('reviewCommentIndicators')} />
          </ToolbarButton>
          <ToolbarButton
            name={t('reviewPurgeOwn')}
            aria-label={t('reviewPurgeOwn')}
            disabled={busy || !editable}
            onSelect={() => {
              void purge('mine')
            }}
          >
            <ReviewActionLabel icon="trash" label={t('reviewPurgeOwn')} />
          </ToolbarButton>
          {owner && (
            <ToolbarButton
              name={t('reviewPurgeAllOwner')}
              aria-label={t('reviewPurgeAll')}
              disabled={busy || !editable}
              onSelect={() => {
                void purge('all')
              }}
            >
              <ReviewActionLabel icon="trash-sweep" label={t('reviewPurgeAll')} />
            </ToolbarButton>
          )}
        </div>
        <span aria-hidden className={caption}>
          {t('editor:viewCommentsTitle')}
        </span>
      </div>
      <div role="group" aria-label={sharingLabel} className={group}>
        <div className="super-ribbon-commands grid grid-cols-1 items-start justify-items-start gap-x-1.5 gap-y-0.5">
          <ToolbarButton
            name={accessLabel}
            aria-label={accessLabel}
            disabled={!currentNote || !canOpenSharing(currentNote, 'noteAccess')}
            onSelect={() => openSharing('noteAccess')}
          >
            <ReviewActionLabel icon="user" label={accessLabel} />
          </ToolbarButton>
          <ToolbarButton
            name={linkLabel}
            aria-label={linkLabel}
            disabled={!currentNote || !canOpenSharing(currentNote, 'share')}
            onSelect={() => openSharing('share')}
          >
            <ReviewActionLabel icon="link" label={linkLabel} />
          </ToolbarButton>
        </div>
        <span aria-hidden className={caption}>
          {sharingLabel}
        </span>
      </div>
      {currentNote && sharing?.noteUuid === currentNote.uuid && canOpenSharing(currentNote, sharing.dialog) && (
        <DeferredNoteDialogs
          application={application}
          note={currentNote}
          singleNote
          open={{ [sharing.dialog]: true }}
          onClose={() => setSharing(undefined)}
        />
      )}
      {error && (
        <span role="alert" className="text-danger max-w-56 text-xs">
          {t(error)}
        </span>
      )}
    </>
  )
}
