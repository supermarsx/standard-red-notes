import { RevisionType } from '@/Components/RevisionHistoryModal/RevisionType'
import { writeCollaborationRevisionStamp } from '@/Components/SuperEditor/Collaboration/CollaborationRevisionStamp'
import { sortRevisionListIntoGroups } from '@/Components/RevisionHistoryModal/utils'
import englishReviewCopy from '@/Internationalization/Resources/en/reviewRibbon'
import { confirmDialog, type WebAlertService } from '@standardrednotes/ui-services'
import i18n from 'i18next'
import {
  Action,
  ActionVerb,
  ActionsService,
  ButtonType,
  ChangeAndSaveItem,
  DeleteRevision,
  GetRevision,
  HistoryEntry,
  HistoryServiceInterface,
  ItemManagerInterface,
  ListRevisions,
  MutatorClientInterface,
  NoteContent,
  NoteHistoryEntry,
  PayloadEmitSource,
  ProtectionsClientInterface,
  RevisionMetadata,
  SNNote,
  SyncServiceInterface,
} from '@standardrednotes/snjs'
import { makeObservable, observable, action } from 'mobx'
import {
  RemoteHistory,
  SessionHistory,
  LegacyHistory,
  SelectedRevision,
  SelectedEntry,
  RevisionContentState,
} from './Types'
import { ItemListController } from '../ItemList/ItemListController'

function revisionMessage(key: keyof typeof englishReviewCopy, title?: string): string {
  if (i18n.isInitialized) {
    return i18n.t(`notes:${key}`, { title })
  }
  const message = englishReviewCopy[key]
  return title === undefined ? message : message.replace('{{title}}', () => title)
}

export class NoteHistoryController {
  private deallocated = false
  private lifecycleGeneration = 0
  private revisionSelection = 0
  private comparisonRequest = 0

  remoteHistory: RemoteHistory = []
  isFetchingRemoteHistory = false
  sessionHistory: SessionHistory = []
  legacyHistory: LegacyHistory = []

  selectedRevision: SelectedRevision = undefined
  selectedEntry: SelectedEntry = undefined

  /** When true, the content pane renders a diff instead of a single revision. */
  isComparing = false
  /** What the selected revision is diffed against in compare mode. */
  compareTarget: 'current' | 'previous' = 'current'
  isLoadingComparison = false

  contentState = RevisionContentState.Idle

  currentTab = RevisionType.Remote

  constructor(
    private note: SNNote | undefined,
    private itemListController: ItemListController,
    private items: ItemManagerInterface,
    private mutator: MutatorClientInterface,
    private sync: SyncServiceInterface,
    private actions: ActionsService,
    private history: HistoryServiceInterface,
    private alerts: Pick<WebAlertService, 'alert' | 'confirm'>,
    private _getRevision: GetRevision,
    private _listRevisions: ListRevisions,
    private _deleteRevision: DeleteRevision,
    private _changeAndSaveItem: ChangeAndSaveItem,
    private protections?: ProtectionsClientInterface,
    private readonly startComparing = false,
  ) {
    this.isComparing = startComparing
    makeObservable<this, 'setIsLoadingComparison'>(this, {
      selectedRevision: observable,
      setSelectedRevision: action,

      selectedEntry: observable,
      setSelectedEntry: action,

      isComparing: observable,
      setIsComparing: action,
      compareTarget: observable,
      setCompareTarget: action,
      comparisonContent: observable,
      setComparisonContent: action,
      isLoadingComparison: observable,
      setIsLoadingComparison: action,

      remoteHistory: observable,
      setRemoteHistory: action,
      isFetchingRemoteHistory: observable,
      setIsFetchingRemoteHistory: action,

      sessionHistory: observable,
      setSessionHistory: action,

      legacyHistory: observable,
      setLegacyHistory: action,

      resetHistoryState: action,

      currentTab: observable,
      selectTab: action,

      contentState: observable,
      setContentState: action,

      deinit: action,
    })

    void this.fetchAllHistory()
  }

  deinit = () => {
    if (this.deallocated) {
      return
    }

    this.deallocated = true
    this.lifecycleGeneration += 1
    this.remoteHistory = []
    this.sessionHistory = []
    this.legacyHistory = []
    this.selectedRevision = undefined
    this.selectedEntry = undefined
    this.comparisonContent = undefined
    this.isComparing = false
    this.isLoadingComparison = false
    this.compareTarget = 'current'
    this.contentState = RevisionContentState.Idle
    this.isFetchingRemoteHistory = false
    ;(this.note as unknown) = undefined
  }

