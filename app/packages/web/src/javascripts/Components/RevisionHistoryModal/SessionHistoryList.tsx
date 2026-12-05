import { Fragment, FunctionComponent, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useListKeyboardNavigation } from '@/Hooks/useListKeyboardNavigation'
import HistoryListItem from './HistoryListItem'
import { observer } from 'mobx-react-lite'
import { NoteHistoryController } from '@/Controllers/NoteHistory/NoteHistoryController'
import { formatDateAsMonthYearString, getRevisionEntryDate, revisionGroupKey } from './utils'

type Props = {
  noteHistoryController: NoteHistoryController
  onSelectRevision: () => void
}

const SessionHistoryList: FunctionComponent<Props> = ({ noteHistoryController, onSelectRevision }) => {
  const { sessionHistory, selectedRevision, selectSessionRevision } = noteHistoryController
  const { t, i18n } = useTranslation('notes')
  const locale = i18n.resolvedLanguage

  const [listElement, setListElement] = useState<HTMLDivElement | null>(null)

  useListKeyboardNavigation(listElement)

  const sessionHistoryLength = useMemo(
    () => sessionHistory?.map((group) => group.entries).flat().length,
    [sessionHistory],
  )

  return (
    <div
      className={`flex h-full w-full flex-col focus:shadow-none ${
        !sessionHistoryLength ? 'items-center justify-center' : ''
      }`}
      ref={setListElement}
    >
      {sessionHistory?.map((group) => {
        if (group.entries && group.entries.length) {
          return (
            <Fragment key={revisionGroupKey(group.title)}>
              <div className="text-passive-0 mt-2.5 mb-1 px-3 text-sm font-semibold uppercase select-none">
                {typeof group.title === 'string' ? t(group.title) : formatDateAsMonthYearString(group.title, locale)}
              </div>
              {group.entries.map((entry, index) => (
                <HistoryListItem
                  key={index}
                  isSelected={selectedRevision?.payload.updated_at === entry.payload.updated_at}
                  onClick={() => {
                    selectSessionRevision(entry)
                    onSelectRevision()
                  }}
                >
                  {getRevisionEntryDate(entry).toLocaleString(locale)}
                </HistoryListItem>
              ))}
            </Fragment>
          )
        } else {
          return null
        }
      })}
      {!sessionHistoryLength && <div className="text-passive-0 text-sm select-none">{t('reviewHistoryNoSession')}</div>}
    </div>
  )
}

export default observer(SessionHistoryList)
