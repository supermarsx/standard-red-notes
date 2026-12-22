import { AppPaneId } from '@/Components/Panes/AppPaneMetadata'
import type { WebApplication } from '@/Application/WebApplication'
import { ChecklistEditorOpeningCanceledError } from '@/Components/NoteView/Controller/ItemGroupController'
import { ApplicationEvent, ContentType, FileItem, ProtectionEvent, SNNote } from '@standardrednotes/snjs'
import { reaction } from 'mobx'
import {
  readWorkspaceState,
  serializeWorkspaceState,
  startupBehavior,
  startupView,
  STARTUP_BEHAVIOR_KEY,
  STARTUP_VIEW_KEY,
  WORKSPACE_STATE_KEY,
  WorkspaceState,
  WorkspaceItem,
  NamedWorkspace,
  NAMED_WORKSPACES_KEY,
  MAX_NAMED_WORKSPACES,
  readNamedWorkspaces,
} from './workspaceState'

/** Preview the saved foreground note during load, then reconcile all tabs, without recording startup fallbacks. */
export class WorkspaceStartupService {
  private readonly disposers: (() => void)[] = []
  private disposed = false
  private captured = false
  private applied = false
  private earlyPending = false
  private earlyOpened = false
  private softLocked = false
  private signingOut = false
  private pending = false
  private retry = false
  private attempts = 0
  private timer?: ReturnType<typeof setTimeout>
  private owner?: string
  private initial?: WorkspaceState
  private mode: ReturnType<typeof startupBehavior> = 'resume'
  private view: ReturnType<typeof startupView> = startupView(undefined)
  private lastSaved?: string
  private interacted = false
  private generation = 0
  private restoringNamed = false
  private closedItems: WorkspaceItem[] = []

  constructor(private readonly application: WebApplication) {
    this.disposers.push(
      application.itemControllerGroup.addActiveControllerChangeObserver(() => this.persist()),
      reaction(
        () => JSON.stringify([application.paneController.viewTabs, application.paneController.activeViewTabId]),
        () => this.persist(),
      ),
      application.items.addObserver(ContentType.TYPES.Note, ({ inserted, changed, unerrored }) => {
        const uuid = this.initial?.activeItemUuid
        if (
          uuid &&
          !this.applied &&
          !this.earlyOpened &&
          [inserted, changed, unerrored].some((batch) => batch.some((note) => note.uuid === uuid))
        ) {
          this.tryForeground()
        }
      }),
      application.protections.addEventObserver(async (event) => {
        if (event === ProtectionEvent.BiometricsSoftLockEngaged) {
          this.softLocked = true
          this.generation++
        } else if (event === ProtectionEvent.BiometricsSoftLockDisengaged) {
          this.softLocked = false
          this.tryForeground()
          this.schedule()
        }
      }),
      application.addEventObserver(async (event) => {
        if (event === ApplicationEvent.PreparingForSignOut) {
          this.signingOut = true
          this.generation++
        }
        if (event === ApplicationEvent.SignedIn || event === ApplicationEvent.SignedOut) {
          this.generation += 1
          this.signingOut = false
          this.earlyOpened = false
          this.closedItems = []
          clearTimeout(this.timer)
          this.captured = false
          this.applied = false
          this.owner = undefined
          this.initial = undefined
          this.interacted = false
          this.lastSaved = undefined
          this.attempts = 0
        }
        if (event === ApplicationEvent.LocalDataIncrementalLoad) {
          this.capture()
          this.tryForeground()
        }
        if (
          event === ApplicationEvent.LocalDataLoaded ||
          event === ApplicationEvent.CompletedFullSync ||
          event === ApplicationEvent.Launched
        ) {
          this.capture()
          this.schedule()
        }
      }),
    )
    const onPageHide = () => this.persist()
    const onInput = (event: Event) => {
      if (event.isTrusted && !this.applied) {
        this.interacted = true
      }
    }
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('pointerdown', onInput, true)
    document.addEventListener('keydown', onInput, true)
    this.disposers.push(() => window.removeEventListener('pagehide', onPageHide))
    this.disposers.push(() => document.removeEventListener('pointerdown', onInput, true))
    this.disposers.push(() => document.removeEventListener('keydown', onInput, true))
  }

