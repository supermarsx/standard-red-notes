import { noteTypeForEditorIdentifier, NoteType } from '@standardrednotes/features'
import { achievements, METRICS } from '@/Achievements'
import {
  SNNote,
  SNTag,
  NoteContent,
  DecryptedItemInterface,
  PayloadEmitSource,
  PrefKey,
  PayloadVaultOverrides,
  isLitePayload,
} from '@standardrednotes/models'
import {
  AlertService,
  ComponentManagerInterface,
  ItemManagerInterface,
  MutatorClientInterface,
  PreferenceServiceInterface,
  SessionsClientInterface,
  SyncServiceInterface,
  UuidString,
} from '@standardrednotes/snjs'
import { removeFromArray } from '@standardrednotes/utils'
import { ContentType } from '@standardnotes/domain-core'
import { ItemViewControllerInterface } from './ItemViewControllerInterface'
import { TemplateNoteViewControllerOptions } from './TemplateNoteViewControllerOptions'
import { log, LoggingDomain } from '@/Logging'
import { NoteSaveFunctionParams, NoteSyncController } from '../../../Controllers/NoteSyncController'
import { IsNativeMobileWeb } from '@standardrednotes/ui-services'
import { NoteStatus } from '../NoteStatusIndicator'
import { CollaborationSaverRegistry } from '@/Components/SuperEditor/Collaboration/CollaborationSaverElection'
import { observable, runInAction } from 'mobx'

export type EditorValues = {
  title: string
  text: string
}

export class NoteViewController implements ItemViewControllerInterface {
  public item!: SNNote
  public dealloced = false
  public isTemplateNote = false
  public runtimeId = `${Math.random()}`
  public needsInit = true

  private innerValueChangeObservers: ((note: SNNote, source: PayloadEmitSource) => void)[] = []
  private disposers: (() => void)[] = []
  private defaultTagUuid: UuidString | undefined
  private defaultTag?: SNTag

  private syncController!: NoteSyncController
  private readonly saveReceiptState = observable({ serializing: false, writing: false, failed: false })

  public setReceiptSerializing(pending: boolean) {
    if (!this.dealloced) {
      runInAction(() => {
        this.saveReceiptState.serializing = pending
      })
    }
  }

  public get saveReceiptStateForView(): 'writing' | 'failed' | 'idle' {
    if (
      this.saveReceiptState.serializing ||
      this.saveReceiptState.writing ||
      this.syncController.receiptWriting ||
      this.syncController.receiptDevicePending
    ) {
      return 'writing'
    }
    if (
      this.saveReceiptState.failed ||
      this.syncController.receiptLocalFailure ||
      this.syncController.receiptDeviceFailure
    ) {
      return 'failed'
    }
    return 'idle'
  }

  public async retrySaveReceipt() {
    if (this.saveReceiptState.failed && this.latestSaveAttempt && !this.inFlightSavePromise) {
      await this.saveAndAwaitLocalPropagation({ ...this.latestSaveAttempt.params, bypassDebouncer: true })
    }
    try {
      await this.flushAndAwaitPendingSaveStrict()
    } catch (error) {
      if (!this.strictLocalPersistenceFailure || this.dealloced) {
        throw error
      }
      await this.flushAndAwaitPendingSaveStrict()
    }
    await this.syncController.retryDeviceReceipt()
    if (!this.dealloced && !this.sessions.isSignedOut() && !this.item.localOnly) {
      await this.sync.sync({ isUserInitiated: true })
    }
  }

  /**
   * Standard Red Notes (last-edit-loss fix): the Super editor debounces its 350ms
   * document serialize (createFlushableDebounce) IN FRONT of the 700ms sync debounce.
   * For up to ~1s a typed edit lives only in the editor's timer closure and is NOT
   * yet dirty, so safety gates (getDirtyItems / syncInProgress) can't see it and it
   * is dropped on note-switch/close/logout/unload. The active editor registers its
   * `flush` (run the pending serialize -> onChange -> save NOW) and `hasPending`
   * (is a serialize mid-debounce?) here so lifecycle code can force the edit through
   * the save path before tearing the controller down.
   */
  private editorFlush?: () => void
  private editorHasPending?: () => boolean
  private editorDurabilityFlush?: () => Promise<void>

