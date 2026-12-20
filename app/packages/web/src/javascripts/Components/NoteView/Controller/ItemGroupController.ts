import type { SNTag } from '@standardrednotes/models'
import { preloadSuperEditor } from '../../SuperEditor/loadSuperEditor'
import { removeFromArray } from '@standardrednotes/utils'
import { ContentType } from '@standardnotes/domain-core'
import {
  AlertService,
  ComponentManagerInterface,
  FileItem,
  ItemManagerInterface,
  MutatorClientInterface,
  PreferenceServiceInterface,
  SNNote,
  NoteType,
  SessionsClientInterface,
  SyncServiceInterface,
} from '@standardrednotes/snjs'
import { NoteViewController } from './NoteViewController'
import { FileViewController } from './FileViewController'
import { TemplateNoteViewControllerOptions } from './TemplateNoteViewControllerOptions'
import { IsNativeMobileWeb } from '@standardrednotes/ui-services'
import {
  captureChecklistSessionPrincipal,
  ChecklistSessionPrincipal,
  checklistSessionPrincipalMatches,
} from '../../SuperEditor/Checklist/checklistSessionPrincipal'
import { readLockedTabUuids, takeoverTabIndex, writeLockedTabUuids } from '@/Tabs/lockedTabs'
import { CollaborationSaverRegistry } from '@/Components/SuperEditor/Collaboration/CollaborationSaverElection'

type ItemControllerGroupChangeCallback = (activeController: NoteViewController | FileViewController | undefined) => void

type ChecklistPrincipal = ChecklistSessionPrincipal & { keySystemIdentifier?: string }
type VisibleChecklistReservation = {
  token: object
  noteUuid: string
  principal: ChecklistPrincipal
  generation: number
  canceled: boolean
  controller?: NoteViewController
  ready: boolean
}
type DetachedChecklistPreparation = {
  token: object
  noteUuid: string
  principal: ChecklistPrincipal
  generation: number
  canceled: boolean
  promise: Promise<NoteViewController | undefined>
  resolve: (controller: NoteViewController | undefined) => void
}

export class ChecklistEditorOwnershipError extends Error {}
export class ChecklistEditorOpeningCanceledError extends ChecklistEditorOwnershipError {}

export type CreateItemControllerContext = {
  /** Startup restoration can become obsolete when the user chooses another note. */
  canCommit?: () => boolean
  file?: FileItem
  note?: SNNote
  templateOptions?: TemplateNoteViewControllerOptions
  /**
   * When true, the new controller is opened as an additional "tile" alongside the
   * currently open ones instead of replacing the active controller. Used by the
   * tiled multi-note editor. Defaults to false (legacy single-note behavior).
   */
  openInNewTile?: boolean
  /**
   * Standard Red Notes: where to place the new controller in the tab strip.
   * Defaults to the index the controller it replaced occupied, or the end of the
   * strip when it replaced nothing. Used by the notes-list double-click gesture,
   * which has to restore a displaced note to the slot it was taken out of.
   */
  insertAtIndex?: number
  /**
   * Standard Red Notes: leave the currently active tab active instead of
   * activating the new one. Also for the double-click gesture: the note the user
   * double-clicked must keep focus while the note it displaced is restored
   * behind it.
   */
  keepActiveController?: boolean
}

export class ItemGroupController {
  public itemControllers: (NoteViewController | FileViewController)[] = []
  private readonly retainedNavigationControllers = new Map<NoteViewController, () => void>()

  public isRetainedForCollaboration(controller: NoteViewController | FileViewController): boolean {
    return controller instanceof NoteViewController && this.retainedNavigationControllers.has(controller)
  }
  private readonly detachedNoteControllers = new Set<NoteViewController>()
  private readonly detachedControllerClosedCallbacks = new Map<NoteViewController, () => void>()
  private readonly visibleChecklistReservations = new Map<string, Set<VisibleChecklistReservation>>()
  private readonly detachedChecklistPreparations = new Map<string, DetachedChecklistPreparation>()
  private checklistSecurityGeneration = 0
  changeObservers: ItemControllerGroupChangeCallback[] = []
  eventObservers: (() => void)[] = []

  /**
   * Explicit reference to the active controller. When tiling is off there is only
   * ever one controller and this points at it. When multiple tiles are open this
   * tracks which tile keyboard/commands target.
   */
  private activeControllerRef: NoteViewController | FileViewController | undefined = undefined

  /**
   * Standard Red Notes (t99): how many item-controller opens are currently in flight.
   *
   * The primary fix for the mid-typing note switch is the handover ordering in
   * createItemControllerAfterChecklistPreflight — the outgoing controller now stays listed
   * until the incoming one is ready, so `itemControllers` is never transiently empty and
   * `activeItemViewController` never lies. This counter is the second line of defence: a
   * reader that still finds NO active controller can at least tell "the user has nothing
   * open" apart from "an open is in progress", instead of acting on the wrong one.
   *
   * A counter rather than a boolean because opens demonstrably overlap — the very bug this
   * fixes started a second `createItemController` while the first was still inside its
   * window — so a boolean would be cleared by whichever finished first, reopening the hole
   * for the one still running. Incremented immediately before the `try` that owns the whole
   * open and decremented in its `finally`, with no statement in between that could throw,
   * so it cannot be stranded.
   */
  private pendingItemControllerOpens = 0
  private readonly openingObservers = new Set<(opening: boolean) => void>()

