import { observer } from 'mobx-react-lite'
import NotesOptions from '@/Components/NotesOptions/NotesOptions'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Popover from '../Popover/Popover'
import Menu from '../Menu/Menu'
import { useApplication } from '../ApplicationProvider'

const NotesContextMenu = () => {
  const application = useApplication()
  const { t } = useTranslation('notes')

  const { contextMenuOpen, contextMenuClickLocation, setContextMenuOpen } = application.notesController

  const closeMenu = () => setContextMenuOpen(!contextMenuOpen)

  const [disableClickOutside, setDisableClickOutside] = useState(false)
  const handleDisableClickOutsideRequest = useCallback((disabled: boolean) => {
    setDisableClickOutside(disabled)
  }, [])

  return (
    <Popover
      compactMenu
      title={t('noteOptions')}
      align="start"
      anchorPoint={{
        x: contextMenuClickLocation.x,
        y: contextMenuClickLocation.y,
      }}
      disableClickOutside={disableClickOutside}
      open={contextMenuOpen}
      togglePopover={closeMenu}
    >
      <Menu className="select-none" a11yLabel={t('noteOptionsMenu')}>
        <NotesOptions
          notes={application.notesController.selectedNotes}
          requestDisableClickOutside={handleDisableClickOutsideRequest}
          closeMenu={closeMenu}
        />
      </Menu>
    </Popover>
  )
}

export default observer(NotesContextMenu)
