import { useTranslation } from 'react-i18next'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import type { ListItemNode } from '@lexical/list'
import { $getNodeByKey, type NodeKey } from 'lexical'
import { useApplicationOrNull } from '@/Components/ApplicationProvider'
import MenuItem from '@/Components/Menu/MenuItem'
import MenuSubmenu from '@/Components/Menu/MenuSubmenu'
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
import { $selectChecklistItemText } from './checklistItemSelection'
import { CHECKLIST_DUE_ACTION_ATTR } from './ChecklistDueControls'
import {
  $getChecklistCheckedForUser,
  $isChecklistPerPerson,
  $setChecklistPerPerson,
  $setChecklistPersonalTick,
} from './checklistPersonalTicks'

const priorities = [
  ['high', 'arrow-up', 'High priority'],
  ['normal', 'star', 'Normal priority'],
  ['low', 'arrow-down', 'Low priority'],
] as const

export default function ChecklistItemMenu({
  targetKey,
  run,
  close,
}: {
  targetKey: NodeKey
  run: (apply: (task: ListItemNode) => void) => void
  close: () => void
}) {
  const { t } = useTranslation('editor')
  const [editor] = useLexicalComposerContext()
  const application = useApplicationOrNull()
  const controls = useEditorControlsState()
  const self = application?.sessions.getUser()?.uuid
  const menu = editor.getEditorState().read(() => {
    const task = $getNodeByKey(targetKey)
    if (!$isChecklistItemNode(task)) {
      return undefined
    }
    return {
      completed: $getChecklistCheckedForUser(task, self),
      perPerson: $isChecklistPerPerson(task),
      recurring: Boolean($getChecklistRecurrence(task)),
      carriesSubtasks: $checklistCarriesSubtasks(task),
      summary: $isChecklistOccurrenceSummaryItem(task),
      ...$getChecklistFlags(task),
    }
  })
  if (!menu) {
    return null
  }
  const showSchedule = () => {
    close()
    requestAnimationFrame(() => {
      if (editor.isEditable()) {
        editor
          .getElementByKey(targetKey)
          ?.querySelector<HTMLButtonElement>(
            `:scope > .checklist-due-shell [${CHECKLIST_DUE_ACTION_ATTR}="edit-schedule"]`,
          )
          ?.click()
      }
    })
  }

  // On touch screens a long-press opens this menu instead of starting a native
  // selection, so selecting the row's text has to be offered here.
  const selectText = () => {
    close()
    editor.getRootElement()?.focus({ preventScroll: true })
    editor.update(() => {
      const task = $getNodeByKey(targetKey)
      if ($isChecklistItemNode(task)) {
        $selectChecklistItemText(task)
      }
    })
  }

  return (
    <>
      <MenuItem
        icon={menu.completed ? 'restore' : 'check-circle'}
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
          <MenuItem icon="clock" onClick={showSchedule}>
            {t('checklistItemSchedule', { defaultValue: 'Due date and recurrence…' })}
          </MenuItem>
          {menu.recurring && recurringSubtasksEnabled(application) && (
            <MenuItem
              icon="sync"
              onClick={() => run((task) => $setChecklistCarriesSubtasks(task, !$checklistCarriesSubtasks(task)))}
            >
              {menu.carriesSubtasks
                ? t('checklistLeaveSubtasks', { defaultValue: 'Leave subtasks unchanged on repeat' })
                : t('checklistCarrySubtasks', { defaultValue: 'Carry subtasks on repeat' })}
            </MenuItem>
          )}
          <MenuItem
            icon={menu.perPerson ? 'list-check' : 'group'}
            onClick={() => run((task) => $setChecklistPerPerson(task, !$isChecklistPerPerson(task)))}
          >
            {menu.perPerson
              ? t('checklistSharedCheckbox', { defaultValue: 'Use a shared checkbox' })
              : t('checklistPersonalCheckboxes', { defaultValue: 'Use per-person checkboxes' })}
          </MenuItem>
        </>
      )}
      <MenuItem icon="select-all" onClick={selectText}>
        {t('checklistItemSelectText', { defaultValue: 'Select text' })}
      </MenuItem>
      <MenuItem
        icon={menu.pinned ? 'unpin' : 'pin'}
        onClick={() => run((task) => $setChecklistFlags(task, { pinned: !$getChecklistFlags(task).pinned }))}
      >
        {menu.pinned
          ? t('checklistUnpinItem', { defaultValue: 'Unpin item' })
          : t('checklistPinItem', { defaultValue: 'Pin item' })}
      </MenuItem>
      <MenuItem
        icon="comment"
        onClick={() =>
          run((task) => controls.openComments({ kind: 'checklist', todoId: $ensureChecklistTodoId(task) }))
        }
      >
        {t('checklistItemComments', { defaultValue: 'Item comments' })}
      </MenuItem>
      <MenuSubmenu label={t('checklistPriority', { defaultValue: 'Priority' })} icon="star">
        {priorities.map(([priority, icon, label]) => (
          <MenuItem
            key={priority}
            icon={icon}
            disabled={menu.priority === priority}
            onClick={() => run((task) => $setChecklistFlags(task, { priority }))}
          >
            {t(`checklistPriority_${priority}`, { defaultValue: label })}
          </MenuItem>
        ))}
      </MenuSubmenu>
    </>
  )
}