  public addOpeningChangeObserver(callback: (opening: boolean) => void): () => void {
    this.openingObservers.add(callback)
    try {
      callback(this.isOpeningItemController)
    } catch {
      // Keep subscription cleanup available even when the initial indicator fails.
    }
    return () => this.openingObservers.delete(callback)
  }

  private notifyOpeningObservers(): void {
    for (const observer of this.openingObservers) {
      try {
        observer(this.isOpeningItemController)
      } catch {
        // Loading indicators must not fail a controller open or its final cleanup.
      }
    }
  }

  /** True while any item-controller open is mid-flight (see pendingItemControllerOpens). */
  public get isOpeningItemController(): boolean {
    return this.pendingItemControllerOpens > 0
  }

  constructor(
    private items: ItemManagerInterface,
    private mutator: MutatorClientInterface,
    private sync: SyncServiceInterface,
    private sessions: SessionsClientInterface,
    private preferences: PreferenceServiceInterface,
    private components: ComponentManagerInterface,
    private alerts: AlertService,
    private _isNativeMobileWeb: IsNativeMobileWeb,
    private resolveDefaultEditor?: (tag?: SNTag) => string,
  ) {
    /**
     * Standard Red Notes (t97): a note/file can be removed from the local item store out
     * from under an open editor — a remote delete, or a conflict resolution that discards
     * this uuid in favor of a duplicate (see recoverRemovedItemController below) — and
     * nothing previously reacted to that here. The controller kept holding a uuid that no
     * longer resolved, so the FIRST anyone heard about it was NoteSyncController's
     * save-time guard raising InfoStrings.InvalidNote on the user's next keystroke. This
     * mirrors the existing vault-scoped close-on-removal in ItemListController
     * (closeRemovedVaultItemControllers) but generalizes it to any removal, and — unlike
     * that one — tries to recover first rather than only closing.
     */
    this.eventObservers.push(
      this.items.streamItems<SNNote | FileItem>([ContentType.TYPES.Note, ContentType.TYPES.File], ({ removed }) => {
        if (removed.length === 0) {
          return
        }
        this.handleRemovedItems(removed)
      }),
    )
  }

  public deinit(): void {
    this.cancelChecklistEditorReservationsForSecurity()
    ;(this.items as unknown) = undefined

    this.eventObservers.forEach((removeObserver) => {
      removeObserver()
    })

    this.changeObservers.length = 0
    this.openingObservers.clear()

    for (const controller of this.itemControllers) {
      this.closeItemController(controller, { notify: false })
    }
    for (const controller of this.detachedNoteControllers) {
      controller.deinitImmediatelyForSecurity()
      this.notifyDetachedControllerClosed(controller)
    }
    this.detachedNoteControllers.clear()

    this.itemControllers.length = 0
  }

  /**
   * Standard Red Notes (t99): opens currently in flight, keyed by the item uuid they are opening.
   *
   * The "already open, do nothing" short-circuits in ItemListController.openNote / openFile and
   * openNoteInNewTile's `alreadyOpen` scan can all only see CLOSED-over-or-pushed controllers, and
   * the incoming controller is deliberately not pushed until the swap. So none of them can tell
   * that an open of the same note is already in progress, and a second request starts a second
   * controller for it.
   *
   * That is reachable by ordinary clicking: NoteListItem.onClick takes a different path when the
   * clicked row is ALREADY selected — it calls openSingleSelectedItem directly, bypassing
   * selectItemUsingInstance's `selectedUuids.has(uuid)` dedupe — so the first click selects and
   * opens, React re-renders the row as selected, and a second click reaches openNote again while
   * the first open is still awaiting `initialize()`. A cold-loaded ("lite") note waits on a real
   * IndexedDB read there, which is exactly the delay that invites a second click. The duplicates
   * also compound: each extra open has its own window for the next one.
   *
   * Deduped by JOINING the in-flight open rather than refusing it: the second caller gets the same
   * controller the first one is building. Refusing would risk the worse failure of a note that
   * declines to open. Templates are never keyed — each one is a distinct new note.
   */
  private readonly openingControllersByUuid = new Map<string, Promise<NoteViewController | FileViewController>>()

  /**
   * Standard Red Notes: the uuids of tabs the user has LOCKED against takeover,
   * read live from device-local preferences (see `@/Tabs/lockedTabs`). Keyed by
   * the item uuid rather than the controller `runtimeId`, which is regenerated
   * every session and so could not survive a reload.
   */
  public get lockedTabUuids(): ReadonlySet<string> {
    return readLockedTabUuids(this.preferences)
  }

  public isTabLocked(uuid: string | undefined): boolean {
    return uuid !== undefined && this.lockedTabUuids.has(uuid)
  }

  /**
   * Locks or unlocks the tab showing `uuid`. Persisted immediately so the lock
   * survives a reload, and observers are notified so the tab bar re-renders.
   */
  public setTabLocked(uuid: string, locked: boolean): void {
    const current = this.lockedTabUuids
    if (current.has(uuid) === locked) {
      return
    }

    const next = new Set(current)
    if (locked) {
      next.add(uuid)
    } else {
      next.delete(uuid)
    }

    writeLockedTabUuids(this.preferences, next)
    this.notifyObservers()
  }

  /**
   * Standard Red Notes: which open tab a newly opened item should take over, or
   * `undefined` when it must be given a tab of its own. The rule itself lives in
   * `takeoverTabIndex`; this only projects the controller set onto it.
   */
  private takeoverControllerForIncomingItem(): NoteViewController | FileViewController | undefined {
    const active = this.activeItemViewController
    if (!active) {
      return undefined
    }

    const index = takeoverTabIndex(
      this.itemControllers.map((controller) => controller.item?.uuid),
      this.itemControllers.indexOf(active),
      this.lockedTabUuids,
    )

    return index === undefined ? undefined : this.itemControllers[index]
  }

