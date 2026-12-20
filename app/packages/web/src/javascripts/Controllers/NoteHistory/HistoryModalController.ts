import { InternalEventBusInterface, SNNote } from '@standardrednotes/snjs'
import { OPEN_NOTE_HISTORY_COMMAND } from '@standardrednotes/ui-services'
import { action, makeObservable, observable } from 'mobx'
import { AbstractViewController } from '../Abstract/AbstractViewController'
import { NotesControllerInterface } from '../NotesController/NotesControllerInterface'
import { CommandService } from '../../Components/CommandPalette/CommandService'

export class HistoryModalController extends AbstractViewController {
  note?: SNNote = undefined
  startComparing = false

  override deinit(): void {
    super.deinit()
    this.note = undefined
  }

  constructor(
    notesController: NotesControllerInterface,
    commandService: CommandService,
    eventBus: InternalEventBusInterface,
  ) {
    super(eventBus)

    makeObservable(this, {
      note: observable,
      startComparing: observable,
      openModal: action,
      dismissModal: action,
    })

    this.disposers.push(
      commandService.addWithShortcut(
        OPEN_NOTE_HISTORY_COMMAND,
        'Current note',
        'Open note history',
        () => {
          this.openModal(notesController.firstSelectedNote)
          return true
        },
        undefined,
        'settings:shortcutSettingsOpenHistory',
      ),
    )
  }

  openModal = (note: SNNote | undefined, startComparing = false) => {
    this.startComparing = startComparing
    this.note = note
  }

  dismissModal = () => {
    this.note = undefined
  }
}
