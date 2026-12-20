import { GenerateUuid, IconType } from '@standardrednotes/snjs'
import { KeyboardCommand, KeyboardService, KeyboardShortcutCategory } from '@standardrednotes/ui-services'
import i18n from 'i18next'
import mergeRegister from '../../Hooks/mergeRegister'

type CommandInfo = {
  description: string
  icon: IconType
  shortcut_id?: KeyboardCommand
}

type CommandDescription = { id: string } & CommandInfo

export class CommandService {
  #commandInfo = new Map<string, Omit<CommandInfo, 'description'> & { describe: () => string }>()
  #commandHandlers = new Map<string, () => void>()

  constructor(
    private keyboardService: KeyboardService,
    private generateUuid: GenerateUuid,
  ) {}

  public add(
    id: string,
    description: string | (() => string),
    handler: () => void,
    icon?: IconType,
    shortcut_id?: KeyboardCommand,
  ) {
    const describe = typeof description === 'string' ? () => description : description
    this.#commandInfo.set(id, { describe, icon: icon ?? 'info', shortcut_id })
    this.#commandHandlers.set(id, handler)
    return () => {
      this.#commandInfo.delete(id)
      this.#commandHandlers.delete(id)
    }
  }

  public addWithShortcut(
    id: KeyboardCommand,
    category: KeyboardShortcutCategory,
    description: string,
    handler: (event?: KeyboardEvent, data?: unknown) => void,
    icon?: IconType,
    descriptionKey?: string,
  ) {
    return mergeRegister(
      this.add(
        id.description ?? this.generateUuid.execute().getValue(),
        descriptionKey
          ? () => (i18n.isInitialized ? i18n.t(descriptionKey, { defaultValue: description }) : description)
          : description,
        handler,
        icon,
        id,
      ),
      this.keyboardService.addCommandHandler({
        command: id,
        category,
        description,
        descriptionKey,
        onKeyDown: handler,
      }),
    )
  }

  public triggerCommand(id: string) {
    const handler = this.#commandHandlers.get(id)
    if (handler) {
      handler()
    }
  }

  public getCommandDescriptions() {
    const descriptions: CommandDescription[] = []
    for (const [id, { describe, icon, shortcut_id }] of this.#commandInfo) {
      descriptions.push({ id, description: describe(), icon, shortcut_id })
    }
    return descriptions
  }

  public getCommandDescription(id: string): CommandDescription | undefined {
    const command = this.#commandInfo.get(id)
    if (!command) {
      return
    }
    const { describe, ...details } = command
    return { id, ...details, description: describe() }
  }
}
