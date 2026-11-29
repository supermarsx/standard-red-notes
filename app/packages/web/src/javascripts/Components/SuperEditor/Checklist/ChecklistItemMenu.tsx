import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $isListNode, ListItemNode } from '@lexical/list'
import {
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isTextNode,
  INDENT_CONTENT_COMMAND,
  OUTDENT_CONTENT_COMMAND,
  type LexicalNode,
  type TextFormatType,
  type TextNode,
} from 'lexical'
import { useApplicationOrNull } from '@/Components/ApplicationProvider'
import Menu from '@/Components/Menu/Menu'
import MenuItem from '@/Components/Menu/MenuItem'
import MenuItemSeparator from '@/Components/Menu/MenuItemSeparator'
import MenuSubmenu from '@/Components/Menu/MenuSubmenu'
import Popover from '@/Components/Popover/Popover'
import { recurringSubtasksEnabled } from '@/View/editorBehavior'
import { useEditorControlsState } from '../EditorControlsContext'
import {
  $checklistCarriesSubtasks,
  $ensureChecklistTodoId,
  $getChecklistFlags,
  $getChecklistRecurrence,
  $isChecklistItemNode,
  $isChecklistOccurrenceSummaryItem,
  $setChecklistCarriesSubtasks,
  $setChecklistFlags,
} from '../Lexical/Nodes/ChecklistItemNode'
import { $setChecklistItemChecked } from './ChecklistEditorMutations'
import { CHECKLIST_DUE_ACTION_ATTR, CHECKLIST_ITEM_MENU_ATTR } from './ChecklistDueControls'
import {
  $getChecklistCheckedForUser,
  $isChecklistPerPerson,
  $setChecklistPerPerson,
  $setChecklistPersonalTick,
} from './checklistPersonalTicks'

function $findTask(node: LexicalNode | null | undefined): ListItemNode | undefined {
  for (let current = node; current; current = current.getParent()) {
    if ($isChecklistItemNode(current)) {
      return current
    }
  }
  return undefined
}

function $formatTask(item: ListItemNode, format: TextFormatType): void {
  const text: TextNode[] = []
  const pending = item.getChildren()
  while (pending.length > 0) {
    const child = pending.pop()
    if ($isTextNode(child)) {
      text.push(child)
    } else if ($isElementNode(child) && !$isListNode(child)) {
      pending.push(...child.getChildren())
    }
  }
  const enable = text.some((node) => !node.hasFormat(format))
  for (const node of text) {
    if (node.hasFormat(format) !== enable) {
      node.toggleFormat(format)
    }
  }
}

const FORMATS: [TextFormatType, string, string][] = [
  ['bold', 'bold', 'Bold'],
  ['italic', 'italic', 'Italic'],
  ['underline', 'underline', 'Underline'],
  ['strikethrough', 'strikethrough', 'Strikethrough'],
  ['highlight', 'highlight', 'Highlight'],
  ['code', 'checklistInlineCode', 'Inline code'],
]

