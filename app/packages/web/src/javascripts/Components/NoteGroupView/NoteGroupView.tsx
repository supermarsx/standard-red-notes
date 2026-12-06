import { FileItem, SNNote } from '@standardnotes/snjs'
import { classNames } from '@standardnotes/utils'
import { AbstractComponent } from '@/Components/Abstract/PureComponent'
import MultipleSelectedNotes from '@/Components/MultipleSelectedNotes/MultipleSelectedNotes'
import MultipleSelectedFiles from '../MultipleSelectedFiles/MultipleSelectedFiles'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import FileView from '../FileView/FileView'
import NoteView from '../NoteView/NoteView'
import EditorLoadingPlaceholder from '../NoteView/EditorLoadingPlaceholder'
import { NoteViewController } from '../NoteView/Controller/NoteViewController'
import { FileViewController } from '../NoteView/Controller/FileViewController'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '../Icon/Icon'
import { FocusEvent, FormEvent } from 'react'
import { Translation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { readEditorView } from '@/View/editorViewPreferences'
import { WritingChromeController, WritingChromeStage } from '@/View/WritingChromeController'
import NoteTabBar, { TabTarget } from './NoteTabBar'
import { getTileGridStyle, TileLayout } from './TileLayout'
import { decisionForConflictTab } from './conflictTabDecision'
import { MediaQueryBreakpoints } from '@/Hooks/useMediaQuery'
import { SETTINGS_TAB_ID, ViewTab } from '@/Controllers/PaneController/ViewTab'
import NoteConflictResolutionView from '../NoteView/NoteConflictResolutionModal/NoteConflictResolutionView'
import EmptyTabView from './EmptyTabView'
import PreferencesView from '../Preferences/PreferencesView'
import { PANE_VIEW_TAB_ROUTES } from './PaneViewTabRoutes'
import { loadTabCustomNames, saveTabCustomNames, setTabCustomName, TabCustomNames } from '@/Tabs/tabCustomNames'
import { NamedWorkspaceDialog } from '../Preferences/Panes/General/NamedWorkspaces'
import { OPEN_NAMED_WORKSPACES_EVENT } from '@/Services/WorkspaceStartup/workspaceState'
import StyledTooltip from '../StyledTooltip/StyledTooltip'

/**
 * Standard Red Notes: the editor tile layout defaults to Single (one note shown
 * at a time) and the user's chosen layout is remembered across sessions in
 * device-local storage, so reopening the app restores their preferred split
 * instead of forcing them back to a multi-column tiling each time.
 */
const TILE_LAYOUT_STORAGE_KEY = 'srn_editor_tile_layout'
const VALID_TILE_LAYOUTS = new Set<string>([TileLayout.Single, TileLayout.Columns, TileLayout.Rows, TileLayout.Grid])

const loadPersistedTileLayout = (): TileLayout => {
  try {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(TILE_LAYOUT_STORAGE_KEY) : null
    if (stored && VALID_TILE_LAYOUTS.has(stored)) {
      return stored as TileLayout
    }
  } catch {
    /* storage may be unavailable (private mode, etc.) — fall back to the default */
  }
  return TileLayout.Single
}

const persistTileLayout = (layout: TileLayout): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TILE_LAYOUT_STORAGE_KEY, layout)
    }
  } catch {
    /* ignore storage write failures */
  }
}

