import { ChecklistOrganizeMenu } from './ChecklistOrganizeMenu'
import Dropdown from '@/Components/Dropdown/Dropdown'
import ToolbarButton from '../Plugins/ToolbarPlugin/ToolbarButton'
import Icon from '@/Components/Icon/Icon'
import { ReactElement, ReactNode, useEffect, useRef, useState } from 'react'
import { CHECKLIST_DUE_ACTION_ATTR } from './ChecklistDueControls'
import { useTranslation } from 'react-i18next'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import {
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $isElementNode,
  LexicalNode,
  SKIP_DOM_SELECTION_TAG,
} from 'lexical'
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

/** Keep the shared toolbar as the single scroll surface, including in wrap mode. */
function ChecklistGroup({
  hidden,
  label,
  caption,
  children,
}: {
  hidden: boolean
  label: string
  caption: string
  children: ReactNode
}) {
  return (
    <section
      hidden={hidden}
      aria-label={label}
      className="super-toolbar-group flex flex-shrink-0 flex-col rounded-lg bg-contrast px-1 py-0.5 text-sm [&[hidden]]:hidden"
      onFocusCapture={(event) => {
        const toolbar = event.currentTarget.closest('.super-toolbar')
        if (toolbar && toolbar.scrollWidth > toolbar.clientWidth && event.currentTarget.contains(event.target)) {
          event.target.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
        }
      }}
    >
      <div
        role="group"
        aria-label={caption}
        className="super-ribbon-commands [&_button:focus-visible]:ring-2 [&_button:focus-visible]:ring-inset [&_button:focus-visible]:ring-info"
      >
        {children}
      </div>
      <span
        aria-hidden
        className="mt-px hidden select-none whitespace-nowrap px-1 text-center text-[10px] font-medium uppercase leading-none tracking-wide text-passive-1 md:block"
      >
        {caption}
      </span>
    </section>
  )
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
        if (
          selectedKey.current !== key ||
          !$isListItemNode(item) ||
          !$isChecklistItemNode(item) ||
          $getChecklistOccurrenceSummary(item)
        ) {
          return
        }
        const personal = $isChecklistPerPerson(item)
        if (
          patch.checked !== undefined &&
          personal &&
          (!selfUuid || application?.sessions.getUser()?.uuid !== selfUuid)
        ) {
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
          if (personal) {
            if (selfUuid) {
              $setChecklistPersonalTick(item, selfUuid, patch.checked)
            }
          } else {
            $applyChecklistItemChecked(item, patch.checked, Date.now(), { propagateSubtasks })
          }
        }
        $setChecklistFlags(item, patch)
      },
      { onUpdate: flushChanges, tag: SKIP_DOM_SELECTION_TAG },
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
        if (
          selectedKey.current === row.key &&
          $isListItemNode(item) &&
          $isChecklistItemNode(item) &&
          !$getChecklistOccurrenceSummary(item)
        ) {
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
  const hidden = activeSection !== 'checklist'
  const dropdownStyle = {
    popover: 'srn-ribbon-popup',
    button: '!min-w-0 !px-2 !py-1 [&_.truncate]:text-xs',
    wrapper: 'w-48 max-w-[72vw] min-w-0',
  }
  const schedule = t('checklistItemSchedule')
  const carry = t(row?.carriesSubtasks ? 'checklistLeaveSubtasks' : 'checklistCarrySubtasks')
  const icon = 'super-toolbar-icon shrink-0 !text-current'
  return (
    <>
      <ChecklistGroup
        hidden={hidden}
        label={t('checklistPanelTasks')}
        caption={row ? t('checklistPanelSelectedTask') : t('checklistPanelTasks')}
      >
        {row ? (
          <>
            <div className="flex w-48 max-w-[72vw] items-center gap-1">
              <div className="flex min-w-0 flex-1 flex-col ps-2 text-xs">
                <span className="truncate font-medium" title={task}>
                  <bdi>{task}</bdi>
                </span>
                {row.perPerson && (
                  <span
                    className="truncate text-passive-1"
                    title={tickedBy}
                    aria-label={t('checklistPanelTicksFor', { task })}
                  >
                    {tickedBy ? t('checklistPanelTickedBy', { people: tickedBy }) : t('checklistPanelNoTicks')}
                  </span>
                )}
              </div>
              <ToolbarButton
                name={pinLabel}
                aria-label={pinLabel}
                iconName={row.pinned ? 'pin-filled' : 'pin'}
                active={row.pinned}
                aria-pressed={row.pinned}
                disabled={!editable}
                onSelect={() => change(row.key, { pinned: !row.pinned })}
              />
            </div>
            <ToolbarButton
              className="justify-self-start"
              name={<span>{completionLabel}</span>}
              aria-label={completionLabel}
              active={row.checked}
              aria-pressed={row.checked}
              disabled={!editable || (row.perPerson && !selfUuid)}
              onSelect={() => change(row.key, { checked: !row.checked })}
            >
              <Icon type={row.checked ? 'check-circle-filled' : 'check-circle'} size="custom" className={icon} />
              <span className="ms-1.5 whitespace-nowrap text-xs">{t('scheduleCompleted')}</span>
            </ToolbarButton>
            <ToolbarButton
              className="justify-self-start"
              name={itemCommentsLabel}
              aria-label={itemCommentsLabel}
              disabled={!row.todoId && !editable}
              onSelect={() => showComments(row)}
            >
              <Icon type="comment" size="custom" className={icon} />
              <span className="ms-1.5 whitespace-nowrap text-xs">{itemCommentsLabel}</span>
            </ToolbarButton>
          </>
        ) : (
          <p className="row-span-3 w-48 max-w-[72vw] px-2 text-xs text-passive-1">{t('checklistPanelSelectTask')}</p>
        )}
      </ChecklistGroup>
      {row && (
        <ChecklistGroup
          hidden={hidden}
          label={t('checklistPanelItemSettings')}
          caption={t('checklistPanelItemSettings')}
        >
          <Dropdown
            portal
            fullWidth
            label={t('checklistPanelCompletionModeFor', { task })}
            value={row.perPerson ? 'personal' : 'shared'}
            disabled={!editable}
            onChange={(value) => change(row.key, { perPerson: value === 'personal' })}
            items={[
              { value: 'shared', label: t('checklistPanelSharedMode'), icon: 'check' },
              { value: 'personal', label: t('checklistPanelPersonalMode'), icon: 'user' },
            ]}
            classNameOverride={dropdownStyle}
            popoverPlacement="bottom-start"
          />
          <Dropdown
            portal
            fullWidth
            label={t('checklistPanelPriorityFor', { task })}
            value={row.priority}
            disabled={!editable}
            onChange={(value) => change(row.key, { priority: value as ChecklistPriority })}
            items={[
              { value: 'high', label: t('checklistPanelPriorityHigh'), icon: 'arrow-up' },
              { value: 'normal', label: t('checklistPanelPriorityNormal'), icon: 'arrows-vertical' },
              { value: 'low', label: t('checklistPanelPriorityLow'), icon: 'arrow-down' },
            ]}
            classNameOverride={dropdownStyle}
            popoverPlacement="bottom-start"
          />
          <div className="flex w-48 max-w-[72vw] items-center justify-between">
            <ToolbarButton
              name={schedule}
              aria-label={schedule}
              disabled={!editable}
              onSelect={() => {
                if (editor.isEditable() && selectedKey.current === row.key) {
                  editor
                    .getElementByKey(row.key)
                    ?.querySelector<HTMLButtonElement>(
                      `:scope > .checklist-due-shell [${CHECKLIST_DUE_ACTION_ATTR}="edit-schedule"]`,
                    )
                    ?.click()
                }
              }}
            >
              <Icon type="clock" size="custom" className={icon} />
              <span className="ms-1.5 whitespace-nowrap text-xs">{t('scheduleRepeatField')}</span>
            </ToolbarButton>
            {row.recurring && (
              <ToolbarButton
                name={carry}
                aria-label={carry}
                iconName="sync"
                active={propagateSubtasks && row.carriesSubtasks}
                aria-pressed={propagateSubtasks && row.carriesSubtasks}
                disabled={!editable || !propagateSubtasks}
                onSelect={() => change(row.key, { carriesSubtasks: !row.carriesSubtasks })}
              />
            )}
          </div>
        </ChecklistGroup>
      )}
      <ChecklistGroup hidden={hidden} label={t('checklistPanelOrganization')} caption={t('notes:organize')}>
        <ChecklistOrganizeMenu flushChanges={flushChanges} />
      </ChecklistGroup>
    </>
  )
}