  async createItemController(context: CreateItemControllerContext): Promise<NoteViewController | FileViewController> {
    const targetUuid = context.note?.uuid ?? context.file?.uuid

    if (targetUuid !== undefined) {
      const alreadyOpening = this.openingControllersByUuid.get(targetUuid)
      if (alreadyOpening) {
        return alreadyOpening
      }
    }

    if (context.note?.noteType === NoteType.Super) {
      preloadSuperEditor()
    }
    const open = this.performCreateItemController(context)

    if (targetUuid !== undefined) {
      this.openingControllersByUuid.set(targetUuid, open)
      // Attached before the promise is returned so a rejection cannot become unhandled here; the
      // caller still sees the original rejection from its own `await`.
      void open.catch(() => undefined).finally(() => this.openingControllersByUuid.delete(targetUuid))
    }

    return open
  }

  private async performCreateItemController(
    context: CreateItemControllerContext,
  ): Promise<NoteViewController | FileViewController> {
    const reservation =
      context.note?.noteType === NoteType.Super ? this.reserveVisibleChecklistOwner(context.note) : undefined
    // Standard Red Notes (t99): mark the whole open — checklist preflight included, since
    // that too can close controllers — as in flight, so a concurrent selection recompute
    // cannot mistake the handover gap for "the user has nothing open".
    this.pendingItemControllerOpens++
    try {
      if (this.pendingItemControllerOpens === 1) {
        this.notifyOpeningObservers()
      }
      if (reservation) {
        // Reserve before any asynchronous outgoing-controller flush so Todo
        // acquisition cannot mount a second whole-body editor in the gap.
        await this.releaseDetachedChecklistOwnerForVisibleOpen(reservation)
        this.assertVisibleChecklistReservationCurrent(reservation)
      }
      return await this.createItemControllerAfterChecklistPreflight(context, reservation)
    } catch (error) {
      if (reservation) {
        this.clearVisibleChecklistReservation(reservation)
      }
      throw error
    } finally {
      this.pendingItemControllerOpens--
      if (this.pendingItemControllerOpens === 0) {
        this.notifyOpeningObservers()
      }
    }
  }

