import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { NoteHistoryController } from '@/Controllers/NoteHistory/NoteHistoryController'
import { RevisionContentState } from '@/Controllers/NoteHistory/Types'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { ReadonlyNoteContent } from '../NoteView/ReadonlyNoteContent'
import { SNNote } from '@standardrednotes/snjs'
import RevisionDiffView from './RevisionDiffView'

type Props = {
  noteHistoryController: NoteHistoryController
  note: SNNote
}

const CompareControls = observer(({ noteHistoryController }: { noteHistoryController: NoteHistoryController }) => {
  const { t } = useTranslation('notes')
  const { isComparing, setIsComparing, compareTarget, setCompareTarget } = noteHistoryController

  return (
    <div className="border-border bg-default flex flex-shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2 text-sm">
      <button
        className={
          isComparing
            ? 'border-info bg-info text-info-contrast rounded border px-3 py-1 focus:shadow-none focus:outline-none'
            : 'border-border bg-default text-text hover:bg-contrast rounded border px-3 py-1 focus:shadow-none focus:outline-none'
        }
        aria-pressed={isComparing}
        onClick={() => setIsComparing(!isComparing)}
      >
        {isComparing ? t('diffComparing') : t('diffCompare')}
      </button>
      {isComparing && (
        <label className="text-text flex items-center gap-2">
          <span className="text-passive-1">{t('diffCompareWith')}</span>
          <select
            className="border-border bg-default text-text rounded border px-2 py-1 focus:shadow-none focus:outline-none"
            value={compareTarget}
            onChange={(event) => setCompareTarget(event.target.value as 'current' | 'previous')}
          >
            <option value="current">{t('diffCurrentNote')}</option>
            <option value="previous">{t('diffPreviousRevision')}</option>
          </select>
        </label>
      )}
    </div>
  )
})

const HistoryModalContentPane = ({ noteHistoryController, note }: Props) => {
  const { t } = useTranslation('notes')
  const { selectedRevision, contentState, isComparing, comparisonContent, compareTarget, isLoadingComparison } =
    noteHistoryController

  const renderBody = () => {
    switch (contentState) {
      case RevisionContentState.Idle:
        if (noteHistoryController.isFetchingRemoteHistory && isComparing) {
          return <SkeletonList className="p-4" label={t('loadingRevisionHistory')} />
        }
        return (
          <div className="text-passive-0 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-sm select-none">
            {t('diffNoRevisionSelected')}
          </div>
        )
      case RevisionContentState.Loading:
        return <SkeletonList className="p-4" label={t('loadingRevision')} />
      case RevisionContentState.Loaded:
        if (!selectedRevision) {
          return null
        }
        if (isComparing) {
          if (isLoadingComparison) {
            return <SkeletonList className="p-4" label={t('loadingRevisionComparison')} />
          }
          if (!comparisonContent) {
            return (
              <div className="text-passive-0 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-sm select-none">
                {t(compareTarget === 'previous' ? 'diffPreviousUnavailable' : 'diffCurrentUnavailable')}
              </div>
            )
          }
          // For "previous" the older content is the comparison; for "current"
          // the live note is newer, so the selected revision is the old side.
          const isComparingWithPrevious = compareTarget === 'previous'
          const oldContent = isComparingWithPrevious ? comparisonContent : selectedRevision.payload.content
          const newContent = isComparingWithPrevious ? selectedRevision.payload.content : comparisonContent
          const oldLabel = t(isComparingWithPrevious ? 'diffPreviousRevision' : 'diffSelectedRevision')
          const newLabel = t(isComparingWithPrevious ? 'diffSelectedRevision' : 'diffCurrentNote')
          return (
            <RevisionDiffView oldContent={oldContent} newContent={newContent} oldLabel={oldLabel} newLabel={newLabel} />
          )
        }
        return <ReadonlyNoteContent note={note} content={selectedRevision.payload.content} showLinkedItems={false} />
      default:
        return null
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-grow flex-col">
      <CompareControls noteHistoryController={noteHistoryController} />
      <div className="relative min-h-0 flex-grow">{renderBody()}</div>
    </div>
  )
}

export default observer(HistoryModalContentPane)