  private isLifecycleCurrent(generation: number): boolean {
    return !this.deallocated && generation === this.lifecycleGeneration
  }

  setSelectedRevision = (revision: SelectedRevision) => {
    if (this.deallocated) {
      return
    }
    this.selectedRevision = revision
    if (this.isComparing) {
      void this.refreshComparisonContent()
    }
  }

  setSelectedEntry = (entry: SelectedEntry) => {
    if (this.deallocated) {
      return
    }
    this.selectedEntry = entry
  }

  /**
   * Holds the resolved content the selected revision is diffed against while in
   * compare mode. `undefined` while loading or unavailable.
   */
  comparisonContent: NoteContent | undefined = undefined

  setComparisonContent = (content: NoteContent | undefined) => {
    if (this.deallocated) {
      return
    }
    this.comparisonContent = content
  }

  private setIsLoadingComparison = (loading: boolean) => {
    if (!this.deallocated) {
      this.isLoadingComparison = loading
    }
  }

  setIsComparing = (value: boolean) => {
    if (this.deallocated) {
      return
    }
    this.isComparing = value
    if (value) {
      void this.refreshComparisonContent()
    } else {
      this.comparisonRequest++
      this.setIsLoadingComparison(false)
      this.setComparisonContent(undefined)
    }
  }

  setCompareTarget = (target: 'current' | 'previous') => {
    if (this.deallocated) {
      return
    }
    this.compareTarget = target
    if (this.isComparing) {
      void this.refreshComparisonContent()
    }
  }

  /** The note's current (live) content, used for "compare with current". */
  get currentNoteContent(): NoteContent | undefined {
    if (this.deallocated || !this.note) {
      return undefined
    }
    const liveNote = this.items.findItem<SNNote>(this.note.uuid)
    return liveNote?.content as NoteContent | undefined
  }

  /**
   * Resolves the content to diff against, based on the active compare target,
   * and stores it on `comparisonContent`. For "previous" we resolve the
   * next-older revision relative to the current selection WITHIN THE ACTIVE TAB's
   * own entry list — session and legacy entries have no top-level `uuid`, so the
   * previous entry must be derived by POSITION in that tab's list, not by looking
   * the selection up in the remote list by uuid (which always missed for
   * session/legacy → "No previous revision available").
   */
  refreshComparisonContent = async () => {
    if (this.deallocated) {
      return
    }
    const request = ++this.comparisonRequest
    const generation = this.lifecycleGeneration
    const tab = this.currentTab
    if (this.compareTarget === 'current' || !this.note || !this.selectedRevision || !this.selectedEntry) {
      this.setIsLoadingComparison(false)
      this.setComparisonContent(this.compareTarget === 'current' ? this.currentNoteContent : undefined)
      return
    }

    this.setComparisonContent(undefined)

    this.setIsLoadingComparison(tab !== RevisionType.Session)
    try {
      const content =
        tab === RevisionType.Remote
          ? await this.getRemotePreviousContent()
          : tab === RevisionType.Legacy
            ? await this.getLegacyPreviousContent()
            : this.getSessionPreviousContent()
      if (this.isLifecycleCurrent(generation) && this.comparisonRequest === request) {
        this.setComparisonContent(content)
      }
    } catch (error) {
      console.error(error)
    } finally {
      if (this.comparisonRequest === request) {
        this.setIsLoadingComparison(false)
      }
    }
  }

  /**
   * Remote tab: the entries are RevisionMetadata (uuid-identified) and their
   * content lives on the server, so the previous entry (next-older = index + 1 in
   * the newest-first list) is fetched on demand.
   */
  private getRemotePreviousContent = async () => {
    const note = this.note
    if (!note) {
      return
    }
    const selectedUuid = (this.selectedEntry as RevisionMetadata | undefined)?.uuid
    if (!selectedUuid) {
      return
    }

    const currentIndex = this.flattenedRemoteHistory.findIndex((entry) => entry?.uuid === selectedUuid)
    if (currentIndex === -1) {
      return
    }

    const previousEntry = this.flattenedRemoteHistory[currentIndex + 1]
    if (!previousEntry) {
      return
    }

    const previousRevisionOrError = await this._getRevision.execute({
      itemUuid: note.uuid,
      revisionUuid: previousEntry.uuid,
    })
    if (previousRevisionOrError.isFailed()) {
      throw new Error(previousRevisionOrError.getError())
    }
    return previousRevisionOrError.getValue().payload.content as NoteContent
  }