type State = {
  compactTabs: boolean
  tabDensity: WritingChromeStage
  showMultipleSelectedNotes: boolean
  showMultipleSelectedFiles: boolean
  openingController: boolean
  controllers: (NoteViewController | FileViewController)[]
  activeControllerRuntimeId?: string
  selectedFile: FileItem | undefined
  selectedPane?: AppPaneId
  isInMobileView?: boolean
  /**
   * Standard Red Notes: full-column pane views surfaced as tabs in the editor tab
   * bar. Mirrored from `application.paneController` so this (observer-less) class
   * component re-renders when the tabs change.
   */
  viewTabs: ViewTab[]
  activeViewTabId?: string
  tileLayout: TileLayout
  /**
   * True when the viewport is below the `lg` breakpoint. In this tablet-sized
   * range tiling is still allowed (it is only fully disabled below `md`, where
   * `isInMobileView` takes over), but side-by-side columns/grids become too
   * narrow to use, so we stack tiles into a single scrollable column instead.
   */
  isNarrowTilingViewport: boolean
  /**
   * Standard Red Notes: per-tab custom names, keyed by note/file `item.uuid` and
   * persisted device-locally in localStorage (see `tabCustomNames.ts`). An empty
   * custom name reverts a tab label to the note title.
   */
  tabCustomNames: TabCustomNames
  /**
   * Standard Red Notes: `item.uuid`s of the tabs the user has LOCKED against
   * takeover. Mirrored from `application.itemControllerGroup`, which owns the set
   * and persists it device-locally (see `@/Tabs/lockedTabs`), so the bar and the
   * open logic can never disagree about what is locked.
   */
  lockedTabUuids: ReadonlySet<string>
  showNamedWorkspaces?: boolean
}

type Props = {
  application: WebApplication
  className?: string
}

class NoteGroupView extends AbstractComponent<Props, State> {
  private showNamedWorkspaces = () => this.setState({ showNamedWorkspaces: true })
  private onOpenNamedWorkspaces = (event: Event) => {
    if ((event as CustomEvent<unknown>).detail === this.application.identifier) {
      this.showNamedWorkspaces()
    }
  }
  private removeChangeObserver!: () => void
  private removeOpeningObserver?: () => void
  private narrowTilingMediaQuery?: MediaQueryList
  private narrowTilingMQHandler = (event: MediaQueryListEvent | MediaQueryList) => {
    // `lg` query matches when width >= 1024px; narrow tiling applies below that.
    this.setState({ isNarrowTilingViewport: !event.matches })
  }

  constructor(props: Props) {
    super(props, props.application)
    const lgMatches = typeof window !== 'undefined' ? window.matchMedia(MediaQueryBreakpoints.lg).matches : true
    const { itemControllerGroup, paneController, notesController, itemListController } = props.application
    this.state = {
      compactTabs: false,
      tabDensity: 'full',
      showMultipleSelectedNotes: (notesController?.selectedNotesCount ?? 0) > 1,
      showMultipleSelectedFiles: (itemListController?.selectedFilesCount ?? 0) > 1,
      controllers: itemControllerGroup.itemControllers.slice(),
      openingController: itemControllerGroup.isOpeningItemController === true,
      activeControllerRuntimeId: itemControllerGroup.activeItemViewController?.runtimeId,
      selectedFile: itemListController?.selectedFiles[0],
      selectedPane: paneController?.currentPane,
      isInMobileView: paneController?.isInMobileView,
      viewTabs: paneController?.viewTabs.slice() ?? [],
      activeViewTabId: paneController?.activeViewTabId,
      tileLayout: loadPersistedTileLayout(),
      isNarrowTilingViewport: !lgMatches,
      tabCustomNames: loadTabCustomNames(),
      lockedTabUuids: itemControllerGroup.lockedTabUuids ?? new Set<string>(),
    }
  }

  /**
   * Standard Red Notes: locks/unlocks a note/file tab, so that opening another
   * note cannot replace what is in it. Keyed by `item.uuid` (stable across
   * sessions, unlike the controller `runtimeId`) and persisted by the controller
   * group, which is also what consults it when deciding which tab an incoming
   * note takes over. No-ops for a template controller that has no item yet —
   * there would be nothing stable to remember the lock under.
   */
  private toggleTabLock = (controller: NoteViewController | FileViewController) => {
    const uuid = controller.item?.uuid
    if (!uuid) {
      return
    }
    const group = this.application.itemControllerGroup
    group.setTabLocked(uuid, !group.isTabLocked(uuid))
    this.setState({ lockedTabUuids: group.lockedTabUuids })
  }

