import { observer } from 'mobx-react-lite'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import HistoryListContainer from './HistoryListContainer'
import { RevisionHistoryModalContentProps } from './RevisionHistoryModalProps'
import HistoryModalFooter from './HistoryModalFooter'
import HistoryModalContentPane from './HistoryModalContentPane'
import { NoteHistoryController } from '@/Controllers/NoteHistory/NoteHistoryController'
import Icon from '../Icon/Icon'
import { classNames } from '@standardrednotes/utils'
import { HistoryModalMobileTab } from './utils'
import MobileModalAction from '../Modal/MobileModalAction'
import Popover from '../Popover/Popover'
import MobileModalHeader from '../Modal/MobileModalHeader'
import { useApplication } from '../ApplicationProvider'
import { useItemVaultInfo } from '@/Hooks/useItemVaultInfo'

const HistoryModalDialogContent = ({
  dismissModal,
  note,
  startComparing = false,
}: RevisionHistoryModalContentProps) => {
  const application = useApplication()
  const { t } = useTranslation(['notes', 'common'])

  const [noteHistoryController] = useState(
    () =>
      new NoteHistoryController(
        note,
        application.itemListController,
        application.items,
        application.mutator,
        application.sync,
        application.actions,
        application.history,
        application.alerts,
        application.getRevision,
        application.listRevisions,
        application.deleteRevision,
        application.changeAndSaveItem,
        application.protections,
        startComparing,
      ),
  )

  const [selectedMobileTab, setSelectedMobileTab] = useState<HistoryModalMobileTab>(startComparing ? 'Content' : 'List')

  useEffect(() => {
    return () => noteHistoryController.deinit()
  }, [noteHistoryController])
  const tabOptionRef = useRef<HTMLButtonElement>(null)
  const [showTabMenu, setShowTabMenu] = useState(false)
  const toggleTabMenu = () => setShowTabMenu((show) => !show)

  const { vault } = useItemVaultInfo(note)
  const isReadonly =
    application.sessions.isCurrentSessionReadOnly() ||
    Boolean(vault && application.vaultUsers.isCurrentUserReadonlyVaultMember(vault))

  return (
    <>
      <MobileModalHeader className="border-border items-center border-b px-2 py-1 md:hidden">
        <MobileModalAction
          type="secondary"
          action={toggleTabMenu}
          slot="left"
          ref={tabOptionRef}
          aria-label={t('reviewHistoryViews')}
          aria-expanded={showTabMenu}
        >
          <div className="border-border rounded-full border p-0.5">
            <Icon type="more" />
          </div>
        </MobileModalAction>
        <Popover
          title={t('reviewHistoryViews')}
          open={showTabMenu}
          anchorElement={tabOptionRef}
          disableMobileFullscreenTakeover={true}
          togglePopover={toggleTabMenu}
          align="start"
          portal={false}
          className="divide-border border-border w-1/2 !min-w-0 divide-y border"
        >
          <button
            onClick={() => {
              setSelectedMobileTab('List')
              toggleTabMenu()
            }}
            className="hover:bg-contrast focus:bg-info-backdrop p-1.5 text-base font-semibold focus:shadow-none focus:outline-none"
          >
            {t('reviewHistoryList')}
          </button>
          <button
            onClick={() => {
              setSelectedMobileTab('Content')
              toggleTabMenu()
            }}
            className="hover:bg-contrast focus:bg-info-backdrop p-1.5 text-base font-semibold focus:shadow-none focus:outline-none"
          >
            {t('reviewHistoryContents')}
          </button>
        </Popover>
        <div className="text-center text-base font-semibold">{t('openRevisionHistory')}</div>
        <MobileModalAction type="primary" slot="right" action={dismissModal}>
          {t('common:done')}
        </MobileModalAction>
      </MobileModalHeader>
      <div className="flex min-h-0 flex-grow">
        <div
          className={classNames(
            'w-full md:flex md:w-auto md:min-w-60',
            selectedMobileTab === 'List' ? 'flex' : 'hidden',
          )}
        >
          <HistoryListContainer
            noteHistoryController={noteHistoryController}
            selectMobileModalTab={setSelectedMobileTab}
          />
        </div>
        <div
          className={classNames(
            'relative flex-grow flex-col md:flex',
            selectedMobileTab === 'Content' ? 'flex' : 'hidden',
          )}
        >
          <HistoryModalContentPane noteHistoryController={noteHistoryController} note={note} />
        </div>
      </div>
      <HistoryModalFooter
        dismissModal={dismissModal}
        noteHistoryController={noteHistoryController}
        readonly={isReadonly}
      />
    </>
  )
}

export default observer(HistoryModalDialogContent)