  /**
   * Session tab: entries are NoteHistoryEntry and already carry their content
   * in-memory (`payload.content`), so the previous entry (index + 1 in the
   * newest-first list) is resolved synchronously with no fetch.
   */
  private getSessionPreviousContent = () => {
    const entries = this.flattenedSessionHistory
    const currentIndex = entries.findIndex((entry) => entry === this.selectedEntry)
    if (currentIndex === -1) {
      return
    }

    const previousEntry = entries[currentIndex + 1]
    if (!previousEntry) {
      return
    }

    return previousEntry.payload.content as NoteContent
  }

  /**
   * Legacy tab: entries are Actions identified by their subaction URL, and their
   * content must be fetched by running the action (as when a legacy revision is
   * selected). The previous entry is index + 1 in the list.
   */
  private getLegacyPreviousContent = async () => {
    const note = this.note
    if (!note) {
      return
    }
    const selectedUrl = (this.selectedEntry as Action | undefined)?.subactions?.[0]?.url
    if (!selectedUrl) {
      return
    }

    const currentIndex = this.legacyHistory.findIndex((entry) => entry.subactions?.[0]?.url === selectedUrl)
    if (currentIndex === -1) {
      return
    }

    const previousEntry = this.legacyHistory[currentIndex + 1]
    if (!previousEntry?.subactions?.[0]) {
      return
    }

    const response = await this.actions.runAction(previousEntry.subactions[0], note)
    return (response?.item as unknown as HistoryEntry | undefined)?.payload?.content as NoteContent | undefined
  }

  clearSelection = () => {
    if (this.deallocated) {
      return
    }
    this.revisionSelection++
    this.setSelectedEntry(undefined)
    this.setSelectedRevision(undefined)
  }

  selectTab = (tab: RevisionType) => {
    if (this.deallocated) {
      return
    }
    this.currentTab = tab
    this.clearSelection()
    this.setContentState(RevisionContentState.Idle)
    this.selectFirstRevision()
  }

  setIsFetchingRemoteHistory = (value: boolean) => {
    if (this.deallocated) {
      return
    }
    this.isFetchingRemoteHistory = value
  }

  setContentState = (contentState: RevisionContentState) => {
    if (this.deallocated) {
      return
    }
    this.contentState = contentState
  }

  selectRemoteRevision = async (entry: RevisionMetadata) => {
    if (this.deallocated || !this.note) {
      return
    }

    this.setContentState(RevisionContentState.Loading)
    this.clearSelection()
    const generation = this.lifecycleGeneration
    const selection = this.revisionSelection
    const isCurrent = () => this.isLifecycleCurrent(generation) && this.revisionSelection === selection

    try {
      this.setSelectedEntry(entry)
      const remoteRevisionOrError = await this._getRevision.execute({
        itemUuid: this.note.uuid,
        revisionUuid: entry.uuid,
      })
      if (!isCurrent()) {
        return
      }
      if (remoteRevisionOrError.isFailed()) {
        throw new Error(remoteRevisionOrError.getError())
      }
      const remoteRevision = remoteRevisionOrError.getValue()
      this.setSelectedRevision(remoteRevision)
    } catch (err) {
      if (isCurrent()) {
        this.setSelectedEntry(undefined)
      }
      console.error(err)
    } finally {
      if (isCurrent()) {
        this.setContentState(RevisionContentState.Loaded)
      }
    }
  }

  selectLegacyRevision = async (entry: Action) => {
    if (this.deallocated) {
      return
    }
    this.clearSelection()
    this.setContentState(RevisionContentState.Loading)
    const generation = this.lifecycleGeneration
    const selection = this.revisionSelection
    const isCurrent = () => this.isLifecycleCurrent(generation) && this.revisionSelection === selection

    if (!this.note) {
      return
    }

    try {
      if (!entry.subactions?.[0]) {
        throw new Error('Could not find revision action url')
      }

      this.setSelectedEntry(entry)

      const response = await this.actions.runAction(entry.subactions[0], this.note)
      if (!isCurrent()) {
        return
      }

      if (!response) {
        throw new Error('Could not fetch revision')
      }

      this.setSelectedRevision(response.item as unknown as HistoryEntry)
    } catch (error) {
      console.error(error)
      if (isCurrent()) {
        this.setSelectedEntry(undefined)
      }
    } finally {
      if (isCurrent()) {
        this.setContentState(RevisionContentState.Loaded)
      }
    }
  }