  private currentOwner(): string {
    return this.application.sessions.getUser()?.uuid ?? 'offline'
  }

  namedWorkspaces(): NamedWorkspace[] {
    return readNamedWorkspaces(this.application.getValue(NAMED_WORKSPACES_KEY), this.currentOwner())
  }

  saveNamedWorkspace(name: string, id?: string): boolean {
    const title = name.trim().slice(0, 100)
    const existing = this.namedWorkspaces()
    if (!title || (!id && existing.length >= MAX_NAMED_WORKSPACES)) {
      return false
    }
    const state = this.snapshot()
    this.application.setValue(NAMED_WORKSPACES_KEY, [
      ...existing
        .filter((entry) => entry.id !== id)
        .map((entry) => ({ ...entry, state: serializeWorkspaceState(entry.state) })),
      { id: id ?? crypto.randomUUID(), name: title, state: serializeWorkspaceState(state) },
    ])
    return true
  }

  removeNamedWorkspace(id: string) {
    this.application.setValue(
      NAMED_WORKSPACES_KEY,
      this.namedWorkspaces()
        .filter((entry) => entry.id !== id)
        .map((entry) => ({ ...entry, state: serializeWorkspaceState(entry.state) })),
    )
  }

  private authorizedItem(saved: WorkspaceItem): SNNote | FileItem | undefined {
    const item = this.application.items.findItem<SNNote | FileItem>(saved.uuid)
    const type = saved.kind === 'file' ? ContentType.TYPES.File : ContentType.TYPES.Note
    return item?.content_type === type && !item.trashed && this.application.isAuthorizedToRenderItem(item)
      ? item
      : undefined
  }

  recordClosedItem(item: SNNote | FileItem | undefined) {
    if (item && !item.trashed && this.application.isAuthorizedToRenderItem(item)) {
      const saved: WorkspaceItem = {
        uuid: item.uuid,
        kind: item.content_type === ContentType.TYPES.File ? 'file' : 'note',
      }
      this.closedItems = [saved, ...this.closedItems.filter((recent) => recent.uuid !== saved.uuid)].slice(0, 20)
    }
  }

  canReopenClosedItem(): boolean {
    return this.closedItems.some((saved) => this.authorizedItem(saved))
  }

  async reopenClosedItem(): Promise<boolean> {
    const saved = this.closedItems.find((candidate) => this.authorizedItem(candidate))
    if (!saved) {
      return false
    }
    const group = this.application.itemControllerGroup
    const owner = this.currentOwner()
    const generation = this.generation
    const canCommit = () =>
      !this.disposed && this.generation === generation && this.currentOwner() === owner && !!this.authorizedItem(saved)
    const item = this.authorizedItem(saved)
    if (!item) {
      return false
    }
    const controller =
      group.itemControllers.find((entry) => entry.item?.uuid === saved.uuid) ??
      (await group.createItemController({
        ...(saved.kind === 'file' ? { file: item as FileItem } : { note: item as SNNote }),
        openInNewTile: true,
        canCommit,
      }))
    if (!canCommit()) {
      return false
    }
    group.setActiveItemController(controller)
    this.application.paneController.setActiveViewTab(undefined)
    this.closedItems = this.closedItems.filter((entry) => entry.uuid !== saved.uuid)
    return true
  }

