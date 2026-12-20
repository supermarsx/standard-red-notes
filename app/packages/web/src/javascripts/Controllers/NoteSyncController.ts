import { isDestructiveNoteChange, MutationType, NoteMutator, noteRevisionText, SNNote } from '@standardrednotes/models'
import {
  ButtonType,
  ContentType,
  ItemManagerInterface,
  MutatorClientInterface,
  SessionsClientInterface,
  SyncMode,
  SyncQueueStrategy,
  SyncServiceInterface,
} from '@standardrednotes/snjs'
import { NoteType } from '@standardrednotes/features'
import { Deferred, escapeHtmlString, persistedJsonValuesEqual } from '@standardrednotes/utils'
import { EditorSaveTimeoutDebounce } from '../Components/NoteView/Controller/EditorSaveTimeoutDebounce'
import { IsNativeMobileWeb, type WebAlertService } from '@standardrednotes/ui-services'
import { LargeNoteThreshold } from '@/Constants/Constants'
import { NoteStatus } from '@/Components/NoteView/NoteStatusIndicator'
import {
  carryCollaborationRevisionStamp,
  fingerprintText,
  readCollaborationRevisionStamp,
  removeCollaborationRevisionStamp,
  revisionStampCoversRevision,
  type CollaborationRevisionStamp,
  writeCollaborationRevisionStamp,
} from '@/Components/SuperEditor/Collaboration/CollaborationRevisionStamp'
import { action, makeObservable, observable, runInAction } from 'mobx'
import { CollaborationSaverRegistry } from '@/Components/SuperEditor/Collaboration/CollaborationSaverElection'
import { writeNoteChangeAuthor, type NoteChangeAuthor } from '@/Components/NoteView/noteChangeAuthor'
import i18n from '@/Internationalization/i18n'

const NotePreviewCharLimit = 160
const MinimumStatusChangeDuration = 400

export type NoteSaveFunctionParams = {
  changeAuthor?: NoteChangeAuthor | null
  /** Rechecked after the debounce and inside the mutation, so a handoff cancels stale writes. */
  canSave?: () => boolean
  title?: string
  text?: string
  bypassDebouncer?: boolean
  isUserModified?: boolean
  dontGeneratePreviews?: boolean
  previews?: { previewPlain: string; previewHtml?: string }
  collaborationRevision?: () => CollaborationRevisionStamp | undefined
  customMutate?: (mutator: NoteMutator) => void
  onLocalPropagationComplete?: () => void
}

type SaveOperation = {
  completion: ReturnType<typeof Deferred<void>>
  timeout?: ReturnType<typeof setTimeout>
  mutating?: boolean
}

type StrictSaveDrain = {
  promise: Promise<void>
  resolve: () => void
  reject: (reason?: unknown) => void
}