  /**
   * Standard Red Notes (last-edit-loss fix): the promise of the most recent
   * saveAndAwaitLocalPropagation call. A synchronous flush at a lifecycle boundary
   * triggers a save (possibly preceded by an async template insert), so
   * flushAndAwaitPendingSave awaits THIS rather than the syncController's
   * savingLocallyPromise (which is not set until after the template insert resolves).
   */
  private inFlightSavePromise: Promise<void> | null = null
  private saveAttemptRevision = 0
  private latestSaveAttempt?: { revision: number; params: NoteSaveFunctionParams }
  private strictLocalPersistenceFailure?: { revision: number; params: NoteSaveFunctionParams; error: unknown }

  /**
   * Standard Red Notes: a collaboration durability flush that cannot reach the relay
   * is reported ONCE per controller lifetime on the ordinary note-switch path. Without
   * this guard a room that never becomes mutation-ready throws on every note open and
   * close, which both spams the log and blocks navigation entirely.
   */
  private reportedDurabilityFlushFailure = false

  // Standard Red Notes (achievements): per-note edit counter for the lifetime of
  // this controller. Each save bumps it; we feed the running count to the
  // achievements service's setAtLeast so the "max edits on a single note" metric
  // reflects the most-edited note. Web-local, fire-and-forget.
  private editCountForThisNote = 0

  constructor(
    item: SNNote | undefined,
    private items: ItemManagerInterface,
    private mutator: MutatorClientInterface,
    private sync: SyncServiceInterface,
    private sessions: SessionsClientInterface,
    private preferences: PreferenceServiceInterface,
    private components: ComponentManagerInterface,
    private alerts: AlertService,
    private _isNativeMobileWeb: IsNativeMobileWeb,
    public templateNoteOptions?: TemplateNoteViewControllerOptions,
    private resolveDefaultEditor?: (tag?: SNTag) => string,
  ) {
    if (item) {
      this.item = item
    }

    if (templateNoteOptions) {
      this.defaultTagUuid = templateNoteOptions.tag
    }

    if (this.defaultTagUuid) {
      this.defaultTag = this.items.findItem(this.defaultTagUuid) as SNTag
    }

    this.syncController = new NoteSyncController(
      this.item,
      this.items,
      this.mutator,
      this.sessions,
      this.sync,
      this.alerts,
      this._isNativeMobileWeb,
    )
  }

  deinit(): void {
    if (!this.syncController.savingLocallyPromise) {
      this.performDeinitSafely()
      return
    }

    void this.syncController.savingLocallyPromise.promise.then(
      () => {
        this.performDeinitSafely()
      },
      () => {
        // A cancelled/failed local-save wait must not strand this controller
        // with its decrypted note retained indefinitely.
        this.performDeinitSafely()
      },
    )
  }

  /**
   * Fail-closed teardown for vault lock/removal/access-revocation boundaries.
   * Unlike an ordinary note switch, this must not wait for or flush editor
   * plaintext after the vault keys and authoritative item have disappeared.
   */
  deinitImmediatelyForSecurity(): void {
    // Security teardown deliberately does not await the local-save drain. Keep
    // an observer attached while NoteSyncController cancels and settles it, then
    // synchronously clear the controller state.
    void this.syncController.savingLocallyPromise?.promise.catch(() => undefined)
    this.performDeinitSafely()
  }

  private performDeinitSafely(): void {
    if (this.dealloced) {
      return
    }

    this.dealloced = true

    this.syncController.deinit()

    for (const disposer of this.disposers) {
      disposer()
    }
    this.disposers.length = 0
    this.innerValueChangeObservers.length = 0
    this.editorFlush = undefined
    this.editorHasPending = undefined
    this.editorDurabilityFlush = undefined
    this.reportedDurabilityFlushFailure = false
    this.inFlightSavePromise = null
    this.latestSaveAttempt = undefined
    this.strictLocalPersistenceFailure = undefined
    this.defaultTag = undefined
    this.defaultTagUuid = undefined
    this.templateNoteOptions = undefined
    ;(this.item as unknown) = undefined
  }

