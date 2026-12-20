import { Action } from '@standardrednotes/snjs'
import { FunctionComponent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useListKeyboardNavigation } from '@/Hooks/useListKeyboardNavigation'
import HistoryListItem from './HistoryListItem'
import { NoteHistoryController } from '@/Controllers/NoteHistory/NoteHistoryController'

type Props = {
  legacyHistory: Action[] | undefined
  noteHistoryController: NoteHistoryController
  onSelectRevision: () => void
}

const LegacyHistoryList: FunctionComponent<Props> = ({ legacyHistory, noteHistoryController, onSelectRevision }) => {
  const { selectLegacyRevision, selectedEntry } = noteHistoryController
  const { t } = useTranslation('notes')

  const [listElement, setListElement] = useState<HTMLDivElement | null>(null)

  useListKeyboardNavigation(listElement)

  return (
    <div
      className={`flex h-full w-full flex-col focus:shadow-none ${
        !legacyHistory?.length ? 'items-center justify-center' : ''
      }`}
      ref={setListElement}
    >
      {legacyHistory?.map((entry) => {
        const selectedEntryUrl = (selectedEntry as Action)?.subactions?.[0].url
        const url = entry.subactions?.[0].url

        return (
          <HistoryListItem
            key={url}
            isSelected={selectedEntryUrl === url}
            onClick={() => {
              void selectLegacyRevision(entry)
              onSelectRevision()
            }}
          >
            {entry.label}
          </HistoryListItem>
        )
      })}
      {!legacyHistory?.length && <div className="text-passive-0 text-sm select-none">{t('reviewHistoryNoLegacy')}</div>}
    </div>
  )
}

export default LegacyHistoryList