  private async createItemControllerAfterChecklistPreflight(
    context: CreateItemControllerContext,
    reservation?: VisibleChecklistReservation,
  ): Promise<NoteViewController | FileViewController> {
    const assertCanCommit = () => {
      if (context.canCommit && !context.canCommit()) {
        throw new ChecklistEditorOpeningCanceledError('The startup editor selection was superseded.')
      }
    }
    assertCanCommit()
    /**
     * Default (legacy) behavior replaces the active tile, so that selecting a note in the
     * list reuses the single open editor. When `openInNewTile` is set we keep the existing
     * controllers open and simply add a new one (and so never empty the list).
     *
     * Standard Red Notes (t99): the outgoing controller is FLUSHED here but CLOSED at the
     * swap below, after the incoming controller is fully initialized, so the two happen
     * with no await between them. It used to be closed here instead — which left
     * `itemControllers` empty, and `activeItemViewController` undefined, for the whole of
     * `await controller.initialize()`. Every reader of those during that window got
     * "nothing is open" as an answer, when the truth was "an open is in progress":
     *   - ItemListController.recomputeSelectionAfterItemsReload concluded the user had
     *     nothing open and no selection, and selected AND OPENED the first note in the
     *     list — throwing the user back to the previously-open note mid-keystroke.
     *   - openNote's `activeControllerItem?.uuid === uuid` short-circuit, openFile's
     *     equivalent, and openNoteInNewTile's `alreadyOpen` scan all silently failed,
     *     so a redundant open became a real second concurrent open.
     *   - closeVaultItemControllers found no controller to scrub, so a vault lock landing
     *     in the window could not reach the editor being opened from that vault.
     * Keeping the outgoing controller listed until the incoming one is ready makes every
     * one of those answers truthful: the outgoing note IS still what the user is looking
     * at until React re-renders.
     */
    const outgoing = context.openInNewTile ? undefined : this.takeoverControllerForIncomingItem()
    let retainOutgoing = false

    if (outgoing) {
      /**
       * Standard Red Notes (last-edit-loss fix — note-switch): the outgoing controller is
       * closed/deinited SYNCHRONOUSLY (at the swap below), BEFORE React unmounts its
       * <SuperEditor key={uuid}>. The editor's unmount-flush would then fire on a deinited
       * controller (item nulled) and the edit would be lost. So FLUSH the outgoing editor's
       * pending debounced serialize AND await local propagation (also inserts a brand-new
       * template note) BEFORE closing it. Deferring only the close preserves that ordering
       * exactly — the flush still completes before anything is torn down — and makes the
       * failure path safer: if the incoming controller cannot initialize, the outgoing one
       * is still open and the user keeps the note they were on.
       */
      if (outgoing instanceof NoteViewController) {
        try {
          retainOutgoing = await outgoing.prepareForRetainedNavigation()
        } catch (error) {
          if (!(error instanceof ChecklistEditorOpeningCanceledError)) {
            console.error(error)
          }
          throw error
        }
      } else {
        await this.flushOutgoingItemControllerForHandover(outgoing)
      }
      assertCanCommit()
      if (reservation) {
        this.assertVisibleChecklistReservationCurrent(reservation)
      }
    }

    let controller!: NoteViewController | FileViewController

    if (context.file) {
      controller = new FileViewController(context.file, this.items)
    } else if (context.note) {
      controller = new NoteViewController(
        context.note,
        this.items,
        this.mutator,
        this.sync,
        this.sessions,
        this.preferences,
        this.components,
        this.alerts,
        this._isNativeMobileWeb,
      )
    } else if (context.templateOptions) {
      controller = new NoteViewController(
        undefined,
        this.items,
        this.mutator,
        this.sync,
        this.sessions,
        this.preferences,
        this.components,
        this.alerts,
        this._isNativeMobileWeb,
        context.templateOptions,
        this.resolveDefaultEditor,
      )
    } else {
      throw Error('Invalid input to createItemController')
    }

    try {
      await controller.initialize()
      assertCanCommit()
      if (reservation) {
        this.assertVisibleChecklistReservationCurrent(reservation)
      }
    } catch (error) {
      removeFromArray(this.itemControllers, controller)
      if (this.activeControllerRef === controller) {
        this.activeControllerRef = this.itemControllers[this.itemControllers.length - 1]
      }
      if (controller instanceof NoteViewController) {
        controller.deinitImmediatelyForSecurity()
      } else {
        controller.deinit()
      }
      throw error
    }

    if (reservation && controller instanceof NoteViewController) {
      reservation.controller = controller
    }

    if (reservation) {
      this.assertVisibleChecklistReservationCurrent(reservation)
    }

    this.assertIncomingVaultItemStillUnlocked(controller)

    /**
     * Standard Red Notes (t99): the swap. Closing the outgoing controller and pushing the
     * incoming one must stay in ONE synchronous block — an await between them is exactly
     * the window this bug lived in. `includes` because the outgoing controller can legitimately
     * have been closed by something else while the incoming one initialized (a vault lock, a
     * remote delete recovery), and closing it twice must not be an error.
     */
    /**
     * Standard Red Notes: the incoming controller takes the OUTGOING one's place in
     * the strip rather than being appended. With a single tab open the two are the
     * same thing; with several, appending moved the tab the user was working in to
     * the far right on every note they opened. It also matters for the locked-tab
     * rule above, where the tab handed over is not necessarily the last one.
     * `insertAtIndex` lets a caller name the slot explicitly (see its doc on
     * CreateItemControllerContext). Precedent: recoverRemovedItemController's
     * position-preserving splice.
     */
    const outgoingIndex = outgoing ? this.itemControllers.indexOf(outgoing) : -1

    if (outgoing && this.itemControllers.includes(outgoing)) {
      if (retainOutgoing && outgoing instanceof NoteViewController) {
        this.retainNavigationController(outgoing)
      } else {
        this.closeItemController(outgoing, { notify: false })
      }
    }

    const requestedIndex = context.insertAtIndex ?? (outgoingIndex >= 0 ? outgoingIndex : undefined)
    if (requestedIndex !== undefined && requestedIndex >= 0 && requestedIndex <= this.itemControllers.length) {
      this.itemControllers.splice(requestedIndex, 0, controller)
    } else {
      this.itemControllers.push(controller)
    }

    const keepActive =
      context.keepActiveController === true &&
      this.activeControllerRef !== undefined &&
      this.itemControllers.includes(this.activeControllerRef)
    if (!keepActive) {
      this.activeControllerRef = controller
    }

    this.notifyObservers()

    return controller
  }

  /** Create an initialized editor owner without changing visible tabs/selection. */
  async createDetachedNoteController(
    note: SNNote,
    onCreated?: (controller: NoteViewController) => (() => void) | undefined,
  ): Promise<NoteViewController> {
    const preparation = this.reserveDetachedChecklistOwner(note)
    const controller = new NoteViewController(
      note,
      this.items,
      this.mutator,
      this.sync,
      this.sessions,
      this.preferences,
      this.components,
      this.alerts,
      this._isNativeMobileWeb,
    )
    this.detachedNoteControllers.add(controller)
    try {
      await controller.initialize()
      if (
        preparation.canceled ||
        preparation.generation !== this.checklistSecurityGeneration ||
        this.detachedChecklistPreparations.get(note.uuid)?.token !== preparation.token ||
        !this.checklistPrincipalIsCurrent(note.uuid, preparation.principal)
      ) {
        throw new ChecklistEditorOwnershipError('Checklist editor ownership changed while the source note was loading.')
      }
      const onClosed = onCreated?.(controller)
      if (onClosed) {
        this.detachedControllerClosedCallbacks.set(controller, onClosed)
      }
      this.detachedChecklistPreparations.delete(note.uuid)
      preparation.resolve(controller)
      return controller
    } catch (error) {
      if (this.detachedChecklistPreparations.get(note.uuid)?.token === preparation.token) {
        this.detachedChecklistPreparations.delete(note.uuid)
      }
      preparation.resolve(undefined)
      this.detachedNoteControllers.delete(controller)
      controller.deinitImmediatelyForSecurity()
      this.notifyDetachedControllerClosed(controller)
      throw error
    }
  }

  async flushAndCloseDetachedNoteController(controller: NoteViewController): Promise<void> {
    if (!this.detachedNoteControllers.has(controller)) {
      return
    }
    await controller.flushAndAwaitPendingSaveStrict()
    this.detachedNoteControllers.delete(controller)
    controller.deinit()
    this.notifyDetachedControllerClosed(controller)
  }

