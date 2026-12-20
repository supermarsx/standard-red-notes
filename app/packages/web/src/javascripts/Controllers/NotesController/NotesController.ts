import { destroyAllObjectProperties } from '@/Utils'
import { achievements, METRICS } from '@/Achievements'
import { recordItemRestore } from '@/Services/Achievements/restoreCounter'
import {
  alertDialog,
  confirmDialog,
  GetItemTags,
  IsGlobalSpellcheckEnabled,
  PIN_NOTE_COMMAND,
  STAR_NOTE_COMMAND,
} from '@standardrednotes/ui-services'
import {
  SNNote,
  NoteMutator,
  ContentType,
  SNTag,
  PrefKey,
  ApplicationEvent,
  EditorLineWidth,
  MutationType,
  PrefDefaults,
  InternalEventHandlerInterface,
  InternalEventInterface,
  LocalPrefKey,
  NoteContent,
  noteTypeForEditorIdentifier,
  ContentReference,
  NoteType,
  NativeFeatureIdentifier,
  isLitePayload,
  DefaultAppDomain,
  SyncMode,
  SyncQueueStrategy,
  escapeHtmlString,
} from '@standardrednotes/snjs'
import { NotePart, SplitNoteOptions, splitNoteContent } from '../../Utils/NoteSplitting/splitNoteContent'
import { makeObservable, observable, action, computed, runInAction, reaction } from 'mobx'
import { AbstractViewController } from '../Abstract/AbstractViewController'
import { BulkNoteMutationResult, NotesControllerInterface } from './NotesControllerInterface'
import { CrossControllerEvent } from '../CrossControllerEvent'
import { dismissToast, ToastType } from '@standardrednotes/toast'
import { createNoteExport, createQuickPdfExport } from '../../Utils/NoteExportUtils'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { PageGeometryError } from '@/Components/SuperEditor/Lexical/Utils/DocExport/PageLayoutOptions'
import { ExportTimeoutError } from '@/Components/SuperEditor/Lexical/Utils/PDFExport/exportTimeout'
import { getFullNoteText, isLiteNote, rehydrateNoteForEditing } from '../../Utils/Items/rehydrateLazyDecryptedNote'
import { exportPreflight } from '../../Utils/exportPreflight'
import { loadNoteLayout } from '../../Components/SuperEditor/Layout/layoutSettings'
import i18n from '../../Internationalization/i18n'
import { NoteCustomBackgroundColorKey, NoteCustomTextColorKey } from '../../Utils/NoteAppearance'
import {
  NoteHeroHeaderKey,
  HeroHeader,
  getNoteHeroHeader,
  clampHeroHeight,
  clampHeroFocalY,
  normalizeHeroImageDataUrl,
} from '../../HeroHeader/heroHeader'
import { readNoteCoversEnabled } from '../../HeroHeader/noteCoversPreference'
import {
  NoteRemindersKey,
  Reminder,
  getNoteReminders,
  upsertReminder as upsertReminderInList,
  removeReminder as removeReminderFromList,
  markReminderNotified as markReminderNotifiedInList,
  advanceRecurringReminder,
  isRecurring,
} from '../../Reminders/reminders'
import {
  NoteBookmarksKey,
  Bookmark,
  getNoteBookmarks,
  upsertBookmark as upsertBookmarkInList,
  removeBookmark as removeBookmarkFromList,
  updateBookmark as updateBookmarkInList,
} from '../../Bookmarks/bookmarks'
import {
  NoteCommentsKey,
  NoteCommentActorClocksKey,
  NoteCommentMutationsKey,
  NoteComment,
  AuthenticatedNoteCommentMutationRecord,
  NoteCommentActorClock,
  NoteCommentMutationRecord,
  UnsignedNoteCommentMutationRecord,
  commentActorClocksFitBudgets,
  commentCollectionFitsBudgets,
  commentMutationRecordsFitBudgets,
  compactCommentMutationRecords,
  compareCommentMutationStamps,
  getBoundedNoteCommentActorClocks,
  getBoundedNoteCommentMutationRecords,
  getBoundedNoteComments,
  generateCommentId,
  normalizeComment,
  normalizeCommentMutationRecord,
  upsertComment as upsertCommentInList,
  removeComment as removeCommentFromList,
  setCommentResolved as setCommentResolvedInList,
} from '../../Comments/comments'
import {
  attestLocalComment,
  attestLocalCommentMutation,
  captureCommentSigningPublicKey,
  commentsAllowedForPersistence,
  clockProofForAuthenticatedMutation,
  readVerifiedCommentMutationState,
  verifyCommentAuthorship,
  verifyCommentMutationAuthorship,
} from '../../Comments/CommentAuthorship'
import { NoteIsTemplateKey, noteIsTemplate } from '../../Templates/templates'
import { canPurgeAllNoteComments, noteCommentOwner } from '../../Comments/CommentPermissions'
import { WebApplication } from '../../Application/WebApplication'
import { downloadOrShareBlobBasedOnPlatform } from '../../Utils/DownloadOrShareBasedOnPlatform'
import {
  matchesNoteEncryptionIdentity,
  NoteEncryptionIdentity,
  resolveNoteEncryptionIdentity,
} from '../../Components/SuperEditor/Collaboration/CollaborationKeyDerivation'

const AbortCommentMutation = Symbol('AbortCommentMutation')