  async initialize(): Promise<void> {
    if (!this.needsInit) {
      throw Error('NoteViewController already initialized')
    }

    log(LoggingDomain.NoteView, 'Initializing NoteViewController')

    this.needsInit = false

    /**
     * LAZY-DECRYPT (flag-gated) editor-open re-hydration. With the flag on, the
     * note may be a content-stripped "lite" item (body dropped on cold-load). The
     * editor must edit/save against the REAL body, and the safety guard refuses to
     * mutate a lite payload — so re-hydrate the full content from IndexedDB and emit
     * it back into state BEFORE the editor reads `text`. The streamItems observer
     * below then picks up the now-full note and updates `this.item`. With the flag
     * off no item is ever lite, so this is a no-op (byte-identical behavior).
     */
    await this.rehydrateLiteNoteIfNeeded()

    const shouldAddTagHierarchy = this.preferences.getValue(PrefKey.NoteAddToParentFolders, true)

    if (!this.item) {
      log(LoggingDomain.NoteView, 'Initializing as template note')

      const editorIdentifier =
        this.resolveDefaultEditor?.(this.defaultTag) ?? this.components.getDefaultEditorIdentifier(this.defaultTag)

      const noteType = noteTypeForEditorIdentifier(editorIdentifier)

      const note = this.items.createTemplateItem<NoteContent, SNNote>(
        ContentType.TYPES.Note,
        {
          text: '',
          title: this.templateNoteOptions?.title || '',
          noteType: noteType,
          editorIdentifier: editorIdentifier,
          references: [],
        },
        {
          created_at: this.templateNoteOptions?.createdAt || new Date(),
          ...PayloadVaultOverrides(this.templateNoteOptions?.vault),
        },
      )

      this.isTemplateNote = true
      this.item = note
      this.syncController.setItem(this.item)

      if (this.defaultTagUuid) {
        const tag = this.items.findItem(this.defaultTagUuid) as SNTag
        await this.mutator.addTagToNote(note, tag, shouldAddTagHierarchy)
      }

      this.notifyObservers(this.item, PayloadEmitSource.InitialObserverRegistrationPush)
    }

    this.streamItems()
  }

  /**
   * If the controller's note is a lazy-decrypt "lite" item (body stripped on
   * cold-load), re-hydrate its full content from IndexedDB and emit it back into
   * state so the editor opens against the real body. No-op when the note is full
   * (always the case with the flag off) or when re-hydration fails (the editor then
   * opens against the lite note and a later edit would be guarded — but in practice
   * the on-disk payload is present, so this succeeds).
   */
  private async rehydrateLiteNoteIfNeeded(): Promise<void> {
    if (!this.item || !isLitePayload(this.item.payload)) {
      return
    }

    const uuid = this.item.uuid
    const dirtyIndexAtStart = (this.item.payload as { dirtyIndex?: number }).dirtyIndex

    const full = await this.sync.getFullContentPayload(uuid)
    if (!full || isLitePayload(full)) {
      return
    }

    /**
     * DATA-LOSS GUARD (rehydrate-clobber race): the disk read above is async. While it was in
     * flight the user may have typed (making the live item a dirty FULL payload) or a sync/delta
     * may have written this uuid. The re-hydrated on-disk body is then STALE; emitting it would
     * silently clobber the fresh edit. Re-read the LIVE item now and ABORT the rehydrate emit unless
     * the item is STILL lite, STILL clean, and its dirtyIndex has not advanced. The live item is
     * already full/usable in that case, so skipping the emit loses nothing.
     */
    const live = this.items.findItem<SNNote>(uuid)
    if (!live || !isLitePayload(live.payload) || live.dirty) {
      return
    }
    const liveDirtyIndex = (live.payload as { dirtyIndex?: number }).dirtyIndex
    if (liveDirtyIndex !== undefined && dirtyIndexAtStart !== undefined && liveDirtyIndex > dirtyIndexAtStart) {
      return
    }

    const emitted = await this.mutator.emitItemFromPayload(full, PayloadEmitSource.LocalDatabaseLoaded)
    this.item = emitted as SNNote
    this.syncController.setItem(this.item)
  }

  private notifyObservers(note: SNNote, source: PayloadEmitSource): void {
    for (const observer of this.innerValueChangeObservers) {
      observer(note, source)
    }
  }

  private streamItems() {
    if (this.dealloced) {
      return
    }

    this.disposers.push(
      this.items.streamItems<SNNote>(ContentType.TYPES.Note, ({ changed, inserted, source }) => {
        if (this.dealloced) {
          return
        }

        const notes = changed.concat(inserted)

        const matchingNote = notes.find((item) => {
          return item.uuid === this.item.uuid
        })

        if (matchingNote) {
          this.isTemplateNote = false
          this.item = matchingNote
          this.notifyObservers(matchingNote, source)
        }
      }),
    )
  }

