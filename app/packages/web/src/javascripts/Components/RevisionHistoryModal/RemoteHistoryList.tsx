import { observer } from 'mobx-react-lite'
import { Fragment, FunctionComponent, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useListKeyboardNavigation } from '@/Hooks/useListKeyboardNavigation'
import HistoryListItem from './HistoryListItem'
import { formatDateAsMonthYearString, previewHistoryEntryTitle, revisionGroupKey } from './utils'
import { RevisionMetadata } from '@standardrednotes/snjs'
import { NoteHistoryController } from '@/Controllers/NoteHistory/NoteHistoryController'
import Spinner from '@/Components/Spinner/Spinner'

type RemoteHistoryListProps = {
  noteHistoryController: NoteHistoryController
  onSelectRevision: () => void
}

const RemoteHistoryList: FunctionComponent<RemoteHistoryListProps> = ({ noteHistoryController, onSelectRevision }) => {
  const { remoteHistory, isFetchingRemoteHistory, selectRemoteRevision, selectedEntry } = noteHistoryController
  const { t, i18n } = useTranslation('notes')
  const locale = i18n.resolvedLanguage

  const [listElement, setListElement] = useState<HTMLDivElement | null>(null)

  useListKeyboardNavigation(listElement)

  const remoteHistoryLength = useMemo(() => remoteHistory?.map((group) => group.entries).flat().length, [remoteHistory])

  return (
    <div
      className={`flex h-full w-full flex-col focus:shadow-none ${
        isFetchingRemoteHistory || !remoteHistoryLength ? 'items-center justify-center' : ''
      }`}
      ref={setListElement}
    >
      {isFetchingRemoteHistory && (
        <span role="status" aria-label={t('loadingRevisionHistory')}>
          <Spinner className="h-5 w-5" />
        </span>
      )}
      {remoteHistory?.map((group) => {
        if (group.entries && group.entries.length) {
          return (
            <Fragment key={revisionGroupKey(group.title)}>
              <div className="text-passive-0 mt-2.5 mb-1 px-3 text-sm font-semibold uppercase select-none">
                {typeof group.title === 'string' ? t(group.title) : formatDateAsMonthYearString(group.title, locale)}
              </div>
              {group.entries.map((entry) => (
                <HistoryListItem
                  key={entry.uuid}
                  isSelected={(selectedEntry as RevisionMetadata)?.uuid === entry.uuid}
                  onClick={() => {
                    void selectRemoteRevision(entry)
                    onSelectRevision()
                  }}
                >
                  <div className="flex flex-grow items-center justify-between">
                    <div>
                      <div>{previewHistoryEntryTitle(entry, locale)}</div>
                      {entry.automatic_checkpoint && (
                        <div className="text-passive-0 mt-0.5 text-xs">
                          {t('reviewHistoryCheckpoint', { count: entry.coalesced_changes ?? 1 })}
                        </div>
                      )}
                      {entry.edited_by_uuid && (
                        <div className="text-passive-0 mt-0.5 text-xs">
                          {t('reviewHistoryEditedBy', { author: entry.edited_by_uuid.slice(0, 8) })}
                        </div>
                      )}
                    </div>
                  </div>
                </HistoryListItem>
              ))}
            </Fragment>
          )
        } else {
          return null
        }
      })}
      {!remoteHistoryLength && !isFetchingRemoteHistory && (
        <div className="text-passive-0 text-sm select-none">{t('reviewHistoryNoRemote')}</div>
      )}
    </div>
  )
}

export default observer(RemoteHistoryList)
