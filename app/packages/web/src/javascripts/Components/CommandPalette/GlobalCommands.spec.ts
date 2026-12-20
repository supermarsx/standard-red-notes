jest.mock('@/Achievements', () => ({
  achievements: [],
  METRICS: {},
}))

jest.mock('../Constellation/constellationWindow', () => ({
  openOrFocusConstellationWindow: jest.fn(),
}))

jest.mock('@/Diary/diaryService', () => ({
  openOrCreateDiaryEntry: jest.fn(),
}))

import i18next from 'i18next'
import { buildI18nResources } from '@/Internationalization/Resources'
import { loadLocaleTranslations } from '@/Internationalization/loadLocaleTranslations'
import { OPEN_NOTE_HISTORY_COMMAND, TOGGLE_LIST_PANE_KEYBOARD_COMMAND } from '@standardrednotes/ui-services'
import { HistoryModalController } from '@/Controllers/NoteHistory/HistoryModalController'
import { GLOBAL_COMMANDS, registerGlobalCommands } from './GlobalCommands'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { CommandService } from './CommandService'

describe('GLOBAL_COMMANDS — a single Files entry', () => {
  // Commands whose title names Files as the destination. Keyword matching is
  // deliberately not used here: 'profile' on the account command contains 'file'.
  const filesCommands = GLOBAL_COMMANDS.filter((command) => /\bfiles\b/i.test(command.title))

  it('exposes exactly one Files command', () => {
    expect(filesCommands.map((command) => command.id)).toEqual(['global-open-files'])
  })

  it('no longer exposes the smart-view "Go to files" duplicate', () => {
    expect(GLOBAL_COMMANDS.find((command) => command.id === 'global-go-files')).toBeUndefined()
  })

  it('routes the surviving Files command to the Files tab, not the smart view', () => {
    const openPaneTab = jest.fn()
    const selectFilesView = jest.fn()
    const application = {
      paneController: { openPaneTab },
      navigationController: { selectFilesView },
    }

    const command = GLOBAL_COMMANDS.find((entry) => entry.id === 'global-open-files')
    expect(command).toBeDefined()

    command?.run(application as never)

    expect(openPaneTab).toHaveBeenCalledWith(AppPaneId.Files)
    expect(selectFilesView).not.toHaveBeenCalled()
  })

  it('keeps the removed command’s search terms on the surviving entry', () => {
    const command = GLOBAL_COMMANDS.find((entry) => entry.id === 'global-open-files')

    expect(command?.keywords).toEqual(expect.arrayContaining(['navigate', 'attachments']))
  })
})

it('registers translated command titles while retaining stable command IDs', async () => {
  const instance = i18next.createInstance()
  await instance.init({ resources: buildI18nResources(), lng: 'pt-PT', fallbackLng: false })
  const dispose = jest.fn()
  const add = jest.fn(() => dispose)
  const application = { commands: { add }, hasPasscode: () => false }

  const unregister = registerGlobalCommands(application as never, (id, defaultValue) =>
    instance.t(`settings:commandTitle_${id}`, { defaultValue }),
  )

  expect(add).toHaveBeenCalledWith(
    'global-open-files',
    'Abrir ficheiros',
    expect.any(Function),
    'attachment-file',
    undefined,
  )
  unregister()
  expect(dispose).toHaveBeenCalledTimes(add.mock.calls.length)
})

it('resolves registered note action names again when the interface language changes', async () => {
  const instance = i18next.createInstance()
  await instance.init({ resources: buildI18nResources(), lng: 'en-US', fallbackLng: false })
  const commands = new CommandService({} as never, {} as never)
  const run = jest.fn()
  const dispose = commands.add('trash-current', () => instance.t('settings:commandTitle_trash-current'), run)
  expect(commands.getCommandDescriptions()[0].description).toBe('Move selected notes to Trash')
  await instance.changeLanguage('en-GB')
  expect(commands.getCommandDescription('trash-current')?.description).toBe('Move selected notes to the Bin')
  await instance.changeLanguage('pt-PT')
  expect(commands.getCommandDescriptions()[0].description).toBe('Mover notas selecionadas para o lixo')
  commands.triggerCommand('trash-current')
  expect(run).toHaveBeenCalledTimes(1)
  dispose()
  expect(commands.getCommandDescriptions()).toEqual([])
})

it('refreshes shortcut-backed palette labels and recent commands without re-registering the handler', async () => {
  await i18next.init({ resources: buildI18nResources(), lng: 'en-US', fallbackLng: 'en-US' })
  const removeHandler = jest.fn()
  const addCommandHandler = jest.fn(() => removeHandler)
  const commands = new CommandService({ addCommandHandler } as never, {} as never)
  const run = jest.fn()
  const id = String(TOGGLE_LIST_PANE_KEYBOARD_COMMAND.description)
  const note = { uuid: 'selected-note' }
  const history = new HistoryModalController({ firstSelectedNote: note } as never, commands, {} as never)
  const historyId = String(OPEN_NOTE_HISTORY_COMMAND.description)
  const dispose = commands.addWithShortcut(
    TOGGLE_LIST_PANE_KEYBOARD_COMMAND,
    'General',
    'Toggle notes panel',
    run,
    undefined,
    'settings:shortcutSettingsToggleNotesList',
  )

  expect(commands.getCommandDescription(id)?.description).toBe('Show or hide the notes list')
  expect(commands.getCommandDescription(historyId)?.description).toBe('Open note history')

  await loadLocaleTranslations(i18next, 'fr')
  await i18next.changeLanguage('fr')
  expect(commands.getCommandDescription(id)?.description).toBe('Afficher ou masquer la liste des notes')
  expect(commands.getCommandDescription(historyId)?.description).toBe('Ouvrir l’historique de la note')

  commands.triggerCommand(id)
  commands.triggerCommand(historyId)
  expect(run).toHaveBeenCalledTimes(1)
  expect(history.note).toMatchObject(note)
  expect(addCommandHandler).toHaveBeenCalledTimes(2)
  dispose()
  history.deinit()
  expect(removeHandler).toHaveBeenCalledTimes(2)
  expect(commands.getCommandDescription(id)).toBeUndefined()
  expect(commands.getCommandDescription(historyId)).toBeUndefined()
})