  private insertingTemplate?: Promise<DecryptedItemInterface>

  public insertTemplatedNote(): Promise<DecryptedItemInterface> {
    if (this.insertingTemplate) {
      return this.insertingTemplate
    }
    log(LoggingDomain.NoteView, 'Inserting template note')
    this.isTemplateNote = false
    // Achievements: count newly-created spreadsheet notes (web-local, best-effort).
    if (this.item?.noteType === NoteType.Spreadsheet) {
      achievements.increment(METRICS.spreadsheetNotesCreated)
    }
    const template = this.item
    this.insertingTemplate = this.mutator
      .insertItem(template)
      .catch((error) => {
        if (!this.dealloced && this.item === template && !this.items.findItem(template.uuid)) {
          this.isTemplateNote = true
        }
        throw error
      })
      .finally(() => {
        this.insertingTemplate = undefined
      })
    return this.insertingTemplate
  }

  /**
   * Register to be notified when the controller's note's inner values change
   * (and thus a new object reference is created)
   */
  public addNoteInnerValueChangeObserver(callback: (note: SNNote, source: PayloadEmitSource) => void): () => void {
    this.innerValueChangeObservers.push(callback)

    if (this.item) {
      callback(this.item, PayloadEmitSource.InitialObserverRegistrationPush)
    }

    const thislessChangeObservers = this.innerValueChangeObservers
    return () => {
      removeFromArray(thislessChangeObservers, callback)
    }
  }

  /**
   * Standard Red Notes (last-edit-loss fix): the active Super editor registers a
   * `flush` (force the pending debounced serialize through onChange -> save NOW) and
   * a `hasPending` predicate. Returns an unregister disposer. Idempotent-safe: the
   * last registration wins (there is only ever one active editor per controller).
   */
  public registerEditorFlush(flush: () => void, hasPending: () => boolean): () => void {
    this.editorFlush = flush
    this.editorHasPending = hasPending
    return () => {
      if (this.editorFlush === flush) {
        this.editorFlush = undefined
        this.editorHasPending = undefined
      }
    }
  }

  public registerEditorDurabilityFlush(flush: () => Promise<void>): () => void {
    this.editorDurabilityFlush = flush
    return () => {
      if (this.editorDurabilityFlush === flush) {
        this.editorDurabilityFlush = undefined
      }
    }
  }

  /** True iff the active editor has a serialize mid-debounce (an edit not yet dirty). */
  public editorHasPendingChanges(): boolean {
    if (this.dealloced) {
      return false
    }
    try {
      return (this.editorHasPending?.() ?? false) || CollaborationSaverRegistry.hasUndurableState(this.item.uuid)
    } catch {
      return false
    }
  }

  /**
   * Run the active editor's pending debounced serialize NOW (synchronously). This
   * pushes the latest typed content through onChange -> saveAndAwaitLocalPropagation,
   * dirtying the item, so a subsequent close/logout/unload no longer drops it. Safe
   * no-op if there is no editor or nothing pending.
   */
  /**
   * Standard Red Notes (t99): true while a local save for this note is queued or in flight.
   *
   * The editor's save is DEBOUNCED (~700ms on desktop) before the item is mutated, so between
   * a keystroke and its propagation `item.title` still holds the PREVIOUS value. Anything that
   * wants to re-read the item as authoritative — see NoteView's deferred remote-title
   * reconciliation — must wait for this to go false first, or it would show stale text and
   * silently discard what the user just typed.
   */
  public get hasPendingLocalSave(): boolean {
    return this.inFlightSavePromise !== null
  }

  public flushEditorSerialize(): void {
    if (this.dealloced) {
      return
    }
    try {
      this.editorFlush?.()
    } catch (error) {
      console.error(error)
    }
  }

