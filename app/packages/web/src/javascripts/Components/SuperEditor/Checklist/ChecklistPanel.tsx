import { ChecklistOrganizeMenu } from './ChecklistOrganizeMenu'
import Dropdown from '@/Components/Dropdown/Dropdown'
import ToolbarButton from '../Plugins/ToolbarPlugin/ToolbarButton'
import Icon from '@/Components/Icon/Icon'
import { ReactElement, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $getNodeByKey, $getSelection, $isRangeSelection, $isElementNode, LexicalNode } from 'lexical'
import { $isListItemNode } from '@lexical/list'
import { SNNote } from '@standardrednotes/snjs'
import {
  $ensureChecklistTodoId,
  $getChecklistFlags,
  $getChecklistTodoId,
  $isChecklistItemNode,
  $getChecklistOccurrenceSummary,
  $getChecklistRecurrence,
  $checklistCarriesSubtasks,
  $setChecklistCarriesSubtasks,
  $setChecklistFlags,
  ChecklistPriority,
} from '../Lexical/Nodes/ChecklistItemNode'
import { $applyChecklistItemChecked } from './ChecklistEditorMutations'
import { useEditorControlsState } from '../EditorControlsContext'
import { useApplicationOrNull } from '@/Components/ApplicationProvider'
import { useEditorBehavior } from '@/View/editorBehavior'
import {
  $getChecklistPersonalTicks,
  $setChecklistPersonalTick,
  $isChecklistPerPerson,
  $setChecklistPerPerson,
  $getChecklistCheckedForUser,
} from './checklistPersonalTicks'

type Row = {
  key: string
  todoId?: string
  text: string
  checked: boolean
  pinned: boolean
  priority: ChecklistPriority
  ticks: string[]
  perPerson: boolean
  recurring: boolean
  carriesSubtasks: boolean
}
function $selectedTask(node: LexicalNode | null): LexicalNode | null {
  while (node) {
    if ($isChecklistItemNode(node)) {
      return node
    }
    node = node.getParent()
  }
  return null
}

