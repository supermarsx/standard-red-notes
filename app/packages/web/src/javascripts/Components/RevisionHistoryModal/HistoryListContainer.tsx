import { NoteHistoryController } from '@/Controllers/NoteHistory/NoteHistoryController'
import { observer } from 'mobx-react-lite'
import { FunctionComponent, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import LegacyHistoryList from './LegacyHistoryList'
import RemoteHistoryList from './RemoteHistoryList'
import { RevisionType } from './RevisionType'
import SessionHistoryList from './SessionHistoryList'
import { HistoryModalMobileTab } from './utils'

type Props = {
  noteHistoryController: NoteHistoryController
  selectMobileModalTab: (tab: HistoryModalMobileTab) => void
}

const tabLabels = {
  [RevisionType.Remote]: 'reviewHistoryRemote',
  [RevisionType.Session]: 'reviewHistorySession',
  [RevisionType.Legacy]: 'reviewHistoryLegacy',
} as const

const HistoryListContainer: FunctionComponent<Props> = ({ noteHistoryController, selectMobileModalTab }) => {
  const { legacyHistory, currentTab, selectTab } = noteHistoryController
  const { t } = useTranslation('notes')

  const renderTab = (type: RevisionType) => {
    const isSelected = currentTab === type

    return (
      <button
        aria-pressed={isSelected}
        className={`bg-default relative cursor-pointer border-0 px-3 py-2.5 text-sm focus:shadow-inner ${
          isSelected ? 'text-info shadow-bottom font-medium' : 'text-text'
        }`}
        onClick={() => {
          selectTab(type)
        }}
      >
        {t(tabLabels[type])}
      </button>
    )
  }

  const onSelectRevision = useCallback(() => {
    selectMobileModalTab('Content')
  }, [selectMobileModalTab])

  const renderCurrentTabList = () => {
    switch (currentTab) {
      case RevisionType.Remote:
        return <RemoteHistoryList onSelectRevision={onSelectRevision} noteHistoryController={noteHistoryController} />
      case RevisionType.Session:
        return <SessionHistoryList onSelectRevision={onSelectRevision} noteHistoryController={noteHistoryController} />
      case RevisionType.Legacy:
        return (
          <LegacyHistoryList
            onSelectRevision={onSelectRevision}
            legacyHistory={legacyHistory}
            noteHistoryController={noteHistoryController}
          />
        )
    }
  }

  return (
    <div className={'border-border flex h-full flex-grow flex-col overflow-auto border-e border-solid'}>
      <div className="border-border flex border-b border-solid">
        {renderTab(RevisionType.Remote)}
        {renderTab(RevisionType.Session)}
        {legacyHistory && legacyHistory.length > 0 && renderTab(RevisionType.Legacy)}
      </div>
      <div className={'h-full min-h-0 overflow-auto py-1.5'}>{renderCurrentTabList()}</div>
    </div>
  )
}

export default observer(HistoryListContainer)