  selectSessionRevision = (entry: NoteHistoryEntry) => {
    if (this.deallocated) {
      return
    }
    this.clearSelection()
    this.setSelectedEntry(entry)
    this.setSelectedRevision(entry)
    this.setContentState(RevisionContentState.Loaded)
  }

  private get flattenedRemoteHistory() {
    return this.remoteHistory.map((group) => group.entries).flat()
  }

  private get flattenedSessionHistory() {
    return this.sessionHistory.map((group) => group.entries).flat()
  }

  selectFirstRevision = () => {
    if (this.deallocated) {
      return
    }
    switch (this.currentTab) {
      case RevisionType.Remote: {
        const firstEntry = this.flattenedRemoteHistory[0]
        if (firstEntry) {
          void this.selectRemoteRevision(firstEntry)
        }
        break
      }
      case RevisionType.Session: {
        const firstEntry = this.flattenedSessionHistory[0]
        if (firstEntry) {
          void this.selectSessionRevision(firstEntry)
        }
        break
      }
      case RevisionType.Legacy: {
        const firstEntry = this.legacyHistory[0]
        if (firstEntry) {
          void this.selectLegacyRevision(firstEntry)
        }
        break
      }
    }
  }

  selectPrevOrNextRemoteRevision = (revisionEntry: RevisionMetadata) => {
    if (this.deallocated) {
      return
    }
    const currentIndex = this.flattenedRemoteHistory.findIndex((entry) => entry?.uuid === revisionEntry.uuid)

    const previousEntry = this.flattenedRemoteHistory[currentIndex - 1]
    const nextEntry = this.flattenedRemoteHistory[currentIndex + 1]

    if (previousEntry) {
      void this.selectRemoteRevision(previousEntry)
    } else if (nextEntry) {
      void this.selectRemoteRevision(nextEntry)
    }
  }

  setRemoteHistory = (remoteHistory: RemoteHistory) => {
    if (this.deallocated) {
      return
    }
    this.remoteHistory = remoteHistory
  }

  fetchRemoteHistory = async () => {
    if (this.deallocated) {
      return
    }
    this.setRemoteHistory([])
    const generation = this.lifecycleGeneration

    if (this.note) {
      this.setIsFetchingRemoteHistory(true)
      try {
        const revisionsListOrError = await this._listRevisions.execute({ itemUuid: this.note.uuid })
        if (!this.isLifecycleCurrent(generation)) {
          return
        }
        if (revisionsListOrError.isFailed()) {
          throw new Error(revisionsListOrError.getError())
        }
        const revisionsList = revisionsListOrError.getValue()

        this.setRemoteHistory(sortRevisionListIntoGroups<RevisionMetadata>(revisionsList))
      } catch (err) {
        console.error(err)
      } finally {
        this.setIsFetchingRemoteHistory(false)
      }
    }
  }

  setLegacyHistory = (legacyHistory: LegacyHistory) => {
    if (this.deallocated) {
      return
    }
    this.legacyHistory = legacyHistory
  }

  fetchLegacyHistory = async () => {
    if (this.deallocated) {
      return
    }
    const actionExtensions = this.actions.getExtensions()
    const generation = this.lifecycleGeneration

    actionExtensions.forEach(async (ext) => {
      if (!this.note) {
        return
      }

      const actionExtension = await this.actions.loadExtensionInContextOfItem(ext, this.note)
      if (!this.isLifecycleCurrent(generation)) {
        return
      }

      if (!actionExtension) {
        return
      }

      const isLegacyNoteHistoryExt = actionExtension?.actions.some((action) => action.verb === ActionVerb.Nested)

      if (!isLegacyNoteHistoryExt) {
        return
      }

      this.setLegacyHistory(actionExtension.actions.filter((action) => action.subactions?.[0]))
    })
  }

  setSessionHistory = (sessionHistory: SessionHistory) => {
    if (this.deallocated) {
      return
    }
    this.sessionHistory = sessionHistory
  }

