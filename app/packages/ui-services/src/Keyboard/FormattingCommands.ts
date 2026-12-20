import { KeyboardCommand } from './KeyboardCommands'
import { KeyboardModifier, getPrimaryModifier } from './KeyboardModifier'
import { KeyboardShortcut } from './KeyboardShortcut'
import { Platform } from '@standardrednotes/models'

const actions = [
  ['bold', 'Bold'],
  ['italic', 'Italic'],
  ['underline', 'Underline'],
  ['strikethrough', 'Strikethrough'],
  ['highlight', 'Highlight'],
  ['code', 'Inline code'],
  ['subscript', 'Subscript'],
  ['superscript', 'Superscript'],
  ['h1', 'Heading 1'],
  ['h2', 'Heading 2'],
  ['h3', 'Heading 3'],
  ['h4', 'Heading 4'],
  ['h5', 'Heading 5'],
  ['h6', 'Heading 6'],
  ['paragraph', 'Normal paragraph'],
  ['quote', 'Block quote'],
  ['bullet', 'Bulleted list'],
  ['number', 'Numbered list'],
  ['check', 'Checklist'],
  ['indent', 'Increase indentation'],
  ['outdent', 'Decrease indentation'],
  ['left', 'Align left'],
  ['center', 'Align center'],
  ['right', 'Align right'],
  ['justify', 'Justify'],
] as const
export type FormattingAction = (typeof actions)[number][0]
export const FORMATTING_COMMANDS = actions.map(([action, label]) => ({
  action,
  label,
  command: Symbol(`SUPER_FORMAT_${action.toUpperCase()}`) as KeyboardCommand,
}))

export function formattingShortcuts(platform: Platform): KeyboardShortcut[] {
  const primary = getPrimaryModifier(platform)
  return FORMATTING_COMMANDS.map(({ action, command }) => {
    const key =
      action === 'bold'
        ? 'b'
        : action === 'italic'
          ? 'i'
          : action === 'underline'
            ? 'u'
            : action === 'strikethrough'
              ? 'x'
              : undefined
    // Lexical owns execution and preventDefault inside the note body.
    return {
      command,
      key,
      modifiers: key ? (action === 'strikethrough' ? [primary, KeyboardModifier.Shift] : [primary]) : undefined,
      preventDefault: false,
    }
  })
}