  async loadNamedWorkspace(id: string): Promise<{ opened: boolean; skipped: number }> {
    const selected = this.namedWorkspaces().find((entry) => entry.id === id)
    if (!selected || this.restoringNamed || this.earlyPending || this.pending) {
      return { opened: false, skipped: 0 }
    }
    this.restoringNamed = true
    const app = this.application
    const group = app.itemControllerGroup
    const generation = this.generation
    let interrupted = false
    const interrupt = (event: Event) => {
      if (event.isTrusted) {
        interrupted = true
      }
    }
    document.addEventListener('pointerdown', interrupt, true)
    document.addEventListener('keydown', interrupt, true)
    const canCommit = () =>
      !this.disposed && !interrupted && generation === this.generation && selected.state.owner === this.currentOwner()
    try {
      const wanted = selected.state.items.filter((item) => this.authorizedItem(item))
      const views = selected.state.views.filter(
        (view) => view.kind !== 'conflict' || this.authorizedItem({ kind: 'note', uuid: view.noteUuid }),
      )
      const skipped = selected.state.items.length - wanted.length + selected.state.views.length - views.length
      if (!wanted.length && !views.length && skipped) {
        return { opened: false, skipped }
      }
      const wantedUuids = new Set(wanted.map((item) => item.uuid))
      const outgoing = group.itemControllers.filter((controller) => !wantedUuids.has(controller.item?.uuid))
      // Checkpoint every outgoing editor before closing any of them.
      for (const controller of outgoing) {
        if (!canCommit()) {
          return { opened: false, skipped }
        }
        if ('flushAndAwaitPendingSaveStrict' in controller) {
          await controller.flushAndAwaitPendingSaveStrict()
        }
      }
      for (const saved of wanted) {
        if (!canCommit()) {
          return { opened: false, skipped }
        }
        const item = this.authorizedItem(saved)
        if (!item) {
          return { opened: false, skipped: skipped + 1 }
        }
        if (group.itemControllers.some((controller) => controller.item?.uuid === saved.uuid)) {
          continue
        }
        await group.createItemController({
          ...(saved.kind === 'file' ? { file: item as FileItem } : { note: item as SNNote }),
          openInNewTile: true,
          keepActiveController: true,
          canCommit: () => canCommit() && !!this.authorizedItem(saved),
        })
      }
      if (!canCommit() || wanted.some((item) => !this.authorizedItem(item))) {
        return { opened: false, skipped }
      }
      for (const controller of outgoing) {
        if (group.itemControllers.includes(controller)) {
          group.closeItemController(controller)
        }
      }
      group.reorderItemControllers(wanted.map((item) => item.uuid))
      const active =
        group.itemControllers.find((controller) => controller.item?.uuid === selected.state.activeItemUuid) ??
        group.itemControllers[0]
      if (active) {
        group.setActiveItemController(active)
      }
      app.paneController.restoreWorkspaceViewTabs(views, selected.state.activeViewId)
      return { opened: true, skipped }
    } finally {
      this.restoringNamed = false
      document.removeEventListener('pointerdown', interrupt, true)
      document.removeEventListener('keydown', interrupt, true)
      this.persist()
    }
  }

  private capture(): void {
    if (this.captured || this.disposed) {
      return
    }
    this.owner = this.currentOwner()
    this.initial = readWorkspaceState(this.application.getValue(WORKSPACE_STATE_KEY), this.owner)
    this.mode = startupBehavior(this.application.getValue(STARTUP_BEHAVIOR_KEY))
    this.view = startupView(this.application.getValue(STARTUP_VIEW_KEY))
    this.captured = true
  }