  closeDetachedNoteControllerImmediately(controller: NoteViewController): void {
    if (!this.detachedNoteControllers.delete(controller)) {
      return
    }
    controller.deinitImmediatelyForSecurity()
    this.notifyDetachedControllerClosed(controller)
  }

  public hasVisibleChecklistController(noteUuid: string): boolean {
    return (
      (this.visibleChecklistReservations.get(noteUuid)?.size ?? 0) > 0 ||
      this.itemControllers.some(
        (controller) => controller instanceof NoteViewController && controller.item?.uuid === noteUuid,
      )
    )
  }

  public markVisibleChecklistControllerReady(controller: NoteViewController): void {
    for (const reservation of this.visibleChecklistReservations.get(controller.item.uuid) ?? []) {
      if (reservation.controller === controller && this.visibleChecklistReservationIsCurrent(reservation)) {
        reservation.ready = true
      }
    }
  }

  public cancelChecklistEditorReservationsForSecurity(noteUuid?: string): void {
    // A note-scoped revocation must not invalidate editors for every other note.
    // The note's reservations/preparations are canceled explicitly below; reserve
    // the shared generation bump for account, vault-key, and lifecycle boundaries
    // that intentionally invalidate all checklist editor work.
    if (!noteUuid) {
      this.checklistSecurityGeneration += 1
    }
    const visibleEntries = noteUuid
      ? [[noteUuid, this.visibleChecklistReservations.get(noteUuid)] as const]
      : [...this.visibleChecklistReservations.entries()]
    for (const [, reservations] of visibleEntries) {
      if (!reservations) {
        continue
      }
      for (const reservation of reservations) {
        reservation.canceled = true
      }
    }
    if (noteUuid) {
      this.visibleChecklistReservations.delete(noteUuid)
    } else {
      this.visibleChecklistReservations.clear()
    }
    const detachedEntries = noteUuid
      ? [[noteUuid, this.detachedChecklistPreparations.get(noteUuid)] as const]
      : [...this.detachedChecklistPreparations.entries()]
    for (const [, preparation] of detachedEntries) {
      if (!preparation) {
        continue
      }
      preparation.canceled = true
      preparation.resolve(undefined)
    }
    if (noteUuid) {
      this.detachedChecklistPreparations.delete(noteUuid)
    } else {
      this.detachedChecklistPreparations.clear()
    }
  }

  private captureChecklistPrincipal(note: SNNote): ChecklistPrincipal {
    return {
      ...captureChecklistSessionPrincipal(this.sessions),
      keySystemIdentifier: note.key_system_identifier,
    }
  }

  private checklistPrincipalIsCurrent(noteUuid: string, expected: ChecklistPrincipal): boolean {
    const note = this.items.findItem<SNNote>(noteUuid)
    if (!note || note.uuid !== noteUuid || note.key_system_identifier !== expected.keySystemIdentifier) {
      return false
    }
    const current = captureChecklistSessionPrincipal(this.sessions)
    return checklistSessionPrincipalMatches(expected, current)
  }

  private reserveVisibleChecklistOwner(note: SNNote): VisibleChecklistReservation {
    const reservation: VisibleChecklistReservation = {
      token: {},
      noteUuid: note.uuid,
      principal: this.captureChecklistPrincipal(note),
      generation: this.checklistSecurityGeneration,
      canceled: false,
      ready: false,
    }
    let reservations = this.visibleChecklistReservations.get(note.uuid)
    if (!reservations) {
      reservations = new Set()
      this.visibleChecklistReservations.set(note.uuid, reservations)
    }
    reservations.add(reservation)
    return reservation
  }

  private visibleChecklistReservationIsCurrent(expected: VisibleChecklistReservation): boolean {
    const reservations = this.visibleChecklistReservations.get(expected.noteUuid)
    return (
      !expected.canceled &&
      expected.generation === this.checklistSecurityGeneration &&
      Boolean(
        [...((reservations as Set<VisibleChecklistReservation> | undefined) ?? [])].find(
          (candidate) => candidate === expected && candidate.token === expected.token,
        ),
      ) &&
      this.checklistPrincipalIsCurrent(expected.noteUuid, expected.principal)
    )
  }

  private assertVisibleChecklistReservationCurrent(expected: VisibleChecklistReservation): void {
    if (!this.visibleChecklistReservationIsCurrent(expected)) {
      throw new ChecklistEditorOpeningCanceledError('Source-note authorization changed while opening the editor.')
    }
  }

  private clearVisibleChecklistReservation(expected: VisibleChecklistReservation): void {
    expected.canceled = true
    const reservations = this.visibleChecklistReservations.get(expected.noteUuid)
    reservations?.delete(expected)
    if (reservations?.size === 0) {
      this.visibleChecklistReservations.delete(expected.noteUuid)
    }
  }

  private reserveDetachedChecklistOwner(note: SNNote): DetachedChecklistPreparation {
    if (note.noteType !== NoteType.Super || this.hasVisibleChecklistController(note.uuid)) {
      throw new ChecklistEditorOwnershipError('The source note is already open in another editor.')
    }
    if (
      this.detachedChecklistPreparations.has(note.uuid) ||
      [...this.detachedNoteControllers].some((controller) => controller.item?.uuid === note.uuid)
    ) {
      throw new ChecklistEditorOwnershipError('A detached source-note editor is already being prepared.')
    }
    let resolve!: (controller: NoteViewController | undefined) => void
    const promise = new Promise<NoteViewController | undefined>((done) => {
      resolve = done
    })
    const preparation: DetachedChecklistPreparation = {
      token: {},
      noteUuid: note.uuid,
      principal: this.captureChecklistPrincipal(note),
      generation: this.checklistSecurityGeneration,
      canceled: false,
      promise,
      resolve,
    }
    this.detachedChecklistPreparations.set(note.uuid, preparation)
    return preparation
  }