export default function ChecklistItemMenu({ flushChanges }: { flushChanges?: () => void }) {
  const { t } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const application = useApplicationOrNull()
  const controls = useEditorControlsState()
  const self = application?.sessions.getUser()?.uuid
  const [menu, setMenu] = useState<{
    key: string
    point: { x: number; y: number }
    completed: boolean
    perPerson: boolean
    recurring: boolean
    carriesSubtasks: boolean
    summary: boolean
    pinned: boolean
    priority: string
  }>()

  useEffect(() => {
    const open = (event: MouseEvent | KeyboardEvent, button?: HTMLElement) => {
      if (!editor.isEditable()) {
        return
      }
      const target = event.target instanceof Element ? event.target : undefined
      const row = (button ?? target)?.closest('li')
      editor.read(() => {
        const selection = $getSelection()
        const task = row
          ? $findTask($getNearestNodeFromDOMNode(row))
          : event instanceof KeyboardEvent && $isRangeSelection(selection)
            ? $findTask(selection.anchor.getNode())
            : undefined
        if (!task) {
          return
        }
        event.preventDefault()
        event.stopPropagation()
        const rect = (button ?? editor.getElementByKey(task.getKey()))?.getBoundingClientRect()
        const point =
          event instanceof MouseEvent && !button && (event.clientX || event.clientY)
            ? { x: event.clientX, y: event.clientY }
            : { x: rect?.left ?? 0, y: rect?.bottom ?? 0 }
        setMenu({
          key: task.getKey(),
          point,
          completed: $getChecklistCheckedForUser(task, self),
          perPerson: $isChecklistPerPerson(task),
          recurring: Boolean($getChecklistRecurrence(task)),
          carriesSubtasks: $checklistCarriesSubtasks(task),
          summary: $isChecklistOccurrenceSummaryItem(task),
          ...$getChecklistFlags(task),
        })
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
    return editor.registerRootListener((root, previous) => {
      previous?.removeEventListener('contextmenu', context)
      previous?.removeEventListener('click', click)
      previous?.removeEventListener('keydown', keydown)
      root?.addEventListener('contextmenu', context)
      root?.addEventListener('click', click)
      root?.addEventListener('keydown', keydown)
    })
  }, [editor, self])

  if (!menu) {
    return null
  }

  const run = (apply: (task: ListItemNode) => void) => {
    setMenu(undefined)
    editor.update(
      () => {
        const task = $getNodeByKey(menu.key)
        if (editor.isEditable() && $isChecklistItemNode(task)) {
          apply(task)
        }
      },
      { onUpdate: flushChanges },
    )
  }
  const showSchedule = () => {
    setMenu(undefined)
    requestAnimationFrame(() =>
      editor
        .getElementByKey(menu.key)
        ?.querySelector<HTMLButtonElement>(
          `:scope > .checklist-due-shell [${CHECKLIST_DUE_ACTION_ATTR}="edit-schedule"]`,
        )
        ?.click(),
    )
  }

  return (
    <Popover
      title={t('checklistItem', { defaultValue: 'Checklist item' })}
      open
      anchorPoint={menu.point}
      togglePopover={() => setMenu(undefined)}
      containerClassName="md:!w-auto md:!min-w-0"
      className="py-1"
    >
      <Menu a11yLabel={t('checklistItemActions', { defaultValue: 'Checklist item actions' })}>
        <MenuItem
          disabled={menu.perPerson && !self}
          onClick={() =>
            run((task) => {
              if ($isChecklistPerPerson(task)) {
                if (self && self === application?.sessions.getUser()?.uuid) {
                  $setChecklistPersonalTick(task, self, !$getChecklistCheckedForUser(task, self))
                }
              } else {
                $setChecklistItemChecked(task, !task.getChecked(), Date.now(), recurringSubtasksEnabled(application))
              }
            })
          }
        >
          {menu.completed
            ? t('checklistItemReopen', { defaultValue: 'Reopen item' })
            : t('checklistItemComplete', { defaultValue: 'Complete item' })}
        </MenuItem>
        {!menu.summary && (
          <>
            <MenuItem onClick={showSchedule}>
              {t('checklistItemSchedule', { defaultValue: 'Due date and recurrence…' })}
            </MenuItem>
            {menu.recurring && recurringSubtasksEnabled(application) && (
              <MenuItem
                onClick={() => run((task) => $setChecklistCarriesSubtasks(task, !$checklistCarriesSubtasks(task)))}
              >
                {menu.carriesSubtasks
                  ? t('checklistLeaveSubtasks', { defaultValue: 'Leave subtasks unchanged on repeat' })
                  : t('checklistCarrySubtasks', { defaultValue: 'Carry subtasks on repeat' })}
              </MenuItem>
            )}
            <MenuItem onClick={() => run((task) => $setChecklistPerPerson(task, !$isChecklistPerPerson(task)))}>
              {menu.perPerson
                ? t('checklistSharedCheckbox', { defaultValue: 'Use a shared checkbox' })
                : t('checklistPersonalCheckboxes', { defaultValue: 'Use per-person checkboxes' })}
            </MenuItem>
          </>
        )}
        <MenuItem onClick={() => run((task) => $setChecklistFlags(task, { pinned: !$getChecklistFlags(task).pinned }))}>
          {menu.pinned
            ? t('checklistUnpinItem', { defaultValue: 'Unpin item' })
            : t('checklistPinItem', { defaultValue: 'Pin item' })}
        </MenuItem>
        <MenuItem
          onClick={() =>
            run((task) => controls.openComments({ kind: 'checklist', todoId: $ensureChecklistTodoId(task) }))
          }
        >
          {t('checklistItemComments', { defaultValue: 'Item comments' })}
        </MenuItem>
        <MenuItemSeparator />
        <MenuSubmenu label={t('checklistPriority', { defaultValue: 'Priority' })}>
          {(['high', 'normal', 'low'] as const).map((priority) => (
            <MenuItem
              key={priority}
              disabled={menu.priority === priority}
              onClick={() => run((task) => $setChecklistFlags(task, { priority }))}
            >
              {t(`checklistPriority_${priority}`, {
                defaultValue:
                  priority === 'high' ? 'High priority' : priority === 'low' ? 'Low priority' : 'Normal priority',
              })}
            </MenuItem>
          ))}
        </MenuSubmenu>
        <MenuSubmenu label={t('checklistIndentation', { defaultValue: 'Indentation' })}>
          <MenuItem
            onClick={() =>
              run((task) => {
                task.selectStart()
                editor.dispatchCommand(OUTDENT_CONTENT_COMMAND, undefined)
              })
            }
          >
            {t('checklistPromote', { defaultValue: 'Promote (outdent)' })}
          </MenuItem>
          <MenuItem
            onClick={() =>
              run((task) => {
                task.selectStart()
                editor.dispatchCommand(INDENT_CONTENT_COMMAND, undefined)
              })
            }
          >
            {t('checklistDemote', { defaultValue: 'Demote (indent)' })}
          </MenuItem>
        </MenuSubmenu>
        <MenuSubmenu label={t('checklistFormatting', { defaultValue: 'Formatting' })}>
          {FORMATS.map(([format, key, label]) => (
            <MenuItem key={format} onClick={() => run((task) => $formatTask(task, format))}>
              {t(key, { defaultValue: label })}
            </MenuItem>
          ))}
        </MenuSubmenu>
      </Menu>
    </Popover>
  )
}