  /**
   * Standard Red Notes: renames a note/file tab's label. Persists the custom name
   * keyed by the controller's `item.uuid` (stable across sessions, unlike the
   * controller `runtimeId`). An empty/whitespace name reverts the tab to its note
   * title. No-ops for template/uninitialized controllers that have no item yet.
   */
  private renameTab = (controller: NoteViewController | FileViewController, name: string) => {
    const uuid = controller.item?.uuid
    if (!uuid) {
      return
    }
    const next = setTabCustomName(this.state.tabCustomNames, uuid, name)
    saveTabCustomNames(next)
    this.setState({ tabCustomNames: next })
  }

  override componentDidMount(): void {
    super.componentDidMount()
    window.addEventListener(OPEN_NAMED_WORKSPACES_EVENT, this.onOpenNamedWorkspaces)

    const lgMediaQuery = window.matchMedia(MediaQueryBreakpoints.lg)
    this.narrowTilingMediaQuery = lgMediaQuery
    if (lgMediaQuery.addEventListener != undefined) {
      lgMediaQuery.addEventListener('change', this.narrowTilingMQHandler)
    } else {
      lgMediaQuery.addListener(this.narrowTilingMQHandler)
    }

    const controllerGroup = this.application.itemControllerGroup
    this.removeOpeningObserver = controllerGroup.addOpeningChangeObserver((openingController) => {
      this.setState({ openingController })
    })
    this.removeChangeObserver = this.application.itemControllerGroup.addActiveControllerChangeObserver(() => {
      const controllers = controllerGroup.itemControllers
      this.setState({
        controllers: controllers,
        activeControllerRuntimeId: controllerGroup.activeItemViewController?.runtimeId,
        // Picks the persisted locks up on first registration (i.e. after a
        // reload) as well as after any later lock change, which notifies here.
        lockedTabUuids: controllerGroup.lockedTabUuids,
      })
    })

    this.autorun(() => {
      if (this.application.notesController) {
        this.setState({
          showMultipleSelectedNotes: this.application.notesController.selectedNotesCount > 1,
        })
      }

      if (this.application.itemListController) {
        this.setState({
          showMultipleSelectedFiles: this.application.itemListController.selectedFilesCount > 1,
        })
      }
    })

    this.autorun(() => {
      if (this.application.itemListController) {
        this.setState({
          selectedFile: this.application.itemListController.selectedFiles[0],
        })
      }
    })

    this.autorun(() => {
      if (this.application.paneController) {
        this.setState({
          selectedPane: this.application.paneController.currentPane,
          isInMobileView: this.application.paneController.isInMobileView,
        })
      }
    })

    this.autorun(() => {
      if (this.application.paneController) {
        this.setState({
          viewTabs: this.application.paneController.viewTabs.slice(),
          activeViewTabId: this.application.paneController.activeViewTabId,
        })
      }
    })
  }

  override deinit() {
    this.removeChangeObserver?.()
    this.removeOpeningObserver?.()
    this.removeOpeningObserver = undefined
    ;(this.removeChangeObserver as unknown) = undefined

    if (this.narrowTilingMediaQuery) {
      if (this.narrowTilingMediaQuery.removeEventListener != undefined) {
        this.narrowTilingMediaQuery.removeEventListener('change', this.narrowTilingMQHandler)
      } else {
        this.narrowTilingMediaQuery.removeListener(this.narrowTilingMQHandler)
      }
      this.narrowTilingMediaQuery = undefined
    }

    super.deinit()
  }

  private setTileLayout = (layout: TileLayout) => {
    persistTileLayout(layout)
    this.setState({ tileLayout: layout })
  }

  private onWorkspaceFocus = (event: FocusEvent | FormEvent) => {
    const target = event.target as Element
    const uuid = target.closest('[data-srn-note-view]')?.getAttribute('data-srn-note-view')
    const item = this.state.controllers.find((controller) => controller.item?.uuid === uuid)?.item
    const compactTabs =
      Boolean(target.closest('[data-note-editor-body]')) && readEditorView(item, this.application).compactTabs
    if (compactTabs) {
      this.tabsChrome.release()
    } else {
      this.tabsChrome.focus()
    }
  }

