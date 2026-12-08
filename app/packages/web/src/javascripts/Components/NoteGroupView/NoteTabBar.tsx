import { useTranslation } from 'react-i18next'
import { FunctionComponent, KeyboardEvent as ReactKeyboardEvent, MouseEvent, useRef, useState, useEffect } from 'react'
import type { WebApplication } from '@/Application/WebApplication'
import type { SNNote } from '@standardnotes/snjs'
import { useEditorBehavior } from '@/View/editorBehavior'
import { classNames } from '@standardnotes/utils'
import Icon from '../Icon/Icon'
import { NoteViewController } from '../NoteView/Controller/NoteViewController'
import { FileViewController } from '../NoteView/Controller/FileViewController'
import { TABBABLE_PANES, ViewTab } from '@/Controllers/PaneController/ViewTab'
import Popover from '../Popover/Popover'
import Menu from '../Menu/Menu'
import MenuItem from '../Menu/MenuItem'
import MenuItemSeparator from '../Menu/MenuItemSeparator'
import { resolveTabLabel, TabCustomNames } from '@/Tabs/tabCustomNames'
import PaneLayoutMenu, { PaneLayoutOptions } from './PaneLayoutMenu'

/**
 * English placeholders older builds stored as a conflict tab's title: NoteView used
 * 'Conflict' for an untitled note and workspace restore writes 'Conflicts'. They are
 * never shown; the tab falls back to the note's live title or a translated label.
 */
const STORED_CONFLICT_TITLE_FALLBACKS = new Set(['Conflict', 'Conflicts'])

type Controller = NoteViewController | FileViewController

/**
 * Standard Red Notes: identifies a right-clicked tab for the "close multiple"
 * context-menu operations. A discriminated union so the same target can address
 * either a full-column view tab (by its pane id) or a note/file tab (by its
 * controller runtimeId).
 */
export type TabTarget = { kind: 'view'; id: string } | { kind: 'controller'; runtimeId: string }

type Props = {
  application?: WebApplication
  compact?: boolean
  density?: 'full' | 'compact' | 'minimal'
  onMouseEnter?: () => void
  onMouseLeave?: () => void
  layoutOptions?: PaneLayoutOptions
  controllers: Controller[]
  pendingControllerRuntimeIds?: ReadonlySet<string>
  activeControllerRuntimeId?: string
  onSelect: (controller: Controller) => void
  onClose: (controller: Controller) => void
  /**
   * Standard Red Notes: full-column "pane" views (Home, Dashboard, Reminders,
   * Todos, Research) surfaced as tabs to the LEFT of the note tabs. Selecting one
   * shows its view in the editor content area instead of a note; closing removes
   * the tab.
   */
  viewTabs: ViewTab[]
  activeViewTabId?: string
  onSelectViewTab: (tab: ViewTab) => void
  onCloseViewTab: (tab: ViewTab) => void
  /**
   * Toggles between the single-visible (tabbed) view and the side-by-side tiled
   * view for the open notes. Driven from the tab bar so users can split without
   * first having to discover the tiles toolbar.
   */
  onToggleSplit: () => void
  /**
   * Whether the open notes are currently shown side by side (tiled). Controls the
   * split button's pressed state and label.
   */
  isSplit: boolean
  /**
   * When false the split button is disabled (e.g. nothing to split with, or on
   * mobile where tiling collapses to a single column).
   */
  canSplit: boolean
  /**
   * Standard Red Notes: why splitting is unavailable, shown as the disabled split
   * button's tooltip (and, because the button also carries an `aria-label`, as its
   * accessible *description* — browsers expose `title` that way once a name is
   * present). The button is always rendered: greying out a control the user can
   * see is easier to learn than one that appears and disappears. Ignored while
   * `canSplit` is true.
   */
  splitDisabledReason?: string
  /**
   * Standard Red Notes: right-click context-menu operations. They span BOTH the
   * view tabs and the note/file controllers, keyed off a {@link TabTarget}.
   */
  onCloseTab: (target: TabTarget) => void
  onCloseOtherTabs: (target: TabTarget) => void
  onCloseTabsToRight: (target: TabTarget) => void
  onCloseAllTabs: () => void
  onManageWorkspaces?: () => void
  /**
   * Standard Red Notes: per-tab custom names, keyed by the note/file `item.uuid`.
   * When a controller's item has a non-empty entry here its tab label shows the
   * custom name instead of the note title. Optional so existing call sites that
   * don't rename keep working unchanged.
   */
  customNames?: TabCustomNames
  /**
   * Standard Red Notes: persists a renamed tab label for `controller`. An empty
   * `name` reverts the tab to its note-title fallback. When omitted, the rename
   * affordances (double-click-to-edit and the "Rename" menu item) are hidden.
   */
  onRenameTab?: (controller: Controller, name: string) => void
  /**
   * Standard Red Notes: `item.uuid`s of the note/file tabs the user has LOCKED.
   * A locked tab is exempt from takeover — opening another note cannot replace
   * what is in it; the note lands in the nearest unlocked tab, or in a brand new
   * tab when every open tab is locked. Closing a locked tab still works: the
   * lock protects it from being overwritten behind the user's back, not from
   * being closed deliberately.
   */
  lockedTabUuids?: ReadonlySet<string>
  /**
   * Standard Red Notes: toggles `controller`'s tab lock. When omitted the lock
   * affordances (the per-tab padlock and the menu item) are hidden.
   */
  onToggleTabLock?: (controller: Controller) => void
}

