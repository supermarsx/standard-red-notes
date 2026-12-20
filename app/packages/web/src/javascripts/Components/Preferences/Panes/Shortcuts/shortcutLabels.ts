import { KEYBOARD_COMMAND_CATALOG, KeyboardShortcutCategory } from '@standardrednotes/ui-services'
import { TFunction } from 'i18next'

export const shortcutCategoryKeys = {
  General: 'preferences:general',
  'Notes list': 'shortcutHelpNotesList',
  'Current note': 'shortcutSettingsCurrentNote',
  'Super notes': 'shortcutSettingsRedNotes',
  Formatting: 'shortcutSettingsFormatting',
} as const satisfies Record<KeyboardShortcutCategory, string>

const commandLabelKeys = {
  SUPER_FORMAT_BOLD: 'editor:bold',
  SUPER_FORMAT_ITALIC: 'editor:italic',
  SUPER_FORMAT_UNDERLINE: 'editor:underline',
  SUPER_FORMAT_STRIKETHROUGH: 'editor:strikethrough',
  SUPER_FORMAT_HIGHLIGHT: 'editor:highlight',
  SUPER_FORMAT_CODE: 'editor:inlineCode',
  SUPER_FORMAT_SUBSCRIPT: 'editor:subscript',
  SUPER_FORMAT_SUPERSCRIPT: 'editor:superscript',
  SUPER_FORMAT_PARAGRAPH: 'shortcutSettingsNormalParagraph',
  SUPER_FORMAT_QUOTE: 'editor:quote',
  SUPER_FORMAT_BULLET: 'editor:bulletedList',
  SUPER_FORMAT_NUMBER: 'editor:numberedList',
  SUPER_FORMAT_CHECK: 'editor:checkList',
  SUPER_FORMAT_INDENT: 'shortcutSettingsIndent',
  SUPER_FORMAT_OUTDENT: 'shortcutSettingsOutdent',
  SUPER_FORMAT_LEFT: 'editor:alignLeft',
  SUPER_FORMAT_CENTER: 'editor:alignCenter',
  SUPER_FORMAT_RIGHT: 'editor:alignRight',
  SUPER_FORMAT_JUSTIFY: 'editor:justify',
  TOGGLE_LIST_PANE_KEYBOARD_COMMAND: 'shortcutSettingsToggleNotesList',
  TOGGLE_NAVIGATION_PANE_KEYBOARD_COMMAND: 'shortcutSettingsToggleNavigation',
  TOGGLE_FOCUS_MODE_COMMAND: 'shortcutSettingsToggleFocus',
  TOGGLE_DARK_MODE_COMMAND: 'commandTitle_global-toggle-dark-mode',
  OPEN_PREFERENCES_COMMAND: 'commandTitle_global-open-preferences',
  TOGGLE_KEYBOARD_SHORTCUTS_MODAL: 'shortcutHelpToggle',
  TOGGLE_COMMAND_PALETTE: 'shortcutSettingsTogglePalette',
  CREATE_NEW_NOTE_KEYBOARD_COMMAND: 'commandTitle_global-create-note',
  NEXT_LIST_ITEM_KEYBOARD_COMMAND: 'shortcutHelpNextListItem',
  PREVIOUS_LIST_ITEM_KEYBOARD_COMMAND: 'shortcutHelpPreviousListItem',
  SEARCH_KEYBOARD_COMMAND: 'commandTitle_global-focus-search',
  SELECT_ALL_ITEMS_KEYBOARD_COMMAND: 'shortcutSettingsSelectNotes',
  CREATE_NEW_TAG_COMMAND: 'commandTitle_global-create-tag',
  FOCUS_TAGS_INPUT_COMMAND: 'shortcutSettingsFocusTags',
  CAPTURE_SAVE_COMMAND: 'shortcutSettingsSaveNote',
  DELETE_NOTE_KEYBOARD_COMMAND: 'shortcutSettingsDeleteNote',
  STAR_NOTE_COMMAND: 'shortcutSettingsToggleStar',
  PIN_NOTE_COMMAND: 'shortcutSettingsTogglePin',
  OPEN_NOTE_HISTORY_COMMAND: 'shortcutSettingsOpenHistory',
  CHANGE_EDITOR_COMMAND: 'commandTitle_global-change-editor',
  CHANGE_EDITOR_WIDTH_COMMAND: 'editorAppearanceWidthChange',
  SUPER_TOGGLE_TOOLBAR: 'shortcutSettingsToggleToolbar',
  SUPER_TOGGLE_SEARCH: 'shortcutSettingsToggleSearch',
  SUPER_SEARCH_TOGGLE_REPLACE_MODE: 'shortcutSettingsToggleReplace',
  SUPER_SEARCH_TOGGLE_CASE_SENSITIVE: 'shortcutSettingsToggleCase',
  SUPER_SEARCH_NEXT_RESULT: 'files:nextMatch',
  SUPER_SEARCH_PREVIOUS_RESULT: 'files:previousMatch',
  SUPER_SHOW_MARKDOWN_PREVIEW: 'shortcutSettingsToggleMarkdown',
} as const

const commandLabels = new Map(KEYBOARD_COMMAND_CATALOG.map((entry) => [entry.command.description, entry.label]))

export const shortcutNamespaces = ['settings', 'editor', 'common', 'auth', 'files', 'preferences'] as const

export function shortcutCommandLabel(
  t: TFunction<typeof shortcutNamespaces>,
  commandKey: string,
  fallback?: string,
): string {
  const heading = /^SUPER_FORMAT_H([1-6])$/.exec(commandKey)
  if (heading) {
    return t('editor:contextHeadingNumber', { level: Number(heading[1]) })
  }
  const labelKey = Object.hasOwn(commandLabelKeys, commandKey)
    ? commandLabelKeys[commandKey as keyof typeof commandLabelKeys]
    : undefined
  const defaultValue = fallback ?? commandLabels.get(commandKey) ?? commandKey
  return labelKey ? t(labelKey, { defaultValue }) : defaultValue
}