  private async releaseDetachedChecklistOwnerForVisibleOpen(reservation: VisibleChecklistReservation): Promise<void> {
    const preparing = this.detachedChecklistPreparations.get(reservation.noteUuid)
    if (preparing) {
      await preparing.promise
    }
    this.assertVisibleChecklistReservationCurrent(reservation)
    const conflicts = [...this.detachedNoteControllers].filter(
      (controller) => controller.item?.uuid === reservation.noteUuid,
    )
    for (const controller of conflicts) {
      try {
        // The detached owner remains registered/mounted until this strict local
        // and provider flush succeeds; its exact close callback then clears it.
        await this.flushAndCloseDetachedNoteController(controller)
        this.assertVisibleChecklistReservationCurrent(reservation)
      } catch (error) {
        if (error instanceof ChecklistEditorOpeningCanceledError) {
          throw error
        }
        throw new ChecklistEditorOwnershipError(
          'The pending Todo update could not be saved, so the source note was not opened.',
        )
      }
    }
  }

  /**
   * Standard Red Notes (t99): refuse to display a vault item whose vault locked while its
   * controller was initializing.
   *
   * The handover reorder keeps the OUTGOING controller listed across
   * `await controller.initialize()`, so a vault lock landing in that window can still scrub it.
   * The INCOMING controller is a different matter: it is deliberately not pushed until the
   * synchronous swap, so for the whole of its initialization it is invisible to
   * ItemListController.closeVaultItemControllers, which only walks `itemControllers`. A vault
   * locking during the open of a note FROM that vault therefore could not reach the very
   * editor about to display its plaintext — it scrubbed the outgoing controller and then the
   * incoming one was pushed anyway.
   *
   * Checked here rather than made visible to the scrub because this runs in the same
   * synchronous block as the push: nothing can lock between the check and the controller
   * becoming visible, so there is no residual race. `items.findItem` resolves DECRYPTED items
   * only (ItemManager.findItem -> collection.findDecrypted), so a vault lock — which
   * re-encrypts the vault's items — makes the item unresolvable, which is exactly the signal.
   *
   * Scoped to vault items (`key_system_identifier`), mirroring closeVaultItemControllers' own
   * gate. A template note is skipped because it is deliberately absent from the item store
   * until its first save, including one created into a vault via PayloadVaultOverrides. A
   * non-vault item that disappears mid-initialize is deliberately NOT refused here: t97's
   * recoverRemovedItemController exists to follow such an item to its conflict/duplicate
   * successor, and failing closed would regress that.
   */
  private assertIncomingVaultItemStillUnlocked(controller: NoteViewController | FileViewController): void {
    if (controller instanceof NoteViewController && controller.isTemplateNote) {
      return
    }

    const item = controller.item
    if (!item?.key_system_identifier) {
      return
    }

    if (this.items.findItem(item.uuid)) {
      return
    }

    if (controller instanceof NoteViewController) {
      controller.deinitImmediatelyForSecurity()
    } else {
      controller.deinit()
    }

    /**
     * Reuses the existing open-cancellation error: `openNote` / `openNoteInNewTile` already
     * treat it as fail-closed and expected, returning quietly instead of surfacing an
     * unhandled rejection. Its class name says Checklist, but it is already the codebase's
     * error for an authorization change during an open (see
     * flushOutgoingItemControllerForHandover), which is the same shape as this.
     */
    throw new ChecklistEditorOpeningCanceledError('The vault containing this item locked while its editor was opening.')
  }

  private notifyDetachedControllerClosed(controller: NoteViewController): void {
    const callback = this.detachedControllerClosedCallbacks.get(controller)
    this.detachedControllerClosedCallbacks.delete(controller)
    callback?.()
  }

  private retainNavigationController(controller: NoteViewController): void {
    const room = controller.item?.uuid
    if (!room || this.retainedNavigationControllers.has(controller)) {
      return
    }
    const releaseWhenAcknowledged = () => {
      if (
        !this.itemControllers.includes(controller) ||
        this.activeControllerRef === controller ||
        !CollaborationSaverRegistry.isDurabilityConfirmed(room)
      ) {
        return
      }
      this.closeItemController(controller)
    }
    this.retainedNavigationControllers.set(
      controller,
      CollaborationSaverRegistry.subscribe(room, releaseWhenAcknowledged),
    )
    // A failed remote drain is deferred work, not permission to destroy the
    // editor. The room observer closes it only after exact server coverage.
    void controller
      .flushAndAwaitPendingSaveStrict()
      .then(releaseWhenAcknowledged)
      .catch(() => undefined)
  }