/** Compact ribbon controls follow the task under the caret, never a duplicate task list. */
export function ChecklistPanel({
  activeSection,
  onOpenReview,
  flushChanges,
}: {
  note: SNNote
  activeSection: 'checklist' | 'review' | null
  onOpenReview: () => void
  flushChanges?: () => void
}): ReactElement {
  const { t, i18n } = useTranslation(['editor', 'account', 'notes'])
  const [editor] = useLexicalComposerContext()
  const application = useApplicationOrNull()
  const { propagateSubtasks } = useEditorBehavior(application)
  const selfUuid = application?.sessions.getUser()?.uuid
  const [row, setRow] = useState<Row | null>(null)
  const selectedKey = useRef<string | null>(null)
  const [editable, setEditable] = useState(editor.isEditable())
  const controlsState = useEditorControlsState()
  const setSelected = controlsState.setCommentTarget
  useEffect(() => {
    const refresh = () =>
      editor.getEditorState().read(() => {
        const selection = $getSelection()
        if ($isRangeSelection(selection)) {
          const anchor = $selectedTask(selection.anchor.getNode())
          const focus = $selectedTask(selection.focus.getNode())
          selectedKey.current = anchor && anchor.getKey() === focus?.getKey() ? anchor.getKey() : null
        } else if (selection) {
          selectedKey.current = null
        }
        // Toolbar focus can clear the range. Keep its last task until the caret
        // moves elsewhere; remote deletion still clears the controls immediately.
        const node = selectedKey.current ? $getNodeByKey(selectedKey.current) : null
        if (!$isListItemNode(node) || !$isChecklistItemNode(node) || $getChecklistOccurrenceSummary(node)) {
          setRow(null)
          return
        }
        const text = node
          .getChildren()
          .filter((child) => !($isElementNode(child) && child.getType() === 'list'))
          .map((child) => child.getTextContent())
          .join('')
          .trim()
        setRow({
          key: node.getKey(),
          todoId: $getChecklistTodoId(node),
          text,
          checked: $getChecklistCheckedForUser(node, selfUuid),
          ticks: $getChecklistPersonalTicks(node),
          perPerson: $isChecklistPerPerson(node),
          recurring: $getChecklistRecurrence(node) !== undefined,
          carriesSubtasks: $checklistCarriesSubtasks(node),
          ...$getChecklistFlags(node),
        })
      })
    refresh()
    const stop = editor.registerUpdateListener(refresh)
    const stopEditable = editor.registerEditableListener(setEditable)
    return () => {
      stop()
      stopEditable()
    }
  }, [editor, selfUuid])
  const change = (
    key: string,
    patch: {
      pinned?: boolean
      priority?: ChecklistPriority
      checked?: boolean
      perPerson?: boolean
      carriesSubtasks?: boolean
    },
  ) => {
    if (!editor.isEditable()) {
      return
    }
    editor.update(
      () => {
        if (!editor.isEditable()) {
          return
        }
        const item = $getNodeByKey(key)
        if (!$isListItemNode(item) || !$isChecklistItemNode(item)) {
          return
        }
        $ensureChecklistTodoId(item)
        if (patch.carriesSubtasks !== undefined && propagateSubtasks && $getChecklistRecurrence(item)) {
          $setChecklistCarriesSubtasks(item, patch.carriesSubtasks)
        }
        if (patch.perPerson !== undefined) {
          $setChecklistPerPerson(item, patch.perPerson)
        }
        if (patch.checked !== undefined) {
          if ($isChecklistPerPerson(item)) {
            if (!selfUuid || application?.sessions.getUser()?.uuid !== selfUuid) {
              return
            }
            $setChecklistPersonalTick(item, selfUuid, patch.checked)
          } else {
            $applyChecklistItemChecked(item, patch.checked, Date.now(), { propagateSubtasks })
          }
        }
        $setChecklistFlags(item, patch)
      },
      { onUpdate: flushChanges },
    )
  }
  const showComments = (row: Row) => {
    if (row.todoId) {
      setSelected(row.todoId)
      onOpenReview()
      return
    }
    if (!editor.isEditable()) {
      return
    }
    editor.update(
      () => {
        if (!editor.isEditable()) {
          return
        }
        const item = $getNodeByKey(row.key)
        if ($isListItemNode(item) && $isChecklistItemNode(item)) {
          setSelected($ensureChecklistTodoId(item))
          onOpenReview()
        }
      },
      { onUpdate: flushChanges },
    )
  }
  const tickName = (userId: string) => {
    if (userId === selfUuid) {
      return t('account:you')
    }
    return application?.contacts.findContact(userId)?.name || userId
  }
  const task = row?.text || t('checklistPanelUntitled')
  const tickedBy = row?.ticks.length
    ? new Intl.ListFormat(i18n.language, { style: 'long', type: 'conjunction' }).format(row.ticks.map(tickName))
    : ''
  const completionLabel = t('checklistPanelCompleteTask', { task })
  const pinLabel = t(row?.pinned ? 'checklistUnpinItem' : 'checklistPinItem')
  const itemCommentsLabel = t('checklistItemComments')
  const dropdownStyle = { button: '!min-w-0 !px-2 !py-1 !text-xs', wrapper: 'min-w-0 max-w-52' }
  return (
    <>
      <section
        hidden={activeSection !== 'checklist'}
        aria-label={t('checklistPanelTasks')}
        className="super-toolbar-group bg-contrast flex flex-shrink-0 flex-col rounded-lg px-1 py-0.5 text-sm"
      >
        {row ? (
          <div className="super-ribbon-commands" role="group" aria-label={t('checklistPanelSelectedTask')}>
            <div className="text-passive-1 flex max-w-48 flex-col text-xs">
              <span className="truncate" title={task}>
                <bdi>{task}</bdi>
              </span>
              {row.perPerson && (
                <span className="truncate" title={tickedBy} aria-label={t('checklistPanelTicksFor', { task })}>
                  {tickedBy ? t('checklistPanelTickedBy', { people: tickedBy }) : t('checklistPanelNoTicks')}
                </span>
              )}
            </div>
            <ToolbarButton
              className="justify-self-start"
              name={<span>{completionLabel}</span>}
              aria-label={completionLabel}
              active={row.checked}
              disabled={!editable || (row.perPerson && !selfUuid)}
              onSelect={() => change(row.key, { checked: !row.checked })}
              aria-pressed={row.checked}
            >
              <Icon type="list-check" size="small" />
              <span className="ms-1.5 text-xs">{t('scheduleCompleted')}</span>
            </ToolbarButton>
            <div className="flex items-center gap-0.5">
              <ToolbarButton
                name={pinLabel}
                aria-label={pinLabel}
                iconName="pin-filled"
                active={row.pinned}
                aria-pressed={row.pinned}
                disabled={!editable}
                onSelect={() => change(row.key, { pinned: !row.pinned })}
              />
              <ToolbarButton
                name={itemCommentsLabel}
                aria-label={itemCommentsLabel}
                disabled={!row.todoId && !editable}
                onSelect={() => showComments(row)}
              >
                <Icon type="comment" size="small" />
                <span className="ms-1.5 text-xs whitespace-nowrap">{itemCommentsLabel}</span>
              </ToolbarButton>
            </div>
            <div className="row-span-3 grid grid-rows-3 items-center gap-0.5 self-stretch">
              {row.recurring && (
                <Dropdown
                  portal
                  label={t('checklistPanelSubtasksFor', { task })}
                  value={propagateSubtasks && row.carriesSubtasks ? 'carry' : 'off'}
                  disabled={!editable || !propagateSubtasks}
                  onChange={(value) => change(row.key, { carriesSubtasks: value === 'carry' })}
                  items={[
                    { value: 'carry', label: t('checklistPanelCarrySubtasks') },
                    { value: 'off', label: t('checklistPanelLeaveSubtasks') },
                  ]}
                  classNameOverride={dropdownStyle}
                  popoverPlacement="bottom-start"
                />
              )}
              <Dropdown
                portal
                label={t('checklistPanelCompletionModeFor', { task })}
                value={row.perPerson ? 'personal' : 'shared'}
                disabled={!editable}
                onChange={(value) => change(row.key, { perPerson: value === 'personal' })}
                items={[
                  { value: 'shared', label: t('checklistPanelSharedMode') },
                  { value: 'personal', label: t('checklistPanelPersonalMode') },
                ]}
                classNameOverride={dropdownStyle}
                popoverPlacement="bottom-start"
              />
              <Dropdown
                portal
                label={t('checklistPanelPriorityFor', { task })}
                value={row.priority}
                disabled={!editable}
                onChange={(value) => change(row.key, { priority: value as ChecklistPriority })}
                items={[
                  { value: 'high', label: `⚑ ${t('checklistPanelPriorityHigh')}` },
                  { value: 'normal', label: t('checklistPanelPriorityNormal') },
                  { value: 'low', label: `⚑ ${t('checklistPanelPriorityLow')}` },
                ]}
                classNameOverride={dropdownStyle}
                popoverPlacement="bottom-start"
              />
            </div>
          </div>
        ) : (
          <p className="text-passive-1 text-xs">{t('checklistPanelSelectTask')}</p>
        )}
        <span
          aria-hidden
          className="text-passive-1 mt-px hidden truncate text-center text-[10px] leading-none font-medium tracking-wide uppercase select-none md:block"
        >
          {t('checklistPanelItemSettings')}
        </span>
      </section>
      <section
        hidden={activeSection !== 'checklist'}
        aria-label={t('checklistPanelOrganization')}
        className="super-toolbar-group bg-contrast flex flex-shrink-0 flex-col rounded-lg px-1 py-0.5 text-sm"
      >
        <div className="super-ribbon-commands">
          <ChecklistOrganizeMenu flushChanges={flushChanges} />
        </div>
        <span aria-hidden className="text-passive-1 hidden text-center text-[10px] font-medium uppercase md:block">
          {t('notes:organize')}
        </span>
      </section>
    </>
  )
}