  private tabsChrome = new WritingChromeController((stage) =>
    this.setState({ compactTabs: stage !== 'full', tabDensity: stage }),
  )

  private canCompactTabs = () =>
    readEditorView(this.application.itemControllerGroup.activeItemViewController?.item, this.application).compactTabs

  override componentWillUnmount(): void {
    window.removeEventListener(OPEN_NAMED_WORKSPACES_EVENT, this.onOpenNamedWorkspaces)
    this.tabsChrome.dispose()
    super.componentWillUnmount()
  }

  private setActiveController = (controller: NoteViewController | FileViewController) => {
    // Selecting a note tab takes over the content area, so deactivate any view tab.
    this.application.paneController.setActiveViewTab(undefined)
    this.application.itemControllerGroup.setActiveItemController(controller)
  }

  private selectViewTab = (tab: ViewTab) => {
    this.application.paneController.setActiveViewTab(tab.id)
  }

  private closeViewTab = (tab: ViewTab) => {
    this.application.paneController.closeViewTab(tab.id)
  }

  private closeTile = (controller: NoteViewController | FileViewController) => {
    this.application.workspaceStartupService?.recordClosedItem(controller.item)
    this.application.itemControllerGroup.closeItemController(controller)
  }

  /**
   * Standard Red Notes: the combined left-to-right tab order is `[...viewTabs,
   * ...controllers]`. The context-menu "close multiple" operations below operate
   * across BOTH lists. A target identifies the right-clicked tab as either a view
   * tab id or a note/file controller runtimeId.
   */
  private closeTab = (target: TabTarget) => {
    if (target.kind === 'view') {
      this.application.paneController.closeViewTab(target.id)
    } else {
      const controller = this.application.itemControllerGroup.itemControllers.find(
        (controller) => controller.runtimeId === target.runtimeId,
      )
      if (controller) {
        this.closeTile(controller)
      }
    }
  }

  /**
   * Closes every tab EXCEPT the right-clicked one (both view tabs and note/file
   * tabs). Arrays are snapshotted before closing because closing mutates the
   * underlying viewTabs / controller group.
   */
  private closeOtherTabs = (target: TabTarget) => {
    const viewTabs = this.application.paneController.viewTabs.slice()
    const controllers = this.application.itemControllerGroup.itemControllers.slice()

    viewTabs.forEach((tab) => {
      if (!(target.kind === 'view' && tab.id === target.id)) {
        this.application.paneController.closeViewTab(tab.id)
      }
    })
    controllers.forEach((controller) => {
      if (!(target.kind === 'controller' && controller.runtimeId === target.runtimeId)) {
        this.closeTile(controller)
      }
    })
  }

  /**
   * Closes all tabs AFTER the right-clicked one in the combined visual order
   * `[...viewTabs, ...controllers]`.
   */
  private closeTabsToRight = (target: TabTarget) => {
    const viewTabs = this.application.paneController.viewTabs.slice()
    const controllers = this.application.itemControllerGroup.itemControllers.slice()

    const combined: TabTarget[] = [
      ...viewTabs.map((tab): TabTarget => ({ kind: 'view', id: tab.id })),
      ...controllers.map((controller): TabTarget => ({ kind: 'controller', runtimeId: controller.runtimeId })),
    ]

    const targetIndex = combined.findIndex((entry) => {
      return target.kind === 'view'
        ? entry.kind === 'view' && entry.id === target.id
        : entry.kind === 'controller' && entry.runtimeId === target.runtimeId
    })
    if (targetIndex < 0) {
      return
    }

    combined.slice(targetIndex + 1).forEach((entry) => this.closeTab(entry))
  }

  /**
   * Closes every tab (all view tabs + all note/file tabs).
   */
  private closeAllTabs = () => {
    const viewTabs = this.application.paneController.viewTabs.slice()
    const controllers = this.application.itemControllerGroup.itemControllers.slice()

    viewTabs.forEach((tab) => this.application.paneController.closeViewTab(tab.id))
    controllers.forEach(this.closeTile)
  }