  /**
   * Standard Red Notes (last-edit-loss fix — note-switch): flush the outgoing note
   * editor's pending debounced serialize and AWAIT local propagation before deiniting,
   * so an edit typed within the ~1s debounce window (not yet dirty) is persisted rather
   * than dropped when its <SuperEditor> later unmounts onto a deinited controller. For
   * a template note the flush goes through saveAndAwaitLocalPropagation, which inserts
   * the template first. File controllers have no editor debounce, so there is nothing
   * to flush.
   *
   * Standard Red Notes (t99): this no longer closes the controller. The caller closes it
   * at the swap, in the same synchronous block as pushing the incoming controller, so
   * `itemControllers` is never transiently empty. The flush still completes first, which
   * is the whole point of the last-edit-loss fix above.
   */
  private async flushOutgoingItemControllerForHandover(
    controller: NoteViewController | FileViewController,
    canContinue?: () => boolean,
  ): Promise<void> {
    if (!(controller instanceof NoteViewController)) {
      return
    }
    try {
      await controller.flushAndAwaitPendingSave()
      if (canContinue && !canContinue()) {
        throw new ChecklistEditorOpeningCanceledError('Source-note authorization changed while opening the editor.')
      }
    } catch (error) {
      if (!(error instanceof ChecklistEditorOpeningCanceledError)) {
        console.error(error)
      }
      // A live collaboration durability flush failed. Keep the authoritative
      // controller mounted; closing it would discard its only unsent Y.Doc.
      throw error
    }
  }

  public closeItemController(
    controller: NoteViewController | FileViewController,
    { notify = true, securitySensitive = false }: { notify?: boolean; securitySensitive?: boolean } = {},
  ): void {
    if (controller instanceof NoteViewController) {
      this.retainedNavigationControllers.get(controller)?.()
      this.retainedNavigationControllers.delete(controller)
    }
    const controllerNoteUuid = controller instanceof NoteViewController ? controller.item?.uuid : undefined
    if (controller instanceof NoteViewController) {
      if (securitySensitive) {
        // Vault keys or authorization are already gone. Do not flush/sync a
        // retained plaintext editor; synchronously scrub it before notifying UI.
        controller.deinitImmediatelyForSecurity()
      } else {
        controller.syncOnlyIfLargeNote()
        controller.deinit()
      }
    } else {
      controller.deinit()
    }

    removeFromArray(this.itemControllers, controller)
    if (controller instanceof NoteViewController) {
      for (const reservation of [...(this.visibleChecklistReservations.get(controllerNoteUuid ?? '') ?? [])]) {
        if (reservation.controller === controller) {
          this.clearVisibleChecklistReservation(reservation)
        }
      }
    }

    if (this.activeControllerRef === controller) {
      this.activeControllerRef = this.itemControllers[this.itemControllers.length - 1]
    }

    if (notify) {
      this.notifyObservers()
    }
  }

  public async closeItemControllerAfterSaving(
    controller: NoteViewController | FileViewController,
    canContinue: () => boolean,
  ): Promise<void> {
    await this.flushOutgoingItemControllerForHandover(controller, canContinue)
    if (!canContinue()) {
      throw new ChecklistEditorOpeningCanceledError('A newer workspace selection superseded startup.')
    }
    this.closeItemController(controller)
  }

  /**
   * Marks a given open controller (tile) as the active one without opening/closing
   * anything. Used by the tiled editor when the user clicks into a tile so that
   * keyboard/commands target that note.
   */
  setActiveItemController(controller: NoteViewController | FileViewController): void {
    if (this.activeControllerRef === controller) {
      return
    }

    if (!this.itemControllers.includes(controller)) {
      return
    }

    this.activeControllerRef = controller
    this.notifyObservers()
  }

  reorderItemControllers(uuids: string[]): void {
    const order = new Map(uuids.map((uuid, index) => [uuid, index]))
    this.itemControllers.sort((a, b) => (order.get(a.item?.uuid) ?? Infinity) - (order.get(b.item?.uuid) ?? Infinity))
    this.notifyObservers()
  }

  closeActiveItemController(): void {
    const activeController = this.activeItemViewController

    if (activeController) {
      this.closeItemController(activeController, { notify: true })
    }
  }

  closeAllItemControllers(): void {
    for (const controller of [...this.itemControllers]) {
      this.closeItemController(controller, { notify: false })
    }

    this.activeControllerRef = undefined

    this.notifyObservers()
  }

  /**
   * Standard Red Notes (t97): react to a note/file disappearing from the local item store
   * while it is open in a tile. Dispatches recovery per affected controller; fire-and-forget
   * is safe here because recoverRemovedItemController re-checks membership in
   * itemControllers before and after its only await, so a stale/duplicate notification, or
   * the user closing the tab themselves in the meantime, is a no-op rather than a race.
   */
  private handleRemovedItems(removed: { uuid: string }[]): void {
    const removedUuids = new Set(removed.map((item) => item.uuid))

    for (const controller of [...this.itemControllers]) {
      const uuid = controller.item?.uuid
      if (!uuid || !removedUuids.has(uuid)) {
        continue
      }

      void this.recoverRemovedItemController(controller, uuid)
    }
  }