  fetchAllHistory = async () => {
    if (this.deallocated) {
      return
    }
    this.resetHistoryState()

    if (!this.note) {
      return
    }

    this.setSessionHistory(
      sortRevisionListIntoGroups<NoteHistoryEntry>(this.history.sessionHistoryForItem(this.note) as NoteHistoryEntry[]),
    )
    const generation = this.lifecycleGeneration
    await this.fetchRemoteHistory()
    if (!this.isLifecycleCurrent(generation)) {
      return
    }
    await this.fetchLegacyHistory()
    if (!this.isLifecycleCurrent(generation)) {
      return
    }

    if (this.selectedEntry) {
      return
    }
    if (this.startComparing && this.isComparing && this.currentTab === RevisionType.Remote) {
      const savedCount = this.flattenedRemoteHistory.length
      const sessionCount = this.flattenedSessionHistory.length
      if ((savedCount || sessionCount) > 1) {
        this.setCompareTarget('previous')
      }
      if (savedCount === 0 && sessionCount > 0) {
        this.selectTab(RevisionType.Session)
        return
      }
    }
    this.selectFirstRevision()
  }

  resetHistoryState = () => {
    if (this.deallocated) {
      return
    }
    this.remoteHistory = []
    this.sessionHistory = []
    this.legacyHistory = []
  }

  restoreRevision = async (revision: NonNullable<SelectedRevision>) => {
    if (this.deallocated) {
      return
    }
    const originalNote = this.items.findItem<SNNote>(revision.payload.uuid)

    if (originalNote?.locked) {
      this.alerts.alert(() => revisionMessage('reviewHistoryRestoreLocked')).catch(console.error)
      return
    }

    const generation = this.lifecycleGeneration
    const didConfirm = await confirmDialog({
      text: () => revisionMessage('reviewHistoryRestoreConfirm'),
      confirmButtonStyle: 'danger',
    })

    if (!this.isLifecycleCurrent(generation)) {
      return
    }

    if (!originalNote) {
      throw new Error('Original note not found.')
    }

    if (didConfirm) {
      const current = this.items.findItem<SNNote>(originalNote.uuid)
      if (
        !current ||
        (this.protections?.requiresPasscode(current) && !this.protections.canAccessPasscodeProtectedItems())
      ) {
        return
      }
      void this._changeAndSaveItem.execute(
        current,
        (mutator) => {
          mutator.setCustomContent(revision.payload.content)
          mutator.passcodeProtected = current.content?.passcodeProtected === true
          // The revision carries the collaboration stamp it was saved with, and a stamp says
          // "this body is an older state of the live document". A restore is the opposite: a
          // decision to go back. Left in place, every editor that has the note open in a live
          // document would recognise the body as something it already contains and carry on
          // over it without a trace; without it the restored body is kept, as it always was.
          writeCollaborationRevisionStamp(mutator, undefined)
        },
        true,
        PayloadEmitSource.RemoteRetrieved,
      )
    }
  }

  restoreRevisionAsCopy = async (revision: NonNullable<SelectedRevision>) => {
    if (this.deallocated) {
      return
    }
    const generation = this.lifecycleGeneration
    const originalNote = this.items.findSureItem<SNNote>(revision.payload.uuid)
    const needsPasscode = this.protections?.requiresPasscode(originalNote) ?? false
    if (needsPasscode && !this.protections?.canAccessPasscodeProtectedItems()) {
      return
    }

    const title = revision.payload.content.title
    const duplicatedItem = await this.mutator.duplicateItem(originalNote, false, {
      ...revision.payload.content,
      passcodeProtected: needsPasscode ? true : undefined,
      title: title ? revisionMessage('reviewHistoryCopyTitle', title) : undefined,
    })

    if (!this.isLifecycleCurrent(generation)) {
      return
    }

    void this.sync.sync()

    this.itemListController.selectItem(duplicatedItem.uuid).catch(console.error)
  }

  deleteRemoteRevision = async (revisionEntry: RevisionMetadata) => {
    if (this.deallocated) {
      return
    }
    const generation = this.lifecycleGeneration
    const shouldDelete = await this.alerts.confirm(
      () => revisionMessage('reviewHistoryDeleteConfirm'),
      () => revisionMessage('reviewHistoryDeleteTitle'),
      () => revisionMessage('reviewHistoryDeleteRevision'),
      ButtonType.Danger,
      () => (i18n.isInitialized ? i18n.t('common:cancel') : 'Cancel'),
    )

    if (!shouldDelete || !this.isLifecycleCurrent(generation) || !this.note) {
      return
    }

    const deleteRevisionOrError = await this._deleteRevision.execute({
      itemUuid: this.note.uuid,
      revisionUuid: revisionEntry.uuid,
    })
    if (deleteRevisionOrError.isFailed()) {
      throw new Error(deleteRevisionOrError.getError())
    }

    this.clearSelection()

    this.selectPrevOrNextRemoteRevision(revisionEntry)

    await this.fetchRemoteHistory()
  }
}
