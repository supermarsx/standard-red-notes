import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $isListItemNode, $isListNode, type ListItemNode, type ListType } from '@lexical/list'
import { $isHeadingNode, type HeadingNode, type HeadingTagType } from '@lexical/rich-text'
import {
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  HISTORY_PUSH_TAG,
  type BaseSelection,
  type LexicalNode,
  type NodeKey,
} from 'lexical'
import Menu from '@/Components/Menu/Menu'
import MenuItemSeparator from '@/Components/Menu/MenuItemSeparator'
import Popover from '@/Components/Popover/Popover'
import { useApplicationOrNull } from '@/Components/ApplicationProvider'
import ChecklistItemMenu from '../Checklist/ChecklistItemMenu'
import { CHECKLIST_ITEM_MENU_ATTR } from '../Checklist/ChecklistDueControls'
import EditorContextEditActions, { useEditorContextHistory } from './EditorContextEditActions'
import HeadingContextActions from './HeadingContextActions'
import ListItemContextActions from './ListItemContextActions'
import EditorContextResearchActions from './EditorContextResearchActions'
import useModal from '../Lexical/Hooks/useModal'

type Target =
  { kind: 'heading'; key: NodeKey; tag: HeadingTagType } | { kind: 'list'; key: NodeKey; listType: ListType }
type OpenMenu = (Target | { kind: 'text'; key: NodeKey }) & {
  point: { x: number; y: number }
  selection: BaseSelection | null
  text: string
  trigger?: HTMLElement
}

function $targetFromNode(node: LexicalNode | null): Target | undefined {
  for (let current = node; current; current = current.getParent()) {
    if ($isHeadingNode(current)) {
      return { kind: 'heading', key: current.getKey(), tag: current.getTag() }
    }
    if ($isListItemNode(current)) {
      const list = current.getParent()
      if ($isListNode(list) && (current.isEmpty() || current.getChildren().some((child) => !$isListNode(child)))) {
        return { kind: 'list', key: current.getKey(), listType: list.getListType() }
      }
    }
  }
  return undefined
}