function createStrictSaveDrain(): StrictSaveDrain {
  let resolve!: () => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<void>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

export class NoteSyncController {
  savingLocallyPromise: ReturnType<typeof Deferred<void>> | null = null

  private strictSavingLocallyPromise: StrictSaveDrain | null = null
  private lastStrictLocalPropagationPromise: Promise<void> = Promise.resolve()
  private localSaveDrainFailed = false
  private localSaveDrainError: unknown
  private queuedSaveOperation?: SaveOperation
  private saveOperations = new Set<SaveOperation>()
  private largeNoteSyncTimeout?: ReturnType<typeof setTimeout>
  private statusChangeTimeout?: ReturnType<typeof setTimeout>
  private deallocated = false
  private saveSequence = 0
  private lastTitleSaveSequence = 0
  private lastBodySaveSequence = 0
  private destructiveChange?: { from: string; to: string; approved: Promise<boolean> }
  /**
   * Standard Red Notes (work-preservation): set once `undebouncedMutateAndSync` discovers this
   * controller's item has been discarded from the item store (a server-asserted deletion was
   * applied -- see t97 investigation, no other removal path exists). From that point the note
   * can never save again, so every further status change and save attempt is refused instead of
   * silently pretending the (dead) editor is still live.
   */
  private noteIsGone = false

  status: NoteStatus | undefined = undefined
  receiptLocalFailure = false
  receiptWriting = false
  receiptDevicePending = false
  receiptDeviceFailure = false

  constructor(
    private item: SNNote,
    private items: ItemManagerInterface,
    private mutator: MutatorClientInterface,
    private sessions: SessionsClientInterface,
    private sync: SyncServiceInterface,
    private alerts: Pick<WebAlertService, 'alert' | 'confirm'>,
    private _isNativeMobileWeb: IsNativeMobileWeb,
  ) {
    makeObservable(this, {
      status: observable,
      receiptLocalFailure: observable,
      receiptWriting: observable,
      receiptDevicePending: observable,
      receiptDeviceFailure: observable,
      setStatus: action,
    })
  }

  setStatus(status: NoteStatus, wait = true) {
    /**
     * Standard Red Notes (work-preservation): once the note is confirmed gone, the status stays
     * pinned at whatever `markNoteAsGone` set it to. Without this, NoteView's per-keystroke
     * showSavingStatus()/showAllChangesSavedStatus() calls (which do not go through the save
     * guard below) would keep flickering "Saving…"/"All changes saved" for a note that can never
     * save again.
     */
    if (this.noteIsGone) {
      return
    }
    if (this.statusChangeTimeout) {
      clearTimeout(this.statusChangeTimeout)
    }
    if (wait) {
      this.statusChangeTimeout = setTimeout(() => {
        runInAction(() => {
          this.status = status
        })
      }, MinimumStatusChangeDuration)
    } else {
      this.status = status
    }
  }

  showSavingStatus() {
    this.setStatus(
      {
        type: 'saving',
        translation: { message: 'noteSaveSaving' },
      },
      false,
    )
  }

  showAllChangesSavedStatus() {
    this.setStatus({
      type: 'saved',
      translation: { message: this.sessions.isSignedOut() ? 'noteSaveSavedOffline' : 'noteSaveSaved' },
    })
  }

  showWaitingToSyncLargeNoteStatus() {
    this.setStatus(
      {
        type: 'waiting',
        translation: { message: 'noteSaveLarge', description: 'noteSaveLargeDetail' },
      },
      false,
    )
  }

  showErrorStatus(error?: NoteStatus) {
    if (!error) {
      error = {
        type: 'error',
        translation: { message: 'noteSaveSyncUnavailable', description: 'noteSaveOfflineDetail' },
      }
    }
    this.setStatus(error)
  }

  setItem(item: SNNote) {
    this.item = item
  }

  deinit() {
    this.deallocated = true
    this.cancelQueuedSave()
    if (this.largeNoteSyncTimeout) {
      clearTimeout(this.largeNoteSyncTimeout)
    }
    if (this.statusChangeTimeout) {
      clearTimeout(this.statusChangeTimeout)
    }
    for (const operation of [...this.saveOperations]) {
      this.settleSaveOperation(operation)
    }
    this.savingLocallyPromise = null
    runInAction(() => {
      this.receiptLocalFailure = false
      this.receiptWriting = false
      this.receiptDevicePending = false
      this.receiptDeviceFailure = false
    })
    this.strictSavingLocallyPromise = null
    this.lastStrictLocalPropagationPromise = Promise.resolve()
    this.localSaveDrainFailed = false
    this.localSaveDrainError = undefined
    this.destructiveChange = undefined
    this.largeNoteSyncTimeout = undefined
    this.status = undefined
    this.statusChangeTimeout = undefined
    this.noteIsGone = false
    ;(this.item as unknown) = undefined
  }

  private settleSaveOperation(operation: SaveOperation, failure?: { error: unknown }): void {
    if (failure && !this.localSaveDrainFailed) {
      this.localSaveDrainFailed = true
      this.localSaveDrainError = failure.error
    }
    if (operation.timeout !== undefined) {
      clearTimeout(operation.timeout)
      operation.timeout = undefined
    }

    operation.completion.resolve()
    this.saveOperations.delete(operation)

    if (this.queuedSaveOperation === operation) {
      this.queuedSaveOperation = undefined
    }
    if (this.saveOperations.size === 0 && this.savingLocallyPromise) {
      runInAction(() => {
        this.receiptLocalFailure = this.localSaveDrainFailed
        this.receiptWriting = false
      })
      this.savingLocallyPromise.resolve()
      this.savingLocallyPromise = null
      const strictDrain = this.strictSavingLocallyPromise
      this.strictSavingLocallyPromise = null
      if (strictDrain) {
        if (this.localSaveDrainFailed) {
          strictDrain.reject(this.localSaveDrainError)
        } else {
          strictDrain.resolve()
        }
      }
      this.localSaveDrainFailed = false
      this.localSaveDrainError = undefined
    }
  }

  private cancelQueuedSave(): void {
    const queued = this.queuedSaveOperation
    if (queued) {
      this.settleSaveOperation(queued)
    }
  }

  private isLargeNote(text: string): boolean {
    const textByteSize = new Blob([text]).size
    return textByteSize > LargeNoteThreshold
  }

  public async saveAndAwaitLocalPropagation(params: NoteSaveFunctionParams): Promise<void> {
    /**
     * Standard Red Notes (last-edit-loss fix — dealloced guard): a lifecycle flush
     * (note-switch/unmount/logout/beforeunload) can arrive AFTER deinit() has nulled
     * `this.item`. Without this guard the subsequent `this.item.text`/changeItem
     * access throws and the in-flight edit is silently lost. After deinit, `item` is
     * undefined — treat a post-deinit save as a safe NO-OP instead of throwing.
     */
    if (this.deallocated || (this.item as unknown) === undefined) {
      return
    }

    /**
     * Standard Red Notes (work-preservation): once markNoteAsGone has fired, this note can never
     * save again (its uuid was discarded). Refuse to even queue further attempts instead of
     * scheduling a debounced save that will just re-discover the same dead uuid 700ms later.
     */
    if (this.noteIsGone) {
      return
    }
    if (!this.maySave(params)) {
      return
    }

    const sequence = ++this.saveSequence
    if (params.title !== undefined || params.customMutate) {
      this.lastTitleSaveSequence = sequence
    }
    if (params.text !== undefined || params.customMutate) {
      this.lastBodySaveSequence = sequence
    }
    const supersededOperation = this.queuedSaveOperation
    const operation: SaveOperation = { completion: Deferred<void>() }
    if (!this.savingLocallyPromise) {
      // This deferred represents the complete drain of all overlapping local
      // operations. Ordinary controller teardown waits on it, so a newer save
      // cannot make an older in-flight mutation invisible to the lifecycle.
      this.savingLocallyPromise = Deferred<void>()
      runInAction(() => {
        this.receiptWriting = true
      })
      this.strictSavingLocallyPromise = createStrictSaveDrain()
      this.lastStrictLocalPropagationPromise = this.strictSavingLocallyPromise.promise
      // The strict channel is consumed only by explicit durability boundaries.
      // Attach a handler immediately so an ordinary editor save cannot create an
      // unhandled rejection while preserving the original rejecting promise.
      void this.lastStrictLocalPropagationPromise.catch(() => undefined)
    }
    this.saveOperations.add(operation)
    this.queuedSaveOperation = operation

    // Register the replacement before settling the superseded debounce so the
    // aggregate lifecycle drain can never transiently reach zero. Otherwise an
    // already-waiting ordinary deinit can resume and cancel the newest edit.
    if (supersededOperation) {
      this.settleSaveOperation(supersededOperation)
    }

    const noDebounce = params.bypassDebouncer || this.sessions.isSignedOut()
    const syncDebounceMs = noDebounce
      ? EditorSaveTimeoutDebounce.ImmediateChange
      : this._isNativeMobileWeb.execute().getValue()
        ? EditorSaveTimeoutDebounce.NativeMobileWeb
        : EditorSaveTimeoutDebounce.Desktop

    const isLargeNote = this.isLargeNote(params.text ?? this.item.text)

    if (isLargeNote) {
      this.showWaitingToSyncLargeNoteStatus()
    }

    operation.timeout = setTimeout(() => {
      operation.timeout = undefined
      if (this.queuedSaveOperation === operation) {
        this.queuedSaveOperation = undefined
      }

      if (this.deallocated) {
        this.settleSaveOperation(operation)
        return
      }

      void this.undebouncedMutateAndSync(
        {
          ...params,
          localOnly: isLargeNote,
          onLocalPropagationComplete: () => {
            if (!this.deallocated) {
              params.onLocalPropagationComplete?.()
            }
            this.settleSaveOperation(operation)
          },
        },
        sequence,
        operation,
      ).catch((error) => {
        console.error(error)
        this.settleSaveOperation(operation, { error })
      })
    }, syncDebounceMs)

    return operation.completion.promise
  }

  /** Rejects for the real outcome of the newest local-save drain. */
  public awaitCurrentLocalPropagationStrict(): Promise<void> {
    return this.strictSavingLocallyPromise?.promise ?? this.lastStrictLocalPropagationPromise
  }

  /**
   * Standard Red Notes (work-preservation, t97): `findItem` can stop resolving this
   * controller's uuid for more than one reason -- NOT only a server-asserted deletion. Two
   * distinct, confirmed causes exist:
   *
   * 1. A genuine deletion (this uuid's payload arrives with `deleted: true` and is applied).
   *    If the local copy was dirty, the conflict resolver preserves the unsynced text as a
   *    fresh item tagged `content.conflict_of` before discarding the original (see
   *    GenericItem.strategyWhenConflictingWithItem -> ConflictStrategy.DuplicateBaseKeepApply,
   *    handled in Conflict.ts). This IS a deletion, and the message must say so.
   * 2. A uuid ALTERNATION (re-identification), not a deletion: `PayloadsByAlternatingUuid`
   *    copies this note's content verbatim to a brand-new uuid (tagged `duplicate_of`, never
   *    `conflict_of`) and discards the OLD uuid's payload with `dirty: false` purely so the
   *    non-syncable old identity is dropped locally -- nothing was deleted server-side, the
   *    note is intact under its new identity. Reporting this as a deletion would be false: the
   *    original, uncorrected version of this comment asserted no such path existed, which was
   *    wrong.
   *
   * Classify which happened and report it honestly, pointing at the surviving copy by title
   * when one exists, and permanently stop this controller from pretending further edits are
   * being saved (the uuid itself is gone either way, so a save can never land again regardless
   * of which case this is).
   *
   * Reachability note: ItemGroupController's item-removal observer (streamItems) can migrate
   * the open editor to a `conflict_of`/`duplicate_of` successor before this guard ever fires,
   * which would make this whole method moot for that tile. That is NOT guaranteed: its recovery
   * path awaits `replacement.initialize()` before closing/deiniting the old controller, and this
   * controller's own debounced save timer runs on an entirely independent clock that can elapse
   * during that async gap. So this must stay correct on its own rather than depend on winning
   * (or losing) that race.
   *
   * Deliberately does NOT create anything itself: when the sync engine already made a surviving
   * copy, creating another would strand the user with two divergent copies, which is worse than
   * the bug. When it did not (the note was clean at the moment of deletion, so there was nothing
   * to preserve), there is nothing to point at either.
   */
  private handleNoteDiscoveredGone(): void {
    if (this.noteIsGone) {
      return
    }

    const translation = this.describeDiscoveredGoneNote()

    this.setStatus(
      {
        type: 'error',
        translation,
      },
      false,
    )
    this.noteIsGone = true

    void this.alerts.alert(
      () =>
        i18n.t(translation.description, {
          ns: 'editor',
          title: escapeHtmlString(translation.noteTitle || i18n.t('settings:recentNotesUntitled')),
        }),
      () => i18n.t(translation.message, { ns: 'editor' }),
    )
  }

  private describeDiscoveredGoneNote() {
    const rescueCopy = this.findRelatedNote((note) => note.conflictOf === this.item.uuid)
    if (rescueCopy) {
      return {
        message: 'noteSaveDeleted',
        description: 'noteSaveRecoveredDetail',
        noteTitle: rescueCopy.title,
      } as const
    }

    const successor = this.findRelatedNote((note) => note.duplicateOf === this.item.uuid)
    if (successor) {
      return {
        message: 'noteSaveReidentified',
        description: 'noteSaveReidentifiedDetail',
        noteTitle: successor.title,
      } as const
    }

    return {
      message: 'noteSaveDeleted',
      description: 'noteSaveDeletedDetail',
    } as const
  }

  /**
   * The item-store's own conflict index (`ItemManagerInterface.conflictsOf`) cannot be used
   * here: discarding an item scrubs its own entries from that index (Collection.discard ->
   * conflictMap.removeFromMap), which erases the very relationship that gets established when
   * the surviving copy is inserted in the same sync batch that discards the original. Scanning
   * by the copy's own `conflictOf`/`duplicateOf` fields is unaffected by that bookkeeping and
   * finds it reliably. Ties (more than one historical copy) resolve to the most recently
   * updated one.
   */
  private findRelatedNote(predicate: (note: SNNote) => boolean): SNNote | undefined {
    const candidates = this.items.getItems<SNNote>(ContentType.TYPES.Note).filter(predicate)

    if (candidates.length === 0) {
      return undefined
    }

    return candidates.reduce((newest, candidate) => {
      return (candidate.updated_at?.getTime() ?? 0) > (newest.updated_at?.getTime() ?? 0) ? candidate : newest
    })
  }

  private queueLargeNoteSyncIfNeeded(): void {
    if (this.deallocated) {
      return
    }

    const isAlreadyAQueuedLargeNoteSync = this.largeNoteSyncTimeout !== undefined

    if (!isAlreadyAQueuedLargeNoteSync) {
      const isSignedIn = this.sessions.isSignedIn()
      const timeout = isSignedIn ? EditorSaveTimeoutDebounce.LargeNote : EditorSaveTimeoutDebounce.ImmediateChange

      this.largeNoteSyncTimeout = setTimeout(() => {
        this.largeNoteSyncTimeout = undefined
        void this.performSyncOfLargeItem()
      }, timeout)
    }
  }

  private async performSyncOfLargeItem(): Promise<void> {
    if (this.deallocated || (this.item as unknown) === undefined) {
      return
    }

    const item = this.items.findItem(this.item.uuid)
    if (!item || !item.dirty) {
      return
    }

    void this.sync.sync()
  }

  private async undebouncedMutateAndSync(
    params: NoteSaveFunctionParams & { localOnly: boolean },
    sequence: number,
    operation: SaveOperation,
  ): Promise<void> {
    if (!this.maySave(params)) {
      params.onLocalPropagationComplete?.()
      return
    }
    const current = this.items.findItem<SNNote>(this.item.uuid)
    if (!current) {
      this.handleNoteDiscoveredGone()
      /**
       * Standard Red Notes (hang fix): resolve the save promise before bailing.
       * Without this the resolver wired in saveAndAwaitLocalPropagation
       * (onLocalPropagationComplete) never runs, so `savingLocallyPromise` never
       * resolves and any note-switch/deinit awaiting it hangs and leaks.
       */
      params.onLocalPropagationComplete?.()
      return
    }

    // A snapshot that matches now may be a real revert once an older write lands.
    // Wait only for earlier mutations already writing, then compare with the resulting item.
    const keepsContent = this.editorSaveMatchesContent(params, current)
    if (keepsContent) {
      const earlierWrites: Promise<void>[] = []
      for (const pending of this.saveOperations) {
        if (pending === operation) {
          break
        }
        if (pending.mutating) {
          earlierWrites.push(pending.completion.promise)
        }
      }
      if (earlierWrites.length > 0) {
        await Promise.all(earlierWrites)
        if (
          this.deallocated ||
          (params.title !== undefined && this.lastTitleSaveSequence > sequence) ||
          (params.text !== undefined && this.lastBodySaveSequence > sequence)
        ) {
          params.onLocalPropagationComplete?.()
          return
        }
        return this.undebouncedMutateAndSync(params, sequence, operation)
      }
    }
    if (keepsContent && this.editorMetadataMatches(params, current)) {
      if (current.dirty) {
        void this.syncWithDeviceReceipt(sequence, params.localOnly)
        if (params.localOnly) {
          this.queueLargeNoteSyncIfNeeded()
        }
      }
      params.onLocalPropagationComplete?.()
      return
    }

    // A live-room saver may be persisting another person's edit. Prompting
    // that device would stall the room and ask the wrong person to approve it.
    if (params.isUserModified && params.text !== undefined && params.changeAuthor === undefined) {
      const from = current.text
      const to = params.text
      if (from !== to && isDestructiveNoteChange(noteRevisionText(from), noteRevisionText(to))) {
        let decision = this.destructiveChange
        if (!decision || decision.from !== from || decision.to !== to) {
          decision = {
            from,
            to,
            approved: this.alerts.confirm(
              () => i18n.t('editor:noteSaveClearQuestion'),
              () => i18n.t('editor:noteSaveClearTitle'),
              () => i18n.t('editor:noteSaveClearAccept'),
              ButtonType.Danger,
              i18n.t('editor:noteSaveClearCancel'),
            ),
          }
          this.destructiveChange = decision
        }
        const approved = await decision.approved
        if (
          this.deallocated ||
          this.saveSequence !== sequence ||
          !this.maySave(params) ||
          this.items.findItem<SNNote>(current.uuid)?.text !== from
        ) {
          params.onLocalPropagationComplete?.()
          return
        }
        if (!approved) {
          this.setStatus(
            {
              type: 'waiting',
              translation: { message: 'noteSaveClearSkipped', description: 'noteSaveClearKept' },
            },
            false,
          )
          params.onLocalPropagationComplete?.()
          return
        }
      } else {
        this.destructiveChange = undefined
      }
    }

    operation.mutating = true
    await this.mutator.changeItem(
      this.item,
      (mutator) => {
        // A mutator implementation can defer invoking this callback. Once a
        // security teardown crosses the boundary, never write the retained
        // plaintext even if an already-started changeItem call resumes later.
        if (this.deallocated || !this.maySave(params)) {
          return
        }

        const noteMutator = mutator as NoteMutator
        if (keepsContent) {
          this.saveEditorMetadata(noteMutator, params, current)
          return
        }

        if (params.text != undefined) {
          // A collaboration stamp describes the body it was saved with. A new body starts
          // without one; the collaborative editor's own mutation, next, writes the stamp for it.
          removeCollaborationRevisionStamp(noteMutator)
        }
        if (params.customMutate) {
          params.customMutate(noteMutator)
        }
        if (params.collaborationRevision) {
          writeCollaborationRevisionStamp(noteMutator, params.collaborationRevision())
        }

        if (params.title != undefined) {
          noteMutator.title = params.title
        }

        if (params.text != undefined) {
          noteMutator.text = params.text
        } else if (params.isUserModified) {
          // A save that leaves the body alone (a rename) still moves the note's modified date,
          // and a collaboration stamp is only read while that date is the stamp's own.
          carryCollaborationRevisionStamp(noteMutator, Date.now())
        }

        if (
          params.isUserModified &&
          this.item.shared_vault_uuid &&
          (params.text !== undefined || params.title !== undefined)
        ) {
          const user = this.sessions.getUser()
          const author =
            (params.title !== undefined && params.text === undefined) || params.changeAuthor === undefined
              ? user
                ? { userUuid: user.uuid }
                : null
              : params.changeAuthor
          writeNoteChangeAuthor(noteMutator, author, params.title ?? this.item.title, params.text ?? this.item.text)
        }

        if (params.previews) {
          noteMutator.preview_plain = params.previews.previewPlain
          noteMutator.preview_html = params.previews.previewHtml
        } else if (!params.dontGeneratePreviews && params.text != undefined) {
          const noteText = params.text || ''
          const truncate = noteText.length > NotePreviewCharLimit
          const substring = noteText.substring(0, NotePreviewCharLimit)
          const previewPlain = substring + (truncate ? '...' : '')
          noteMutator.preview_plain = previewPlain
          noteMutator.preview_html = undefined
        }
      },
      params.isUserModified && !keepsContent ? MutationType.UpdateUserTimestamps : MutationType.NoUpdateUserTimestamps,
    )

    if (this.deallocated) {
      return
    }

    void this.syncWithDeviceReceipt(sequence, params.localOnly)

    this.queueLargeNoteSyncIfNeeded()

    params.onLocalPropagationComplete?.()
  }

  private maySave(params: NoteSaveFunctionParams): boolean {
    if (params.canSave && !params.canSave()) {
      return false
    }
    const saver = CollaborationSaverRegistry.get(this.item.uuid)
    return !saver || (saver.isSaver && !saver.paused)
  }

  private editorSaveMatchesContent(params: NoteSaveFunctionParams, current: SNNote): boolean {
    if (
      params.customMutate ||
      (params.title === undefined && params.text === undefined) ||
      (params.title !== undefined && params.title !== current.title)
    ) {
      return false
    }
    if (params.text === undefined || params.text === current.text) {
      return true
    }
    if (current.noteType !== NoteType.Super) {
      return false
    }
    try {
      const saved = JSON.parse(current.text)
      const incoming = JSON.parse(params.text)
      return saved?.root?.type === 'root' && persistedJsonValuesEqual(saved, incoming)
    } catch {
      return false
    }
  }

  private editorMetadataMatches(params: NoteSaveFunctionParams, current: SNNote): boolean {
    if (
      params.previews &&
      (params.previews.previewPlain !== current.preview_plain ||
        (params.previews.previewHtml || '') !== (current.preview_html || ''))
    ) {
      return false
    }
    const revision = params.collaborationRevision?.()
    if (!revision) {
      return true
    }
    const currentRevision = readCollaborationRevisionStamp(current.content)
    return currentRevision !== undefined && revisionStampCoversRevision(currentRevision, revision)
  }

  private saveEditorMetadata(mutator: NoteMutator, params: NoteSaveFunctionParams, basis: SNNote): void {
    const liveNote = mutator.getItem()
    // The mutator resolves the item again. A newly retrieved body must not take stale metadata.
    if (String(liveNote.content.text || '') !== basis.text || String(liveNote.content.title || '') !== basis.title) {
      return
    }

    // Explicitly preserve the effective date for legacy notes that only used the server date.
    const modifiedAt = liveNote.userModifiedDate.getTime()
    if (Number.isFinite(modifiedAt)) {
      mutator.userModifiedDate = liveNote.userModifiedDate
      const revision = params.collaborationRevision?.()
      const currentRevision = revision ? readCollaborationRevisionStamp(liveNote.content) : undefined
      if (revision && (!currentRevision || !revisionStampCoversRevision(currentRevision, revision))) {
        writeCollaborationRevisionStamp(mutator, {
          ...revision,
          text: params.text !== undefined && params.text !== basis.text ? fingerprintText(basis.text) : revision.text,
          at: modifiedAt,
        })
      }
    }
    if (params.previews) {
      mutator.preview_plain = params.previews.previewPlain
      mutator.preview_html = params.previews.previewHtml
    }
  }

  /** The item-manager emit is not a disk acknowledgement. Observe the actual pre-sync checkpoint. */
  private async syncWithDeviceReceipt(sequence: number, localOnly = false) {
    const current = () => !this.deallocated && !this.noteIsGone && sequence === this.saveSequence
    let acknowledged = false
    const onPresyncSave = () => {
      acknowledged = true
      if (current()) {
        runInAction(() => {
          this.receiptDevicePending = false
          this.receiptDeviceFailure = false
        })
      }
    }
    if (current()) {
      runInAction(() => {
        this.receiptDevicePending = true
      })
    }
    try {
      await this.sync.sync({
        mode: localOnly ? SyncMode.LocalOnly : undefined,
        onPresyncSave,
      })
      if (current() && !acknowledged) {
        // Piggybacked, manual-mode and transport recovery paths can return without
        // running this callback. Checkpoint locally with an independently owned request.
        await this.sync.sync({
          mode: SyncMode.LocalOnly,
          isUserInitiated: true,
          queueStrategy: SyncQueueStrategy.ForceSpawnNew,
          awaitAll: false,
          onPresyncSave,
        })
      }
    } catch (error) {
      console.error(error)
    } finally {
      if (current() && !acknowledged) {
        runInAction(() => {
          this.receiptDevicePending = false
          this.receiptDeviceFailure = true
        })
      }
    }
  }

  public async retryDeviceReceipt(): Promise<void> {
    if (this.receiptDeviceFailure) {
      await this.syncWithDeviceReceipt(this.saveSequence, true)
      if (this.receiptDeviceFailure) {
        throw new Error('The local save could not be confirmed.')
      }
    }
  }

  public syncOnlyIfLargeNote(): void {
    if (this.deallocated || (this.item as unknown) === undefined) {
      return
    }

    const isLargeNote = this.isLargeNote(this.item.text)
    if (isLargeNote) {
      void this.performSyncOfLargeItem()
    }
  }
}