  private tryForeground(): void {
    const app = this.application
    const group = app.itemControllerGroup
    const panes = app.paneController
    const state = this.initial
    if (
      !state ||
      this.mode !== 'resume' ||
      state.activeViewId ||
      !state.activeItemUuid ||
      this.disposed ||
      this.applied ||
      this.interacted ||
      this.earlyPending ||
      this.earlyOpened ||
      this.pending ||
      this.restoringNamed ||
      this.softLocked ||
      this.signingOut ||
      !app.options.allowNoteSelectionStatePersistence ||
      app.sync.isDatabaseLoaded() ||
      group.isOpeningItemController ||
      panes.activeViewTabId ||
      panes.viewTabInteractionVersion !== 0 ||
      app.itemListController.hasExplicitSelectionIntent ||
      state.owner !== this.currentOwner()
    ) {
      return
    }
    const saved = state.items.find((item) => item.uuid === state.activeItemUuid)
    if (saved?.kind !== 'note' || !this.authorizedItem(saved)) {
      return
    }

    const generation = this.generation
    const viewIntent = panes.viewTabInteractionVersion
    const active = group.activeItemViewController
    const canCommit = () =>
      !this.disposed &&
      !this.interacted &&
      generation === this.generation &&
      state.owner === this.currentOwner() &&
      !app.itemListController.hasExplicitSelectionIntent &&
      app.options.allowNoteSelectionStatePersistence &&
      !panes.activeViewTabId &&
      panes.viewTabInteractionVersion === viewIntent &&
      group.activeItemViewController === active &&
      !!this.authorizedItem(saved)

    // Never await editor initialization inside an item observer. It can emit a hydrated note itself.
    this.earlyPending = true
    void app.protections
      .isLocked()
      .then(async (locked) => {
        if (locked || !canCommit() || group.isOpeningItemController || app.sync.isDatabaseLoaded()) {
          return
        }
        const existing = group.itemControllers.find((controller) => controller.item?.uuid === saved.uuid)
        const controller =
          existing ??
          (await group.createItemController({
            note: this.authorizedItem(saved) as SNNote,
            openInNewTile: true,
            keepActiveController: true,
            canCommit,
          }))
        if (generation !== this.generation || this.disposed || (await app.protections.isLocked())) {
          return
        }
        if (canCommit()) {
          group.setActiveItemController(controller)
        }
        if (generation === this.generation && group.activeItemViewController === controller) {
          this.earlyOpened = true
        }
      })
      .catch(() => {
        // The normal restore can retry after the database and permissions settle.
      })
      .finally(() => {
        this.earlyPending = false
        if (this.retry) {
          this.retry = false
          this.schedule()
        }
      })
  }