export default function EditorElementContextMenu({
  flushChanges,
  noteUuid,
}: {
  flushChanges?: () => void
  noteUuid?: string
}) {
  const { t } = useTranslation('editor')
  const application = useApplicationOrNull()
  const [editor] = useLexicalComposerContext()
  const history = useEditorContextHistory(editor)
  const [menu, setMenu] = useState<OpenMenu>()
  const [dialog, showDialog] = useModal()

  useEffect(() => {
    const open = (event: MouseEvent | KeyboardEvent, button?: HTMLElement) => {
      if (event.defaultPrevented || !editor.isEditable()) {
        return
      }
      const target = event.target instanceof Element ? event.target : null
      const root = editor.getRootElement()
      if (!target || !root || target.closest('[data-lexical-editor]') !== root) {
        return
      }
      const control = target.closest('input, textarea, select, button, a[href], [contenteditable="false"]')
      if (!button && control && root.contains(control)) {
        setMenu(undefined)
        return
      }
      editor.read(() => {
        const selection = $getSelection()
        const node =
          event instanceof KeyboardEvent && $isRangeSelection(selection)
            ? selection.anchor.getNode()
            : $getNearestNodeFromDOMNode(button ?? target)
        const selectedText =
          !button &&
          $isRangeSelection(selection) &&
          !selection.isCollapsed() &&
          node &&
          selection.getNodes().some((selected) => selected.is(node) || node.isParentOf(selected))
            ? selection.getTextContent().trim()
            : ''
        const element =
          $targetFromNode(node) ??
          (application && noteUuid && selectedText && node ? { kind: 'text' as const, key: node.getKey() } : undefined)
        if (!element || (button && (element.kind !== 'list' || element.listType !== 'check'))) {
          if (!button) {
            setMenu(undefined)
          }
          return
        }
        event.preventDefault()
        event.stopPropagation()
        const rect = (button ?? editor.getElementByKey(element.key))?.getBoundingClientRect()
        const point =
          event instanceof MouseEvent && !button && (event.clientX || event.clientY)
            ? { x: event.clientX, y: event.clientY }
            : { x: rect?.left ?? 0, y: rect?.bottom ?? 0 }
        setMenu({ ...element, point, selection: selection?.clone() ?? null, text: selectedText, trigger: button })
      })
    }
    const context = (event: MouseEvent) => open(event)
    const click = (event: MouseEvent) => {
      const target =
        event.target instanceof Element ? event.target.closest<HTMLElement>(`[${CHECKLIST_ITEM_MENU_ATTR}]`) : null
      if (target) {
        open(event, target)
      }
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        open(event)
      }
    }
    const stopRoot = editor.registerRootListener((root, previous) => {
      previous?.removeEventListener('contextmenu', context)
      previous?.removeEventListener('click', click)
      previous?.removeEventListener('keydown', keydown)
      root?.addEventListener('contextmenu', context)
      root?.addEventListener('click', click)
      root?.addEventListener('keydown', keydown)
    })
    const stopEditable = editor.registerEditableListener((editable) => {
      if (!editable) {
        setMenu(undefined)
      }
    })
    return () => {
      stopRoot()
      stopEditable()
    }
  }, [application, editor, noteUuid])

  if (!menu) {
    return dialog
  }

  const close = () => setMenu(undefined)
  const closeAndFocusEditor = () => {
    close()
    editor.getRootElement()?.focus({ preventScroll: true })
  }
  const run = (apply: (node: LexicalNode) => void) => {
    closeAndFocusEditor()
    editor.update(
      () => {
        const node = $getNodeByKey(menu.key)
        const current = $targetFromNode(node)
        if (node && editor.isEditable() && current?.key === menu.key && current.kind === menu.kind) {
          apply(node)
        }
      },
      { tag: HISTORY_PUSH_TAG, onUpdate: flushChanges },
    )
  }
  const runHeading = (apply: (heading: HeadingNode) => void) =>
    run((node) => {
      if ($isHeadingNode(node)) {
        apply(node)
      }
    })
  const runList = (apply: (item: ListItemNode) => void) =>
    run((node) => {
      if ($isListItemNode(node) && menu.kind === 'list') {
        const list = node.getParent()
        if ($isListNode(list) && list.getListType() === menu.listType) {
          apply(node)
        }
      }
    })
  const checklist = menu.kind === 'list' && menu.listType === 'check'
  const title =
    menu.kind === 'heading'
      ? t('contextSectionHeading', { defaultValue: 'Section heading' })
      : checklist
        ? t('checklistItem', { defaultValue: 'Checklist item' })
        : menu.kind === 'list'
          ? t('contextListItem', { defaultValue: 'List item' })
          : t('contextTextSelection')

  return (
    <Popover
      title={title}
      compactMenu
      open
      anchorPoint={menu.point}
      togglePopover={close}
      containerClassName="md:!w-auto md:!min-w-0"
      className="max-h-[75vh] overflow-y-auto py-1"
    >
      <Menu
        role="menu"
        a11yLabel={checklist ? t('checklistItemActions', { defaultValue: 'Checklist item actions' }) : title}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            if (menu.trigger?.isConnected) {
              close()
              menu.trigger.focus({ preventScroll: true })
            } else {
              closeAndFocusEditor()
            }
          }
        }}
      >
        <EditorContextEditActions
          key={menu.key}
          editor={editor}
          targetKey={menu.key}
          openingSelection={menu.selection}
          history={history}
          close={closeAndFocusEditor}
          flushChanges={flushChanges}
        />
        {menu.kind !== 'text' && <MenuItemSeparator />}
        {menu.kind === 'heading' ? (
          <HeadingContextActions headingTag={menu.tag} run={runHeading} />
        ) : menu.kind === 'list' ? (
          <>
            {checklist && (
              <>
                <ChecklistItemMenu targetKey={menu.key} run={runList} close={close} />
                <MenuItemSeparator />
              </>
            )}
            <ListItemContextActions editor={editor} listType={menu.listType} run={runList} />
          </>
        ) : null}
        {application && noteUuid && menu.text && (
          <EditorContextResearchActions
            application={application}
            noteUuid={noteUuid}
            text={menu.text}
            close={close}
            showDialog={showDialog}
          />
        )}
      </Menu>
    </Popover>
  )
}
