import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { alertDialog } from '@standardrednotes/ui-services'
import { MenuItemIconSize } from '@/Constants/TailwindClassNames'
import { useApplication } from '../ApplicationProvider'
import MenuItem from '../Menu/MenuItem'
import { trashSelection } from './trashSelection'

const TrashMenuOptions = ({ closeMenu }: { closeMenu: () => void }) => {
  const application = useApplication()
  const { t } = useTranslation(['common', 'notes'])
  const selection = trashSelection(application)
  const run = (action: () => Promise<void>) => {
    void action().catch(() => alertDialog({ text: () => t('notes:trashActionFailed') }))
    closeMenu()
  }

  return (
    <>
      <MenuItem
        icon="restore"
        iconClassName={`text-success mr-2 ${MenuItemIconSize}`}
        disabled={selection.disabled}
        onClick={() => run(selection.restore)}
      >
        <span className="text-success">
          {selection.count > 1 ? t('notes:trashActionRestoreSelected') : t('restore')}
        </span>
      </MenuItem>
      <MenuItem
        icon="trash"
        iconClassName={`text-danger mr-2 ${MenuItemIconSize}`}
        disabled={selection.disabled}
        onClick={() => run(selection.deletePermanently)}
      >
        <span className="text-danger">
          {selection.count > 1 ? t('notes:trashActionDeleteSelected') : t('deletePermanently')}
        </span>
      </MenuItem>
    </>
  )
}

export default observer(TrashMenuOptions)