  public async saveAndAwaitLocalPropagation(params: NoteSaveFunctionParams): Promise<void> {
    /**
     * Standard Red Notes (last-edit-loss fix — dealloced guard): a lifecycle flush can
     * fire after deinit (the editor unmounts AFTER the controller is closed on
     * note-switch). Treat a post-deinit save as a safe NO-OP rather than throwing
     * "not initialized" and losing the edit.
     */
    if (this.dealloced) {
      return
    }

    if (this.needsInit) {
      throw Error('NoteViewController not initialized')
    }

    // Standard Red Notes (last-edit-loss fix): track the in-flight save so a
    // lifecycle flush can await it (covers the async template-insert gap before the
    // syncController's savingLocallyPromise exists).
    const attempt = {
      revision: ++this.saveAttemptRevision,
      params: {
        ...params,
        previews: params.previews ? { ...params.previews } : undefined,
      },
    }
    this.latestSaveAttempt = attempt
    runInAction(() => {
      this.saveReceiptState.writing = true
    })
    const promise = this.performSaveAndAwaitLocalPropagation(attempt.params)
    this.inFlightSavePromise = promise
    try {
      await promise
      if (this.inFlightSavePromise === promise) {
        runInAction(() => {
          this.saveReceiptState.failed = false
        })
      }
    } catch (error) {
      if (this.inFlightSavePromise === promise) {
        runInAction(() => {
          this.saveReceiptState.failed = true
        })
      }
      throw error
    } finally {
      if (this.inFlightSavePromise === promise) {
        this.inFlightSavePromise = null
        runInAction(() => {
          this.saveReceiptState.writing = false
        })
      }
    }
  }

  private async retryStrictLocalPersistence(attempt: {
    revision: number
    params: NoteSaveFunctionParams
  }): Promise<void> {
    const retry = {
      revision: ++this.saveAttemptRevision,
      params: {
        ...attempt.params,
        previews: attempt.params.previews ? { ...attempt.params.previews } : undefined,
      },
    }
    this.latestSaveAttempt = retry
    const promise = this.syncController.saveAndAwaitLocalPropagation(retry.params)
    this.inFlightSavePromise = promise
    try {
      await promise
    } finally {
      if (this.inFlightSavePromise === promise) {
        this.inFlightSavePromise = null
      }
    }
  }

  private async performSaveAndAwaitLocalPropagation(params: NoteSaveFunctionParams): Promise<void> {
    log(LoggingDomain.NoteView, 'Saving note', params)

    // A first keystroke can arrive while explicit vault creation is inserting.
    if (this.isTemplateNote || this.insertingTemplate) {
      await this.insertTemplatedNote()
    }

    // Achievements: each save is one "edit" of this note. Feed the running count
    // for THIS note to setAtLeast so the metric tracks the most-edited note.
    this.editCountForThisNote += 1
    achievements.setAtLeast(METRICS.maxNoteEdits, this.editCountForThisNote)

    await this.syncController.saveAndAwaitLocalPropagation(params)
  }

  /**
   * Standard Red Notes (last-edit-loss fix — note-switch): flush the active editor's
   * pending serialize (dirtying the item via saveAndAwaitLocalPropagation) and then
   * await local propagation so the edit is persisted BEFORE the controller is deinited
   * on note-switch/close. Awaiting the syncController's savingLocallyPromise drains the
   * in-flight local save (whether triggered by the flush just now or already pending).
   */
  public async flushAndAwaitPendingSave(): Promise<void> {
    if (this.dealloced || !this.item) {
      return
    }
    const noteUuid = this.item.uuid

    // Flush synchronously: the editor's onChange -> saveAndAwaitLocalPropagation runs
    // synchronously up to its first await, so inFlightSavePromise is set before we read
    // it below (for a template note the insert is awaited inside that same promise).
    this.flushEditorSerialize()

    const pending = this.inFlightSavePromise
    if (pending) {
      try {
        await pending
      } catch {
        // The save chain rejects on deinit; nothing more to await.
      }
    }
    if (this.dealloced) {
      return
    }

    /**
     * Standard Red Notes: this is the ORDINARY note-switch/close teardown, not a
     * user-acknowledged checklist write (that is flushAndAwaitPendingSaveStrict,
     * which still rejects). A collaboration provider that is not mutation-ready —
     * still correlating room state, or stuck because the relay is unreachable —
     * must not make every note open and close throw.
     *
     * Skipping the relay flush here is only safe because the note's own content is
     * already durable without it: the flush + awaited local save ABOVE persist the
     * editor's text through the ordinary encrypted item pipeline, which does not go
     * through the collaboration relay. What a failed provider flush gives up is
     * REPLICATION of not-yet-relayed updates to peers, and keeping the controller
     * mounted does not deliver those either. So: prove the local copy really landed,
     * and only if THAT fails treat it as data loss and reject (the caller then keeps
     * the editor mounted rather than discarding it).
     */
    try {
      await this.editorDurabilityFlush?.()
    } catch (error) {
      // The provider can fail after asynchronous note/security teardown has
      // already scrubbed this controller's item and editor callbacks.
      if (this.dealloced) {
        return
      }
      if (CollaborationSaverRegistry.get(noteUuid)) {
        // Readiness can disappear after the last edit was already acknowledged,
        // or before an initially read-only room ever accepted an edit. Prove
        // local propagation and exact retained-state coverage before allowing
        // navigation; unknown or pending CRDT work must keep its owner mounted.
        await this.syncController.awaitCurrentLocalPropagationStrict()
        if (!CollaborationSaverRegistry.isDurabilityConfirmed(noteUuid)) {
          throw error
        }
        return
      }
      await this.retainNoteAfterDurabilityFlushFailure(error)
    }
  }

