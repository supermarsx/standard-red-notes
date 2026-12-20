import { ContentType, SNNote, classNames } from '@standardrednotes/snjs'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import type { ViewTab } from '@/Controllers/PaneController/ViewTab'
import NoteConflictResolutionView from '../NoteView/NoteConflictResolutionModal/NoteConflictResolutionView'
import { NoteConflictMergePanel } from '../Preferences/Panes/Conflicts/Conflicts'
import { decisionForConflictTab } from './conflictTabDecision'

type ConflictTab = Extract<ViewTab, { kind: 'conflict' }>
type Mode = 'versions' | 'merge'

type Snapshot = { note: SNNote | undefined; conflictedNotes: SNNote[] }

/**
 * The note and its live conflicted copies. Copies are found by scanning
 * `conflictOf`, the same relationship the Settings conflicts list reads, rather
 * than `items.conflictsOf`, whose map is wiped when the original is discarded.
 */
const readSnapshot = (application: WebApplication, noteUuid: string): Snapshot => {
  const note = application.items.findItem<SNNote>(noteUuid)
  if (!note) {
    return { note: undefined, conflictedNotes: [] }
  }
  const conflictedNotes = application.items
    .getItems<SNNote>(ContentType.TYPES.Note)
    .filter((candidate) => candidate.conflictOf === noteUuid && !candidate.trashed)
  return { note, conflictedNotes }
}

/**
 * Standard Red Notes: the content of a note's conflict tab. Shows the version
 * comparison (preview, diff, keep selected) and, on a second view, the merge tools
 * from Settings for this note only. It follows item changes, and closes its own tab
 * once the note is gone or no conflicted copy is left.
 */
const ConflictTabView = ({
  application,
  tab,
  className,
}: {
  application: WebApplication
  tab: ConflictTab
  className?: string
}) => {
  const { t } = useTranslation('settings')
  const read = useCallback(() => readSnapshot(application, tab.noteUuid), [application, tab.noteUuid])
  const [snapshot, setSnapshot] = useState(read)
  const [mode, setMode] = useState<Mode>('versions')
  const [focusCopyUuid, setFocusCopyUuid] = useState<string>()

  useEffect(() => {
    setSnapshot(read())
    return application.items.addObserver<SNNote>(ContentType.TYPES.Note, () => setSnapshot(read()))
  }, [application, read])

  const decision = decisionForConflictTab(snapshot.note, snapshot.conflictedNotes.length)
  const closeTab = useCallback(() => application.paneController.closeViewTab(tab.id), [application, tab.id])

  useEffect(() => {
    if (decision === 'close') {
      closeTab()
    }
  }, [closeTab, decision])

  if (decision === 'close' || !snapshot.note) {
    return null
  }

  const modeButton = (value: Mode, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === value}
      className={classNames(
        'bg-default relative cursor-pointer border-0 px-3 py-2 text-sm focus:shadow-inner',
        mode === value ? 'text-info shadow-bottom font-medium' : 'text-text',
      )}
      onClick={() => setMode(value)}
    >
      {label}
    </button>
  )

  return (
    <div className={classNames('flex flex-col overflow-hidden', className)} data-conflict-tab={tab.noteUuid}>
      <div role="tablist" aria-label={t('conflictResolveTitle')} className="border-border flex border-b">
        {modeButton('versions', t('conflictTabCompare'))}
        {modeButton('merge', t('conflictTabMerge'))}
      </div>
      {mode === 'versions' ? (
        <NoteConflictResolutionView
          currentNote={snapshot.note}
          conflictedNotes={snapshot.conflictedNotes}
          className="min-h-0 flex-grow"
          onClose={closeTab}
          onReviewMerge={(copyUuid) => {
            setFocusCopyUuid(copyUuid)
            setMode('merge')
          }}
        />
      ) : (
        <div className="min-h-0 flex-grow overflow-y-auto px-4 pb-4">
          <NoteConflictMergePanel application={application} originalUuid={tab.noteUuid} focusCopyUuid={focusCopyUuid} />
        </div>
      )}
    </div>
  )
}

export default ConflictTabView