  /**
   * Standard Red Notes (t97): the removed uuid may already have a successor item under a
   * new uuid, reachable via `findRescueCopy` below. Two distinct, unrelated mechanisms
   * produce one:
   *   - A conflict resolver preserving a dirty local edit against an incoming remote
   *     delete (GenericItem.strategyWhenConflictingWithItem -> ConflictStrategy.DuplicateBaseKeepApply):
   *     the user's unsaved content survives as a genuine conflict copy, tagged BOTH
   *     `content.conflict_of` and `content.duplicate_of` = this uuid.
   *   - A uuid alternation (PayloadsByAlternatingUuid, e.g. importing a backup whose uuids
   *     collide with the account's own): the SAME item is simply re-identified under a new
   *     uuid. Nothing was lost or conflicted — the item is tagged ONLY
   *     `content.duplicate_of`, deliberately not `conflict_of` (setting the latter there
   *     would misrepresent a clean re-identification as a conflict, and would fire a
   *     "Recovered" notification per item during a bulk import).
   * Either way the editor's job is the same — follow to the new uuid — so prefer migrating
   * the open tile to it in place over closing outright. For the conflict case, the
   * alternative is telling the user to manually copy text the app already copied for them,
   * into a note they have no idea exists (worse still: the notes list does not surface
   * conflict copies at all, so migrating here is their only route to it). For the
   * alternation case, closing would show the "this note was deleted" backstop alert, which
   * is simply untrue — the content is intact, just under a different uuid. Only when
   * neither relationship is found is the note genuinely just gone, and the tile is closed.
   */
  private async recoverRemovedItemController(
    controller: NoteViewController | FileViewController,
    removedUuid: string,
  ): Promise<void> {
    if (!this.itemControllers.includes(controller)) {
      return
    }

    const rescueCopy = this.findRescueCopy(removedUuid)
    if (!rescueCopy) {
      this.closeItemController(controller, { securitySensitive: true })
      return
    }

    let replacement: NoteViewController | FileViewController
    try {
      replacement =
        rescueCopy.content_type === ContentType.TYPES.File
          ? new FileViewController(rescueCopy as unknown as FileItem, this.items)
          : new NoteViewController(
              rescueCopy as unknown as SNNote,
              this.items,
              this.mutator,
              this.sync,
              this.sessions,
              this.preferences,
              this.components,
              this.alerts,
              this._isNativeMobileWeb,
            )
      await replacement.initialize()
    } catch {
      // Recovery failed (e.g. the rescue copy itself vanished mid-initialize). Fall back to
      // a clean close rather than leaving a half-initialized controller mounted.
      if (this.itemControllers.includes(controller)) {
        this.closeItemController(controller, { securitySensitive: true })
      }
      return
    }

    if (!this.itemControllers.includes(controller)) {
      // Superseded while the replacement was initializing (the user closed the tab, or a
      // second removal notification for the same uuid already handled it). Discard it.
      if (replacement instanceof NoteViewController) {
        replacement.deinitImmediatelyForSecurity()
      } else {
        replacement.deinit()
      }
      return
    }

    const index = this.itemControllers.indexOf(controller)
    const wasActive = this.activeControllerRef === controller

    this.closeItemController(controller, { securitySensitive: true, notify: false })

    this.itemControllers.splice(index, 0, replacement)
    if (wasActive) {
      this.activeControllerRef = replacement
    }

    this.notifyObservers()
  }

  /**
   * Standard Red Notes (t97): NOT `ItemManager.conflictsOf`. It looks like the right
   * API — it reads the same `content.conflict_of` relationship — but it is backed by
   * `Collection`'s conflictMap, and `Collection.discard()` unconditionally calls
   * `conflictMap.removeFromMap(originalUuid)` when the original uuid is removed
   * (PayloadManager.applyPayloads -> ItemCollection.onChange's `set` then `discard`).
   * That wipes the very relationship entry this method would need, established moments
   * earlier in the SAME batch when the rescue copy was inserted. By the time this
   * removal observer runs, `conflictsOf(removedUuid)` reliably returns nothing —
   * indistinguishable from "no copy exists" — so it cannot be used even as a first
   * attempt behind a fallback. Scan `content.conflict_of` / `content.duplicate_of`
   * directly instead, which sidesteps the map entirely and is unaffected by discard
   * ordering.
   *
   * Matches BOTH relationships in one pass (see the class-doc on
   * recoverRemovedItemController for what each means) rather than two separate lookups
   * concatenated, specifically so an item matching both (every conflict-path copy also
   * carries `duplicate_of`) appears in `candidates` exactly once — not twice, and not
   * tie-broken against itself. Precedent for OR-ing the two relationships in one
   * predicate: `ItemsEncryption.itemsKeyForEncryptedPayload`
   * (`key.uuid === id || key.duplicateOf === id`). If more than one distinct candidate
   * exists (unexpected — normally at most one successor is created per removal), the
   * most recently updated one wins.
   */
  private findRescueCopy(removedUuid: string): SNNote | FileItem | undefined {
    const candidates = this.items
      .getItems<SNNote | FileItem>([ContentType.TYPES.Note, ContentType.TYPES.File])
      .filter((candidate) => candidate.conflictOf === removedUuid || candidate.duplicateOf === removedUuid)

    if (candidates.length === 0) {
      return undefined
    }

    return candidates.reduce((newest, candidate) => {
      return (candidate.serverUpdatedAtTimestamp ?? 0) > (newest.serverUpdatedAtTimestamp ?? 0) ? candidate : newest
    })
  }

  get activeItemViewController(): NoteViewController | FileViewController | undefined {
    if (this.activeControllerRef && this.itemControllers.includes(this.activeControllerRef)) {
      return this.activeControllerRef
    }

    return this.itemControllers[0]
  }

  /**
   * Notifies observer when the active controller has changed.
   */
  public addActiveControllerChangeObserver(callback: ItemControllerGroupChangeCallback): () => void {
    this.changeObservers.push(callback)

    if (this.activeItemViewController) {
      callback(this.activeItemViewController)
    }

    const thislessChangeObservers = this.changeObservers
    return () => {
      removeFromArray(thislessChangeObservers, callback)
    }
  }

  private notifyObservers(): void {
    for (const observer of this.changeObservers) {
      observer(this.activeItemViewController)
    }
  }
}