  /**
   * Opens the currently list-highlighted note as an additional tile alongside the
   * open ones (no-op if it is already open). Used by the "Add tile" button which is
   * only shown while already tiling.
   */
  private addTile = () => {
    void this.application.itemListController.openNoteInNewTile()
    if (this.state.tileLayout === TileLayout.Single) {
      this.setTileLayout(TileLayout.Columns)
    }
  }

  /**
   * Tab-bar driven split toggle. Transitions the group between the single-visible
   * (tabbed) view and the side-by-side tiled view, reusing the same controller set
   * and TileLayout that the TilesToolbar drives.
   *
   * - When already split (tiling with a multi-column/row/grid layout), collapses
   *   back to a single visible tile via `TileLayout.Single` (the tab bar still
   *   switches between the open notes, i.e. behaves like tabs again).
   * - When showing a single note, opens a second tile so the group can tile: the
   *   list-highlighted note if available/not already open, otherwise a brand new
   *   note. Then forces a real split layout (Columns).
   * - When multiple notes are open but collapsed to `Single`, just expands to the
   *   Columns split layout.
   */
  private toggleSplit = () => {
    const controllers = this.state.controllers
    const isSplit = controllers.length > 1 && this.state.tileLayout !== TileLayout.Single

    if (isSplit) {
      this.setTileLayout(TileLayout.Single)
      return
    }

    this.chooseTileLayout(TileLayout.Columns)
  }

  private chooseTileLayout = (layout: TileLayout) => {
    const controllers = this.state.controllers
    if (layout === TileLayout.Single || controllers.length > 1) {
      // Already multiple tiles open, just collapsed to Single: expand into a split.
      this.setTileLayout(layout)
      return
    }

    // Only one note open: open a second one so we have something to tile with.
    const itemListController = this.application.itemListController
    const beforeCount = this.application.itemControllerGroup.itemControllers.length

    void (async () => {
      // Prefer splitting with the list-highlighted note; this is a no-op if it is
      // already the open note, in which case fall back to creating a new note.
      await itemListController.openNoteInNewTile()

      if (this.application.itemControllerGroup.itemControllers.length === beforeCount) {
        await itemListController.openNewNoteInNewTile()
      }

      this.setTileLayout(layout)
    })()
  }

  private renderController(controller: NoteViewController | FileViewController) {
    return controller instanceof NoteViewController ? (
      <NoteView key={controller.runtimeId} application={this.application} controller={controller} />
    ) : (
      <FileView key={controller.runtimeId} application={this.application} file={controller.item} />
    )
  }

  /**
   * Standard Red Notes: renders the active full-column "pane" view (Home,
   * Dashboard, Reminders, Calendar, Todos, Research, Bookmarks) inside the editor
   * content slot, in place of the note/file content, when its tab is active.
   */
  private renderActiveViewTab(tab: ViewTab) {
    const viewClassName = 'flex-grow min-h-0'

    if (tab.kind === 'empty') {
      return <EmptyTabView application={this.application} tabId={tab.id} className={viewClassName} />
    }

    if (tab.kind === 'conflict') {
      const note = this.application.items.findItem<SNNote>(tab.noteUuid)
      if (decisionForConflictTab(note) === 'close') {
        this.application.paneController.closeViewTab(tab.id)
        return null
      }
      const conflicted = this.application.items.conflictsOf(tab.noteUuid) as SNNote[]
      return (
        <NoteConflictResolutionView
          currentNote={note as SNNote}
          conflictedNotes={conflicted}
          className="min-h-0 flex-grow"
          onClose={() => this.application.paneController.closeViewTab(tab.id)}
        />
      )
    }

    if (tab.kind !== 'pane') {
      return null
    }
    const PaneView = PANE_VIEW_TAB_ROUTES[tab.paneId]
    return PaneView ? <PaneView application={this.application} className={viewClassName} id={tab.id} /> : null
  }

  override render() {
    return <Translation ns="settings">{this.renderLocalized}</Translation>
  }