const targetsEqual = (a: TabTarget, b: TabTarget): boolean => {
  return a.kind === 'view' && b.kind === 'view'
    ? a.id === b.id
    : a.kind === 'controller' && b.kind === 'controller'
      ? a.runtimeId === b.runtimeId
      : false
}

/**
 * Browser-style tab bar for the open note/file controllers. Operates on the SAME
 * `itemControllers` set as the tiled editor: clicking a tab marks it active, the ×
 * closes that controller, and "+" opens a brand new note in its own tab.
 *
 * Right-clicking any tab (view or note/file) opens a context menu (anchored at the
 * cursor via Popover's `anchorPoint`, mirroring `TagContextMenu`) with close /
 * close-others / close-to-the-right / close-all actions and, for note tabs, a
 * split toggle.
 */
const NoteTabBar: FunctionComponent<Props> = ({
  application,
  controllers,
  activeControllerRuntimeId,
  pendingControllerRuntimeIds,
  onSelect,
  onClose,
  onToggleSplit,
  isSplit,
  canSplit,
  splitDisabledReason,
  viewTabs,
  activeViewTabId,
  onSelectViewTab,
  onCloseViewTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseTabsToRight,
  onCloseAllTabs,
  onManageWorkspaces,
  customNames,
  onRenameTab,
  lockedTabUuids,
  onToggleTabLock,
  compact = false,
  density = compact ? 'compact' : 'full',
  onMouseEnter,
  onMouseLeave,
  layoutOptions,
}) => {
  const { t } = useTranslation('settings')
  const titleForController = (controller: Controller) => controller.item?.title?.trim() || t('sharing:untitled')
  const conflictTabTitle = (tab: Extract<ViewTab, { kind: 'conflict' }>) => {
    // The live note title first, so a rename shows; then the title stored when the
    // tab was opened, unless it is an old English placeholder. The item manager
    // may be absent (a partial application, as in render specs), so it is optional.
    const stored = tab.title.trim()
    const name =
      application?.items?.findItem<SNNote>(tab.noteUuid)?.title?.trim() ||
      (stored && !STORED_CONFLICT_TITLE_FALLBACKS.has(stored) ? stored : '')
    return name ? t('conflictTabTitle', { title: name }) : t('conflictToastTitle')
  }
  const { hideSingleTab } = useEditorBehavior(application)
  const [contextMenuOpen, setContextMenuOpen] = useState(false)
  const tabStrip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    tabStrip.current
      ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [activeControllerRuntimeId, activeViewTabId, controllers.length])
  const [contextMenuPosition, setContextMenuPosition] = useState({ x: 0, y: 0 })
  const contextMenuTarget = useRef<TabTarget | null>(null)
  // Standard Red Notes: runtimeId of the tab currently being renamed inline (null
  // = no edit in progress) and the in-progress draft text.
  const [renamingRuntimeId, setRenamingRuntimeId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')

  const labelForController = (controller: Controller): string =>
    resolveTabLabel(customNames ?? {}, controller.item?.uuid, titleForController(controller))

  const isControllerLocked = (controller: Controller): boolean => {
    const uuid = controller.item?.uuid
    return uuid !== undefined && (lockedTabUuids?.has(uuid) ?? false)
  }

  const beginRename = (controller: Controller) => {
    if (!onRenameTab) {
      return
    }
    setRenamingRuntimeId(controller.runtimeId)
    // Seed with the current custom name (not the title) so an empty box clearly
    // means "revert to title" and a populated box means "edit the custom name".
    setRenameDraft(controller.item?.uuid ? (customNames?.[controller.item.uuid] ?? '') : '')
  }

  const commitRename = (controller: Controller) => {
    onRenameTab?.(controller, renameDraft)
    setRenamingRuntimeId(null)
    setRenameDraft('')
  }

  const cancelRename = () => {
    setRenamingRuntimeId(null)
    setRenameDraft('')
  }

  const totalTabs = viewTabs.length + controllers.length
  // Combined visual order = view tabs first, then note/file tabs.
  const combinedTargets: TabTarget[] = [
    ...viewTabs.map((tab): TabTarget => ({ kind: 'view', id: tab.id })),
    ...controllers.map((controller): TabTarget => ({ kind: 'controller', runtimeId: controller.runtimeId })),
  ]

  const openContextMenu = (event: MouseEvent, target: TabTarget) => {
    event.preventDefault()
    contextMenuTarget.current = target
    setContextMenuPosition({ x: event.clientX, y: event.clientY })
    setContextMenuOpen(true)
  }

  const closeContextMenu = () => setContextMenuOpen(false)

  const target = contextMenuTarget.current
  const targetIndex = target ? combinedTargets.findIndex((entry) => targetsEqual(entry, target)) : -1
  const hasTabsToRight = targetIndex >= 0 && targetIndex < combinedTargets.length - 1
  const hasOtherTabs = totalTabs > 1
  // The split toggle only applies to note/file tabs and only when there is more
  // than one note/file controller open to split with.
  const showSplitItem = target?.kind === 'controller' && controllers.length > 1

  // Rename only applies to note/file tabs and only when a rename handler is wired.
  const renameTargetController =
    onRenameTab && target?.kind === 'controller'
      ? controllers.find((controller) => controller.runtimeId === target.runtimeId)
      : undefined

  /**
   * The note/file tab the lock toggle in the context menu applies to. This is the
   * only route to the toggle on a touch device, where the per-tab padlock's
   * hover-reveal is unreachable.
   */
  const lockTargetController =
    onToggleTabLock && target?.kind === 'controller'
      ? controllers.find(
          (controller) => controller.runtimeId === target.runtimeId && controller.item?.uuid !== undefined,
        )
      : undefined

  const splitLabel = t(isSplit ? 'singleNoteView' : 'splitSideBySide')
  // Keep the accessible NAME stable whether or not the button is usable, and use
  // the tooltip to carry the reason it is not.
  const splitTitle = canSplit ? splitLabel : (splitDisabledReason ?? splitLabel)

  const runAndClose = (action: () => void) => {
    action()
    closeContextMenu()
  }

  if (application && hideSingleTab && totalTabs <= 1) {
    return null
  }

  return (
    <div
      className="note-tab-bar border-border bg-contrast flex w-full max-w-full min-w-0 flex-shrink-0 items-center gap-1 overflow-hidden border-b px-2 py-1.5 md:py-1"
      data-compact={compact && !renamingRuntimeId && !contextMenuOpen ? 'true' : undefined}
      data-density={density}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div
        ref={tabStrip}
        role="tablist"
        aria-label={t('openNotes')}
        className="note-tab-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overflow-y-hidden"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {viewTabs.map((tab) => {
          const isActive = tab.id === activeViewTabId
          const pane = tab.kind === 'pane' ? TABBABLE_PANES.find((item) => item.paneId === tab.paneId) : undefined
          const title = pane
            ? t(pane.labelKey)
            : tab.kind === 'empty'
              ? t('newTab')
              : tab.kind === 'settings'
                ? t('preferences:title')
                : tab.kind === 'conflict'
                  ? conflictTabTitle(tab)
                  : tab.title
          return (
            <div
              key={tab.id}
              role="tab"
              aria-controls={tab.kind === 'settings' ? 'workspace-settings-panel' : undefined}
              aria-label={title}
              aria-selected={isActive}
              tabIndex={0}
              onClick={() => onSelectViewTab(tab)}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault()
                  onCloseViewTab(tab)
                }
              }}
              onMouseDown={(event) => {
                // Suppress the middle-click autoscroll affordance on the tab.
                if (event.button === 1) {
                  event.preventDefault()
                }
              }}
              onContextMenu={(event) => openContextMenu(event, { kind: 'view', id: tab.id })}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelectViewTab(tab)
                }
              }}
              className={classNames(
                'flex min-h-[2.25rem] flex-shrink-0 cursor-pointer touch-manipulation items-center gap-1 rounded border px-2.5 py-1.5 text-sm md:min-h-0 md:py-1 md:text-xs',
                isActive
                  ? 'border-info bg-default text-text font-semibold'
                  : 'border-border bg-contrast text-passive-0 hover:text-text',
              )}
              title={title}
            >
              <Icon type={tab.icon} size="small" className="flex-shrink-0" />
              <span dir="auto" className="max-w-[8rem] truncate md:max-w-[10rem]" data-note-tab-label="">
                {title}
              </span>
              <button
                type="button"
                className="hover:bg-contrast -me-1 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded md:h-auto md:w-auto md:p-0.5"
                onClick={(event) => {
                  event.stopPropagation()
                  onCloseViewTab(tab)
                }}
                aria-label={t('closeTab', { title })}
                data-note-tab-action="close"
                title={t('closeTab', { title })}
              >
                <Icon type="close" size="small" />
              </button>
            </div>
          )
        })}
        {controllers.map((controller) => {
          const isActive = controller.runtimeId === activeControllerRuntimeId
          const title = labelForController(controller)
          const isRenaming = renamingRuntimeId === controller.runtimeId
          const isLocked = isControllerLocked(controller)
          // Lockable only once the controller has a saved item to key the lock by.
          const canToggleLock = onToggleTabLock !== undefined && controller.item?.uuid !== undefined
          return (
            <div
              key={controller.runtimeId}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              onClick={() => {
                if (!isRenaming) {
                  onSelect(controller)
                }
              }}
              onDoubleClick={() => beginRename(controller)}
              onAuxClick={(event) => {
                if (event.button === 1 && !isRenaming) {
                  event.preventDefault()
                  onClose(controller)
                }
              }}
              onMouseDown={(event) => {
                // Suppress the middle-click autoscroll affordance on the tab.
                if (event.button === 1) {
                  event.preventDefault()
                }
              }}
              onContextMenu={(event) => openContextMenu(event, { kind: 'controller', runtimeId: controller.runtimeId })}
              onKeyDown={(event) => {
                if (isRenaming) {
                  return
                }
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect(controller)
                }
              }}
              className={classNames(
                'group flex min-h-[2.25rem] flex-shrink-0 cursor-pointer touch-manipulation items-center gap-1 rounded border px-2.5 py-1.5 text-sm md:min-h-0 md:py-1 md:text-xs',
                isActive
                  ? 'border-info bg-default text-text font-semibold'
                  : 'border-border bg-contrast text-passive-0 hover:text-text',
              )}
              title={isLocked ? t('lockedTabName', { title }) : title}
            >
              {isRenaming ? (
                <input
                  type="text"
                  autoFocus
                  className="border-info bg-default text-text max-w-[8rem] flex-shrink rounded border px-1 text-sm md:max-w-[10rem] md:text-xs"
                  aria-label={t('renameTab')}
                  value={renameDraft}
                  placeholder={titleForController(controller)}
                  onClick={(event) => event.stopPropagation()}
                  onChange={(event) => setRenameDraft(event.target.value)}
                  onBlur={() => commitRename(controller)}
                  onKeyDown={(event: ReactKeyboardEvent<HTMLInputElement>) => {
                    event.stopPropagation()
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      commitRename(controller)
                    } else if (event.key === 'Escape') {
                      event.preventDefault()
                      cancelRename()
                    }
                  }}
                />
              ) : (
                <span dir="auto" className="max-w-[8rem] truncate md:max-w-[10rem]" data-note-tab-label="">
                  {title}
                </span>
              )}
              {pendingControllerRuntimeIds?.has(controller.runtimeId) && (
                <span className="text-passive-1 text-[10px] whitespace-nowrap" title={t('pendingSyncDetail')}>
                  {t('pendingSync')}
                </span>
              )}
              {canToggleLock && (
                <button
                  type="button"
                  className={classNames(
                    'hover:bg-contrast flex h-6 w-6 flex-shrink-0 items-center justify-center rounded md:h-auto md:w-auto md:p-0.5',
                    // A lock is state the user must be able to SEE without hovering,
                    // so a locked padlock is always shown; the unlocked one is an
                    // affordance and only appears on hover/focus, where it cannot
                    // be mistaken for "this tab is locked". Touch devices, which
                    // have no hover, reach the same toggle from the tab's
                    // right-click/long-press menu below.
                    isLocked ? 'text-info' : 'opacity-0 group-hover:opacity-100 focus:opacity-100',
                  )}
                  onClick={(event) => {
                    event.stopPropagation()
                    onToggleTabLock?.(controller)
                  }}
                  aria-pressed={isLocked}
                  data-note-tab-action="lock"
                  aria-label={t(isLocked ? 'unlockNamedTab' : 'lockNamedTab', { title })}
                  title={t(isLocked ? 'unlockTabDetail' : 'lockTabDetail')}
                >
                  <Icon type={isLocked ? 'lock-filled' : 'lock'} size="small" />
                </button>
              )}
              <button
                type="button"
                className="hover:bg-contrast -me-1 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded md:h-auto md:w-auto md:p-0.5"
                onClick={(event) => {
                  event.stopPropagation()
                  onClose(controller)
                }}
                aria-label={t('closeNote')}
                data-note-tab-action="close"
                title={t('closeNote')}
              >
                <Icon type="close" size="small" />
              </button>
            </div>
          )
        })}
      </div>
      <div className="note-tab-actions flex shrink-0 items-center gap-1" role="group" aria-label={t('tabControls')}>
        <button
          type="button"
          className={classNames(
            'flex h-9 w-9 flex-shrink-0 touch-manipulation items-center justify-center rounded border md:h-auto md:w-auto md:p-1',
            isSplit ? 'border-info bg-info text-info-contrast' : 'border-border bg-contrast',
            canSplit && !isSplit ? 'text-passive-0 hover:text-text' : '',
            !canSplit ? 'text-passive-2 cursor-not-allowed' : '',
          )}
          onClick={onToggleSplit}
          disabled={!canSplit}
          aria-label={splitLabel}
          data-localize-tooltip=""
          aria-pressed={isSplit}
          title={splitTitle}
        >
          <Icon type="open-in" size="small" />
        </button>
        {layoutOptions && <PaneLayoutMenu {...layoutOptions} canSplit={canSplit} />}
        {onManageWorkspaces && (
          <button
            type="button"
            className="border-border bg-contrast text-passive-0 hover:text-text flex h-9 w-9 shrink-0 items-center justify-center rounded border md:h-auto md:w-auto md:p-1"
            onClick={onManageWorkspaces}
            aria-label={t('editor:workspaceNamed')}
            title={t('editor:workspaceNamed')}
          >
            <Icon type="folder" size="small" />
          </button>
        )}
      </div>

      <Popover
        title={t('tabOptions')}
        open={contextMenuOpen}
        anchorPoint={contextMenuPosition}
        togglePopover={() => setContextMenuOpen((open) => !open)}
        className="py-1"
        // The default popover is 320px wide (min-w-80); this is a short action
        // menu, so on desktop let it size to its longest item instead. Mobile
        // keeps the full-width takeover.
        containerClassName="md:!w-auto md:!min-w-0"
      >
        <Menu a11yLabel={t('tabContextMenu')}>
          {renameTargetController && (
            <>
              <MenuItem
                icon="pencil-filled"
                onClick={() => {
                  runAndClose(() => beginRename(renameTargetController))
                }}
              >
                {t('common:rename')}
              </MenuItem>
              <MenuItemSeparator />
            </>
          )}
          {lockTargetController && (
            <>
              <MenuItem
                icon={isControllerLocked(lockTargetController) ? 'lock-filled' : 'lock'}
                onClick={() => {
                  runAndClose(() => onToggleTabLock?.(lockTargetController))
                }}
              >
                {t(isControllerLocked(lockTargetController) ? 'unlockTab' : 'lockTab')}
              </MenuItem>
              <MenuItemSeparator />
            </>
          )}
          <MenuItem
            icon="close"
            onClick={() => {
              if (target) {
                runAndClose(() => onCloseTab(target))
              }
            }}
          >
            {t('common:close')}
          </MenuItem>
          <MenuItem
            icon="close"
            disabled={!hasOtherTabs}
            onClick={() => {
              if (target) {
                runAndClose(() => onCloseOtherTabs(target))
              }
            }}
          >
            {t('closeOthers')}
          </MenuItem>
          <MenuItem
            icon="close"
            disabled={!hasTabsToRight}
            onClick={() => {
              if (target) {
                runAndClose(() => onCloseTabsToRight(target))
              }
            }}
          >
            {t('closeRight')}
          </MenuItem>
          {showSplitItem && (
            <MenuItem
              icon="open-in"
              onClick={() => {
                runAndClose(onToggleSplit)
              }}
            >
              {t(isSplit ? 'unsplit' : 'split')}
            </MenuItem>
          )}
          <MenuItemSeparator />
          <MenuItem
            icon="trash"
            className="text-danger"
            onClick={() => {
              runAndClose(onCloseAllTabs)
            }}
          >
            {t('closeAll')}
          </MenuItem>
        </Menu>
      </Popover>
    </div>
  )
}

export default NoteTabBar
