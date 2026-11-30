import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { lazy, Suspense } from 'react'
import type { WebApplication } from '@/Application/WebApplication'
import type { SNNote } from '@standardnotes/snjs'

/** Code is fetched once on demand; closed dialogs do no work during unlock or note navigation. */
export const NOTE_DIALOG_LOADERS = {
  narration: () => import('./NarrationModal'),
  audio: () => import('../AudioRecorder/AudioRecorderModal'),
  share: () => import('./ShareLinkModal'),
  noteAccess: () => import('./NoteAccessModal'),
  reminder: () => import('@/Reminders/SetReminderModal'),
  split: () => import('./SplitNoteModal'),
  topics: () => import('./SuggestTagsModal'),
  github: () => import('./PublishToGitHubModal'),
  organize: () => import('./AutoOrganizeModal'),
}
const Narration = lazy(() => NOTE_DIALOG_LOADERS.narration())
const Audio = lazy(() => NOTE_DIALOG_LOADERS.audio())
const Share = lazy(() => NOTE_DIALOG_LOADERS.share())
const NoteAccess = lazy(() => NOTE_DIALOG_LOADERS.noteAccess())
const Reminder = lazy(() => NOTE_DIALOG_LOADERS.reminder())
const Split = lazy(() => NOTE_DIALOG_LOADERS.split())
const Topics = lazy(() => NOTE_DIALOG_LOADERS.topics())
const GitHub = lazy(() => NOTE_DIALOG_LOADERS.github())
const Organize = lazy(() => NOTE_DIALOG_LOADERS.organize())
export type NoteDialog = keyof typeof NOTE_DIALOG_LOADERS | 'organizeAll'

export default function DeferredNoteDialogs({
  application,
  note,
  singleNote,
  open,
  onClose,
}: {
  application: WebApplication
  note: SNNote
  singleNote: boolean
  open: Partial<Record<NoteDialog, boolean>>
  onClose: (dialog: NoteDialog) => void
}) {
  if (!Object.values(open).some(Boolean)) {
    return null
  }
  return (
    <Suspense fallback={<SkeletonList count={2} className="px-3 py-2" label="Opening…" />}>
      {singleNote && (
        <>
          {open.narration && (
            <Narration
              application={application}
              filesController={application.filesController}
              note={note}
              isOpen
              close={() => onClose('narration')}
            />
          )}
          {open.audio && (
            <Audio
              application={application}
              filesController={application.filesController}
              note={note}
              isOpen
              close={() => onClose('audio')}
            />
          )}
          {open.share && <Share application={application} note={note} isOpen close={() => onClose('share')} />}
          {open.noteAccess && (
            <NoteAccess key={note.uuid} application={application} note={note} close={() => onClose('noteAccess')} />
          )}
          {open.reminder && (
            <Reminder
              application={application}
              notesController={application.notesController}
              note={note}
              isOpen
              close={() => onClose('reminder')}
            />
          )}
          {open.split && <Split application={application} note={note} isOpen close={() => onClose('split')} />}
          {open.topics && <Topics application={application} note={note} isOpen close={() => onClose('topics')} />}
          {open.github && <GitHub application={application} note={note} isOpen close={() => onClose('github')} />}
          {open.organize && (
            <Organize
              application={application}
              note={note}
              mode="current-note"
              isOpen
              close={() => onClose('organize')}
            />
          )}
        </>
      )}
      {open.organizeAll && (
        <Organize application={application} note={note} mode="all-notes" isOpen close={() => onClose('organizeAll')} />
      )}
    </Suspense>
  )
}
