import { observer } from 'mobx-react-lite'
import { FunctionComponent, useCallback, useMemo } from 'react'
import Icon from '@/Components/Icon/Icon'
import { NotesController } from '@/Controllers/NotesController/NotesController'
import { classNames } from '@standardrednotes/utils'
import { PIN_NOTE_COMMAND } from '@standardrednotes/ui-services'
import { useShortcutLabel } from '../KeyboardShortcutIndicator/shortcutKeyLabel'
import { useKeyboardService } from '../KeyboardServiceProvider'
import StyledTooltip from '../StyledTooltip/StyledTooltip'
import { useTranslation } from 'react-i18next'

type Props = {
  className?: string
  notesController: NotesController
  onClickPreprocessing?: () => Promise<void>
}

const PinNoteButton: FunctionComponent<Props> = ({ className = '', notesController, onClickPreprocessing }: Props) => {
  const { t } = useTranslation(['settings', 'common'])
  const shortcutLabel = useShortcutLabel()
  const notes = notesController.selectedNotes
  const pinned = notes.some((note) => note.pinned)

  const togglePinned = useCallback(async () => {
    if (onClickPreprocessing) {
      await onClickPreprocessing()
    }
    notesController.togglePinSelectedNotes()
  }, [onClickPreprocessing, notesController])

  const keyboardService = useKeyboardService()

  const shortcut = useMemo(
    () => shortcutLabel(keyboardService.keyboardShortcutForCommand(PIN_NOTE_COMMAND)),
    [keyboardService, shortcutLabel],
  )

  const label =
    notes.length > 1
      ? t(pinned ? 'workspaceUnpinSelectedNotes' : 'workspacePinSelectedNotes')
      : t(pinned ? 'common:unpin' : 'common:pin')

  return (
    <StyledTooltip label={shortcut ? `${label} (${shortcut})` : label} localizeLabel={false}>
      <button
        className={classNames(
          'sn-icon-button flex h-10 min-w-10 cursor-pointer items-center justify-center',
          'focus:bg-contras border-border text-neutral hover:bg-contrast rounded-full border border-solid',
          `md:h-8 md:min-w-8 ${pinned ? 'toggled' : ''}`,
          className,
        )}
        onClick={togglePinned}
        aria-label={label}
      >
        <Icon type="pin" className="block" />
      </button>
    </StyledTooltip>
  )
}

export default observer(PinNoteButton)