export class NotesController
  extends AbstractViewController
  implements NotesControllerInterface, InternalEventHandlerInterface
{
  shouldLinkToParentFolders: boolean
  lastSelectedNote: SNNote | undefined
  contextMenuOpen = false
  contextMenuClickLocation: { x: number; y: number } = { x: 0, y: 0 }
  contextMenuMaxHeight: number | 'auto' = 'auto'
  showProtectedWarning = false
  shouldShowSuperExportModal = false
  trashedNotesCount_ = 0
  private readonly trashedNoteUuids = new Set<string>()

  commandRegisterDisposers: (() => void)[] = []
  private readonly commentMutationQueues = new WeakMap<object, Map<string, Promise<void>>>()

  constructor(
    private application: WebApplication,
    private _isGlobalSpellcheckEnabled: IsGlobalSpellcheckEnabled,
    private _getItemTags: GetItemTags,
  ) {
    super(application.events)

    makeObservable(this, {
      contextMenuOpen: observable,
      showProtectedWarning: observable,
      shouldShowSuperExportModal: observable,
      trashedNotesCount_: observable,

      selectedNotes: computed,
      firstSelectedNote: computed,
      selectedNotesCount: computed,
      trashedNotesCount: computed,

      setContextMenuOpen: action,
      setContextMenuClickLocation: action,
      setShowProtectedWarning: action,
      unselectNotes: action,
      showSuperExportModal: action,
      closeSuperExportModal: action,
    })

    this.shouldLinkToParentFolders = application.preferences.getValue(
      PrefKey.NoteAddToParentFolders,
      PrefDefaults[PrefKey.NoteAddToParentFolders],
    )

    application.events.addEventHandler(this, ApplicationEvent.PreferencesChanged)
    application.events.addEventHandler(this, CrossControllerEvent.UnselectAllNotes)

    for (const note of application.items.trashedItems) {
      this.trashedNoteUuids.add(note.uuid)
    }
    this.trashedNotesCount_ = this.trashedNoteUuids.size
    this.disposers.push(
      application.items.addObserver<SNNote>(ContentType.TYPES.Note, ({ changed, inserted, removed, unerrored }) => {
        for (const note of [...changed, ...inserted, ...unerrored]) {
          if (note.trashed) {
            this.trashedNoteUuids.add(note.uuid)
          } else {
            this.trashedNoteUuids.delete(note.uuid)
          }
        }
        for (const note of removed) {
          this.trashedNoteUuids.delete(note.uuid)
        }
        runInAction(() => {
          this.trashedNotesCount_ = this.trashedNoteUuids.size
        })
      }),
    )

    this.disposers.push(
      reaction(
        () => this.selectedNotesCount,
        () => {
          this.disposeCommandRegisters()

          this.commandRegisterDisposers.push(
            application.commands.add(
              'pin-current',
              () => i18n.t('settings:commandTitle_pin-current'),
              () => this.setPinSelectedNotes(true),
              'unpin',
            ),
            application.commands.add(
              'unpin-current',
              () => i18n.t('settings:commandTitle_unpin-current'),
              () => this.setPinSelectedNotes(false),
              'pin',
            ),
            application.commands.add(
              'star-current',
              () => i18n.t('settings:commandTitle_star-current'),
              () => this.setStarSelectedNotes(true),
              'star',
            ),
            application.commands.add(
              'unstar-current',
              () => i18n.t('settings:commandTitle_unstar-current'),
              () => this.setStarSelectedNotes(false),
              'star',
            ),
            application.commands.add(
              'archive-current',
              () => i18n.t('settings:commandTitle_archive-current'),
              () => this.setArchiveSelectedNotes(true),
              'archive',
            ),
            application.commands.add(
              'unarchive-current',
              () => i18n.t('settings:commandTitle_unarchive-current'),
              () => this.setArchiveSelectedNotes(false),
              'unarchive',
            ),
            application.commands.add(
              'restore-current',
              () => i18n.t('settings:commandTitle_restore-current'),
              () => this.setTrashSelectedNotes(false),
              'restore',
            ),
            application.commands.add(
              'trash-current',
              () => i18n.t('settings:commandTitle_trash-current'),
              () => this.setTrashSelectedNotes(true),
              'trash',
            ),
            application.commands.add(
              'delete-current',
              () => i18n.t('settings:commandTitle_delete-current'),
              () => this.deleteNotesPermanently(),
              'trash',
            ),
            application.commands.add(
              'export-current',
              () => i18n.t('settings:commandTitle_export-current'),
              this.exportSelectedNotes,
              'download',
            ),
            application.commands.add(
              'duplicate-current',
              () => i18n.t('settings:commandTitle_duplicate-current'),
              this.duplicateSelectedNotes,
              'copy',
            ),
          )
        },
      ),
    )

    this.disposers.push(
      application.keyboardService.addCommandHandler({
        command: PIN_NOTE_COMMAND,
        category: 'Current note',
        description: 'Pin/unpin selected note(s)',
        onKeyDown: this.togglePinSelectedNotes,
      }),
      application.keyboardService.addCommandHandler({
        command: STAR_NOTE_COMMAND,
        category: 'Current note',
        description: 'Star/unstar selected note(s)',
        onKeyDown: this.toggleStarSelectedNotes,
      }),
    )

    this.disposers.push(
      application.itemControllerGroup.addActiveControllerChangeObserver(() => {
        const controllers = application.itemControllerGroup.itemControllers

        const activeNoteUuids = controllers.map((controller) => controller.item.uuid)

        const selectedUuids = this.getSelectedNotesList().map((n) => n.uuid)

        for (const selectedId of selectedUuids) {
          if (!activeNoteUuids.includes(selectedId)) {
            application.itemListController.deselectItem({ uuid: selectedId })
          }
        }
      }),
    )
  }

  async handleEvent(event: InternalEventInterface): Promise<void> {
    if (event.type === ApplicationEvent.PreferencesChanged) {
      this.shouldLinkToParentFolders = this.application.preferences.getValue(
        PrefKey.NoteAddToParentFolders,
        PrefDefaults[PrefKey.NoteAddToParentFolders],
      )
    } else if (event.type === CrossControllerEvent.UnselectAllNotes) {
      this.unselectNotes()
    }
  }

  private disposeCommandRegisters() {
    if (this.commandRegisterDisposers.length > 0) {
      for (const dispose of this.commandRegisterDisposers) {
        dispose()
      }
    }
  }

  override deinit() {
    super.deinit()
    ;(this.lastSelectedNote as unknown) = undefined

    destroyAllObjectProperties(this)
  }

  public get selectedNotes(): SNNote[] {
    return this.application.itemListController.getFilteredSelectedItems<SNNote>(ContentType.TYPES.Note)
  }

  get firstSelectedNote(): SNNote | undefined {
    return Object.values(this.selectedNotes)[0]
  }

  get selectedNotesCount(): number {
    if (this.dealloced) {
      return 0
    }

    return Object.keys(this.selectedNotes).length
  }

  get trashedNotesCount(): number {
    return this.trashedNotesCount_
  }

  setContextMenuOpen = (open: boolean) => {
    this.contextMenuOpen = open
  }

  setContextMenuClickLocation(location: { x: number; y: number }): void {
    this.contextMenuClickLocation = location
  }

  /**
   * LAZY-DECRYPT SAFETY (list / context-menu metadata actions).
   *
   * A metadata action (pin/star/archive/trash/protect/change-color/...) can target a note the
   * user has never opened. Under `lazyDecryptEnabled` such a cold-loaded note is a body-less
   * "lite" payload, and a dirtying mutation on it is deliberately refused by the model safety
   * guard (LitePayloadSafetyError) — so the action would otherwise SILENTLY FAIL. Re-hydrate the
   * full on-disk body FIRST (reusing the exact editor-open re-hydration path), so the mutation
   * runs against real content and the body is never dropped.
   *
   * `mutator.changeItem(s)` re-reads the LIVE item by uuid, so emitting the full payload here is
   * enough — the subsequent mutation picks up the re-hydrated (full) item. No-op and
   * byte-identical when the flag is off (no note is ever lite) or the note is already full.
   */
  private async rehydrateLiteNotesForMutation(notes: SNNote[]): Promise<BulkNoteMutationResult> {
    const changed: SNNote[] = []
    const failed: SNNote[] = []

    for (const note of notes) {
      try {
        await rehydrateNoteForEditing(this.application, note)
      } catch (error) {
        console.error('Failed to re-hydrate note before mutation', note.uuid, error)
      }

      /**
       * Re-read the LIVE item: `rehydrateNoteForEditing` returns the caller's (still lite) object
       * either way, so the only truthful signal that the body came back is the collection itself.
       * A note that is still lite here CANNOT be written, and saying otherwise would be the
       * "reported as done, never actually done" bug this guard exists to prevent.
       */
      const live = this.application.items.findItem<SNNote>(note.uuid)
      if (!live || isLitePayload(live.payload)) {
        failed.push(note)
      } else {
        changed.push(note)
      }
    }

    return { changed, failed }
  }

  /**
   * Single-note metadata write that is SAFE under lazy-decrypt: re-hydrate a lite (body-stripped)
   * note before mutating so the dirtying write is not refused by the model safety guard, then
   * apply the mutation and sync. See {@link rehydrateLiteNotesForMutation}. Callers keep their own
   * pre-flight guards (e.g. `note.locked`).
   */
  private async changeNoteMetadata(note: SNNote, mutate: (mutator: NoteMutator) => void): Promise<void> {
    const result = await this.rehydrateLiteNotesForMutation([note])

    if (result.changed.length === 0) {
      if (result.failed.length > 0) {
        console.error('Unable to load note for metadata update', note.uuid)
        addLocalizedToast({ type: ToastType.Error, autoClose: true }, () => ({
          message: i18n.t('notes:noteMetadataUnavailable'),
        }))
      }
      return
    }

    await this.application.mutator.changeItem<NoteMutator>(note, mutate, MutationType.NoUpdateUserTimestamps)
    this.application.sync.sync().catch(console.error)
  }

  /**
   * Bulk metadata write over an EXPLICIT list of notes.
   *
   * WHY THE LIST IS A PARAMETER: this used to read `getSelectedNotesList()` twice — once for
   * re-hydration and again for the mutation — with `await`s in between. `deleteNotes` fires
   * `selectNextItem()`, whose selection replacement is async and unawaited, so it landed inside
   * that window: the second read returned a DIFFERENT, un-re-hydrated note. That is exactly the
   * reported trash failure (LitePayloadSafetyError), and when the incoming note happened to be
   * full it silently trashed the wrong note instead. Resolving the selection ONCE, in the caller,
   * makes the set of notes acted upon immutable for the whole operation.
   *
   * Never throws for a note it could not write: the outcome is returned so the caller can report
   * partial failure honestly.
   */
  private async changeNotes(notes: SNNote[], mutate: (mutator: NoteMutator) => void): Promise<BulkNoteMutationResult> {
    const { changed, failed } = await this.rehydrateLiteNotesForMutation(notes)

    if (changed.length === 0) {
      return { changed, failed }
    }

    try {
      await this.application.mutator.changeItems(changed, mutate, MutationType.NoUpdateUserTimestamps)
    } catch (error) {
      /** `changeItems` builds every payload before emitting any, so a throw wrote nothing. */
      console.error('Failed to change notes', error)
      return { changed: [], failed: [...failed, ...changed] }
    }

    this.application.sync.sync().catch(console.error)

    return { changed, failed }
  }

  async changeSelectedNotes(mutate: (mutator: NoteMutator) => void): Promise<BulkNoteMutationResult> {
    return this.changeNotes(this.getSelectedNotesList(), mutate)
  }

  /**
   * Surfaces a bulk note action that did not fully succeed. Silent on full success.
   */
  private reportBulkNoteFailure(
    result: BulkNoteMutationResult,
    actionKey: `${'common' | 'notes'}:${string}`,
    trashOutcomeKey?:
      'notes:trashActionRestoreOutcome' | 'notes:trashActionDeleteOutcome' | 'notes:trashActionMoveOutcome',
  ): void {
    if (result.failed.length === 0) {
      return
    }

    const failedCount = result.failed.length
    const total = result.changed.length + failedCount

    /** Toasting does not replace diagnosis: the failing uuids stay in the console. */
    console.error(
      `Bulk note action "${actionKey}" failed for ${failedCount} of ${total} notes`,
      result.failed.map((note) => note.uuid),
    )

    const outcome = { succeeded: result.changed.length, total, failed: failedCount }
    addLocalizedToast({ type: ToastType.Error, autoClose: true }, () => {
      const summary = trashOutcomeKey
        ? i18n.t(trashOutcomeKey, outcome)
        : i18n.t('notes:noteActionBulkOutcome', { ...outcome, action: i18n.t(actionKey) })
      const remedy = i18n.t(
        trashOutcomeKey === 'notes:trashActionDeleteOutcome'
          ? 'notes:trashActionDeleteRemedy'
          : 'notes:trashActionContentRemedy',
      )
      return { message: `${summary} ${remedy}` }
    })
  }

  /**
   * Permanently deletes notes one at a time so a single failure (e.g. a file blob that could not
   * be removed) does not hide the fate of the rest. `deleteItems` fans out with `Promise.all`,
   * whose first rejection discards every other outcome — reporting notes as deleted that never
   * were is the defect shape this avoids.
   */
  private async deleteNotesPermanentlyFromDisk(notes: SNNote[]): Promise<BulkNoteMutationResult> {
    const changed: SNNote[] = []
    const failed: SNNote[] = []

    const outcomes = await Promise.allSettled(notes.map((note) => this.application.mutator.deleteItem(note)))

    outcomes.forEach((outcome, index) => {
      if (outcome.status === 'fulfilled') {
        changed.push(notes[index])
      } else {
        console.error('Failed to permanently delete note', notes[index].uuid, outcome.reason)
        failed.push(notes[index])
      }
    })

    return { changed, failed }
  }

  /**
   * Runs a selection-wide mutation from a synchronous (fire-and-forget) call site and reports any
   * note it could not write. These actions are all subject to the same lazy-decrypt refusal as
   * trash/delete, so none of them may fail silently.
   */
  private changeSelectedNotesAndReport(
    mutate: (mutator: NoteMutator) => void,
    actionKey: `${'common' | 'notes'}:${string}`,
  ): void {
    this.changeSelectedNotes(mutate)
      .then((result) => this.reportBulkNoteFailure(result, actionKey))
      .catch(console.error)
  }

  setHideSelectedNotePreviews(hide: boolean): void {
    this.changeSelectedNotesAndReport(
      (mutator) => {
        mutator.hidePreview = hide
      },
      hide ? 'notes:noteActionHidePreview' : 'notes:showPreview',
    )
  }

  setLockSelectedNotes(lock: boolean): void {
    this.changeSelectedNotesAndReport(
      (mutator) => {
        mutator.locked = lock
      },
      lock ? 'notes:preventEditing' : 'notes:noteActionAllowEditing',
    )
  }

  async setTrashSelectedNotes(trashed: boolean): Promise<void> {
    if (trashed) {
      const notesDeleted = await this.deleteNotes(false)
      if (notesDeleted) {
        runInAction(() => {
          this.contextMenuOpen = false
        })
      }
    } else {
      const restoredNotes = this.getSelectedNotesList()
      const result = await this.changeNotes(restoredNotes, (mutator) => {
        mutator.trashed = trashed
      })
      this.reportBulkNoteFailure(result, 'common:restore', 'notes:trashActionRestoreOutcome')
      /** Only count notes that were actually written back. */
      for (const note of result.changed) {
        achievements.increment(METRICS.itemsRestoredTotal)
        const n = recordItemRestore(note.uuid)
        achievements.setAtLeast(METRICS.sameItemRestores, n)
      }
      runInAction(() => {
        this.contextMenuOpen = false
      })
    }
  }

  async deleteNotesPermanently(): Promise<void> {
    await this.deleteNotes(true)
  }

  private async preservePendingEditorsBeforeTrash(notes: SNNote[]): Promise<boolean> {
    const application = this.application
    const targets = new Set(notes.filter((note) => !note.trashed).map((note) => note.uuid))
    try {
      for (const controller of application.itemControllerGroup.itemControllers) {
        if (
          controller.item &&
          targets.has(controller.item.uuid) &&
          'editorHasPendingChanges' in controller &&
          (controller.editorHasPendingChanges() || controller.hasPendingLocalSave)
        ) {
          await controller.flushAndAwaitPendingSave()
          if (this.application !== application) {
            return false
          }
        }
      }
      return true
    } catch {
      addLocalizedToast({ type: ToastType.Error }, () => ({
        message: i18n.t('notes:trashActionPendingSave'),
      }))
      return false
    }
  }

  async deleteNotes(permanently: boolean): Promise<boolean> {
    const application = this.application
    /**
     * Resolve the target notes ONCE, before the confirmation dialog and before
     * `selectNextItem()` moves the selection. Everything below — the locked check, the dialog
     * text, and the deletion itself — must act on the same set the user was asked about;
     * re-reading the selection after an `await` is what let an unawaited selection change
     * redirect the deletion at a different note.
     */
    const notesToDelete = this.getSelectedNotesList()

    if (notesToDelete.some((note) => note.locked)) {
      const key = notesToDelete.length === 1 ? 'notes:trashActionLockedOne' : 'notes:trashActionLockedMany'
      alertDialog({ text: () => i18n.t(key) }).catch(console.error)
      return false
    }

    const singleNote = notesToDelete.length === 1
    const name = singleNote ? notesToDelete[0].title : undefined

    if (
      await confirmDialog({
        title: () => i18n.t(permanently ? 'common:deletePermanently' : 'common:moveToTrash'),
        text: () => {
          if (name) {
            return i18n.t(permanently ? 'notes:trashActionDeleteNamed' : 'notes:trashActionMoveNamed', {
              name: escapeHtmlString(name),
            })
          }
          if (singleNote) {
            return i18n.t(permanently ? 'notes:trashActionDeleteOne' : 'notes:trashActionMoveOne')
          }
          return i18n.t(permanently ? 'notes:trashActionDeleteMany' : 'notes:trashActionMoveMany')
        },
        confirmButtonStyle: 'danger',
      })
    ) {
      if (this.application !== application) {
        return false
      }
      if (!permanently && !(await this.preservePendingEditorsBeforeTrash(notesToDelete))) {
        return false
      }
      if (this.application !== application) {
        return false
      }
      const currentTargets = notesToDelete.flatMap((note) => {
        const current = this.application.items.findItem<SNNote>(note.uuid)
        return current ? [current] : []
      })
      this.application.itemListController.selectNextItem()
      if (permanently) {
        const result = await this.deleteNotesPermanentlyFromDisk(currentTargets)
        this.reportBulkNoteFailure(result, 'common:deletePermanently', 'notes:trashActionDeleteOutcome')
        for (let i = 0; i < result.changed.length; i++) {
          achievements.increment(METRICS.itemsDeletedTotal)
        }
        void this.application.sync.sync()
        return result.changed.length > 0
      } else {
        const result = await this.changeNotes(currentTargets, (mutator) => {
          mutator.trashed = true
        })
        this.reportBulkNoteFailure(result, 'common:moveToTrash', 'notes:trashActionMoveOutcome')
        return result.changed.length > 0
      }
    }

    return false
  }

  togglePinSelectedNotes = () => {
    const notes = this.selectedNotes
    const pinned = notes.some((note) => note.pinned)

    if (!pinned) {
      this.setPinSelectedNotes(true)
    } else {
      this.setPinSelectedNotes(false)
    }
  }

  toggleStarSelectedNotes = () => {
    const notes = this.selectedNotes
    const starred = notes.some((note) => note.starred)

    if (!starred) {
      this.setStarSelectedNotes(true)
    } else {
      this.setStarSelectedNotes(false)
    }
  }

  setPinSelectedNotes(pinned: boolean): void {
    if (pinned) {
      // Achievements: count notes transitioning into the pinned state (web-local).
      const newlyPinned = this.selectedNotes.filter((note) => !note.pinned).length
      if (newlyPinned > 0) {
        achievements.increment(METRICS.notesPinnedTotal, newlyPinned)
      }
    }
    this.changeSelectedNotesAndReport(
      (mutator) => {
        mutator.pinned = pinned
      },
      pinned ? 'common:pin' : 'common:unpin',
    )
  }

  setStarSelectedNotes(starred: boolean): void {
    this.changeSelectedNotesAndReport(
      (mutator) => {
        mutator.starred = starred
      },
      starred ? 'common:star' : 'common:unstar',
    )
  }

  canEnableLocalOnlyForNotes(notes: SNNote[]): boolean {
    return notes.every((note) => note.localOnly || note.neverSynced)
  }

  /**
   * Marks/unmarks never-synced selected notes as local-only. A server copy cannot
   * be retracted merely by suppressing future uploads, so already-synced notes
   * fail closed instead of presenting a false "device only" guarantee.
   */
  async setLocalOnlySelectedNotes(localOnly: boolean): Promise<boolean> {
    const notes = this.selectedNotes
    if (localOnly && !this.canEnableLocalOnlyForNotes(notes)) {
      await alertDialog({ text: () => i18n.t('notes:noteActionLocalOnlyBlocked') })
      return false
    }

    const result = await this.changeNotes(notes, (mutator) => {
      mutator.localOnly = localOnly
    })
    this.reportBulkNoteFailure(result, localOnly ? 'notes:localOnly' : 'notes:noteActionResumeSync')
    return result.failed.length === 0
  }

  async toggleLocalOnlySelectedNotes(): Promise<void> {
    const notes = this.selectedNotes
    const anyLocalOnly = notes.some((note) => note.localOnly)
    await this.setLocalOnlySelectedNotes(!anyLocalOnly)
  }

  async setArchiveSelectedNotes(archived: boolean): Promise<void> {
    const notes = this.getSelectedNotesList()
    const actionKey = archived ? 'common:archive' : 'common:unarchive'

    if (notes.some((note) => note.locked)) {
      alertDialog({ text: () => i18n.t('notes:noteActionArchiveLocked', { action: i18n.t(actionKey) }) }).catch(
        console.error,
      )
      return
    }

    const result = await this.changeNotes(notes, (mutator) => {
      mutator.archived = archived
    })
    this.reportBulkNoteFailure(result, actionKey)

    runInAction(() => {
      this.application.itemListController.deselectAll()
      this.contextMenuOpen = false
    })
  }

  async toggleArchiveSelectedNotes(): Promise<void> {
    const notes = this.selectedNotes
    const archived = notes.some((note) => note.archived)

    if (!archived) {
      await this.setArchiveSelectedNotes(true)
    } else {
      await this.setArchiveSelectedNotes(false)
    }
  }

  async setProtectSelectedNotes(protect: boolean): Promise<void> {
    const selectedNotes = this.getSelectedNotesList()
    // Protect/unprotect dirties each note (mutator.protected). Re-hydrate any cold-loaded lite
    // notes first so the mutation is not refused for a note the user hasn't opened. Notes whose
    // body could not be read back are excluded and reported rather than attempted and lost.
    const { changed, failed } = await this.rehydrateLiteNotesForMutation(selectedNotes)
    this.reportBulkNoteFailure({ changed, failed }, protect ? 'common:protect' : 'common:unprotect')

    if (changed.length === 0) {
      return
    }

    if (protect) {
      await this.application.protections.protectNotes(changed)
      this.setShowProtectedWarning(true)
    } else {
      await this.application.protections.unprotectNotes(changed)
      this.setShowProtectedWarning(false)
    }

    void this.application.sync.sync()
  }

  unselectNotes(): void {
    this.application.itemListController.deselectAll()
  }

  async setNotePasscodeProtection(note: SNNote, enabled: boolean): Promise<void> {
    if (!this.application.hasPasscode()) {
      this.application.openPreferences('security')
      return
    }

    const { changed, failed } = await this.rehydrateLiteNotesForMutation([note])
    this.reportBulkNoteFailure({ changed, failed }, enabled ? 'common:protect' : 'common:unprotect')
    if (changed[0] && (await this.application.protections.setItemPasscodeProtection(changed[0], enabled))) {
      await this.application.sync.sync()
    }
  }

  getSpellcheckStateForNote(note: SNNote) {
    return note.spellcheck != undefined ? note.spellcheck : this._isGlobalSpellcheckEnabled.execute().getValue()
  }

  async toggleGlobalSpellcheckForNote(note: SNNote) {
    await this.changeNoteMetadata(note, (mutator) => {
      mutator.toggleSpellcheck()
    })
  }

  getEditorWidthForNote(note: SNNote) {
    return (
      note.editorWidth ??
      this.application.preferences.getLocalValue(
        LocalPrefKey.EditorLineWidth,
        PrefDefaults[LocalPrefKey.EditorLineWidth],
      )
    )
  }

  async setNoteEditorWidth(note: SNNote, editorWidth: EditorLineWidth) {
    await this.changeNoteMetadata(note, (mutator) => {
      mutator.editorWidth = editorWidth
    })
  }

  /**
   * Standard Red Notes: per-note custom appearance. Background/text colors are
   * persisted in the note's encrypted appData (no models/server change). Passing
   * `undefined` for a color clears that override and reverts to theme defaults.
   */
  async setNoteAppearanceColors(
    note: SNNote,
    colors: { backgroundColor?: string | undefined; textColor?: string | undefined },
  ) {
    await this.changeNoteMetadata(note, (mutator) => {
      if ('backgroundColor' in colors) {
        mutator.setAppDataItem(NoteCustomBackgroundColorKey, colors.backgroundColor)
      }
      if ('textColor' in colors) {
        mutator.setAppDataItem(NoteCustomTextColorKey, colors.textColor)
      }
    })
  }

  async patchNoteViewPreferences(
    note: SNNote,
    patch: Partial<import('@/View/editorViewPreferences').EditorViewPreferences>,
  ) {
    if (note.locked || this.application.sessions.isCurrentSessionReadOnly()) {
      throw new Error('This note is read only.')
    }
    const { NOTE_VIEW_KEY, noteViewOverrides, normalizeViewOverrides } = await import('@/View/editorViewPreferences')
    const result = await this.rehydrateLiteNotesForMutation([note])
    if (result.failed.length > 0) {
      throw new Error('The note must finish loading before its view can be saved.')
    }
    await this.application.mutator.changeItem<NoteMutator>(
      note,
      (mutator) => {
        const current = this.application.items.findItem<SNNote>(note.uuid) ?? note
        mutator.setAppDataItem(NOTE_VIEW_KEY, normalizeViewOverrides({ ...noteViewOverrides(current), ...patch }))
      },
      MutationType.NoUpdateUserTimestamps,
    )
    this.application.sync.sync().catch(console.error)
  }

  async resetNoteAppearance(note: SNNote) {
    await this.setNoteAppearanceColors(note, { backgroundColor: undefined, textColor: undefined })
  }

  /**
   * Standard Red Notes: per-note hero header (cover banner). The config is
   * persisted in the note's encrypted appData (no models/server change) so the
   * cover syncs E2E with the note. The image is a bounded, pre-compressed JPEG
   * data URL — see HeroHeader/heroHeader.ts for the appData-bloat tradeoff. Writes
   * never bypass the note's locked state (callers must guard / we guard here).
   */
  private async writeNoteHeroHeader(note: SNNote, hero: HeroHeader | undefined) {
    if (note.locked) {
      return
    }
    await this.changeNoteMetadata(note, (mutator) => {
      mutator.setAppDataItem(NoteHeroHeaderKey, hero)
    })
  }

  /**
   * Standard Red Notes (t111 §C): the note-covers feature gate, applied to the
   * ADDITIVE cover writers ONLY.
   *
   * Covers are opt-in and default off. While the gate is off nothing may CREATE
   * or GROW a cover — otherwise a feature the user has not enabled could still
   * add bytes to their synced, end-to-end-encrypted note payloads. But removal
   * is deliberately NOT gated (see `removeNoteHeroHeader`): a user must be able
   * to delete a cover that is currently hidden without first enabling a feature
   * they do not want.
   *
   * Read through the pinned literal key, never off the `PrefKey` enum object —
   * see ./../../HeroHeader/noteCoversPreference.ts for why.
   */
  private get noteCoversEnabled(): boolean {
    return readNoteCoversEnabled(this.application)
  }

  /** Set (or replace) the note's cover image from an already-bounded data URL. */
  async setNoteHeroImage(note: SNNote, imageDataUrl: string) {
    if (!this.noteCoversEnabled) {
      return
    }
    const normalized = normalizeHeroImageDataUrl(imageDataUrl)
    if (!normalized) {
      return
    }
    const current = getNoteHeroHeader(note)
    await this.writeNoteHeroHeader(note, {
      imageDataUrl: normalized,
      height: current?.height ?? clampHeroHeight(undefined),
      focalY: current?.focalY ?? clampHeroFocalY(undefined),
    })
  }

  /** Adjust the cover banner height (no-op when there is no cover). */
  async setNoteHeroHeight(note: SNNote, height: number) {
    if (!this.noteCoversEnabled) {
      return
    }
    const current = getNoteHeroHeader(note)
    if (!current) {
      return
    }
    await this.writeNoteHeroHeader(note, { ...current, height: clampHeroHeight(height) })
  }

  /** Reposition the cover's vertical focal point, 0..1 (no-op without a cover). */
  async setNoteHeroFocalY(note: SNNote, focalY: number) {
    if (!this.noteCoversEnabled) {
      return
    }
    const current = getNoteHeroHeader(note)
    if (!current) {
      return
    }
    await this.writeNoteHeroHeader(note, { ...current, focalY: clampHeroFocalY(focalY) })
  }

  /**
   * Remove the note's cover image (reverts to no-banner behavior).
   *
   * NEVER gated on the covers preference (t111 §C). Deleting a hidden cover is
   * exactly what the hidden-cover notice offers, and requiring the user to turn
   * the feature ON in order to get rid of one of its artifacts would be absurd.
   * The locked-note guard inside `writeNoteHeroHeader` still applies, which is
   * why the notice hides [Remove cover] on a locked / read-only note.
   */
  async removeNoteHeroHeader(note: SNNote) {
    await this.writeNoteHeroHeader(note, undefined)
  }

  /**
   * Standard Red Notes: per-note reminders. Reminders are persisted in the
   * note's encrypted appData (no models/server change) so they sync E2E with the
   * note and survive across devices. All writes go through `setAppDataItem` and
   * use the pure helpers in `Reminders/reminders` to compute the next array.
   */
  private async writeNoteReminders(note: SNNote, reminders: Reminder[]) {
    await this.changeNoteMetadata(note, (mutator) => {
      mutator.setAppDataItem(NoteRemindersKey, reminders.length > 0 ? reminders : undefined)
    })
  }

  /**
   * Add or replace a reminder on a note (matched by id).
   *
   * Standard Red Notes: when the user has server-side reminder DELIVERY enabled
   * (Preferences › Backups › Reminder delivery), the reminder is additionally
   * mirrored (published) to the server in PLAINTEXT so it can be sent over the
   * configured channel. Best-effort and fire-and-forget: the gate + publish
   * degrade silently when the feature is off, not opted in, or absent. This is
   * the single choke point every save path uses (SetReminderModal, the Assistant
   * reminder tool, and the recurring-reminder advance), so they are all covered.
   */
  async upsertNoteReminder(note: SNNote, reminder: Reminder) {
    const next = upsertReminderInList(getNoteReminders(note), reminder)
    await this.writeNoteReminders(note, next)
    void import('../../Reminders/reminderDelivery')
      .then(({ maybePublishReminderForDelivery }) => maybePublishReminderForDelivery(this.application, reminder))
      .catch(console.error)
  }

  /** Remove a single reminder (by id) from a note. Best-effort unpublish. */
  async removeNoteReminder(note: SNNote, reminderId: string) {
    const next = removeReminderFromList(getNoteReminders(note), reminderId)
    await this.writeNoteReminders(note, next)
    void import('../../Reminders/reminderDelivery')
      .then(({ maybeUnpublishReminderForDelivery }) => maybeUnpublishReminderForDelivery(this.application, reminderId))
      .catch(console.error)
  }

  /** Clear all reminders from a note. Best-effort unpublish of each. */
  async clearNoteReminders(note: SNNote) {
    const existingIds = getNoteReminders(note).map((reminder) => reminder.id)
    await this.writeNoteReminders(note, [])
    if (existingIds.length > 0) {
      void import('../../Reminders/reminderDelivery')
        .then(async ({ maybeUnpublishReminderForDelivery }) => {
          for (const id of existingIds) {
            await maybeUnpublishReminderForDelivery(this.application, id)
          }
        })
        .catch(console.error)
    }
  }

  /**
   * Standard Red Notes: per-note in-note bookmarks / markers (forum #3733).
   *
   * Persisted in the note's encrypted appData under the `bookmarks` key — the
   * EXACT mechanism used for `writeNoteReminders` above (and the hero header /
   * appearance helpers): `mutator.setAppDataItem` + `sync`. No models/server
   * change. Writing an empty list clears the key (mirrors writeNoteReminders).
   * Never bypasses a locked note.
   */
  private async writeNoteBookmarks(note: SNNote, bookmarks: Bookmark[]) {
    if (note.locked) {
      return
    }
    await this.changeNoteMetadata(note, (mutator) => {
      mutator.setAppDataItem(NoteBookmarksKey, bookmarks.length > 0 ? bookmarks : undefined)
    })
  }

  /** Add or replace a bookmark on a note (matched by id). */
  async upsertNoteBookmark(note: SNNote, bookmark: Bookmark) {
    const next = upsertBookmarkInList(getNoteBookmarks(note), bookmark)
    await this.writeNoteBookmarks(note, next)
  }

  /** Remove a single bookmark (by id) from a note. */
  async removeNoteBookmark(note: SNNote, bookmarkId: string) {
    const next = removeBookmarkFromList(getNoteBookmarks(note), bookmarkId)
    await this.writeNoteBookmarks(note, next)
  }

  /**
   * Patch a bookmark's editable fields (nickname/label, color, icon) by id — like
   * editing a tag. Passing `null` for color/icon clears it; `undefined` leaves it.
   */
  async updateNoteBookmark(
    note: SNNote,
    bookmarkId: string,
    patch: { label?: string; color?: string | null; icon?: string | null },
  ) {
    const next = updateBookmarkInList(getNoteBookmarks(note), bookmarkId, patch)
    await this.writeNoteBookmarks(note, next)
  }

  /**
   * Standard Red Notes: per-note comment thread (+ @mentions).
   *
   * Persisted in the note's encrypted appData under the `comments` key — the EXACT
   * mechanism used for bookmarks/reminders/hero above: `mutator.setAppDataItem` +
   * `sync`. Comment text therefore rides inside the note's E2E content; the server
   * (and the realtime relay) never see it. No models/server change. Writing an
   * empty list clears the key. Never bypasses a locked note.
   */
  private async writeNoteComments<Result>(
    note: SNNote,
    expectedIdentity: NoteEncryptionIdentity,
    update: (
      authoritative: SNNote,
      comments: NoteComment[],
      mutations: AuthenticatedNoteCommentMutationRecord[],
      clocks: NoteCommentActorClock[],
    ) =>
      | {
          comments: NoteComment[]
          mutations: AuthenticatedNoteCommentMutationRecord[]
          clocks: NoteCommentActorClock[]
          explicitlyRemovedIds?: string[]
          result: Result
        }
      | undefined,
  ): Promise<Result | undefined> {
    if (!this.isNoteCommentAccessAuthorized(note, expectedIdentity)) {
      return undefined
    }
    let result: Result | undefined
    let durableComments: NoteComment[] | undefined
    let durableMutableComments: NoteComment[] | undefined
    let durableMutations: NoteCommentMutationRecord[] | undefined
    let durableClocks: NoteCommentActorClock[] | undefined
    let durableWritePrepared = false
    let mutationWritten: boolean
    try {
      await this.application.mutator.changeItem<NoteMutator>(
        note,
        (mutator) => {
          // changeItem re-reads the item synchronously before invoking this
          // callback. Throwing the private sentinel aborts before getResult,
          // payload emission, dirtying, or sync when the origin session/key has
          // changed or the requested operation is a durable no-op.
          const authoritative = this.application.items.findItem<SNNote>(note.uuid)
          if (!authoritative || !this.isNoteCommentAccessAuthorized(authoritative, expectedIdentity)) {
            throw AbortCommentMutation
          }
          const boundedComments = getBoundedNoteComments(authoritative)
          const mutationState = readVerifiedCommentMutationState(this.application, note.uuid, authoritative)
          if (!boundedComments || !mutationState) {
            throw AbortCommentMutation
          }
          // Signed comments with invalid/untrusted proofs are quarantined: they
          // cannot influence a mutation, but they must remain in encrypted
          // storage. Trust can be temporarily unavailable while contacts or a
          // rotated key chain are still syncing; deleting those entries during
          // an unrelated mutation would make that transient state permanent.
          // Unsigned legacy comments remain readable but unauthenticated.
          const currentComments = commentsAllowedForPersistence(this.application, note.uuid, boundedComments)
          const next = update(authoritative, currentComments, mutationState.mutations, mutationState.clocks)
          const mutableIds = new Set(next?.comments.map((comment) => comment.id) ?? [])
          const quarantinedComments = boundedComments.filter(
            (comment) =>
              !currentComments.some((current) => current.id === comment.id) &&
              !mutableIds.has(comment.id) &&
              !next?.explicitlyRemovedIds?.includes(comment.id),
          )
          const nextComments = next ? [...quarantinedComments, ...next.comments] : undefined
          const compacted = next
            ? compactCommentMutationRecords(nextComments ?? [], next.mutations, next.clocks)
            : undefined
          const storedMutationCandidates = compacted
            ? [...mutationState.quarantinedMutations, ...compacted.mutations]
            : []
          const storedClockCandidates = compacted ? [...mutationState.quarantinedClocks, ...compacted.clocks] : []
          const storedCommentList = nextComments
            ? getBoundedNoteComments({
                getAppDomainValue: (key: unknown) => (key === NoteCommentsKey ? nextComments : undefined),
              } as unknown as SNNote)
            : undefined
          const storedMutationList = getBoundedNoteCommentMutationRecords({
            getAppDomainValue: (key: unknown) => {
              return key === NoteCommentMutationsKey ? storedMutationCandidates : undefined
            },
          } as unknown as SNNote)
          const storedClockList = getBoundedNoteCommentActorClocks({
            getAppDomainValue: (key: unknown) => {
              return key === NoteCommentActorClocksKey ? storedClockCandidates : undefined
            },
          } as unknown as SNNote)
          if (
            !next ||
            !nextComments ||
            !compacted ||
            !storedCommentList ||
            !storedMutationList ||
            !storedClockList ||
            storedCommentList.length !== nextComments.length ||
            storedMutationList.length !== storedMutationCandidates.length ||
            storedClockList.length !== storedClockCandidates.length ||
            !commentCollectionFitsBudgets(next.comments) ||
            !commentMutationRecordsFitBudgets(compacted.mutations) ||
            !commentActorClocksFitBudgets(compacted.clocks)
          ) {
            throw AbortCommentMutation
          }
          const comments = storedCommentList
          const storedComments = comments.length > 0 ? comments : undefined
          const storedMutations = storedMutationList.length > 0 ? storedMutationList : undefined
          const storedClocks = storedClockList.length > 0 ? storedClockList : undefined
          mutator.setAppDataItem(NoteCommentsKey, storedComments)
          // Signed event records protect each target while compact signed actor
          // floors reject events removed from the bounded ledger after reload.
          mutator.setAppDataItem(NoteCommentMutationsKey, storedMutations)
          mutator.setAppDataItem(NoteCommentActorClocksKey, storedClocks)
          durableComments = storedComments
          durableMutableComments = next.comments
          durableMutations = storedMutations
          durableClocks = storedClocks
          durableWritePrepared = true
          result = next.result
        },
        MutationType.NoUpdateUserTimestamps,
      )
      mutationWritten = durableWritePrepared
    } catch (error) {
      if (error === AbortCommentMutation) {
        return undefined
      }
      throw error
    }
    if (mutationWritten) {
      // The independent LocalOnly checkpoint below gates realtime relay, but a
      // failed checkpoint must not strand an already-emitted dirty mutation in
      // memory. Always schedule the ordinary policy-respecting upload after a
      // successful mutator write, regardless of proof/readback outcome.
      void this.application.sync.sync().catch(() => undefined)
    }
    const hasCurrentIdentity = () => {
      const current = this.application.items.findItem<SNNote>(note.uuid)
      return Boolean(current && this.isNoteCommentAccessAuthorized(current, expectedIdentity))
    }
    if (!durableWritePrepared || !hasCurrentIdentity()) {
      return undefined
    }
    try {
      // Realtime publication is an acknowledgement of durable local storage,
      // not merely an in-memory item-manager emit. SyncService can resolve after
      // storage failures, so independently read back and compare the exact
      // encrypted appData state before the caller is allowed to broadcast.
      await this.application.sync.sync({
        mode: SyncMode.LocalOnly,
        queueStrategy: SyncQueueStrategy.ForceSpawnNew,
        // This checkpoint owns local persistence; an unrelated network request
        // may itself be waiting for the comment relay that follows readback.
        awaitAll: false,
        isUserInitiated: true,
      })
      if (!hasCurrentIdentity()) {
        return undefined
      }
      const persisted = await this.application.sync.getFullContentPayload(note.uuid)
      if (
        !persisted ||
        persisted.uuid !== expectedIdentity.noteUuid ||
        isLitePayload(persisted) ||
        !hasCurrentIdentity()
      ) {
        return undefined
      }
      const content = persisted.content as Partial<NoteContent>
      const domain = content.appData?.[DefaultAppDomain]
      const persistedComments = domain?.[NoteCommentsKey]
      const persistedMutations = domain?.[NoteCommentMutationsKey]
      const persistedClocks = domain?.[NoteCommentActorClocksKey]
      if (
        (persisted.key_system_identifier ?? null) !== expectedIdentity.keySystemIdentifier ||
        (persisted.shared_vault_uuid ?? null) !== expectedIdentity.sharedVaultUuid ||
        JSON.stringify(persistedComments) !== JSON.stringify(durableComments) ||
        JSON.stringify(persistedMutations) !== JSON.stringify(durableMutations) ||
        JSON.stringify(persistedClocks) !== JSON.stringify(durableClocks)
      ) {
        return undefined
      }
      const mutableComments = durableMutableComments ?? []
      if (
        commentsAllowedForPersistence(this.application, note.uuid, mutableComments).length !== mutableComments.length
      ) {
        return undefined
      }
    } catch {
      return undefined
    }
    return result
  }

  private isNoteCommentAccessAuthorized(note: SNNote, expectedIdentity: NoteEncryptionIdentity): boolean {
    try {
      const vault = this.application.vaults.getItemVault(note)
      return (
        !note.locked &&
        !isLitePayload(note.payload) &&
        !this.application.sessions.isCurrentSessionReadOnly() &&
        !(vault?.isSharedVaultListing() && this.application.vaultUsers.isCurrentUserReadonlyVaultMember(vault)) &&
        this.application.isAuthorizedToRenderItem(note) &&
        matchesNoteEncryptionIdentity(this.application, expectedIdentity, note)
      )
    } catch {
      return false
    }
  }

  private createCommentMutation(
    note: SNNote,
    expectedIdentity: NoteEncryptionIdentity,
    expectedSigningPublicKey: string,
    current: AuthenticatedNoteCommentMutationRecord[],
    clocks: NoteCommentActorClock[],
    commentId: string,
    operation: NoteCommentMutationRecord['operation'],
    affectedCommentIds: string[],
    resolved?: boolean,
  ):
    | {
        event: AuthenticatedNoteCommentMutationRecord
        durable: AuthenticatedNoteCommentMutationRecord[]
        clocks: NoteCommentActorClock[]
      }
    | undefined {
    const actorUuid = this.application.sessions.getUser()?.uuid
    if (
      !actorUuid ||
      actorUuid !== expectedIdentity.userUuid ||
      !this.isNoteCommentAccessAuthorized(note, expectedIdentity)
    ) {
      return undefined
    }
    const actorClock = clocks.find((clock) => clock.actorUuid === actorUuid)
    // Stamps are compared across authors on each affected target. Advance past
    // observed target events, but keep unrelated remote clocks isolated: one
    // trusted peer exhausting its counter must not block every local comment.
    const observedTargets = current.filter((mutation) =>
      mutation.affectedCommentIds.some((id) => affectedCommentIds.includes(id)),
    )
    const counter =
      Math.max(actorClock?.highWater.stamp.counter ?? 0, ...observedTargets.map((mutation) => mutation.stamp.counter)) +
      1
    if (!Number.isSafeInteger(counter)) {
      return undefined
    }
    const stamp = { counter, actorUuid, eventId: generateCommentId() }
    const uniqueAffected = [...new Set(affectedCommentIds)]
    // Validate every identity even when a very large legitimate local removal
    // must fall back to durable sync instead of one realtime event.
    const identityProbe: UnsignedNoteCommentMutationRecord = {
      commentId,
      operation,
      stamp,
      affectedCommentIds: [commentId],
      ...(operation === 'resolve' ? { resolved } : {}),
    }
    if (!normalizeCommentMutationRecord(identityProbe)) {
      return undefined
    }
    const event = attestLocalCommentMutation(this.application, expectedIdentity, expectedSigningPublicKey, {
      commentId,
      operation,
      stamp,
      affectedCommentIds: uniqueAffected,
      ...(operation === 'resolve' ? { resolved } : {}),
    })
    if (!event) {
      return undefined
    }
    const proof = clockProofForAuthenticatedMutation(event)
    const nextClocks = clocks.filter((clock) => clock.actorUuid !== actorUuid)
    nextClocks.push({
      actorUuid,
      highWater: proof,
      ...(actorClock?.replayFloor ? { replayFloor: actorClock.replayFloor } : {}),
    })
    return { event, durable: [...current, event], clocks: nextClocks }
  }

  private enqueueCommentMutation<T>(
    noteUuid: string,
    expectedIdentity: NoteEncryptionIdentity,
    operation: () => Promise<T>,
  ): Promise<T> {
    let sessionQueues = this.commentMutationQueues.get(expectedIdentity.sessionUser)
    if (!sessionQueues) {
      sessionQueues = new Map<string, Promise<void>>()
      this.commentMutationQueues.set(expectedIdentity.sessionUser, sessionQueues)
    }
    const queueKey = `${expectedIdentity.sourceId}\u0000${noteUuid}`
    const previous = sessionQueues.get(queueKey) ?? Promise.resolve()
    const result = previous.catch(() => undefined).then(operation)
    const tail = result.then(
      () => undefined,
      () => undefined,
    )
    sessionQueues.set(queueKey, tail)
    void tail.finally(() => {
      if (sessionQueues?.get(queueKey) === tail) {
        sessionQueues.delete(queueKey)
      }
    })
    return result
  }

  /** Add or replace a comment on a note (matched by id). */
  async upsertNoteComment(
    note: SNNote,
    comment: NoteComment,
    expectedIdentity = resolveNoteEncryptionIdentity(this.application, note),
  ) {
    if (!expectedIdentity) {
      return undefined
    }
    const expectedSigningPublicKey = captureCommentSigningPublicKey(this.application, expectedIdentity)
    if (!expectedSigningPublicKey) {
      return undefined
    }
    return this.enqueueCommentMutation(note.uuid, expectedIdentity, async () => {
      const liveNote = this.application.items.findItem<SNNote>(note.uuid)
      const normalizedComment = normalizeComment(comment)
      if (
        !liveNote ||
        !normalizedComment ||
        normalizedComment.authorUuid !== expectedIdentity.userUuid ||
        !this.isNoteCommentAccessAuthorized(liveNote, expectedIdentity)
      ) {
        return undefined
      }
      return this.writeNoteComments(
        liveNote,
        expectedIdentity,
        (authoritative, currentComments, currentMutations, clocks) => {
          const signedComment = attestLocalComment(
            this.application,
            expectedIdentity,
            expectedSigningPublicKey,
            normalizedComment,
          )
          if (!signedComment || !this.isNoteCommentAccessAuthorized(authoritative, expectedIdentity)) {
            return undefined
          }
          const mutation = this.createCommentMutation(
            authoritative,
            expectedIdentity,
            expectedSigningPublicKey,
            currentMutations,
            clocks,
            signedComment.id,
            'upsert',
            [signedComment.id],
          )
          if (!mutation?.event) {
            return undefined
          }
          return {
            comments: upsertCommentInList(currentComments, signedComment),
            mutations: mutation.durable,
            clocks: mutation.clocks,
            result: { comment: signedComment, mutation: mutation.event },
          }
        },
      )
    })
  }

  /** Remove a comment (and its replies) from a note by id. */
  async removeNoteComment(
    note: SNNote,
    commentId: string,
    expectedIdentity = resolveNoteEncryptionIdentity(this.application, note),
  ) {
    if (!expectedIdentity) {
      return undefined
    }
    const expectedSigningPublicKey = captureCommentSigningPublicKey(this.application, expectedIdentity)
    if (!expectedSigningPublicKey) {
      return undefined
    }
    return this.enqueueCommentMutation(note.uuid, expectedIdentity, async () => {
      const liveNote = this.application.items.findItem<SNNote>(note.uuid)
      if (!liveNote || !this.isNoteCommentAccessAuthorized(liveNote, expectedIdentity)) {
        return undefined
      }
      return this.writeNoteComments(
        liveNote,
        expectedIdentity,
        (authoritative, currentComments, currentMutations, clocks) => {
          const target = currentComments.find((comment) => comment.id === commentId)
          const targetVerification = target ? verifyCommentAuthorship(this.application, note.uuid, target) : undefined
          if (
            targetVerification?.status !== 'verified' ||
            targetVerification.comment.authorUuid !== expectedIdentity.userUuid
          ) {
            return undefined
          }
          const affectedCommentIds = currentComments
            .filter((comment) => comment.id === commentId || comment.parentId === commentId)
            .map((comment) => comment.id)
          if (!affectedCommentIds.includes(commentId)) {
            affectedCommentIds.push(commentId)
          }
          const mutation = this.createCommentMutation(
            authoritative,
            expectedIdentity,
            expectedSigningPublicKey,
            currentMutations,
            clocks,
            commentId,
            'remove',
            affectedCommentIds,
          )
          if (!mutation?.event) {
            return undefined
          }
          return {
            comments: removeCommentFromList(currentComments, commentId),
            mutations: mutation.durable,
            clocks: mutation.clocks,
            result: mutation.event,
          }
        },
      )
    })
  }

  /** Purge in one local checkpoint. Other authors' replies survive a personal purge. */
  async purgeNoteComments(
    note: SNNote,
    scope: 'mine' | 'all',
    expectedIdentity = resolveNoteEncryptionIdentity(this.application, note),
  ) {
    if (!expectedIdentity || (scope !== 'mine' && scope !== 'all')) {
      throw new Error('Comments are unavailable for this session.')
    }
    const signingKey = captureCommentSigningPublicKey(this.application, expectedIdentity)
    if (!signingKey) {
      throw new Error('Comment signing is unavailable.')
    }
    const result = await this.enqueueCommentMutation(note.uuid, expectedIdentity, async () => {
      const liveNote = this.application.items.findItem<SNNote>(note.uuid)
      if (!liveNote || !this.isNoteCommentAccessAuthorized(liveNote, expectedIdentity)) {
        return undefined
      }
      return this.writeNoteComments(liveNote, expectedIdentity, (authoritative, comments, mutations, clocks) => {
        if (scope === 'all' && !canPurgeAllNoteComments(this.application, authoritative)) {
          return undefined
        }
        const targets =
          scope === 'all'
            ? getBoundedNoteComments(authoritative)
            : comments.filter(
                (comment) =>
                  comment.authorUuid === expectedIdentity.userUuid &&
                  verifyCommentAuthorship(this.application, note.uuid, comment).status === 'verified',
              )
        if (!targets) {
          return undefined
        }
        let nextMutations = mutations
        let nextClocks = clocks
        const events: { commentId: string; mutation: NoteCommentMutationRecord }[] = []
        for (const target of targets) {
          const created = this.createCommentMutation(
            authoritative,
            expectedIdentity,
            signingKey,
            nextMutations,
            nextClocks,
            target.id,
            'remove',
            [target.id],
          )
          if (!created?.event) {
            return undefined
          }
          nextMutations = created.durable
          nextClocks = created.clocks
          events.push({ commentId: target.id, mutation: created.event })
        }
        const removedIds = targets.map((comment) => comment.id)
        return {
          comments: comments.filter((comment) => !removedIds.includes(comment.id)),
          explicitlyRemovedIds: scope === 'all' ? removedIds : [],
          mutations: nextMutations,
          clocks: nextClocks,
          result: events,
        }
      })
    })
    if (!result) {
      throw new Error('The comment purge could not be saved. Check note access and try again.')
    }
    return result
  }

  /** Set/clear the resolved flag on a comment by id. */
  async setNoteCommentResolved(
    note: SNNote,
    commentId: string,
    resolved: boolean,
    expectedIdentity = resolveNoteEncryptionIdentity(this.application, note),
  ) {
    if (!expectedIdentity) {
      return undefined
    }
    const expectedSigningPublicKey = captureCommentSigningPublicKey(this.application, expectedIdentity)
    if (!expectedSigningPublicKey) {
      return undefined
    }
    return this.enqueueCommentMutation(note.uuid, expectedIdentity, async () => {
      const liveNote = this.application.items.findItem<SNNote>(note.uuid)
      if (!liveNote || !this.isNoteCommentAccessAuthorized(liveNote, expectedIdentity)) {
        return undefined
      }
      return this.writeNoteComments(
        liveNote,
        expectedIdentity,
        (authoritative, currentComments, currentMutations, clocks) => {
          if (!currentComments.some((comment) => comment.id === commentId)) {
            return undefined
          }
          const mutation = this.createCommentMutation(
            authoritative,
            expectedIdentity,
            expectedSigningPublicKey,
            currentMutations,
            clocks,
            commentId,
            'resolve',
            [commentId],
            resolved,
          )
          if (!mutation?.event) {
            return undefined
          }
          const nextComments = setCommentResolvedInList(currentComments, commentId, resolved)
          const resultingComment = nextComments.find((comment) => comment.id === commentId)
          if (!resultingComment) {
            return undefined
          }
          return {
            comments: nextComments,
            mutations: mutation.durable,
            clocks: mutation.clocks,
            result: { mutation: mutation.event, comment: resultingComment },
          }
        },
      )
    })
  }

  /** Persist an authenticated relay mutation without echoing it back to the relay. */
  async applyRemoteCommentMutation(
    noteUuid: string,
    event:
      | { operation: 'upsert'; comment: NoteComment; mutation: NoteCommentMutationRecord }
      | { operation: 'remove'; commentId: string; mutation: NoteCommentMutationRecord }
      | { operation: 'resolve'; commentId: string; resolved: boolean; mutation: NoteCommentMutationRecord },
    expectedIdentity = (() => {
      const current = this.application.items.findItem<SNNote>(noteUuid)
      return current ? resolveNoteEncryptionIdentity(this.application, current) : undefined
    })(),
  ): Promise<boolean> {
    if (!expectedIdentity) {
      return false
    }
    return this.enqueueCommentMutation(noteUuid, expectedIdentity, async () => {
      const note = this.application.items.findItem<SNNote>(noteUuid)
      const mutationVerification = verifyCommentMutationAuthorship(this.application, noteUuid, event.mutation)
      const mutation = mutationVerification.status === 'verified' ? mutationVerification.mutation : undefined
      if (
        !note ||
        !this.isNoteCommentAccessAuthorized(note, expectedIdentity) ||
        !mutation ||
        mutation.operation !== event.operation
      ) {
        return false
      }
      if (
        (event.operation === 'upsert' && mutation.commentId !== event.comment.id) ||
        (event.operation !== 'upsert' && mutation.commentId !== event.commentId) ||
        (event.operation === 'resolve' && mutation.resolved !== event.resolved)
      ) {
        return false
      }
      const verifiedComment =
        event.operation === 'upsert' ? verifyCommentAuthorship(this.application, noteUuid, event.comment) : undefined
      const normalizedComment = verifiedComment?.status === 'verified' ? verifiedComment.comment : undefined
      if (
        event.operation === 'upsert' &&
        (!normalizedComment ||
          mutation.affectedCommentIds.length !== 1 ||
          mutation.stamp.actorUuid !== normalizedComment.authorUuid)
      ) {
        return false
      }
      if (event.operation === 'resolve' && mutation.affectedCommentIds.length !== 1) {
        return false
      }
      const wrote = await this.writeNoteComments(
        note,
        expectedIdentity,
        (authoritative, currentComments, currentMutations, clocks) => {
          if (
            normalizedComment &&
            verifyCommentAuthorship(this.application, noteUuid, normalizedComment).status !== 'verified'
          ) {
            return undefined
          }
          if (verifyCommentMutationAuthorship(this.application, noteUuid, mutation).status !== 'verified') {
            return undefined
          }
          if (event.operation === 'remove') {
            const ownerRemoval = noteCommentOwner(this.application, authoritative) === mutation.stamp.actorUuid
            const candidates = ownerRemoval ? (getBoundedNoteComments(authoritative) ?? []) : currentComments
            const target = candidates.find((comment) => comment.id === event.commentId)
            const targetVerification = target ? verifyCommentAuthorship(this.application, noteUuid, target) : undefined
            const expectedAffectedIds = candidates
              .filter((comment) => comment.id === event.commentId || comment.parentId === event.commentId)
              .map((comment) => comment.id)
            if (
              !target ||
              (!ownerRemoval &&
                (targetVerification?.status !== 'verified' ||
                  targetVerification.comment.authorUuid !== mutation.stamp.actorUuid)) ||
              (!(mutation.affectedCommentIds.length === 1 && mutation.affectedCommentIds[0] === target.id) &&
                (expectedAffectedIds.length !== mutation.affectedCommentIds.length ||
                  expectedAffectedIds.some((commentId) => !mutation.affectedCommentIds.includes(commentId))))
            ) {
              return undefined
            }
          }
          const actorClock = clocks.find((clock) => clock.actorUuid === mutation.stamp.actorUuid)
          if (
            actorClock?.replayFloor &&
            compareCommentMutationStamps(mutation.stamp, actorClock.replayFloor.stamp) <= 0
          ) {
            return undefined
          }
          const sameStamp = currentMutations.find(
            (record) =>
              record.stamp.actorUuid === mutation.stamp.actorUuid &&
              record.stamp.counter === mutation.stamp.counter &&
              record.stamp.eventId === mutation.stamp.eventId,
          )
          if (sameStamp) {
            return undefined
          }
          for (const affectedCommentId of mutation.affectedCommentIds) {
            const current = currentMutations
              .filter((record) => record.affectedCommentIds.includes(affectedCommentId))
              .sort((left, right) => compareCommentMutationStamps(right.stamp, left.stamp))[0]
            if (current && compareCommentMutationStamps(mutation.stamp, current.stamp) <= 0) {
              return undefined
            }
          }
          const affectedIds = new Set(mutation.affectedCommentIds)
          const nextComments = normalizedComment
            ? upsertCommentInList(currentComments, normalizedComment)
            : event.operation === 'resolve'
              ? setCommentResolvedInList(currentComments, event.commentId, event.resolved)
              : currentComments.filter((comment) => !affectedIds.has(comment.id))
          if (event.operation === 'resolve' && !currentComments.some((comment) => comment.id === event.commentId)) {
            return undefined
          }
          const proof = clockProofForAuthenticatedMutation(mutation)
          const nextHighWater =
            actorClock && compareCommentMutationStamps(actorClock.highWater.stamp, mutation.stamp) >= 0
              ? actorClock.highWater
              : proof
          const nextClocks = clocks.filter((clock) => clock.actorUuid !== mutation.stamp.actorUuid)
          nextClocks.push({
            actorUuid: mutation.stamp.actorUuid,
            highWater: nextHighWater,
            ...(actorClock?.replayFloor ? { replayFloor: actorClock.replayFloor } : {}),
          })
          return {
            comments: nextComments,
            explicitlyRemovedIds: event.operation === 'remove' ? mutation.affectedCommentIds : [],
            mutations: [...currentMutations, mutation],
            clocks: nextClocks,
            result: true,
          }
        },
      )
      return wrote === true
    })
  }

  /** Mark a reminder (by id) as notified so the checker won't re-fire it. */
  async markNoteReminderNotified(note: SNNote, reminderId: string) {
    const next = markReminderNotifiedInList(getNoteReminders(note), reminderId)
    await this.writeNoteReminders(note, next)
  }

  /**
   * Standard Red Notes: after a reminder fires, settle its state.
   *
   *  - One-shot reminder: mark it `notified` (unchanged legacy behavior).
   *  - Recurring reminder: advance `dueAt` to the next future occurrence (looping
   *    forward past any intervals missed while offline) and clear `notified` so it
   *    re-arms. If "email me" is on, the next occurrence is re-registered with the
   *    server (best-effort) since the server-side email reminder is single-shot —
   *    we delete the previous server record and create a new one for the new time.
   *
   * Returns the resulting reminder (after advance) so callers can act on it; for a
   * one-shot it returns the input unchanged.
   */
  async settleFiredReminder(note: SNNote, reminderId: string, now: number): Promise<Reminder | undefined> {
    const current = getNoteReminders(note).find((reminder) => reminder.id === reminderId)
    if (!current) {
      return undefined
    }

    if (!isRecurring(current)) {
      await this.markNoteReminderNotified(note, reminderId)
      return current
    }

    const advanced = advanceRecurringReminder(current, now)

    // Re-register the next email occurrence (best-effort). The server email
    // reminder is single-shot, so on each advance we cancel the prior record and
    // create one for the new dueAt. Failures are swallowed: the in-app reminder
    // still advances; only the email for the next cycle may be missed.
    if (current.emailReminderId) {
      try {
        const { deleteEmailReminder, createEmailReminder } = await import('../../Reminders/emailReminders')
        await deleteEmailReminder(this.application, current.emailReminderId)
        const emailText = advanced.message?.trim() || i18n.t('settings:noteReminderTitle')
        const newId = await createEmailReminder(this.application, advanced.dueAt, emailText)
        advanced.emailReminderId = newId ?? undefined
      } catch (error) {
        console.error(error)
        advanced.emailReminderId = undefined
      }
    }

    await this.upsertNoteReminder(note, advanced)
    return advanced
  }

  async addTagToSelectedNotes(tag: SNTag): Promise<void> {
    const selectedNotes = this.getSelectedNotesList()
    await Promise.all(
      selectedNotes.map(async (note) => {
        await this.application.mutator.addTagToNote(note, tag, this.shouldLinkToParentFolders)
      }),
    )
    this.application.sync.sync().catch(console.error)
  }

  async removeTagFromSelectedNotes(tag: SNTag): Promise<void> {
    const selectedNotes = this.getSelectedNotesList()
    await this.application.mutator.changeItem(tag, (mutator) => {
      for (const note of selectedNotes) {
        mutator.removeItemAsRelationship(note)
      }
    })
    this.application.sync.sync().catch(console.error)
  }

  isTagInSelectedNotes(tag: SNTag): boolean {
    const selectedNotes = this.getSelectedNotesList()
    return selectedNotes.every((note) =>
      this._getItemTags
        .execute(note)
        .getValue()
        .find((noteTag) => noteTag.uuid === tag.uuid),
    )
  }

  setShowProtectedWarning(show: boolean): void {
    this.showProtectedWarning = show
  }

  async emptyTrash(): Promise<void> {
    const count = this.trashedNotesCount
    if (
      await confirmDialog({
        text: () => i18n.t('notes:trashActionEmptyConfirm', { count }),
        confirmButtonStyle: 'danger',
      })
    ) {
      await this.application.mutator.emptyTrash()
      achievements.increment(METRICS.trashEmptied)
      this.application.sync.sync().catch(console.error)
    }
  }

  private getSelectedNotesList(): SNNote[] {
    return Object.values(this.selectedNotes)
  }

  async createNoteWithContent(
    editorIdentifier: string,
    title: string,
    text: string,
    references: ContentReference[] = [],
  ): Promise<SNNote> {
    const noteType = noteTypeForEditorIdentifier(editorIdentifier)
    const selectedTag = this.application.navigationController.selected
    const templateNote = this.application.items.createTemplateItem<NoteContent, SNNote>(ContentType.TYPES.Note, {
      title,
      text,
      references,
      noteType,
      editorIdentifier,
    })
    const note = await this.application.mutator.insertItem<SNNote>(templateNote)
    if (selectedTag instanceof SNTag) {
      const shouldAddTagHierarchy = this.application.preferences.getValue(PrefKey.NoteAddToParentFolders, true)
      await this.application.mutator.addTagToNote(templateNote, selectedTag, shouldAddTagHierarchy)
    }
    return note
  }

  /**
   * Computes the parts a note would split into, without creating anything.
   * Useful for showing a live preview count in the split dialog.
   */
  previewSplitNote(note: SNNote, options: Omit<SplitNoteOptions, 'noteType'>): NotePart[] {
    return splitNoteContent(note.text ?? '', { ...options, noteType: note.noteType })
  }

  /**
   * Standard Red Notes: split a single note into multiple separate notes.
   *
   * The text is split via {@link splitNoteContent} (by headings, horizontal
   * rule, or a custom delimiter). Each part becomes a new PLAIN-text note
   * created through the real insert+tag path. For Super notes we split the
   * extracted plaintext (Lexical JSON can't be cleanly split here), so the
   * resulting parts are plain notes — the dialog warns the user about this.
   *
   * Options:
   *  - inheritTags: apply the original note's tags to each new part.
   *  - keepOriginal: keep the original as-is; when false the original is moved
   *    to TRASH (never hard-deleted).
   *  - linkParts: link each created part to the next (and to the original).
   *
   * Returns the created notes (empty if there was nothing to split on), and
   * selects/opens the first new note.
   */
  async splitNote(
    note: SNNote,
    options: Omit<SplitNoteOptions, 'noteType'> & {
      inheritTags: boolean
      keepOriginal: boolean
      linkParts: boolean
    },
  ): Promise<SNNote[]> {
    const parts = this.previewSplitNote(note, {
      mode: options.mode,
      delimiter: options.delimiter,
      fallbackTitle: (count) => i18n.t('notes:splitNoteFallbackTitle', { count }),
    })

    if (parts.length < 2) {
      addLocalizedToast({ type: ToastType.Regular }, () => ({
        message: i18n.t('notes:splitNoteNoMatch'),
      }))
      return []
    }

    const originalTags = options.inheritTags ? this.application.items.getSortedTagsForItem(note) : []
    const shouldLinkToParentFolders = this.application.preferences.getValue(PrefKey.NoteAddToParentFolders, true)

    const createdNotes: SNNote[] = []
    for (const part of parts) {
      const templateNote = this.application.items.createTemplateItem<NoteContent, SNNote>(ContentType.TYPES.Note, {
        title: part.title,
        text: part.content,
        references: [],
        noteType: NoteType.Plain,
        editorIdentifier: NativeFeatureIdentifier.TYPES.PlainEditor,
      })
      const createdNote = await this.application.mutator.insertItem<SNNote>(templateNote)

      for (const tag of originalTags) {
        await this.application.mutator.addTagToNote(createdNote, tag, shouldLinkToParentFolders)
      }

      createdNotes.push(createdNote)
    }

    if (options.linkParts) {
      // Link the original to the first part, then chain the parts together.
      try {
        if (options.keepOriginal && createdNotes[0]) {
          await this.application.mutator.linkNoteToNote(note, createdNotes[0])
        }
        for (let i = 0; i < createdNotes.length - 1; i++) {
          await this.application.mutator.linkNoteToNote(createdNotes[i], createdNotes[i + 1])
        }
      } catch (error) {
        console.error(error)
      }
    }

    if (!options.keepOriginal) {
      await this.application.mutator.changeItem<NoteMutator>(note, (mutator) => {
        mutator.trashed = true
      })
    }

    void this.application.sync.sync()

    const firstNote = createdNotes[0]
    if (firstNote) {
      this.application.itemListController.selectUuids([firstNote.uuid], true).catch(console.error)
    }

    addLocalizedToast({ type: ToastType.Success }, () => ({
      message: i18n.t('notes:splitNoteComplete', { count: createdNotes.length }),
    }))

    return createdNotes
  }

  showSuperExportModal = () => {
    this.shouldShowSuperExportModal = true
  }
  closeSuperExportModal = () => {
    this.shouldShowSuperExportModal = false
  }

  // gets attribute info about the given notes in a single loop
  getNotesInfo = (notes: SNNote[]) => {
    let pinned = false,
      unpinned = false,
      starred = false,
      unstarred = false,
      trashed = false,
      notTrashed = false,
      archived = false,
      unarchived = false,
      hiddenPreviews = 0,
      unhiddenPreviews = 0,
      locked = 0,
      unlocked = 0,
      protecteds = 0,
      unprotected = 0,
      localOnlyCount = 0,
      syncedCount = 0

    for (let i = 0; i < notes.length; i++) {
      const note = notes[i]
      if (!note) {
        continue
      }
      if (note.pinned) {
        pinned = true
      } else {
        unpinned = true
      }
      if (note.starred) {
        starred = true
      } else {
        unstarred = true
      }
      if (note.trashed) {
        trashed = true
      } else {
        notTrashed = true
      }
      if (note.archived) {
        archived = true
      } else {
        unarchived = true
      }
      if (note.hidePreview) {
        hiddenPreviews++
      } else {
        unhiddenPreviews++
      }
      if (note.locked) {
        locked++
      } else {
        unlocked++
      }
      if (note.protected) {
        protecteds++
      } else {
        unprotected++
      }
      if (note.localOnly) {
        localOnlyCount++
      } else {
        syncedCount++
      }
    }

    return {
      pinned,
      unpinned,
      starred,
      unstarred,
      trashed,
      notTrashed,
      archived,
      unarchived,
      hidePreviews: hiddenPreviews > unhiddenPreviews,
      locked: locked > unlocked,
      protect: protecteds > unprotected,
      localOnly: localOnlyCount > syncedCount,
    }
  }

  downloadSelectedNotes = () => this.downloadNotes(this.selectedNotes)

  quickExportPdf = async (note: SNNote) => {
    if (note.noteType !== NoteType.Super) {
      return this.downloadNotes([note], true)
    }
    if (!this.application.isAuthorizedToRenderItem(note)) {
      return
    }
    const t = i18n.getFixedT(null, 'editor')
    try {
      const text = await getFullNoteText(this.application.sync, note)
      const stillCurrent = () =>
        this.application.items.findItem(note.uuid) === note && this.application.isAuthorizedToRenderItem(note)
      if (!stillCurrent()) {
        return
      }
      const layout = loadNoteLayout(note.uuid)
      const result = exportPreflight(text, layout, 'pdf')
      if (!text && isLiteNote(note)) {
        result.blockers.push('exportPreflightBodyUnavailable')
      }
      if (result.blockers.length) {
        await alertDialog({
          text: () => result.blockers.map((key) => t(key)).join('\n'),
          title: () => t('exportPreflight'),
        })
        return
      }
      if (
        result.warnings.length &&
        !(await confirmDialog({
          text: () => result.warnings.map((key) => t(key)).join('\n'),
          title: () => t('exportPreflight'),
        }))
      ) {
        return
      }
      if (!stillCurrent()) {
        await alertDialog({ text: () => t('exportPreflightRetry'), title: () => t('exportPreflight') })
        return
      }
      await this.downloadNotes([note], true, text)
    } catch (error) {
      console.error(error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('editor:exportPreflightBodyUnavailable') }))
    }
  }

  private async downloadNotes(notes: SNNote[], quickPdf = false, editorSnapshot?: string): Promise<void> {
    if (notes.length === 0) {
      return
    }
    const toast = addLocalizedToast({ type: ToastType.Progress }, () => ({
      message: quickPdf
        ? i18n.t('editor:exportPdfProgress')
        : i18n.t('editor:exportNotesProgress', { total: notes.length }),
    }))
    try {
      const result = quickPdf
        ? await createQuickPdfExport(this.application, notes[0], editorSnapshot)
        : await createNoteExport(this.application, notes)
      if (!result) {
        return
      }
      const { blob, fileName } = result
      await downloadOrShareBlobBasedOnPlatform({
        archiveService: this.application.archiveService,
        platform: this.application.platform,
        mobileDevice: this.application.mobileDevice,
        blob: blob,
        filename: fileName,
        isNativeMobileWeb: this.application.isNativeMobileWeb(),
      })
    } catch (error) {
      console.error(error)
      const key =
        error instanceof PageGeometryError || error instanceof ExportTimeoutError ? error.key : 'exportNotesFailed'
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t(`editor:${key}`) }))
    } finally {
      dismissToast(toast)
    }
  }

  exportSelectedNotes = () => {
    const notes = this.selectedNotes
    const hasSuperNote = notes.some((note) => note.noteType === NoteType.Super)

    if (hasSuperNote) {
      this.showSuperExportModal()
      return
    }

    this.downloadSelectedNotes().catch(console.error)
  }

  duplicateSelectedNotes = async () => {
    const notes = this.selectedNotes
    await Promise.all(
      notes.map((note) =>
        this.application.mutator
          .duplicateItem(note)
          .then((duplicated) =>
            addLocalizedToast({ type: ToastType.Regular, autoClose: true }, () => ({
              message: i18n.t('notes:noteActionDuplicateComplete', { title: duplicated.title }),
              actions: [
                {
                  label: i18n.t('common:open'),
                  handler: (toastId: string) => {
                    this.application.itemListController.selectUuids([duplicated.uuid], true).catch(console.error)
                    dismissToast(toastId)
                  },
                },
              ],
            })),
          )
          .catch(console.error),
      ),
    )
    void this.application.sync.sync()
  }

  /* ------------------------------------------------------------------------ */
  /* Templates (Standard Red Notes)                                           */
  /* ------------------------------------------------------------------------ */

  /** Whether a note is flagged as a reusable template. */
  noteIsTemplate(note: SNNote): boolean {
    return noteIsTemplate(note)
  }

  /**
   * Flag (or unflag) a note as a reusable template. The flag is stored in the
   * note's encrypted appData (mirrors the bookmark/reminder/appearance helpers):
   * `mutator.setAppDataItem` + `sync`. No models/server change. Writing `false`
   * clears the key. Never bypasses a locked note.
   */
  async setNoteIsTemplate(note: SNNote, isTemplate: boolean) {
    if (note.locked) {
      return
    }
    await this.changeNoteMetadata(note, (mutator) => {
      mutator.setAppDataItem(NoteIsTemplateKey, isTemplate ? true : undefined)
    })
  }

  /**
   * Create a brand new, INDEPENDENT note from a template note. The new note copies
   * the template's text + editor type (via `duplicateItem`, which preserves the
   * note's editorIdentifier/noteType and appData) but is explicitly NOT itself a
   * template (the template flag is cleared on the copy). The copy is opened.
   */
  async createNoteFromTemplate(template: SNNote): Promise<SNNote | undefined> {
    const duplicated = (await this.application.mutator.duplicateItem(template)) as SNNote
    if (!duplicated) {
      return undefined
    }
    // The copy must be a normal note, not another template.
    await this.setNoteIsTemplate(duplicated, false)
    await this.application.itemListController.selectUuids([duplicated.uuid], true)
    void this.application.sync.sync()
    return duplicated
  }
}