  private renderLocalized = (t: TFunction<'settings'>) => {
    const settingsTabOpen = this.state.viewTabs.some((tab) => tab.id === SETTINGS_TAB_ID)
    const settingsActive = this.state.activeViewTabId === SETTINGS_TAB_ID
    const showMultipleSelection =
      !settingsActive && (this.state.showMultipleSelectedNotes || this.state.showMultipleSelectedFiles)

    const controllers = this.state.controllers
    const hasControllers = controllers.length > 0
    const activeViewTab = this.state.viewTabs.find((tab) => tab.id === this.state.activeViewTabId)
    // While a view tab is active it takes over the content area, so no note tabs
    // tile and no note tab looks active.
    const visibleControllers = controllers.filter(
      (controller) =>
        !this.application.itemControllerGroup.isRetainedForCollaboration(controller) ||
        controller.runtimeId === this.state.activeControllerRuntimeId,
    )
    const isTiling = visibleControllers.length > 1 && !this.state.isInMobileView && !activeViewTab
    const effectiveLayout =
      this.state.isNarrowTilingViewport && this.state.tileLayout !== TileLayout.Single
        ? TileLayout.Rows
        : this.state.tileLayout
    const stackVertically = isTiling && this.state.isNarrowTilingViewport && effectiveLayout === TileLayout.Rows

    /**
     * Standard Red Notes: why the split toggle is unavailable, or undefined when it
     * is usable. Splitting needs at least one open note tab to split from, a
     * viewport that actually tiles, and the content area not taken over by a view
     * tab. `canSplit` is derived from this so the disabled state and the tooltip
     * explaining it can never disagree.
     */
    const splitDisabledReason = !hasControllers
      ? t('workspaceSplitNeedsTab')
      : this.state.isInMobileView
        ? t('workspaceSplitNeedsSpace')
        : activeViewTab
          ? t('workspaceSplitNeedsNoteTab')
          : undefined

    return (
      <>
        {this.state.showNamedWorkspaces && (
          <NamedWorkspaceDialog
            service={this.application.workspaceStartupService}
            close={() => this.setState({ showNamedWorkspaces: false })}
          />
        )}
        {showMultipleSelection && this.state.showMultipleSelectedNotes && (
          <MultipleSelectedNotes application={this.application} />
        )}
        {showMultipleSelection && this.state.showMultipleSelectedFiles && (
          <MultipleSelectedFiles itemListController={this.application.itemListController} />
        )}
        {/**
         * Standard Red Notes: the tab bar renders even with zero tabs open. It used
         * to be gated on `hasControllers || viewTabs.length > 0`, which meant closing
         * the last tab removed the only in-pane way to open another one — a dead end
         * wherever the notes list is not on screen (mobile, collapsed list).
         */}
        {(!showMultipleSelection || settingsTabOpen) && (
          <div
            hidden={showMultipleSelection}
            className={classNames('h-full w-full flex-col', !showMultipleSelection && 'flex')}
            onFocusCapture={this.onWorkspaceFocus}
            onInputCapture={this.onWorkspaceFocus}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node) && this.canCompactTabs()) {
                this.tabsChrome.release()
              }
            }}
          >
            <NoteTabBar
              application={this.application}
              compact={!settingsActive && this.state.compactTabs}
              density={settingsActive ? 'full' : this.state.tabDensity}
              onMouseEnter={() => {
                if (this.canCompactTabs()) {
                  this.tabsChrome.hoverStart()
                }
              }}
              onMouseLeave={() => {
                if (this.canCompactTabs()) {
                  this.tabsChrome.hoverEnd()
                }
              }}
              layoutOptions={{
                layout: this.state.tileLayout,
                tileCount: visibleControllers.length,
                onLayoutChange: this.chooseTileLayout,
                onAddTile: this.addTile,
                canAddTile: Boolean(this.application.itemListController.firstSelectedItem),
              }}
              controllers={controllers}
              pendingControllerRuntimeIds={
                new Set(
                  controllers
                    .filter((controller) => this.application.itemControllerGroup.isRetainedForCollaboration(controller))
                    .map((controller) => controller.runtimeId),
                )
              }
              activeControllerRuntimeId={activeViewTab ? undefined : this.state.activeControllerRuntimeId}
              onSelect={this.setActiveController}
              onClose={this.closeTile}
              onToggleSplit={this.toggleSplit}
              isSplit={isTiling && this.state.tileLayout !== TileLayout.Single}
              canSplit={splitDisabledReason === undefined}
              splitDisabledReason={splitDisabledReason}
              viewTabs={this.state.viewTabs}
              activeViewTabId={this.state.activeViewTabId}
              onSelectViewTab={this.selectViewTab}
              onCloseViewTab={this.closeViewTab}
              onCloseTab={this.closeTab}
              onCloseOtherTabs={this.closeOtherTabs}
              onCloseTabsToRight={this.closeTabsToRight}
              onCloseAllTabs={this.closeAllTabs}
              onManageWorkspaces={this.showNamedWorkspaces}
              customNames={this.state.tabCustomNames}
              onRenameTab={this.renameTab}
              lockedTabUuids={this.state.lockedTabUuids}
              onToggleTabLock={this.toggleTabLock}
            />

