import { WebApplication } from '@/Application/WebApplication'
import { NotesController } from '@/Controllers/NotesController/NotesController'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import RoundIconButton from '../Button/RoundIconButton'
import Popover from '../Popover/Popover'
import ChangeEditorMultipleMenu from './ChangeEditorMultipleMenu'

type Props = {
  application: WebApplication
  notesController: NotesController
}

const ChangeMultipleButton = ({ application, notesController }: Props) => {
  const { t } = useTranslation('notes')
  const label = t('changeNoteType')
  const changeButtonRef = useRef<HTMLButtonElement>(null)
  const [isChangeMenuOpen, setIsChangeMenuOpen] = useState(false)
  const toggleMenu = () => setIsChangeMenuOpen((open) => !open)
  const [disableClickOutside, setDisableClickOutside] = useState(false)

  return (
    <>
      <RoundIconButton label={label} onClick={toggleMenu} ref={changeButtonRef} icon="plain-text" />
      <Popover
        title={label}
        togglePopover={toggleMenu}
        disableClickOutside={disableClickOutside}
        anchorElement={changeButtonRef}
        open={isChangeMenuOpen}
        className="md:pb-1"
      >
        <ChangeEditorMultipleMenu
          application={application}
          notes={notesController.selectedNotes}
          setDisableClickOutside={setDisableClickOutside}
        />
      </Popover>
    </>
  )
}

export default ChangeMultipleButton
