import { useEffect, useMemo, useState, useSyncExternalStore, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { $getClipboardDataFromSelection, copyToClipboard, type LexicalClipboardData } from '@lexical/clipboard'
import { $isListItemNode } from '@lexical/list'
import { $generateNodesFromMarkdownString } from '@lexical/markdown'
import { mergeRegister } from '@lexical/utils'
import {
  $createNodeSelection,
  $createParagraphNode,
  $createTextNode,
  $getNodeByKey,
  $getSelection,
  $isElementNode,
  $isNodeSelection,
  $isRangeSelection,
  $setSelection,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_LOW,
  CUT_TAG,
  PASTE_COMMAND,
  PASTE_TAG,
  REDO_COMMAND,
  UNDO_COMMAND,
  type BaseSelection,
  type LexicalEditor,
  type NodeKey,
} from 'lexical'
import MenuItem from '@/Components/Menu/MenuItem'
import MenuItemSeparator from '@/Components/Menu/MenuItemSeparator'
import MenuSubmenu from '@/Components/Menu/MenuSubmenu'
import { MarkdownTransformers } from '../MarkdownTransformers'
import { normalizeMarkdownListIndentation } from '../Lexical/Utils/MarkdownListIndent'
import { $isChecklistIndentWrapper } from '../Lexical/Nodes/ChecklistItemNode'
import { getSuperHistoryStore } from './HistoryPlugin/SuperHistory'

type HistoryAvailability = { canUndo: boolean; canRedo: boolean }

/** Keep mounted with the editor: collaborative history publishes availability as commands. */
export function useEditorContextHistory(editor: LexicalEditor): HistoryAvailability {
  const [history, setHistory] = useState<HistoryAvailability>(() => {
    const { undoDepth, redoDepth } = getSuperHistoryStore(editor).getSnapshot()
    return { canUndo: undoDepth > 0, canRedo: redoDepth > 0 }
  })
  useEffect(() => {
    const { undoDepth, redoDepth } = getSuperHistoryStore(editor).getSnapshot()
    setHistory({ canUndo: undoDepth > 0, canRedo: redoDepth > 0 })
    return mergeRegister(
      editor.registerCommand(
        CAN_UNDO_COMMAND,
        (canUndo) => {
          setHistory((previous) => (previous.canUndo === canUndo ? previous : { ...previous, canUndo }))
          return false
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(
        CAN_REDO_COMMAND,
        (canRedo) => {
          setHistory((previous) => (previous.canRedo === canRedo ? previous : { ...previous, canRedo }))
          return false
        },
        COMMAND_PRIORITY_LOW,
      ),
    )
  }, [editor])
  return history
}

type Props = {
  editor: LexicalEditor
  targetKey: NodeKey
  close: () => void
  flushChanges?: () => void
  openingSelection?: BaseSelection | null
  history?: HistoryAvailability
}

function $captureTarget(targetKey: NodeKey, openingSelection: BaseSelection | null | undefined) {
  const target = $getNodeByKey(targetKey)
  if (!target) {
    return null
  }
  const selection = openingSelection === undefined ? $getSelection() : openingSelection
  if ($isRangeSelection(selection) && (!$getNodeByKey(selection.anchor.key) || !$getNodeByKey(selection.focus.key))) {
    return null
  }
  const applicable = selection && selection.getNodes().some((node) => target.is(node) || target.isParentOf(node))
  const range = applicable ? selection.clone() : null
  const nodes = range?.getNodes() ?? []
  return { target, range, nodes, open: true }
}

type Target = NonNullable<ReturnType<typeof $captureTarget>>

function $isCurrent({ target, nodes }: Target): boolean {
  return $getNodeByKey(target.getKey()) === target && nodes.every((node) => $getNodeByKey(node.getKey()) === node)
}

function $copySelection({ target, range }: Target) {
  if (range && !range.isCollapsed()) {
    return range.clone()
  }
  const selection = $createNodeSelection()
  selection.add(target.getKey())
  if ($isListItemNode(target) && !$isChecklistIndentWrapper(target)) {
    for (let row = target.getNextSibling(); row && $isChecklistIndentWrapper(row); row = row.getNextSibling()) {
      selection.add(row.getKey())
    }
  }
  return selection
}

function $selectForPaste({ target, range }: Target) {
  if (range) {
    const selection = range.clone()
    $setSelection(selection)
    return selection
  }
  if ($isElementNode(target)) {
    // A task can end with a nested list. Keep the insertion in the clicked row.
    const nestedList = target.getChildren().find((child) => child.getType() === 'list')
    if (nestedList) {
      return target.select(nestedList.getIndexWithinParent(), nestedList.getIndexWithinParent())
    }
  }
  return target.selectEnd()
}

const LEXICAL_MIME = 'application/x-lexical-editor'
const WEB_LEXICAL_MIME = 'web ' + LEXICAL_MIME

async function writeSelection(editor: LexicalEditor, data: LexicalClipboardData): Promise<boolean> {
  // A native copy event supports the editor's own MIME type alongside external HTML and text.
  if (typeof document.execCommand === 'function' && (await copyToClipboard(editor, null, data).catch(() => false))) {
    return true
  }
  const clipboard = navigator.clipboard
  if (clipboard?.write && typeof ClipboardItem !== 'undefined') {
    const values: Record<string, Blob> = { 'text/plain': new Blob([data['text/plain']], { type: 'text/plain' }) }
    if (data['text/html']) {
      values['text/html'] = new Blob([data['text/html']], { type: 'text/html' })
    }
    if (data[LEXICAL_MIME] && ClipboardItem.supports?.(WEB_LEXICAL_MIME)) {
      values[WEB_LEXICAL_MIME] = new Blob([data[LEXICAL_MIME]], { type: LEXICAL_MIME })
    }
    await clipboard.write([new ClipboardItem(values)])
    return true
  }
  if (clipboard?.writeText && data['text/plain']) {
    await clipboard.writeText(data['text/plain'])
    return true
  }
  return false
}

async function readPasteEvent(imageName: string): Promise<ClipboardEvent | undefined> {
  if (!navigator.clipboard?.read || typeof DataTransfer === 'undefined' || typeof ClipboardEvent === 'undefined') {
    return undefined
  }
  const transfer = new DataTransfer()
  for (const item of await navigator.clipboard.read()) {
    const representations = item.types.filter((type) =>
      ['text/plain', 'text/html', LEXICAL_MIME, WEB_LEXICAL_MIME].includes(type),
    )
    if (representations.length) {
      for (const type of representations) {
        transfer.setData(type === WEB_LEXICAL_MIME ? LEXICAL_MIME : type, await (await item.getType(type)).text())
      }
    } else {
      const type = item.types.find((type) => type.startsWith('image/'))
      if (type) {
        const blob = await item.getType(type)
        transfer.items.add(new File([blob], `${imageName}.${type.slice(6)}`, { type }))
      }
    }
  }
  return transfer.types.length ? new ClipboardEvent('paste', { clipboardData: transfer, cancelable: true }) : undefined
}

export default function EditorContextEditActions({
  editor,
  targetKey,
  close,
  flushChanges,
  openingSelection,
  history,
}: Props) {
  const { t } = useTranslation('editor')
  const [error, setError] = useState(false)
  const editable = useSyncExternalStore(
    useMemo(() => (notify: () => void) => editor.registerEditableListener(notify), [editor]),
    () => editor.isEditable(),
  )
  const store = getSuperHistoryStore(editor)
  const depth = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const target = useMemo(
    () => editor.read(() => $captureTarget(targetKey, openingSelection)),
    [editor, targetKey, openingSelection],
  )
  useEffect(() => {
    if (target) {
      target.open = true
      return () => {
        target.open = false
      }
    }
    return undefined
  }, [target])
  const root = editor.getRootElement()
  const active = () => target?.open && editor.isEditable() && editor.getRootElement() === root && root?.isConnected

  async function copy(cut: boolean) {
    if (!target || !root || (cut && !active())) {
      return
    }
    try {
      const data = editor.read(() => {
        return $isCurrent(target) ? $getClipboardDataFromSelection($copySelection(target)) : null
      })
      if (!data || !(await writeSelection(editor, data))) {
        if (target.open) {
          setError(true)
        }
        return
      }
      if (cut && active()) {
        editor.update(
          () => {
            if (!active() || !$isCurrent(target)) {
              return
            }
            const selection = $copySelection(target)
            // A collaborator can edit a descendant while permission is pending without changing the row identity.
            if ($getClipboardDataFromSelection(selection)[LEXICAL_MIME] !== data[LEXICAL_MIME]) {
              return
            }
            $setSelection(selection)
            if ($isRangeSelection(selection)) {
              selection.removeText()
            } else if ($isNodeSelection(selection)) {
              selection.deleteNodes()
            }
          },
          { tag: CUT_TAG, onUpdate: flushChanges },
        )
      }
      if (target.open) {
        close()
      }
    } catch {
      if (target.open) {
        setError(true)
      }
    }
  }

  async function paste(mode: 'normal' | 'plain' | 'markdown') {
    if (!target || !active()) {
      return
    }
    try {
      const ownerDocument = root!.ownerDocument
      if (mode === 'normal' && !navigator.clipboard?.read && ownerDocument.queryCommandSupported?.('paste')) {
        let selected = false
        editor.update(
          () => {
            if (active() && $isCurrent(target)) {
              $selectForPaste(target)
              selected = true
            }
          },
          { discrete: true },
        )
        if (selected && ownerDocument.execCommand('paste')) {
          flushChanges?.()
          close()
          return
        }
      }
      let event = mode === 'normal' ? await readPasteEvent(t('imageInsertName')).catch(() => undefined) : undefined
      const text = event ? '' : await navigator.clipboard.readText()
      if (
        !event &&
        mode === 'normal' &&
        text &&
        typeof ClipboardEvent !== 'undefined' &&
        typeof DataTransfer !== 'undefined'
      ) {
        const transfer = new DataTransfer()
        transfer.setData('text/plain', text)
        event = new ClipboardEvent('paste', { clipboardData: transfer, cancelable: true })
      }
      if (!active()) {
        return
      }
      if (event || text) {
        editor.update(
          () => {
            if (!active() || !$isCurrent(target)) {
              return
            }
            const selection = $selectForPaste(target)
            if (event) {
              editor.dispatchCommand(PASTE_COMMAND, event)
            } else if (mode === 'markdown') {
              selection.insertNodes(
                $generateNodesFromMarkdownString(normalizeMarkdownListIndentation(text), MarkdownTransformers, true),
              )
            } else if ($isNodeSelection(selection)) {
              selection.insertNodes(
                text.split(/\r\n?|\n/).map((line) => $createParagraphNode().append($createTextNode(line))),
              )
            } else {
              selection.insertRawText(text)
            }
          },
          { tag: PASTE_TAG, onUpdate: flushChanges },
        )
      }
      close()
    } catch {
      if (target.open) {
        setError(true)
      }
    }
  }

  const historyAction = (command: typeof UNDO_COMMAND | typeof REDO_COMMAND) => {
    if (active()) {
      editor.update(
        () => {
          editor.dispatchCommand(command, undefined)
        },
        { onUpdate: flushChanges },
      )
      close()
    }
  }
  const item = (
    icon: ComponentProps<typeof MenuItem>['icon'],
    key: string,
    label: string,
    action: () => void,
    disabled = false,
  ) => (
    <MenuItem icon={icon} disabled={disabled} onClick={action}>
      {t(key, { defaultValue: label })}
    </MenuItem>
  )
  return (
    <>
      {item('scissors', 'cut', 'Cut', () => void copy(true), !editable)}
      {item('copy', 'copy', 'Copy', () => void copy(false))}
      {item('clipboard', 'paste', 'Paste', () => void paste('normal'), !editable)}
      <MenuSubmenu icon="clipboard" label={t('pasteSpecial', { defaultValue: 'Paste special' })}>
        {item('plain-text', 'pastePlainText', 'Plain text', () => void paste('plain'), !editable)}
        {item('markdown', 'pasteMarkdown', 'Markdown', () => void paste('markdown'), !editable)}
      </MenuSubmenu>
      <MenuItemSeparator />
      {item(
        'undo',
        'undo',
        'Undo',
        () => historyAction(UNDO_COMMAND),
        !editable || !(history?.canUndo ?? depth.undoDepth > 0),
      )}
      {item(
        'redo',
        'redo',
        'Redo',
        () => historyAction(REDO_COMMAND),
        !editable || !(history?.canRedo ?? depth.redoDepth > 0),
      )}
      {error && (
        <li className="text-muted px-3 py-1 text-xs" role="status">
          {t('clipboardUnavailable', {
            defaultValue: 'Clipboard access is unavailable. Use the keyboard shortcut in the editor.',
          })}
        </li>
      )}
    </>
  )
}
