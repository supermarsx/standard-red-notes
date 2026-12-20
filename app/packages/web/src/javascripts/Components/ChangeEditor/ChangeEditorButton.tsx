import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { FunctionComponent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ChangeEditorMenu from './ChangeEditorMenu'
import Popover from '../Popover/Popover'
import RoundIconButton from '../Button/RoundIconButton'
import { getIconAndTintForNoteType } from '@/Utils/Items/Icons/getIconAndTintForNoteType'
import { CHANGE_EDITOR_COMMAND } from '@standardrednotes/ui-services'
import { useShortcutLabel } from '../KeyboardShortcutIndicator/shortcutKeyLabel'
import { useApplication } from '../ApplicationProvider'
import { NoteViewController } from '../NoteView/Controller/NoteViewController'
import { NoteType } from '@standardrednotes/snjs'
import { structuredNoteEditors } from '@/Constants/StructuredNoteEditors'

type Props = {
  noteViewController?: NoteViewController
  onClick?: () => void
  onClickPreprocessing?: () => Promise<void>
}

const ChangeEditorButton: FunctionComponent<Props> = ({ noteViewController, onClick, onClickPreprocessing }: Props) => {
  const application = useApplication()
  const { t } = useTranslation('notes')
  const shortcutLabel = useShortcutLabel()
  const label = t('changeNoteType')

  const note = application.notesController.firstSelectedNote
  const [isOpen, setIsOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [selectedEditor, setSelectedEditor] = useState(() => {
    return note ? application.componentManager.editorForNote(note) : undefined
  })

  const noteType = noteViewController?.isTemplateNote
    ? (noteViewController.item?.noteType ?? NoteType.Unknown)
    : note && note.noteType != NoteType.Unknown
      ? note.noteType
      : selectedEditor
        ? selectedEditor.noteType
        : NoteType.Unknown

  const [selectedEditorIcon, selectedEditorIconTint] = getIconAndTintForNoteType(noteType, true)
  const structuredEditor = structuredNoteEditors.find(
    ({ identifier }) => identifier === (noteViewController?.item?.editorIdentifier ?? note?.editorIdentifier),
  )
  const [isClickOutsideDisabled, setIsClickOutsideDisabled] = useState(false)

  const toggleMenu = useCallback(async () => {
    const willMenuOpen = !isOpen
    if (willMenuOpen && onClickPreprocessing) {
      await onClickPreprocessing()
    }
    setIsOpen(willMenuOpen)
    if (onClick) {
      onClick()
    }
  }, [isOpen, onClickPreprocessing, onClick])

  useEffect(() => {
    return application.commands.addWithShortcut(
      CHANGE_EDITOR_COMMAND,
      'Current note',
      label,
      () => {
        void toggleMenu()
      },
      'notes',
    )
  }, [application, label, toggleMenu])

  const shortcut = useMemo(
    () => application.keyboardService.keyboardShortcutForCommand(CHANGE_EDITOR_COMMAND),
    [application],
  )

  return (
    <div ref={containerRef}>
      <RoundIconButton
        label={shortcut ? `${label} (${shortcutLabel(shortcut)})` : label}
        onClick={toggleMenu}
        ref={buttonRef}
        icon={structuredEditor?.icon ?? selectedEditorIcon}
        iconClassName={`text-accessory-tint-${selectedEditorIconTint}`}
      />
      <Popover
        title={label}
        togglePopover={toggleMenu}
        disableClickOutside={isClickOutsideDisabled}
        anchorElement={buttonRef}
        open={isOpen}
        className="md:pb-1"
      >
        <ChangeEditorMenu
          application={application}
          note={note}
          setDisableClickOutside={setIsClickOutsideDisabled}
          closeMenu={() => {
            setIsOpen(false)
          }}
          onSelect={(component) => {
            setSelectedEditor(component)
          }}
        />
      </Popover>
    </div>
  )
}

export default observer(ChangeEditorButton)