  private schedule(): void {
    if (
      this.disposed ||
      this.applied ||
      this.softLocked ||
      this.signingOut ||
      !this.captured ||
      !this.application.sync.isDatabaseLoaded()
    ) {
      return
    }
    if (this.earlyPending || this.pending) {
      this.retry = true
      return
    }
    if (this.application.itemControllerGroup.isOpeningItemController) {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.schedule(), 500)
      return
    }
    this.pending = true
    void this.restore()
      .catch((error: unknown) => {
        if (!(error instanceof ChecklistEditorOpeningCanceledError)) {
          // Keep the saved workspace intact; a later readiness event can retry.
          this.retry = false
        }
      })
      .finally(() => {
        this.pending = false
        if (this.disposed || this.applied) {
          return
        }
        if (this.retry || this.attempts < 3) {
          this.retry = false
          this.timer = setTimeout(() => this.schedule(), 500)
        }
      })
  }

  private async restore(): Promise<void> {
    this.attempts += 1
    const app = this.application
    const group = app.itemControllerGroup
    const panes = app.paneController
    const generation = this.generation
    const owner = this.owner
    const initial = this.initial
    const mode = this.mode
    const view = this.view
    let expectedActive = group.activeItemViewController?.item?.uuid
    const viewIntent = panes.viewTabInteractionVersion
    const canCommit = () =>
      !this.disposed &&
      this.generation === generation &&
      !this.interacted &&
      this.currentOwner() === owner &&
      !app.itemListController.hasExplicitSelectionIntent &&
      panes.viewTabInteractionVersion === viewIntent &&
      group.activeItemViewController?.item?.uuid === expectedActive

    // Let the foreground editor paint before initializing the remaining controllers.
    if (this.earlyOpened && initial && initial.items.length > 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 16))
      if (this.disposed || generation !== this.generation) {
        return
      }
    }
    if ((await app.protections.isLocked()) || generation !== this.generation || this.disposed) {
      return
    }
    if (!canCommit()) {
      if (this.generation === generation && this.currentOwner() === owner) {
        this.applied = true
        this.persist()
      }
      return
    }
    if (mode === 'new-note') {
      await app.itemListController.createNewNote(undefined, undefined, 'editor', false, canCommit)
    } else if (mode === 'view') {
      panes.openPaneTab(view, false)
    } else if (initial) {
      // Start the foreground editor first. The final reorder still uses the saved tab order.
      const foreground = initial.items.find((item) => item.uuid === initial.activeItemUuid)
      const openingOrder = foreground
        ? [foreground, ...initial.items.filter((item) => item !== foreground)]
        : initial.items
      for (const saved of openingOrder) {
        if (!canCommit()) {
          throw new ChecklistEditorOpeningCanceledError('A newer workspace selection superseded startup.')
        }
        if (group.itemControllers.some((controller) => controller.item?.uuid === saved.uuid)) {
          continue
        }
        const item = this.authorizedItem(saved)
        if (!item) {
          continue
        }
        const opened = await group.createItemController({
          ...(item.content_type === ContentType.TYPES.Note ? { note: item as SNNote } : { file: item as FileItem }),
          openInNewTile: true,
          keepActiveController: true,
          canCommit: () => canCommit() && !!this.authorizedItem(saved),
        })
        if (expectedActive === undefined && group.activeItemViewController === opened) {
          expectedActive = opened.item.uuid
        }
      }
      if (!canCommit()) {
        throw new ChecklistEditorOpeningCanceledError('A newer workspace selection superseded startup.')
      }
      const wanted = new Map(initial.items.map((item) => [item.uuid, item]))
      const isRestorable = (uuid: string | undefined) => {
        const saved = uuid && wanted.get(uuid)
        return saved && !!this.authorizedItem(saved)
      }
      const restored = group.itemControllers.filter((controller) => isRestorable(controller.item?.uuid))
      // Preserve order, and remove only automatic fallback tabs once replacements exist.
      if (restored.length) {
        group.reorderItemControllers(initial.items.map((item) => item.uuid))
        for (const controller of [...group.itemControllers]) {
          if (!wanted.has(controller.item?.uuid)) {
            await group.closeItemControllerAfterSaving(controller, canCommit)
            expectedActive = group.activeItemViewController?.item?.uuid
          }
        }
        if (!canCommit()) {
          throw new ChecklistEditorOpeningCanceledError('A newer workspace selection superseded startup.')
        }
        const available = restored.filter((controller) => isRestorable(controller.item?.uuid))
        const selected =
          available.find((controller) => controller.item?.uuid === initial.activeItemUuid) ?? available[0]
        if (!selected) {
          return
        }
        group.setActiveItemController(selected)
      }
      const views = initial.views.filter(
        (tab) => tab.kind !== 'conflict' || !!this.authorizedItem({ kind: 'note', uuid: tab.noteUuid }),
      )
      panes.restoreWorkspaceViewTabs(views, initial.activeViewId)
    } else if (!panes.notesPanelEnabled && !panes.viewTabs.length && !viewIntent) {
      // Only choose a default after resume has had a chance to open the saved note.
      panes.openPaneTab(AppPaneId.NotesExplorer, false)
    }
    if (!this.disposed && this.generation === generation && this.currentOwner() === owner) {
      this.applied = true
      this.persist()
    }
  }

  private snapshot(): WorkspaceState {
    const app = this.application
    return {
      version: 1,
      owner: this.currentOwner(),
      items: app.itemControllerGroup.itemControllers.flatMap((controller) => {
        const item = controller.item
        if (!item) {
          return []
        }
        return [
          {
            uuid: item.uuid,
            kind: item.content_type === ContentType.TYPES.File ? ('file' as const) : ('note' as const),
          },
        ]
      }),
      views: app.paneController.viewTabs,
      activeItemUuid: app.itemControllerGroup.activeItemViewController?.item?.uuid,
      activeViewId: app.paneController.activeViewTabId,
    }
  }

  private persist(): void {
    const app = this.application
    if (
      this.disposed ||
      this.restoringNamed ||
      this.softLocked ||
      this.signingOut ||
      !this.applied ||
      !app.sync.isDatabaseLoaded() ||
      this.currentOwner() !== this.owner ||
      document.visibilityState !== 'visible' ||
      !document.hasFocus()
    ) {
      return
    }
    const value = serializeWorkspaceState(this.snapshot())
    const serialized = JSON.stringify(value)
    if (serialized !== this.lastSaved) {
      this.lastSaved = serialized
      app.setValue(WORKSPACE_STATE_KEY, value)
    }
  }

  deinit(): void {
    this.persist()
    this.disposed = true
    clearTimeout(this.timer)
    this.disposers.splice(0).forEach((dispose) => dispose())
  }
}
