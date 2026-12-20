import { useEffect } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import {
  $createParagraphNode,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_CRITICAL,
  FORMAT_ELEMENT_COMMAND,
  FORMAT_TEXT_COMMAND,
  INDENT_CONTENT_COMMAND,
  KEY_DOWN_COMMAND,
  OUTDENT_CONTENT_COMMAND,
  type ElementFormatType,
  type TextFormatType,
} from 'lexical'
import { $setBlocksType } from '@lexical/selection'
import { $createHeadingNode, $createQuoteNode, type HeadingTagType } from '@lexical/rich-text'
import { INSERT_CHECK_LIST_COMMAND, INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND } from '@lexical/list'
import {
  eventMatchesKeyAndModifiers,
  FORMATTING_COMMANDS,
  type FormattingAction,
  type KeyboardService,
} from '@standardrednotes/ui-services'

const textFormats = new Set<FormattingAction>([
  'bold',
  'italic',
  'underline',
  'strikethrough',
  'highlight',
  'code',
  'subscript',
  'superscript',
])
const alignments = new Set<FormattingAction>(['left', 'center', 'right', 'justify'])

/** Route configured chords through the editor that owns the actual note selection. */
export default function ConfiguredFormattingPlugin({ keyboardService }: { keyboardService: KeyboardService }) {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    const readBindings = () =>
      keyboardService
        .getConfigurableShortcuts()
        .filter((row) => FORMATTING_COMMANDS.some(({ command }) => row.command === command))
    let bindings = readBindings()
    const registerHelp = () =>
      keyboardService.registerExternalKeyboardShortcutHelpItems(
        bindings
          .filter((row) => !row.isDisabled && (row.effectiveShortcut.key || row.effectiveShortcut.code))
          .map((row) => ({
            ...row.effectiveShortcut,
            description: FORMATTING_COMMANDS.find(({ command }) => command === row.command)!.label,
            category: 'Formatting' as const,
          })),
      )
    let removeHelp = registerHelp()
    const stopObserving = keyboardService.addOverrideChangeObserver(() => {
      bindings = readBindings()
      removeHelp()
      removeHelp = registerHelp()
    })
    const unregister = editor.registerCommand(
      KEY_DOWN_COMMAND,
      (event) => {
        if (
          !event ||
          event.defaultPrevented ||
          event.isComposing ||
          !editor.isEditable() ||
          !$isRangeSelection($getSelection())
        ) {
          return false
        }
        const target = event.target
        if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="false"]')) {
          return false
        }
        for (const row of bindings) {
          const shortcut = row.effectiveShortcut
          const action = FORMATTING_COMMANDS.find(({ command }) => command === row.command)!.action
          if (row.isDisabled || (!shortcut.key && !shortcut.code) || !eventMatchesKeyAndModifiers(event, shortcut)) {
            continue
          }
          event.preventDefault()
          if (textFormats.has(action)) {
            editor.dispatchCommand(FORMAT_TEXT_COMMAND, action as TextFormatType)
          } else if (alignments.has(action)) {
            editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, action as ElementFormatType)
          } else if (action === 'bullet' || action === 'number' || action === 'check') {
            editor.dispatchCommand(
              action === 'bullet'
                ? INSERT_UNORDERED_LIST_COMMAND
                : action === 'number'
                  ? INSERT_ORDERED_LIST_COMMAND
                  : INSERT_CHECK_LIST_COMMAND,
              undefined,
            )
          } else if (action === 'indent' || action === 'outdent') {
            editor.dispatchCommand(action === 'indent' ? INDENT_CONTENT_COMMAND : OUTDENT_CONTENT_COMMAND, undefined)
          } else {
            const selection = $getSelection()
            if ($isRangeSelection(selection)) {
              $setBlocksType(selection, () => {
                return action === 'paragraph'
                  ? $createParagraphNode()
                  : action === 'quote'
                    ? $createQuoteNode()
                    : $createHeadingNode(action as HeadingTagType)
              })
            }
          }
          return true
        }
        // An overridden native chord must no longer toggle its original formatting.
        for (const row of bindings) {
          if (
            row.isOverridden &&
            (row.defaultShortcut.key || row.defaultShortcut.code) &&
            eventMatchesKeyAndModifiers(event, row.defaultShortcut)
          ) {
            event.preventDefault()
            return true
          }
        }
        return false
      },
      COMMAND_PRIORITY_CRITICAL,
    )
    return () => {
      unregister()
      stopObserving()
      removeHelp()
    }
  }, [editor, keyboardService])
  return null
}