  /** Navigation may retain the mounted editor instead of waiting for a remote
   * saver. Returning true never means synced: the caller MUST keep this exact
   * controller and its Y.Doc alive until server durability is confirmed. */
  public async prepareForRetainedNavigation(): Promise<boolean> {
    const noteUuid = this.item?.uuid
    if (!noteUuid || !CollaborationSaverRegistry.get(noteUuid)) {
      await this.flushAndAwaitPendingSave()
      return false
    }
    this.flushEditorSerialize()
    await this.inFlightSavePromise
    if (this.dealloced) {
      return false
    }
    await this.syncController.awaitCurrentLocalPropagationStrict()
    if (CollaborationSaverRegistry.hasUndurableState(noteUuid)) {
      return true
    }
    await this.flushAndAwaitPendingSave()
    return false
  }

  /**
   * Confirm the outgoing note is locally durable after a collaboration durability
   * flush failed. Rejects (blocking the close) when the local copy is NOT durable —
   * that is genuine data loss. Otherwise surfaces the relay failure exactly once and
   * lets teardown continue.
   */
  private async retainNoteAfterDurabilityFlushFailure(error: unknown): Promise<void> {
    await this.syncController.awaitCurrentLocalPropagationStrict()
    if (this.dealloced) {
      return
    }

    if (this.reportedDurabilityFlushFailure) {
      return
    }
    this.reportedDurabilityFlushFailure = true
    console.error('Collaboration durability flush failed; the note was saved locally but not relayed.', error)
    this.showErrorSyncStatus({
      type: 'error',
      translation: { message: 'noteSaveRelayIssue', description: 'noteSaveRelayDetail' },
    })
  }

  /**
   * Todo management is a user-visible write acknowledgement, so unlike legacy
   * note-switch teardown it must fail if local persistence fails. Only report
   * the checklist action as successful after both the pending local save and
   * the exact collaboration-provider flush have completed.
   */
  public async flushAndAwaitPendingSaveStrict(): Promise<void> {
    if (this.dealloced) {
      throw new Error('The note editor was closed before its update could be saved.')
    }

    this.flushEditorSerialize()
    const pending = this.inFlightSavePromise
    await pending
    if (this.dealloced) {
      throw new Error('The note editor was closed before its update could be saved.')
    }
    const priorFailure = this.strictLocalPersistenceFailure
    const latestAttempt = this.latestSaveAttempt
    if (priorFailure && (!latestAttempt || latestAttempt.revision <= priorFailure.revision) && !pending) {
      await this.retryStrictLocalPersistence(priorFailure)
    }
    try {
      await this.syncController.awaitCurrentLocalPropagationStrict()
      this.strictLocalPersistenceFailure = undefined
    } catch (error) {
      const failedAttempt = this.latestSaveAttempt ?? priorFailure
      if (failedAttempt) {
        this.strictLocalPersistenceFailure = {
          revision: failedAttempt.revision,
          params: failedAttempt.params,
          error,
        }
      }
      throw error
    }
    await this.editorDurabilityFlush?.()
  }

  public get syncStatus(): NoteStatus | undefined {
    return this.syncController.status
  }

  public showSavingStatus(): void {
    this.syncController.showSavingStatus()
  }

  public showAllChangesSavedStatus(): void {
    this.syncController.showAllChangesSavedStatus()
  }

  public showErrorSyncStatus(error?: NoteStatus): void {
    this.syncController.showErrorStatus(error)
  }

  public syncNow(): void {
    this.sync.sync().catch(console.error)
  }

  public syncOnlyIfLargeNote(): void {
    this.syncController.syncOnlyIfLargeNote()
  }
}