            {activeViewTab && this.renderActiveViewTab(activeViewTab)}
            {settingsTabOpen && (
              <PreferencesView
                application={this.application}
                active={settingsActive}
                onlyTab={controllers.length === 0 && this.state.viewTabs.length === 1}
                closePreferences={this.application.preferencesController.closePreferences}
              />
            )}

            {/* Keep every retained editor mounted in the same keyed parent. Hiding a
                pending room must not destroy its Y.Doc or its server save fence. */}
            <div
              className={classNames(
                'grid min-h-0 w-full flex-grow',
                isTiling && effectiveLayout !== TileLayout.Single ? 'bg-border gap-1' : 'bg-default',
                stackVertically && 'overflow-y-auto',
              )}
              style={{
                ...(stackVertically
                  ? { gridTemplateColumns: '1fr', gridAutoRows: 'minmax(60vh, 1fr)' }
                  : isTiling
                    ? getTileGridStyle(effectiveLayout, visibleControllers.length)
                    : { gridTemplateColumns: '1fr', gridTemplateRows: 'minmax(0, 1fr)' }),
                ...(activeViewTab ? { display: 'none' } : {}),
              }}
            >
              {!hasControllers && !activeViewTab && this.state.openingController && <EditorLoadingPlaceholder />}
              {controllers.map((controller) => {
                const isActive =
                  controller.runtimeId === this.state.activeControllerRuntimeId ||
                  (!this.state.activeControllerRuntimeId && controller === controllers[0])
                const retained = this.application.itemControllerGroup.isRetainedForCollaboration(controller)
                const single = !isTiling || effectiveLayout === TileLayout.Single
                const isHidden = (retained || single) && !isActive
                return (
                  <div
                    key={controller.runtimeId}
                    onMouseDownCapture={() => this.setActiveController(controller)}
                    hidden={isHidden}
                    style={isHidden ? { display: 'none' } : undefined}
                    className={classNames(
                      'bg-default relative flex min-h-0 min-w-0 flex-col overflow-hidden',
                      isTiling && isActive && 'ring-info ring-2 ring-inset',
                    )}
                  >
                    {isTiling && (
                      <StyledTooltip label={t('workspaceCloseTile')} localizeLabel={false}>
                        <button
                          type="button"
                          aria-label={t('workspaceCloseTile')}
                          onClick={(event) => {
                            event.stopPropagation()
                            this.closeTile(controller)
                          }}
                          className="bg-default text-text absolute end-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded opacity-70 shadow-sm hover:opacity-100"
                        >
                          <Icon type="close" size="small" />
                        </button>
                      </StyledTooltip>
                    )}
                    <div className="min-h-0 flex-grow overflow-auto">{this.renderController(controller)}</div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </>
    )
  }
}

export default NoteGroupView
