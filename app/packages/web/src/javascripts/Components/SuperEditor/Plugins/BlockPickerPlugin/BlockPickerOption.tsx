import { LexicalIconName } from '@/Components/Icon/LexicalIcons'
import { MenuOption } from '@lexical/react/LexicalTypeaheadMenuPlugin'
import { IconType } from '@standardrednotes/snjs'
import type { TFunction } from 'i18next'
import { translateBlockName } from '../Blocks/blockCatalogCopy'

export class BlockPickerOption extends MenuOption {
  title: string
  iconName: IconType | LexicalIconName
  keywords: Array<string>
  keyboardShortcut?: string
  onSelect: (queryString: string) => void
  private readonly localizedTitle?: (t: TFunction<'editor'>) => string

  constructor(
    title: string,
    options: {
      iconName: IconType | LexicalIconName
      keywords?: Array<string>
      keyboardShortcut?: string
      onSelect: (queryString: string) => void
      localizedTitle?: (t: TFunction<'editor'>) => string
    },
  ) {
    super(title)
    this.title = title
    this.keywords = options.keywords || []
    this.iconName = options.iconName
    this.keyboardShortcut = options.keyboardShortcut
    this.onSelect = options.onSelect.bind(this)
    this.localizedTitle = options.localizedTitle
  }

  displayTitle(t: TFunction<'editor'>): string {
    return this.localizedTitle?.(t) ?? translateBlockName(this.title, t)
  }
}
