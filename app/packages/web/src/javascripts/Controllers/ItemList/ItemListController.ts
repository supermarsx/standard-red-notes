import { sortExplorerRuns } from './ExplorerSortPool'
import {
  ExplorerOrderCache,
  ExplorerSort,
  orderExplorerItems,
  orderByExplorerRank,
  rankLargeExplorerItems,
  LARGE_LIST,
  orderLargeExplorerItems,
  filterLargeExplorerItems,
  yieldListWork,
} from './explorerSort'
import { ListableContentItem } from '@/Components/ContentListView/Types/ListableContentItem'
import { FilesFolderFilter, FilesFolderFilterAll } from '@/Components/ContentListView/FilesFolderBar'
import { FilesSortBy, FilesSortDirection } from '@/Utils/Items/sortFiles'
import { debounce, destroyAllObjectProperties, isMobileScreen } from '@/Utils'
import { retrieve } from '@/Assistant/retrieval'
import {
  applyAiOrdering,
  DEFAULT_AI_RERANK_CANDIDATE_LIMIT,
  RerankCandidate,
} from '@/Assistant/contextualSearchRanking'
import { IndexableNote } from '@/Utils/Items/Search/SearchIndex'
import { SearchIndexProgressListener, ThreadedSearchIndex } from '@/Utils/Items/Search/ThreadedSearchIndex'
import {
  DEFAULT_SEARCH_INDEX_SCOPE,
  filterNotesByScope,
  isNoteInSearchIndexScope,
  SearchIndexScope,
} from '@/Utils/Items/Search/searchIndexSettings'
import { createRelevanceScorer, rankNotesByRelevance, relevanceTokenize } from '@/Utils/Items/Search/RelevanceScore'
import {
  buildSearchPredicate,
  parseSearchQuery,
  ParsedSearchQuery,
  SearchableNote,
} from '@/Utils/Items/Search/SearchQueryParser'
import { extractPlaintextFromNoteText } from '@/Utils/NoteStats'
import {
  ApplicationEvent,
  CollectionSort,
  ContentType,
  PrefKey,
  SmartView,
  SNNote,
  SNTag,
  SystemViewId,
  InternalEventHandlerInterface,
  InternalEventInterface,
  FileItem,
  WebAppEvent,
  NewNoteTitleFormat,
  useBoolean,
  isTag,
  isFile,
  isSmartView,
  isSystemView,
  NotesAndFilesDisplayControllerOptions,
  InternalEventBusInterface,
  PrefDefaults,
  ItemManagerInterface,
  PreferenceServiceInterface,
  ChangeAndSaveItem,
  DesktopManagerInterface,
  UuidString,
  ProtectionsClientInterface,
  FullyResolvedApplicationOptions,
  Uuids,
  isNote,
  ChallengeReason,
  KeyboardModifier,
  FolderContentType,
  NoteType,
  searchableBodyForItem,
  SyncServiceInterface,
  PayloadEmitSource,
  VaultListingInterface,
  ProtectionEvent,
  VaultLockServiceEvent,
  VaultLockServiceEventPayload,
} from '@standardrednotes/snjs'
import { getFullNoteText, isLiteNote } from '@/Utils/Items/rehydrateLazyDecryptedNote'
import { MAX_PINNED_NOTES } from '@/Services/WorkspaceStartup/launchPriority'
import {
  action,
  computed,
  makeObservable,
  observable,
  observableRef,
  observableShallow,
  observableStruct,
  reaction,
  runInAction,
} from 'mobx'
import { WebDisplayOptions } from './WebDisplayOptions'
import { NavigationController } from '../Navigation/NavigationController'
import { CrossControllerEvent } from '../CrossControllerEvent'
import { SearchOptionsController } from '../SearchOptionsController'
import { formatDateAndTimeForNote } from '@/Utils/DateUtils'

import { AbstractViewController } from '../Abstract/AbstractViewController'
import { log, LoggingDomain } from '@/Logging'
import { NoteViewController } from '@/Components/NoteView/Controller/NoteViewController'
import { FileViewController } from '@/Components/NoteView/Controller/FileViewController'
import { TemplateNoteViewAutofocusBehavior } from '@/Components/NoteView/Controller/TemplateNoteViewControllerOptions'
import { ItemsReloadSource } from './ItemsReloadSource'
import { ToastType } from '@standardrednotes/toast'
import i18n from 'i18next'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import {
  IsNativeMobileWeb,
  KeyboardService,
  SelectionControllerPersistableValue,
  VaultDisplayServiceEvent,
  VaultDisplayServiceInterface,
} from '@standardrednotes/ui-services'
import { getDayjsFormattedString } from '@/Utils/GetDayjsFormattedString'
import {
  ChecklistEditorOpeningCanceledError,
  ItemGroupController,
} from '@/Components/NoteView/Controller/ItemGroupController'
import { Persistable } from '../Abstract/Persistable'
import { PaneController } from '../PaneController/PaneController'
import { requestCloseAllOpenModalsAndPopovers } from '@/Utils/CloseOpenModalsAndPopovers'
import { AppPaneId } from '@/Components/Panes/AppPaneMetadata'
import { PaneLayout } from '../PaneController/PaneLayout'
import { RecentActionsState } from '../../Application/Recents'

const ElementIdScrollContainer = 'notes-scrollable'

/**
 * Standard Red Notes: how long the newly-created note's row keeps its
 * "just created" highlight, and the shared toast id used so rapid note
 * creation replaces (rather than stacks) the confirmation toast.
 */
const NoteCreatedHighlightDurationMs = 1200
const NoteCreatedToastId = 'new-note-created'

export class ItemListController
  extends AbstractViewController
  implements InternalEventHandlerInterface, Persistable<SelectionControllerPersistableValue>
{
  completedFullSync = false
  noteFilterText = ''
  noteSearchPending = false
  private noteSearchGeneration = 0
  notes: SNNote[] = []
  items: ListableContentItem[] = []
  explorerSort: ExplorerSort | undefined = undefined

  setExplorerSort = (sort?: ExplorerSort) => {
    if (this.explorerSort === sort) {
      return
    }
    if (sort) {
      this.setRelevanceSortActive(false)
    }
    this.explorerSort = sort
    void this.reloadItems(ItemsReloadSource.DisplayOptionsChange)
  }
  launchPinnedUuids: string[] = []
  /**
   * Standard Red Notes: uuid -> index map over `this.items`, rebuilt once each
   * time `this.items` is reassigned in performReloadItems. Selection helpers
   * previously did O(N) `.find`/`.findIndex` scans over `this.items`; at 500k
   * notes those scans add up. This map turns them into O(1) lookups. It is a
   * plain (non-observable) internal cache derived from `this.items`.
   */
  private itemsIndexByUuid: Map<string, number> = new Map()
  // Only lend the index to the exact snapshot it describes (never a filtered subset).
  indexForItems(items: ListableContentItem[]): ReadonlyMap<string, number> | undefined {
    return items === this.items ? this.itemsIndexByUuid : undefined
  }

  searchSubmitted = false
  showDisplayOptionsMenu = false

  /**
   * Standard Red Notes: web-only "Relevance" sort state. Relevance ordering only
   * makes sense while a search query is active, so rather than persisting it as a
   * model CollectionSort it is tracked here as a presentation-layer flag. When
   * active (and searching) the search results are ordered by the pure relevance
   * scorer instead of by the underlying field sort.
   */
  relevanceSortActive = false

  /**
   * Standard Red Notes: AI-assisted CONTEXTUAL search state (off by default).
   * When a "Search with AI" re-rank completes, `aiContextualOrder` holds the
   * provider-returned ordering of candidate uuids (best match first) and
   * `aiContextualQuery` records the exact free-text query it was computed for.
   * The ordering is applied at the TOP of the search-ordering precedence, but
   * ONLY while the current free-text query still matches `aiContextualQuery` — so
   * it never lingers onto a different search and never changes behavior when the
   * feature is unused. `aiContextualLoading` drives the action's spinner.
   */
  aiContextualOrder: string[] | null = null
  aiContextualQuery: string | null = null
  aiContextualLoading = false

  /**
   * Standard Red Notes: when true, the free-text portion of the advanced search
   * query is matched case-sensitively. Toggled from the advanced-search options
   * panel. Default false (the historical behavior).
   */
  searchCaseSensitive = false

  /**
   * Standard Red Notes: the active Files smart-view folder filter ('all' | 'none'
   * | a folder uuid). Lifted out of ContentListView's local React state into this
   * app-scoped controller so it SURVIVES ContentListView unmount/remount. Opening
   * a view tab on narrow/tablet layouts switches visible panes and remounts the
   * items column; with the value living here it no longer resets to "all" (which
   * previously re-flipped the empty-state branches and made the files view look
   * broken).
   */
  filesFolderFilter: FilesFolderFilter = FilesFolderFilterAll

  /**
   * Standard Red Notes: the full-column FilesView gallery's sort + multi-selection
   * state, lifted out of the component's local React state into this app-scoped
   * controller (mirroring the filesFolderFilter lift above) so they SURVIVE the
   * FilesView remount that happens when switching panes/tabs. Previously these lived
   * in useState inside FilesView, so a tab switch dropped an in-progress multi-select
   * and reset the sort — inconsistent with the already-lifted folder filter. Selection
   * is keyed by file uuid; pruning of stale uuids happens when the files list refreshes
   * (pruneFilesViewSelection).
   */
  filesViewSortBy: FilesSortBy = 'date'
  filesViewSortDirection: FilesSortDirection = 'dsc'
  filesViewSelectedUuids: Set<UuidString> = observable(new Set<UuidString>())

  displayOptions: NotesAndFilesDisplayControllerOptions = {
    sortBy: CollectionSort.CreatedAt,
    sortDirection: 'dsc',
    includePinned: true,
    includeArchived: false,
    includeTrashed: false,
    includeProtected: true,
  }
  private keepActiveItemOpenUuid: UuidString | undefined

  /**
   * Standard Red Notes (cold-load scroll-stall fix): a THROTTLED interim reload used ONLY
   * during the initial bulk database load. Unlike the previous 250ms trailing debounce
   * (which still fired several times per second at 5000-item batches and reassigned
   * `this.items` each time), this performs the heavy reload WORK at most once per second.
   * Because each reload re-derives + re-sorts the whole corpus and reassigns `this.items`
   * (forcing VirtualizedList's Fenwick rebuild + height-cache loss), capping it to ~1/s
   * frees the main thread so all database chunks can drain, while the guaranteed final
   * reload on ApplicationEvent.LocalDataLoaded still yields the complete, correct list.
   *
   * `.cancel()` clears any pending trailing run. It is called on the final
   * LocalDataLoaded reload and in deinit so a stale, redundant interim reload can't
   * fire ~1s AFTER the guaranteed final reload (or after the controller is torn down).
   */
  private coalescedInitialLoadReload = this.createColdLoadThrottle(1000)
  private pendingColdLoadFilter?: 'folder' | 'tag'

  private async flushColdLoad(source: ItemsReloadSource) {
    const filter = this.pendingColdLoadFilter
    this.pendingColdLoadFilter = undefined
    // Tag preferences also refresh folder criteria. Read the latest selection
    // at flush time, including when LocalDataLoaded cancels a trailing timer.
    if (filter === 'tag') {
      await this.reloadDisplayPreferences({ userTriggered: false, streamReload: source })
      return
    }
    if (filter === 'folder') {
      this.reloadNotesDisplayOptions()
    }
    await this.reloadItems(source)
  }

  private createColdLoadThrottle(intervalMs: number): (() => void) & { cancel: () => void } {
    let lastRun = 0
    let trailingTimeout: ReturnType<typeof setTimeout> | undefined
    /**
     * Standard Red Notes (cold-load throughput fix): ADAPTIVE interim-reload cadence.
     * Each interim reload costs O(N-loaded-so-far) (derive + merge-sort tail + list
     * rebuild), so at a fixed 1/s cadence the interim reloads themselves become the
     * dominant main-thread consumer on huge accounts, starving the database drain —
     * heavier ticks -> longer drain -> more ticks (super-linear total). We measure each
     * interim reload's duration and back off the next one to `duration * 4` (capped at
     * 15s), so interim rendering never consumes more than ~20-25% of the main thread
     * regardless of account size. Small accounts (reloads < 250ms) keep the original
     * 1/s cadence exactly. Correctness is unaffected: the guaranteed final reload on
     * ApplicationEvent.LocalDataLoaded always produces the complete canonical list.
     */
    let dynamicIntervalMs = intervalMs
    const maxIntervalMs = 15000
    const run = () => {
      lastRun = Date.now()
      trailingTimeout = undefined
      const startedAt = Date.now()
      void this.flushColdLoad(ItemsReloadSource.ItemStream).then(() => {
        const duration = Date.now() - startedAt
        dynamicIntervalMs = Math.min(Math.max(intervalMs, duration * 4), maxIntervalMs)
      })
    }
    const throttled = () => {
      const elapsed = Date.now() - lastRun
      if (elapsed >= dynamicIntervalMs) {
        clearTimeout(trailingTimeout)
        run()
      } else if (!trailingTimeout) {
        // Schedule a single trailing run so the final pre-LocalDataLoaded batch is not lost
        // if it arrives inside the throttle window.
        trailingTimeout = setTimeout(run, dynamicIntervalMs - elapsed)
      }
    }
    throttled.cancel = () => {
      if (trailingTimeout) {
        clearTimeout(trailingTimeout)
        trailingTimeout = undefined
      }
    }
    return throttled
  }
  webDisplayOptions: WebDisplayOptions = {
    hideTags: true,
    hideDate: false,
    hideNotePreview: false,
    hideEditorIcon: false,
  }
  isTableViewEnabled = false
  private orderCache: ExplorerOrderCache = {}
  private previousDirectNotesOnly = false
  private relevanceCache?: { query: string; scores: WeakMap<ListableContentItem, number> }
  private listGeneration = 0
  private sortAbort?: AbortController
  private reloadItemsPromise?: Promise<unknown>

  /**
   * Client-side full-text search index over decrypted notes. Built lazily the
   * first time the index path is used while enabled, then kept fresh
   * incrementally from the note item-stream. A no-op (search returns null →
   * substring fallback) when the SearchIndexEnabled pref is off.
   */
  private searchIndex = new ThreadedSearchIndex()
  /**
   * Progress ("current job") subscriber the SearchIndexRunner registers so it can
   * surface live rebuild progress in the settings UI. Stored here because
   * reconcileSearchIndexOptions() may swap the ThreadedSearchIndex instance, and the
   * listener must be re-attached to each fresh one.
   */
  private searchIndexProgressListener: SearchIndexProgressListener | null = null
  private searchIndexCacheSize = 50
  /** Current per-note body cap wired into the index (PrefKey.MaxIndexedBodyLength). */
  private searchIndexMaxBodyLength = 50000
  /**
   * Inclusion/exclusion scope controlling WHICH notes are indexed. Owned by the
   * SearchIndexRunner and pushed in via setSearchIndexScope; defaults to "index
   * all" so behavior is unchanged until the user configures a whitelist/blacklist.
   */
  private searchIndexScope: SearchIndexScope = DEFAULT_SEARCH_INDEX_SCOPE
  private indexRevision = 0
  private indexBuild?: { revision: number; promise: Promise<void> }
  // Only reuse capped text for the exact immutable lite note that supplied it.
  private indexedLiteBodies = new WeakMap<SNNote, string>()
  /** Coalesced buffer of pending incremental index updates from the item stream. */
  private pendingIndexChanges: Map<string, IndexableNote> = new Map()
  private pendingIndexRemovals: Set<string> = new Set()
  private flushIndexUpdates = debounce(() => this.applyPendingIndexUpdates(), 250)

  private applyPendingIndexUpdates(): void {
    // The custom debounce (Utils.ts) has no `.cancel()`, so a trailing flush can
    // fire AFTER deinit(), where destroyAllObjectProperties has deleted every field
    // (including `searchIndex`). Guard against the post-destroy state so the flush is
    // a safe no-op instead of throwing on `undefined.isBuilt`.
    if (!this.searchIndex || this.indexBuild?.revision === this.indexRevision) {
      return
    }
    if (!this.searchIndex.isBuilt) {
      this.pendingIndexChanges.clear()
      this.pendingIndexRemovals.clear()
      return
    }
    if (this.pendingIndexChanges.size === 0 && this.pendingIndexRemovals.size === 0) {
      return
    }
    const changed = [...this.pendingIndexChanges.values()]
    const removed = [...this.pendingIndexRemovals]
    this.pendingIndexChanges.clear()
    this.pendingIndexRemovals.clear()
    this.searchIndex.updateMany(changed, removed)
  }

  lastSelectedItem: ListableContentItem | undefined
  selectedUuids = new Set<UuidString>()
  private didRestorePersistedSelection = false
  private hasUserSelectionIntent = false
  get hasExplicitSelectionIntent(): boolean {
    return this.hasUserSelectionIntent
  }
  private pendingPersistedSelection?: SelectionControllerPersistableValue
  private restoringPersistedSelection = false
  private retryPersistedSelection = false
  private readonly persistedSelectionLifetime = {}
  selectedItems = new Map<UuidString, ListableContentItem>()

  isMultipleSelectionMode = false

  /**
   * Standard Red Notes: uuid of the most recently user-created note. Set briefly
   * (NoteCreatedHighlightDurationMs) so the list cell can flash a "just created"
   * highlight, then cleared. Only set for explicit user-initiated creation, never
   * for placeholder/daily/auto creation.
   */
  recentlyCreatedNoteUuid: UuidString | undefined = undefined
  private recentlyCreatedNoteTimeout: ReturnType<typeof setTimeout> | undefined = undefined

  override deinit() {
    this.sortAbort?.abort()
    this.listGeneration++
    super.deinit()
    if (this.recentlyCreatedNoteTimeout) {
      clearTimeout(this.recentlyCreatedNoteTimeout)
    }
    // Cancel any pending cold-load trailing reload so it can't fire after teardown.
    this.coalescedInitialLoadReload.cancel()
    ;(this.noteFilterText as unknown) = undefined
    ;(this.notes as unknown) = undefined
    ;(this.itemsIndexByUuid as unknown) = undefined
    ;(this.navigationController as unknown) = undefined
    ;(this.searchOptionsController as unknown) = undefined
    // Release the background indexer's Web Worker (if any) so it doesn't leak.
    this.searchIndex.destroy()

    destroyAllObjectProperties(this)
  }

  constructor(
    private keyboardService: KeyboardService,
    private paneController: PaneController,
    private navigationController: NavigationController,
    private searchOptionsController: SearchOptionsController,
    private itemManager: ItemManagerInterface,
    /**
     * LAZY-DECRYPT: needed to re-hydrate full note bodies on demand when building
     * the background search index over (possibly body-less) "lite" notes. Unused
     * when the flag is off (no note is ever lite).
     */
    private sync: SyncServiceInterface,
    private preferences: PreferenceServiceInterface,
    private itemControllerGroup: ItemGroupController,
    private vaultDisplayService: VaultDisplayServiceInterface,
    private desktopManager: DesktopManagerInterface | undefined,
    private protections: ProtectionsClientInterface,
    private options: FullyResolvedApplicationOptions,
    private _isNativeMobileWeb: IsNativeMobileWeb,
    private _changeAndSaveItem: ChangeAndSaveItem,
    private recents: RecentActionsState,
    eventBus: InternalEventBusInterface,
  ) {
    super(eventBus)

    makeObservable(this, {
      completedFullSync: observable,
      displayOptions: observableStruct,
      webDisplayOptions: observableStruct,
      noteFilterText: observable,
      noteSearchPending: observable,
      // Immutable model instances in replace-only array snapshots. Avoid MobX
      // recursively enhancing every entry on each interim and final reload.
      notes: observableRef,
      items: observableRef,
      explorerSort: observableRef,
      setExplorerSort: action,
      showDisplayOptionsMenu: observable,
      relevanceSortActive: observable,
      aiContextualOrder: observable,
      aiContextualQuery: observable,
      aiContextualLoading: observable,
      searchCaseSensitive: observable,
      filesFolderFilter: observable,
      filesViewSortBy: observable,
      filesViewSortDirection: observable,
      filesViewSelectedUuids: observable,

      reloadItems: action,
      setFilesFolderFilter: action,
      setFilesViewSortBy: action,
      toggleFilesViewSortDirection: action,
      toggleFilesViewSelection: action,
      selectAllFilesViewFiles: action,
      clearFilesViewSelection: action,
      pruneFilesViewSelection: action,
      setRelevanceSortActive: action,
      setAiContextualOrder: action,
      clearAiContextualOrder: action,
      setAiContextualLoading: action,
      setSearchCaseSensitive: action,
      reloadDisplayPreferences: action,
      setCompletedFullSync: action,
      setNoteFilterText: action,
      setShowDisplayOptionsMenu: action,
      onFilterEnter: action,
      handleFilterTextChanged: action,

      activeControllerItem: computed,
      isRelevanceSortAvailable: computed,
      parsedSearchQuery: computed,

      // Publish a fresh set for React and persistence. Individual toggles
      // update the observable model map by key without rebuilding it.
      selectedUuids: observableRef,
      // Observe membership and individual replacements, not the immutable
      // models or one dynamic observable object property per UUID.
      selectedItems: observableShallow,

      selectedItemsCount: computed,
      selectedFiles: computed,
      selectedFilesCount: computed,
      firstSelectedItem: computed,

      selectItem: action,
      setSelectedUuids: action,
      setSelectedItems: action,

      hydrateFromPersistedValue: action,

      isMultipleSelectionMode: observable,
      enableMultipleSelectionMode: action,
      cancelMultipleSelection: action,

      recentlyCreatedNoteUuid: observable,
      flashNoteCreated: action,
      clearRecentlyCreatedNote: action,
    })

    eventBus.addEventHandler(this, CrossControllerEvent.TagChanged)
    eventBus.addEventHandler(this, CrossControllerEvent.ActiveEditorChanged)
    eventBus.addEventHandler(this, VaultDisplayServiceEvent.VaultDisplayOptionsChanged)
    eventBus.addEventHandler(this, VaultLockServiceEvent.VaultLocked)
    eventBus.addEventHandler(this, ProtectionEvent.BiometricsSoftLockEngaged)

    this.disposers.push(
      itemManager.streamItems<SNNote>(
        [ContentType.TYPES.Note, ContentType.TYPES.File],
        ({ changed, inserted, removed, source }) => {
          this.closeRemovedVaultItemControllers(removed)
          this.collectIndexUpdates(changed, inserted, removed)

          /**
           * Standard Red Notes (cold-load O(n^2) fix): during the INITIAL bulk database
           * load the item stream fires once per batch (source LocalDatabaseLoaded). Running
           * the full performReloadItems (which re-derives the entire displayable list and
           * recomputes selection) on EVERY batch is O(n) per batch x N batches = O(n^2) of
           * main-thread work. We instead COALESCE these into a debounced reload so the list
           * updates a handful of times during load (for progress UX) rather than once per
           * batch. A guaranteed FINAL reload runs when the load completes
           * (ApplicationEvent.LocalDataLoaded, handled in handleEvent) so the list is
           * correct and complete. Every other (post-load, per-change) stream event reloads
           * immediately as before — behavior is unchanged outside the bulk-load window.
           */
          if (source === PayloadEmitSource.LocalDatabaseLoaded) {
            // Bulk cold-load batches are throttled (and the list identity is preserved)
            // while steady-state reloads below stay immediate.
            this.coalescedInitialLoadReload()
            return
          }

          void this.reloadItems(ItemsReloadSource.ItemStream)
        },
      ),
    )

    this.disposers.push(
      itemManager.streamItems<VaultListingInterface>(ContentType.TYPES.VaultListing, ({ removed }) => {
        if (removed.length > 0) {
          this.closeUnresolvableVaultItemControllers()
        }
      }),
    )

    this.disposers.push(
      itemManager.streamItems<SNTag>([ContentType.TYPES.Tag, ContentType.TYPES.SmartView], ({ source }) => {
        if (source === PayloadEmitSource.LocalDatabaseLoaded) {
          this.pendingColdLoadFilter = 'tag'
          this.coalescedInitialLoadReload()
          return
        }
        void this.reloadDisplayPreferences({ userTriggered: false, streamReload: ItemsReloadSource.ItemStream })
      }),
    )

    this.disposers.push(
      itemManager.streamItems(FolderContentType, ({ source }) => {
        /** A folder's note references could have changed, so reload the filter if one is selected. */
        if (this.navigationController.selectedFolder || this.searchFreeText) {
          if (source === PayloadEmitSource.LocalDatabaseLoaded) {
            this.pendingColdLoadFilter ??= 'folder'
            this.coalescedInitialLoadReload()
            return
          }
          this.reloadNotesDisplayOptions()
          void this.reloadItems(ItemsReloadSource.ItemStream)
        }
      }),
    )

    eventBus.addEventHandler(this, ApplicationEvent.PreferencesChanged)
    eventBus.addEventHandler(this, ApplicationEvent.SignedIn)
    eventBus.addEventHandler(this, ApplicationEvent.CompletedFullSync)
    // Standard Red Notes (cold-load O(n^2) fix): the guaranteed FINAL reload after the
    // initial bulk database load completes, since per-batch reloads were coalesced.
    eventBus.addEventHandler(this, ApplicationEvent.LocalDataLoaded)
    eventBus.addEventHandler(this, WebAppEvent.EditorDidFocus)

    this.disposers.push(
      reaction(
        () => [
          this.searchOptionsController.includeProtectedContents,
          this.searchOptionsController.includeArchived,
          this.searchOptionsController.includeTrashed,
        ],
        () => {
          this.reloadNotesDisplayOptions()
          void this.reloadItems(ItemsReloadSource.DisplayOptionsChange)
        },
      ),
    )

    this.disposers.push(
      reaction(
        () => this.selectedUuids,
        () => {
          eventBus.publish({
            type: CrossControllerEvent.RequestValuePersistence,
            payload: undefined,
          })
        },
      ),
    )

    this.disposers.push(
      this.itemManager.streamItems<SNNote | FileItem>(
        [ContentType.TYPES.Note, ContentType.TYPES.File],
        ({ changed, inserted, removed }) => {
          runInAction(() => {
            const selected = this.selectedUuids
            if (!selected.size) {
              return
            }
            // Publish one membership change for the entire removal batch.
            // Most sync events have no effect on the selection.
            let survivors: Set<UuidString> | undefined
            for (const item of removed) {
              if (selected.has(item.uuid)) {
                survivors ??= new Set(selected)
                survivors.delete(item.uuid)
                this.selectedItems.delete(item.uuid)
              }
            }
            if (survivors) {
              this.selectedUuids = survivors
            }

            for (const batch of [changed, inserted]) {
              for (const item of batch) {
                if (this.selectedItems.has(item.uuid)) {
                  this.selectedItems.set(item.uuid, item)
                }
              }
            }
          })
        },
      ),
    )

    this.disposers.push(
      reaction(
        () => this.selectedItemsCount,
        (count) => {
          const hasNoSelectedItem = count === 0
          if (hasNoSelectedItem) {
            this.cancelMultipleSelection()
          }
        },
      ),
    )
  }

  getPersistableValue = (): SelectionControllerPersistableValue => {
    const selectedUuids = Array.from(this.selectedUuids)
    const active = this.activeControllerItem
    const selected = selectedUuids.length === 1 ? this.itemManager.findItem(selectedUuids[0]) : undefined
    // Switching an existing editor tab does not change the list's highlighted
    // row. Resume the committed note on screen, preserving real file and
    // multiple selections rather than substituting a background note for them.
    if (
      selectedUuids.length <= 1 &&
      active?.content_type === ContentType.TYPES.Note &&
      (selectedUuids.length === 0 || selected?.content_type === ContentType.TYPES.Note)
    ) {
      return { selectedUuids: [active.uuid] }
    }
    return {
      selectedUuids,
    }
  }

  hydrateFromPersistedValue = (state: SelectionControllerPersistableValue | undefined): void => {
    if (!this.itemControllerGroup || !state || this.didRestorePersistedSelection || this.hasUserSelectionIntent) {
      return
    }

    this.pendingPersistedSelection = state
    if (this.restoringPersistedSelection) {
      this.retryPersistedSelection = true
      return
    }
    if (state.selectedUuids.length > 0) {
      const remembered = this.itemManager.findItems(state.selectedUuids)
      if (remembered.length !== state.selectedUuids.length) {
        return
      }
      const uuids = this.options.allowNoteSelectionStatePersistence
        ? state.selectedUuids
        : Uuids(remembered.filter((item) => !isNote(item)))
      this.restoringPersistedSelection = true
      const lifetime = this.persistedSelectionLifetime
      const isCurrent = () => this.persistedSelectionLifetime === lifetime && !this.hasUserSelectionIntent
      const canCommit = () =>
        this.persistedSelectionLifetime === lifetime &&
        (!this.hasUserSelectionIntent ||
          (uuids.length === 1 && this.selectedUuids?.size === 1 && this.selectedUuids.has(uuids[0])))
      void this.selectUuids(uuids, false, canCommit)
        .then(() => {
          if (!isCurrent()) {
            return
          }
          // Startup authorization can invalidate an editor open while the
          // database/session finishes loading. A highlight is not a committed
          // editor; leave restoration retryable until the intended note opens.
          if (uuids.length !== 1 || this.activeControllerItem?.uuid === uuids[0]) {
            this.didRestorePersistedSelection = true
            this.pendingPersistedSelection = undefined
          }
        })
        .catch((error) => {
          if (isCurrent()) {
            console.error(error)
          }
        })
        .finally(() => {
          if (this.persistedSelectionLifetime !== lifetime) {
            return
          }
          this.restoringPersistedSelection = false
          if (this.retryPersistedSelection) {
            this.retryPersistedSelection = false
            this.hydrateFromPersistedValue(this.pendingPersistedSelection)
          }
        })
    }
  }

  async handleEvent(event: InternalEventInterface): Promise<void> {
    switch (event.type) {
      case CrossControllerEvent.TagChanged: {
        const payload = event.payload as { userTriggered: boolean }
        await this.handleTagChange(payload.userTriggered)
        break
      }

      case CrossControllerEvent.ActiveEditorChanged: {
        await this.handleEditorChange()
        await this.publishCrossControllerEventSync(CrossControllerEvent.RequestValuePersistence)
        break
      }

      case VaultDisplayServiceEvent.VaultDisplayOptionsChanged: {
        void this.reloadItems(ItemsReloadSource.DisplayOptionsChange)
        break
      }

      case ProtectionEvent.BiometricsSoftLockEngaged: {
        this.flushSearchIndex()
        break
      }

      case VaultLockServiceEvent.VaultLocked: {
        this.flushSearchIndex()
        const payload = event.payload as VaultLockServiceEventPayload[VaultLockServiceEvent.VaultLocked]
        this.closeVaultItemControllers((item) => item.key_system_identifier === payload.vault.systemIdentifier)
        break
      }

      case ApplicationEvent.PreferencesChanged: {
        void this.reloadDisplayPreferences({ userTriggered: false })
        break
      }

      case WebAppEvent.EditorDidFocus: {
        this.setShowDisplayOptionsMenu(false)
        break
      }

      case ApplicationEvent.LocalDataLoaded: {
        /**
         * Standard Red Notes (cold-load scroll-stall fix): the initial bulk database load
         * has finished. Per-batch reloads were THROTTLED during the load so VirtualizedList
         * kept a stable `items` identity. Cancel any pending trailing interim reload so it
         * can't fire ~1s AFTER this guaranteed final reload, then run one final, immediate,
         * full reload so the list reflects the complete loaded set regardless of throttle
         * timing.
         */
        this.coalescedInitialLoadReload.cancel()
        void this.flushColdLoad(ItemsReloadSource.SyncEvent)
        break
      }

      case ApplicationEvent.SignedIn: {
        this.itemControllerGroup.closeAllItemControllers()
        void this.selectFirstItem()
        this.setCompletedFullSync(false)
        break
      }

      case ApplicationEvent.CompletedFullSync: {
        if (!this.completedFullSync) {
          void this.reloadItems(ItemsReloadSource.SyncEvent).then(() => {
            this.hydrateFromPersistedValue(this.pendingPersistedSelection)
            if (
              this.notes.length === 0 &&
              this.navigationController.selected instanceof SmartView &&
              this.navigationController.selected.uuid === SystemViewId.AllNotes &&
              this.noteFilterText === '' &&
              !this.getActiveItemController()
            ) {
              this.createPlaceholderNote()?.catch(console.error)
            }
          })
          this.setCompletedFullSync(true)
          break
        }
      }
    }
  }

  public get listLength() {
    return this.items.length
  }

  public getActiveItemController(): NoteViewController | FileViewController | undefined {
    return this.itemControllerGroup.activeItemViewController
  }

  public get activeControllerItem() {
    return this.getActiveItemController()?.item
  }

  async openNote(uuid: string, canCommit?: () => boolean): Promise<void> {
    if (this.activeControllerItem?.uuid === uuid) {
      if (this.isExploringNotes && (!canCommit || canCommit())) {
        this.handOffEditorColumnToOpenedNote()
      }
      return
    }

    const note = this.itemManager.findItem<SNNote>(uuid)
    if (!note) {
      console.warn('Tried accessing a non-existant note of UUID ' + uuid)
      return
    }

    try {
      await this.itemControllerGroup.createItemController({ note, canCommit })
    } catch (error) {
      // Reload/selection work may already be obsolete when an account, vault,
      // or exact-note security boundary cancels its in-flight editor open. The
      // cancellation is fail-closed and expected; do not turn it into an
      // unhandled reload rejection or publish a change that never happened.
      if (error instanceof ChecklistEditorOpeningCanceledError) {
        return
      }
      throw error
    }

    if (!this.itemControllerGroup || (canCommit && !canCommit())) {
      return
    }

    this.handOffEditorColumnToOpenedNote()

    await this.publishCrossControllerEventSync(CrossControllerEvent.ActiveEditorChanged)
  }

  /**
   * Standard Red Notes: when a note is opened from the list, it must show in the
   * CURRENTLY selected tab. If a special view tab (empty placeholder, pane,
   * conflict) is active, it would otherwise keep the editor column and hide the
   * note. So: consume an active "empty" placeholder (the note fills it) or simply
   * deactivate a pane/conflict tab (kept in the bar) so the note's editor shows.
   */
  private handOffEditorColumnToOpenedNote(): void {
    const activeTab = this.paneController.activeViewTab
    if (!activeTab) {
      return
    }
    if (activeTab.kind === 'empty') {
      this.paneController.closeViewTab(activeTab.id)
    } else {
      this.paneController.setActiveViewTab(undefined)
    }
  }

  /**
   * Opens a note as an additional tile in the tiled multi-note editor without
   * closing any currently open tiles. If no uuid is provided the currently
   * highlighted-in-list note (firstSelectedItem) is used.
   */
  async openNoteInNewTile(uuid?: string): Promise<void> {
    const targetUuid = uuid ?? this.firstSelectedItem?.uuid

    if (!targetUuid) {
      return
    }

    const alreadyOpen = this.itemControllerGroup.itemControllers.some(
      (controller) => controller.item.uuid === targetUuid,
    )
    if (alreadyOpen) {
      return
    }

    const note = this.itemManager.findItem<SNNote>(targetUuid)
    if (!note) {
      console.warn('Tried opening a non-existant note in new tile of UUID ' + targetUuid)
      return
    }

    try {
      await this.itemControllerGroup.createItemController({ note, openInNewTile: true })
    } catch (error) {
      if (error instanceof ChecklistEditorOpeningCanceledError) {
        return
      }
      throw error
    }

    await this.publishCrossControllerEventSync(CrossControllerEvent.ActiveEditorChanged)
  }

  /**
   * Standard Red Notes: the notes-list DOUBLE-CLICK gesture — "open this note in
   * a NEW tab instead of the current one".
   *
   * A double click is two clicks, and the first one has ALREADY run the ordinary
   * single-click open, which took the active tab over with `uuid`. Only two other
   * shapes were available and both are worse:
   *
   *  - Delay every single click by a double-click threshold so the first click
   *    can be withheld. That taxes the app's most frequent interaction (clicking
   *    a note) with ~250ms of dead time to pay for a rare gesture.
   *  - Close `uuid` again and re-open it additively. That tears down and rebuilds
   *    an editor that is already mounted, running a Super note back through the
   *    checklist-ownership handover for no reason.
   *
   * So REPAIR the takeover instead: the note the tab held before the burst
   * (`displaced`, captured by the row on the first click of the burst, together
   * with that tab's index) is re-opened in its own tile AT THAT INDEX, and the
   * double-clicked note is left active. The end state — both notes open, the
   * displaced one in its original slot, the double-clicked one in a tab of its
   * own and focused — is indistinguishable in the tab bar from having opened
   * `uuid` additively in the first place, and costs exactly one extra controller
   * with nothing closed.
   *
   * Interaction with the earlier editor-duplication fix (t99's
   * `openingControllersByUuid` in ItemGroupController, which exists BECAUSE a
   * second click on an already-selected row reaches `openNote` while the first
   * open is still awaiting `initialize()`): this method never opens `uuid` a
   * second time when it is already open, so it cannot reintroduce a duplicate
   * tab for one note. The only note it opens is the displaced one, and only after
   * confirming that note is NOT currently open.
   */
  openListItemInNewTabFromDoubleClick = async (
    uuid: UuidString,
    displaced: { uuid: UuidString; index: number } | undefined,
  ): Promise<void> => {
    const group = this.itemControllerGroup

    const isOpen = (candidate: UuidString) =>
      group.itemControllers.some((controller) => controller.item?.uuid === candidate)

    if (!isOpen(uuid)) {
      /**
       * The first click did not actually open it — a protections prompt was
       * declined, or a vault/account boundary cancelled the open. There is no
       * takeover to repair, and the gesture still has to honour what it promises,
       * so open it additively. (`openNoteInNewTile` is itself a no-op if the note
       * cannot be resolved, which is the right answer here too.)
       */
      await this.openNoteInNewTile(uuid)
      return
    }

    if (!displaced || displaced.uuid === uuid) {
      // Nothing was open before the burst, or the same note already was: the note
      // has its own tab and nothing was displaced.
      return
    }

    if (isOpen(displaced.uuid)) {
      // The displaced note is still open, so the single click never took its tab
      // over — its tab was locked, and `uuid` was already given one of its own.
      return
    }

    const previousItem = this.itemManager.findItem(displaced.uuid)
    if (!previousItem) {
      // No longer resolvable: an unsaved template that was never inserted, or a
      // delete that landed in between. Nothing to restore.
      return
    }

    try {
      await this.itemControllerGroup.createItemController({
        ...(previousItem.content_type === ContentType.TYPES.File
          ? { file: previousItem as FileItem }
          : { note: previousItem as SNNote }),
        openInNewTile: true,
        insertAtIndex: displaced.index,
        keepActiveController: true,
      })
    } catch (error) {
      if (error instanceof ChecklistEditorOpeningCanceledError) {
        return
      }
      throw error
    }

    await this.publishCrossControllerEventSync(CrossControllerEvent.ActiveEditorChanged)
  }

  async openFile(fileUuid: string): Promise<void> {
    if (this.getActiveItemController()?.item.uuid === fileUuid) {
      return
    }

    const file = this.itemManager.findItem<FileItem>(fileUuid)
    if (!file) {
      console.warn('Tried accessing a non-existant file of UUID ' + fileUuid)
      return
    }

    await this.itemControllerGroup.createItemController({ file })
  }

  setCompletedFullSync = (completed: boolean) => {
    this.completedFullSync = completed
  }

  setShowDisplayOptionsMenu = (enabled: boolean) => {
    this.showDisplayOptionsMenu = enabled
  }

  get isFiltering(): boolean {
    return !!this.noteFilterText && this.noteFilterText.length > 0
  }

  /**
   * Standard Red Notes: the current search bar text parsed into structured
   * operators + free text. Recomputed only when noteFilterText changes. Operators
   * (tag:, type:, is:, in:, created:, updated:, negation, quoted phrases) are
   * applied as a web-side predicate; the residual free text is what the existing
   * model substring search / relevance / index path operates on.
   */
  get parsedSearchQuery(): ParsedSearchQuery {
    return parseSearchQuery(this.noteFilterText)
  }

  /**
   * The portion of the search text that should drive the existing full-text
   * match. Equal to the whole query when no operators are used (preserving the
   * original behavior); otherwise just the free-text remainder.
   */
  private get searchFreeText(): string {
    return this.parsedSearchQuery.freeText
  }

  setFilesFolderFilter = (filter: FilesFolderFilter): void => {
    this.filesFolderFilter = filter
  }

  /**
   * Standard Red Notes: FilesView gallery sort + selection mutators. Live on the
   * controller so they survive the FilesView remount on pane/tab switches. Selection
   * is additive-aware: `toggleFilesViewSelection(uuid, additive)` mirrors a
   * Ctrl/Cmd+click — when `additive` is false and the file is not already the sole
   * selection, the previous selection is replaced; otherwise the file is toggled into
   * the existing set.
   */
  setFilesViewSortBy = (sortBy: FilesSortBy): void => {
    this.filesViewSortBy = sortBy
  }

  toggleFilesViewSortDirection = (): void => {
    this.filesViewSortDirection = this.filesViewSortDirection === 'asc' ? 'dsc' : 'asc'
  }

  toggleFilesViewSelection = (uuid: UuidString, additive: boolean): void => {
    const next = new Set(this.filesViewSelectedUuids)
    const alreadySelected = next.has(uuid)
    if (!additive && !alreadySelected && next.size > 0) {
      // Plain click while a selection exists: replace it with just this file.
      next.clear()
      next.add(uuid)
    } else if (alreadySelected) {
      next.delete(uuid)
    } else {
      next.add(uuid)
    }
    this.filesViewSelectedUuids = next
  }

  selectAllFilesViewFiles = (uuids: UuidString[]): void => {
    this.filesViewSelectedUuids = new Set(uuids)
  }

  clearFilesViewSelection = (): void => {
    if (this.filesViewSelectedUuids.size === 0) {
      return
    }
    this.filesViewSelectedUuids = new Set()
  }

  /** Drop any selected uuids whose file no longer exists in the given set. */
  pruneFilesViewSelection = (existingUuids: Set<UuidString>): void => {
    let changed = false
    const next = new Set<UuidString>()
    for (const uuid of this.filesViewSelectedUuids) {
      if (existingUuids.has(uuid)) {
        next.add(uuid)
      } else {
        changed = true
      }
    }
    if (changed) {
      this.filesViewSelectedUuids = next
    }
  }

  setSearchCaseSensitive = (caseSensitive: boolean): void => {
    if (this.searchCaseSensitive === caseSensitive) {
      return
    }
    this.searchCaseSensitive = caseSensitive
    if (this.isFiltering) {
      this.reloadNotesDisplayOptions()
      void this.reloadItems(ItemsReloadSource.FilterTextChange)
    }
  }

  /**
   * Map a displayable note/file into the shape the search predicate consumes.
   *
   * The body MUST be resolved through the same fallback the model's substring matcher
   * uses (searchableBodyForItem). Under `lazyDecryptEnabled` a cold-loaded note is
   * "lite": its `text` is stripped from memory and only `preview_plain`/`preview_html`
   * stay resident. Reading `text` directly here made the operator predicate disagree
   * with the model filter that already admitted the note on its preview, so the note
   * dropped out of the result and returned only after something else hydrated it —
   * i.e. the same query silently yielded different notes over time.
   */
  private createOperatorMatcher(predicate: (note: SearchableNote) => boolean) {
    // One synchronous view per filter pass. Concurrent reloads never share a
    // cursor, and expensive fields are touched only when the query needs them.
    let item: ListableContentItem
    let noteLike: {
      title?: string
      text?: string
      preview_plain?: string
      preview_html?: string
      noteType?: NoteType
      editorIdentifier?: string
      protected?: boolean
      pinned?: boolean
      archived?: boolean
      starred?: boolean
      trashed?: boolean
      locked?: boolean
    }
    // Operators such as is:pinned and in:title need no body hydration, tags or file graph.
    const { protections, itemManager } = this
    // The model has already enforced visibility. Never turn index hits into rows
    // or reuse a previous revision's text after the live item was replaced.
    const indexedBody = () => {
      const body = this.indexedLiteBodies.get(item as SNNote)
      return body && !noteLike.protected && this.isSearchIndexEnabled && itemManager.findItem(item.uuid) === item
        ? body
        : undefined
    }
    let protectedByPin: boolean | undefined
    const pinProtected = () => (protectedByPin ??= protections.requiresPasscode(item))
    const view: SearchableNote = {
      get title() {
        return noteLike.title ?? ''
      },
      get text() {
        if (pinProtected()) {
          return ''
        }
        const rawText = noteLike.text
        return rawText
          ? extractPlaintextFromNoteText(rawText, noteLike.noteType)
          : (indexedBody() ?? searchableBodyForItem(item) ?? '')
      },
      get noteType() {
        return noteLike.noteType ?? noteLike.editorIdentifier?.split('.').pop()
      },
      get tagTitles() {
        return itemManager.getSortedTagsForItem(item).map((tag) => tag.title)
      },
      get protected() {
        return noteLike.protected === true || pinProtected()
      },
      get pinned() {
        return noteLike.pinned ?? false
      },
      get archived() {
        return noteLike.archived ?? false
      },
      get starred() {
        return noteLike.starred ?? false
      },
      get trashed() {
        return noteLike.trashed ?? false
      },
      get locked() {
        return noteLike.locked ?? false
      },
      get hasFiles() {
        return itemManager.itemsReferencingItem(item).some(isFile)
      },
      get createdAt() {
        return item.created_at?.getTime() ?? 0
      },
      get updatedAt() {
        return (item.userModifiedDate ?? item.created_at)?.getTime() ?? 0
      },
    }
    return (next: ListableContentItem) => {
      item = next
      noteLike = next as unknown as typeof noteLike
      protectedByPin = undefined
      return predicate(view)
    }
  }

  /**
   * Standard Red Notes: apply the advanced-search operator predicate (tag:, type:,
   * is:, in:, created:/updated:, negation, quoted phrases) to the already
   * model-filtered items. When the query has no operators this is a no-op, so the
   * original full-text behavior is preserved exactly. The free-text part of the
   * query is still enforced by the model substring filter; here we additionally
   * enforce operator constraints and any negated / scoped (`in:`) free text.
   */
  private applyOperatorFilter(items: ListableContentItem[], current = () => true) {
    const parsed = this.parsedSearchQuery
    const needsPredicate =
      parsed.hasOperators || parsed.freeTextTerms.some((term) => term.negated) || this.searchCaseSensitive
    if (!needsPredicate || items.length === 0) {
      return items
    }

    const predicate = buildSearchPredicate(parsed, { caseSensitive: this.searchCaseSensitive })
    const matches = this.createOperatorMatcher(predicate)
    return items.length >= LARGE_LIST
      ? filterLargeExplorerItems(items.slice(), matches, current)
      : items.filter(matches)
  }

  reloadItems = async (source: ItemsReloadSource): Promise<void> => {
    this.sortAbort?.abort()
    const generation = ++this.listGeneration
    if (this.reloadItemsPromise) {
      await this.reloadItemsPromise
      if (generation !== this.listGeneration) {
        return
      }
    }

    this.reloadItemsPromise = this.performReloadItems(source)

    await this.reloadItemsPromise
  }

  private async performReloadItems(source: ItemsReloadSource) {
    const tag = this.navigationController.selected
    if (!tag) {
      return
    }

    const displayed = this.itemManager.getDisplayableNotesAndFiles()
    const generation = this.listGeneration
    const current = () => this.listGeneration === generation
    const filtering = this.applyOperatorFilter(displayed, current)
    const filtered = Array.isArray(filtering) ? filtering : await filtering
    if (!filtered || !current()) {
      return
    }
    const rankQuery = filtered.length >= LARGE_LIST ? this.scorableQuery : ''
    if (!rankQuery) {
      this.relevanceCache = undefined
    }
    const candidates = rankQuery
      ? await this.orderLargeSearchResults(filtered === displayed ? filtered.slice() : filtered, rankQuery, current)
      : this.applySearchOrdering(filtered)
    if (!candidates || !current()) {
      return
    }
    const sort = this.explorerSort
    const large = candidates.length >= LARGE_LIST
    // Snapshot manager-owned arrays before yielding. Publish rows, pins and
    // positions atomically so a click never resolves against a partial index.
    if (!large || sort?.column !== this.orderCache.sort?.column || sort?.locale !== this.orderCache.sort?.locale) {
      this.orderCache = {}
    }
    const direct = candidates === displayed && !sort
    const notes: SNNote[] = direct ? [] : this.itemManager.getDisplayableNotes().slice()
    const items =
      large && sort
        ? await orderLargeExplorerItems(
            candidates === displayed ? candidates.slice() : candidates,
            sort,
            current,
            yieldListWork,
            this.orderCache,
            (keys, pins, options) => {
              this.sortAbort = new AbortController()
              return sortExplorerRuns(keys, pins, options, this.sortAbort.signal)
            },
          )
        : sort
          ? orderExplorerItems(candidates, sort)
          : candidates === displayed
            ? candidates.slice()
            : candidates
    if (!items || !current()) {
      return
    }

    let itemsIndexByUuid = this.itemsIndexByUuid
    const previous = this.items
    let reuse = large && items.length === previous.length
    const previousNotes = direct && reuse && this.previousDirectNotesOnly ? this.notes : undefined
    if (!reuse) {
      itemsIndexByUuid = new Map()
    }
    let deadline = performance.now() + 6
    const pinned: string[] = []
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      // List rows are immutable revisions. Comparing positions avoids hashing
      // every UUID on a sparse edit, even when the changed row has a new title.
      const unchanged = item === previous[i]
      const uuid = reuse && unchanged ? undefined : item.uuid
      if (reuse && !unchanged && previous[i].uuid !== uuid) {
        reuse = false
        itemsIndexByUuid = new Map()
        for (let j = 0; j < i; j++) {
          itemsIndexByUuid.set(items[j].uuid, j)
          if (large && (j & 1023) === 1023 && performance.now() >= deadline) {
            await yieldListWork()
            if (!current()) {
              return
            }
            deadline = performance.now() + 6
          }
        }
      }
      if (!reuse) {
        itemsIndexByUuid.set(uuid!, i)
      }
      if (large && (i & 1023) === 1023 && performance.now() >= deadline) {
        await yieldListWork()
        if (!current()) {
          return
        }
        deadline = performance.now() + 6
      }
      if (pinned.length < MAX_PINNED_NOTES && item.pinned && isNote(item) && !item.trashed) {
        pinned.push(uuid ?? item.uuid)
      }
      if (previousNotes && unchanged) {
        notes.push(previousNotes[i])
      } else if (direct && isNote(item)) {
        notes.push(item)
      }
    }

    runInAction(() => {
      // Keep the controller isolated from manager-owned arrays.
      this.previousDirectNotesOnly = direct && notes.length === items.length
      this.notes = notes
      this.items = items
      this.itemsIndexByUuid = itemsIndexByUuid
      this.launchPinnedUuids = pinned
    })

    await this.recomputeSelectionAfterItemsReload(source)
  }

  /**
   * Optional AI-powered search ranking (off by default). When enabled and a
   * search query is active, reorder the already substring-filtered items by
   * local BM25 relevance so the most pertinent notes surface first. Runs entirely
   * client-side over decrypted items, so end-to-end encryption is preserved.
   */
  private applyAiSearchRanking(items: ListableContentItem[]): ListableContentItem[] {
    const query = this.searchFreeText
    if (!query || query.length === 0 || items.length === 0) {
      return items
    }
    const enabled = this.preferences.getValue(
      PrefKey.AiPoweredSearchEnabled,
      PrefDefaults[PrefKey.AiPoweredSearchEnabled],
    )
    if (!enabled) {
      return items
    }

    const docs = items.map((item) => ({
      uuid: item.uuid,
      title: item.title ?? '',
      text: (item as { text?: string }).text ?? '',
    }))
    const hits = retrieve(docs, query, { perNote: true, limit: docs.length })
    if (hits.length === 0) {
      return items
    }

    return orderByExplorerRank(
      items,
      hits.map((hit) => hit.noteUuid),
    )
  }

  /**
   * Map a note/file item to the shape the search index consumes. Files have no
   * text body; only their title is indexable.
   *
   * Super notes store Lexical editor-state JSON in `text`; indexing that raw JSON
   * would let the index match on internal node keys instead of the readable
   * prose. We run {@link extractPlaintextFromNoteText} so Super notes are indexed
   * (and therefore searched/ranked) by their visible text. Plain notes pass the
   * text through unchanged.
   */
  private toIndexableNote(item: { uuid: string; title?: string; text?: string; noteType?: NoteType }): IndexableNote {
    const rawText = item.text ?? ''
    // Apply the same combined title/body cap before retaining or cloning hydrated prose.
    const title = item.title ?? ''
    const limit = this.searchIndexMaxBodyLength > 0 ? this.searchIndexMaxBodyLength : 50_000
    const text = extractPlaintextFromNoteText(rawText, item.noteType, Math.max(0, limit - title.length - 1))
    return { uuid: item.uuid, title, text }
  }

  /**
   * LAZY-DECRYPT: build the full set of indexable notes for a FULL (re)build,
   * re-hydrating the body of any "lite" (body-stripped) note from IndexedDB so the
   * background search index covers real prose. Resident bodies need no disk read.
   */
  private async buildIndexableNotes(
    notes: readonly SNNote[],
    revision: number,
    liteBodies: WeakMap<SNNote, string>,
  ): Promise<IndexableNote[]> {
    const unique = new Map<string, SNNote>()
    // getScopedIndexableNotes already captured a private array before the first yield.
    const limit = this.searchIndexMaxBodyLength > 0 ? this.searchIndexMaxBodyLength : 50_000
    let deadline = performance.now() + 6
    for (let i = 0; i < notes.length; i++) {
      const note = notes[i]
      unique.set(note.uuid, note)
      if ((i & 1023) === 1023 && performance.now() >= deadline) {
        await yieldListWork()
        if (revision !== this.indexRevision) {
          return []
        }
        deadline = performance.now() + 6
      }
    }
    const source = unique.values()
    const results: IndexableNote[] = []
    let cursor = 0
    const hydrate = async (end: number) => {
      while (revision === this.indexRevision && cursor < end) {
        if (performance.now() >= deadline) {
          return
        }
        const position = cursor++
        const note = source.next().value!
        const title = note.title ?? ''
        // The title and separator can consume the whole allowance. In that
        // case no body bytes can reach the index or the lite preview cache.
        if (title.length + 1 >= limit) {
          results[position] = { uuid: note.uuid, title, text: '' }
          continue
        }
        const lite = isLiteNote(note)
        let text = ''
        if (!this.protections.requiresPasscode(note)) {
          if (lite) {
            try {
              text = await getFullNoteText(this.sync, note)
            } catch {
              // One unreadable payload should not discard the rest of the index.
            }
            if (revision !== this.indexRevision) {
              return
            }
            text = this.protections.requiresPasscode(note) ? '' : text || searchableBodyForItem(note) || ''
          } else {
            text = note.text
          }
        }
        const entry = this.toIndexableNote({ uuid: note.uuid, title, text, noteType: note.noteType })
        results[position] = entry
        if (lite && entry.text && !note.protected) {
          liteBodies.set(note, entry.text)
        }
      }
    }
    while (revision === this.indexRevision && cursor < unique.size) {
      const end = Math.min(cursor + 256, unique.size)
      await Promise.all(Array.from({ length: Math.min(8, end - cursor) }, () => hydrate(end)))
      // Do not pay a clamped browser timer for every 256 small resident
      // notes. Heavy Super documents can exhaust the slice in far fewer.
      if (cursor < unique.size && performance.now() >= deadline) {
        await yieldListWork()
        deadline = performance.now() + 6
      }
    }
    return results
  }

  /**
   * Standard Red Notes: replace the index inclusion/exclusion scope (whitelist /
   * blacklist by tag). Called by the SearchIndexRunner when the user edits the
   * scope in the Search & Indexing pane. The runner then triggers a rebuild so the
   * new scope is applied; we don't rebuild here to keep this a pure state setter.
   */
  setSearchIndexScope = (scope: SearchIndexScope): void => {
    if (scope.mode !== this.searchIndexScope.mode || scope.tagIds.join() !== this.searchIndexScope.tagIds.join()) {
      this.flushSearchIndex()
    }
    this.searchIndexScope = scope
  }

  /**
   * The displayable notes that pass the current index scope. In the default 'all'
   * mode this is exactly getDisplayableNotes(); in include/exclude mode it drops
   * notes by tag membership (resolved via the existing tag/reference API).
   */
  private getScopedIndexableNotes(ceiling: number): SNNote[] | undefined {
    const notes = this.itemManager.getDisplayableNotes()
    const scope = this.searchIndexScope
    // Large accounts retry this path on each fallback query. Check the
    // unfiltered count before copying any rows when no tag filter applies.
    if (scope.mode === 'all' || !scope.tagIds.length) {
      return notes.length > ceiling ? undefined : notes.slice()
    }
    const scoped = filterNotesByScope(notes, scope, (note) =>
      this.itemManager.getSortedTagsForItem(note).map((tag) => tag.uuid),
    )
    return scoped.length > ceiling ? undefined : scoped
  }

  /** True when a note passes the current index scope (used to gate incremental updates). */
  private isNoteIndexable(item: { uuid: string }): boolean {
    const scope = this.searchIndexScope
    const note = this.itemManager.findItem<SNNote>(item.uuid)
    if (note && this.protections.requiresPasscode(note)) {
      return false
    }
    if (scope.mode === 'all' || scope.tagIds.length === 0) {
      return true
    }
    if (!note) {
      // Removals can't be resolved to a note; treat as indexable so the removal is
      // still forwarded to the index (a no-op if it was never indexed).
      return true
    }
    const noteTagIds = this.itemManager.getSortedTagsForItem(note).map((tag) => tag.uuid)
    return isNoteInSearchIndexScope(scope, noteTagIds)
  }

  /** Buffer item-stream changes for a debounced, coalesced incremental index update. */
  private collectIndexUpdates(
    changed: { uuid: string; title?: string; text?: string; noteType?: NoteType }[],
    inserted: { uuid: string; title?: string; text?: string; noteType?: NoteType }[],
    removed: { uuid: string }[],
  ): void {
    if (!this.searchIndex.isBuilt && this.indexBuild?.revision !== this.indexRevision) {
      return
    }
    for (const item of removed) {
      this.pendingIndexChanges.delete(item.uuid)
      this.pendingIndexRemovals.add(item.uuid)
    }
    for (const item of [...changed, ...inserted]) {
      if (this.isNoteIndexable(item)) {
        this.pendingIndexRemovals.delete(item.uuid)
        this.pendingIndexChanges.set(item.uuid, this.toIndexableNote(item))
      } else {
        // A note that has moved OUT of the index scope (e.g. gained a blacklisted
        // tag) must be evicted from the live index.
        this.pendingIndexChanges.delete(item.uuid)
        this.pendingIndexRemovals.add(item.uuid)
      }
    }
    this.flushIndexUpdates()
  }

  /**
   * Standard Red Notes: force a full (re)build of the background search index over
   * the currently displayable notes, off the main thread. Used by the
   * SearchIndexRunner's manual "Rebuild now" action and its scheduler tick.
   * Resolves once the worker (or inline fallback) has rebuilt and the main-thread
   * index has adopted the result.
   */
  async rebuildSearchIndex(): Promise<void> {
    this.reconcileSearchIndexOptions()
    const revision = this.indexRevision
    const previous = this.indexBuild
    if (previous?.revision === revision) {
      return previous.promise
    }
    const ceiling = this.maxIndexedNotes
    const notes = this.getScopedIndexableNotes(ceiling)
    if (!notes) {
      // Too many displayable notes to safely build the full Tier-2 index; leave it
      // off (Tier-1 substring/preview search still works) to avoid OOM.
      log(
        LoggingDomain.Search,
        'Skipping search index rebuild: displayable notes exceed MaxIndexedNotes ceiling',
        ceiling,
      )
      return
    }
    const index = this.searchIndex
    const build = async () => {
      // On invalidation let outstanding reads settle before starting a replacement.
      if (previous) {
        await previous.promise.catch(() => undefined)
      }
      if (revision !== this.indexRevision) {
        return
      }
      const liteBodies = new WeakMap<SNNote, string>()
      const entries = await this.buildIndexableNotes(notes, revision, liteBodies)
      if (revision !== this.indexRevision) {
        return
      }
      await index.rebuild(entries, { immutableSnapshot: true })
      if (revision === this.indexRevision) {
        this.indexedLiteBodies = liteBodies
      }
    }
    const promise = Promise.resolve()
      .then(build)
      .finally(() => {
        if (this.indexBuild?.promise !== promise) {
          return
        }
        this.indexBuild = undefined
        // The first build has no live index yet. Replay the latest change per UUID
        // across both the asynchronous body reads and worker tokenization.
        this.applyPendingIndexUpdates()
      })
    this.indexBuild = { revision, promise }
    return promise
  }

  /** Configured ceiling above which the full Tier-2 index build is skipped (OOM guard). */
  private get maxIndexedNotes(): number {
    return this.preferences.getValue(PrefKey.MaxIndexedNotes, PrefDefaults[PrefKey.MaxIndexedNotes])
  }

  /**
   * Recreate the background index when either the query-cache size or the per-note
   * body cap pref changed, so both stay in sync with the user's preferences. The
   * body cap is wired through as SearchIndex's maxTextLengthPerNote.
   */
  private reconcileSearchIndexOptions(): void {
    const cacheSize = this.preferences.getValue(
      PrefKey.SearchQueryCacheSize,
      PrefDefaults[PrefKey.SearchQueryCacheSize],
    )
    const maxBodyLength = this.preferences.getValue(
      PrefKey.MaxIndexedBodyLength,
      PrefDefaults[PrefKey.MaxIndexedBodyLength],
    )
    if (cacheSize !== this.searchIndexCacheSize || maxBodyLength !== this.searchIndexMaxBodyLength) {
      this.searchIndexCacheSize = cacheSize
      this.searchIndexMaxBodyLength = maxBodyLength
      const wasKilled = this.searchIndex.isKilled
      this.flushSearchIndex()
      this.searchIndex.destroy()
      this.searchIndex = new ThreadedSearchIndex({
        queryCacheSize: cacheSize,
        maxTextLengthPerNote: maxBodyLength,
      })
      // The fresh instance spawns a live worker; preserve a prior user "kill" so a
      // pref change doesn't silently revive a thread the user deliberately stopped.
      if (wasKilled) {
        this.searchIndex.killWorker()
      }
      // Re-attach the progress subscriber to the new instance (it lived on the old one).
      this.searchIndex.setProgressListener(this.searchIndexProgressListener)
    }
  }

  /** Clear the background search index; the next query rebuilds it lazily. */
  flushSearchIndex(): void {
    this.indexRevision++
    this.relevanceCache = undefined
    this.indexedLiteBodies = new WeakMap()
    this.pendingIndexChanges.clear()
    this.pendingIndexRemovals.clear()
    this.searchIndex.flush()
  }

  /**
   * Register (or clear, with null) the "current job" progress subscriber. Kept on the
   * controller so it can be re-attached across ThreadedSearchIndex swaps. Used by the
   * SearchIndexRunner to drive the live progress readout in the settings UI.
   */
  setSearchIndexProgressListener(listener: SearchIndexProgressListener | null): void {
    this.searchIndexProgressListener = listener
    this.searchIndex.setProgressListener(listener)
  }

  /**
   * Hard-stop the background index Web Worker (user action). Terminates the thread
   * and prevents auto-restart; search degrades to the already-built local index /
   * substring fallback. Reversible via restartSearchIndexWorker().
   */
  killSearchIndexWorker(): void {
    this.indexRevision++
    this.searchIndex.killWorker()
  }

  /** Re-spawn the background index Web Worker after a kill; safe if already live. */
  restartSearchIndexWorker(): void {
    this.searchIndex.restartWorker()
  }

  /** Snapshot of the background index's current state for the settings UI. */
  get searchIndexState(): { isBuilt: boolean; size: number; isThreaded: boolean; isKilled: boolean } {
    return {
      isBuilt: this.searchIndex.isBuilt,
      size: this.searchIndex.size,
      isThreaded: this.searchIndex.isThreaded,
      isKilled: this.searchIndex.isKilled,
    }
  }

  /** Whether the configurable client-side search index path is enabled. */
  private get isSearchIndexEnabled(): boolean {
    return this.preferences.getValue(PrefKey.SearchIndexEnabled, PrefDefaults[PrefKey.SearchIndexEnabled])
  }

  /**
   * Decide how the already substring-filtered items are ordered for the current
   * query. Precedence:
   *  1. Fast inverted-index path (SearchIndexEnabled) — reorders by indexed
   *     relevance, with the AI/BM25 ranking applied when AiPoweredSearchEnabled.
   *  2. AI-powered BM25 ranking alone (AiPoweredSearchEnabled).
   *  3. Plain substring order (the existing default).
   * Falls back to substring order whenever the index can't handle the query.
   */
  private applySearchOrdering(items: ListableContentItem[]): ListableContentItem[] {
    // First run the existing algorithmic ordering (relevance → index → BM25 →
    // substring). The AI contextual re-rank is then layered ON TOP of that order,
    // so it builds on — never replaces — the algorithmic pipeline.
    const algorithmic = this.applyAlgorithmicOrdering(items)
    return this.applyContextualAiOrdering(algorithmic)
  }

  /** The existing (non-AI-provider) ordering precedence. */
  private applyAlgorithmicOrdering(items: ListableContentItem[]): ListableContentItem[] {
    const relevance = this.applyRelevanceOrdering(items)
    if (relevance) {
      return relevance
    }
    return this.orderWithoutRelevance(items)
  }

  // Substring search accepts queries the scorer cannot tokenize, including
  // a single initial keystroke. Every row would score zero, so go directly
  // to the usual fallback without extracting bodies or caching zeroes.
  private get scorableQuery(): string {
    if (!this.relevanceSortActive) {
      return ''
    }
    const query = this.searchFreeText
    return query && relevanceTokenize(query).length ? query : ''
  }

  private async orderLargeSearchResults(items: ListableContentItem[], query: string, current: () => boolean) {
    // Only numeric scores survive a reload. Weak keys bind them to immutable
    // revisions, never UUIDs, and only the live filtered rows enter the ranking.
    if (this.relevanceCache?.query !== query) {
      this.relevanceCache = { query, scores: new WeakMap() }
    }
    const { scores } = this.relevanceCache
    const score = createRelevanceScorer(query)
    const ranked = await rankLargeExplorerItems(
      items,
      (item) => {
        const known = scores.get(item)
        if (known !== undefined) {
          return known
        }
        const value = score(this.relevanceFields(item))
        scores.set(item, value)
        return value
      },
      current,
    )
    if (!current() || ranked === undefined || this.relevanceCache?.scores !== scores) {
      return
    }
    return this.applyContextualAiOrdering(ranked ?? this.orderWithoutRelevance(items))
  }

  private relevanceFields(item: ListableContentItem) {
    return {
      title: item.title ?? '',
      text: extractPlaintextFromNoteText(
        (item as { text?: string }).text ?? '',
        (item as { noteType?: NoteType }).noteType,
      ),
    }
  }

  private orderWithoutRelevance(items: ListableContentItem[]) {
    const indexed = this.applySearchIndexOrdering(items)
    if (indexed) {
      return indexed
    }
    return this.applyAiSearchRanking(items)
  }

  /**
   * Standard Red Notes: optional AI-assisted CONTEXTUAL re-ranking, layered on top
   * of the algorithmic order. A no-op (returns the input unchanged) unless a
   * "Search with AI" re-rank has completed FOR THE CURRENT free-text query — so
   * the default-off path, and any query other than the one the user explicitly ran
   * AI search on, behaves exactly like the algorithmic ordering.
   *
   * The stored ordering covers only the bounded top-N candidates that were sent to
   * the provider; applyAiOrdering places those first (in the model's order) and
   * keeps every other item in its existing relative position, so nothing the
   * algorithmic search surfaced disappears.
   */
  private applyContextualAiOrdering(items: ListableContentItem[]): ListableContentItem[] {
    if (!this.aiContextualOrder || this.aiContextualOrder.length === 0) {
      return items
    }
    if (this.aiContextualQuery !== this.searchFreeText) {
      return items
    }
    return applyAiOrdering(items, this.aiContextualOrder)
  }

  /**
   * The bounded set of candidates the AI re-rank should operate on: the current
   * top-N algorithmically-ordered items (titles + plain-text bodies), capped to
   * keep exposure small. The React "Search with AI" action reads this, sends it to
   * the provider, and hands the resulting order back via setAiContextualOrder.
   */
  getAiRerankCandidates(limit = DEFAULT_AI_RERANK_CANDIDATE_LIMIT): RerankCandidate[] {
    return this.items.slice(0, limit).map((item) => ({
      uuid: item.uuid,
      title: item.title ?? '',
      text: extractPlaintextFromNoteText(
        this.protections.requiresPasscode(item) ? '' : ((item as { text?: string }).text ?? ''),
        (item as { noteType?: NoteType }).noteType,
      ),
    }))
  }

  /** The free-text query the AI re-rank should be run for (matches what's applied). */
  get aiRerankQuery(): string {
    return this.searchFreeText
  }

  setAiContextualLoading = (loading: boolean): void => {
    this.aiContextualLoading = loading
  }

  /**
   * Store a completed AI re-rank ordering for a specific query and reorder the
   * list. Ignored if the user has since changed the query (stale result).
   */
  setAiContextualOrder = (query: string, orderedUuids: string[]): void => {
    if (query !== this.searchFreeText) {
      return
    }
    this.aiContextualQuery = query
    this.aiContextualOrder = orderedUuids
    void this.reloadItems(ItemsReloadSource.DisplayOptionsChange)
  }

  /** Drop any AI ordering (e.g. when the query changes or search is cleared). */
  clearAiContextualOrder = (): void => {
    if (this.aiContextualOrder === null && this.aiContextualQuery === null) {
      return
    }
    this.aiContextualOrder = null
    this.aiContextualQuery = null
  }

  /**
   * Standard Red Notes: highest-precedence search ordering. When the user has the
   * "Relevance" sort active and a query is present, order the already
   * substring-filtered items by the pure relevance scorer (best match first).
   *
   * Returns null (so the caller falls back to index/BM25/substring order) when
   * relevance sort is off or there is no active query. Items that score 0 for the
   * query keep their existing relative order after the scored matches, so nothing
   * the substring filter surfaced disappears.
   */
  private applyRelevanceOrdering(items: ListableContentItem[]): ListableContentItem[] | null {
    const query = this.scorableQuery
    if (!query || items.length === 0) {
      return null
    }

    const scorable = items.map((item) => ({ uuid: item.uuid, ...this.relevanceFields(item) }))

    const rankedUuids = rankNotesByRelevance(scorable, query)
    if (rankedUuids.length === 0) {
      return null
    }

    return orderByExplorerRank(items, rankedUuids)
  }

  /**
   * Fast path: use the client-side inverted index to order/limit results.
   * Returns null (so the caller falls back to substring/BM25 behavior) when the
   * feature is off, there is no query, the query is too short, or the index has
   * nothing to say for this query.
   *
   * The index is built lazily here over the currently displayable notes the
   * first time it is needed, then kept fresh incrementally from the item stream.
   */
  private applySearchIndexOrdering(items: ListableContentItem[]): ListableContentItem[] | null {
    const query = this.searchFreeText
    if (!query || items.length === 0 || !this.isSearchIndexEnabled) {
      return null
    }

    const minLength = this.preferences.getValue(
      PrefKey.SearchMinQueryLength,
      PrefDefaults[PrefKey.SearchMinQueryLength],
    )
    if (query.trim().length < minLength) {
      return null
    }

    // Honor the configured query-cache size and per-note body cap; recreate the
    // index if either changed so its bounds stay in sync with the user's prefs.
    this.reconcileSearchIndexOptions()

    // Kick off a lazy build OFF the main thread. The build is fire-and-forget:
    // until it completes, search() below returns null and we fall back to substring
    // ordering. The built index is adopted on the main thread when ready, and a
    // subsequent reload uses it. The note set is assembled via buildIndexableNotes,
    // which re-hydrates any lazy-decrypt "lite" bodies first (a no-op with the flag
    // off), so the index covers real prose. Guarded by isBuilt so we don't rebuild
    // on every query, and by the MaxIndexedNotes ceiling so a huge account never
    // triggers the OOM-prone full build (Tier-1 substring/preview search still works).
    if (!this.searchIndex.isBuilt) {
      void this.rebuildSearchIndex().catch(() => undefined)
    }

    const rank = this.preferences.getValue(PrefKey.AiPoweredSearchEnabled, PrefDefaults[PrefKey.AiPoweredSearchEnabled])
    const matchedUuids = this.searchIndex.search(query, { rank })
    if (matchedUuids === null) {
      // Index can't handle this query (e.g. only special chars); fall back.
      return null
    }

    // Intersect index results with the substring-filtered `items` so we never
    // surface notes the existing display-options filter excluded (tags, archived,
    // trashed, protected, vaults). This keeps correctness identical to substring
    // search while letting the index decide ordering/relevance.
    return orderByExplorerRank(items, matchedUuids)
  }

  private shouldLeaveSelectionUnchanged = (activeController: NoteViewController | FileViewController | undefined) => {
    return activeController instanceof NoteViewController && activeController.isTemplateNote
  }

  /**
   * In some cases we want to keep the selected item open even if it doesn't appear in results,
   * for example if you are inside tag Foo and remove tag Foo from the note, we want to keep the note open.
   */
  private shouldCloseActiveItem = (activeItem: SNNote | FileItem | undefined, source?: ItemsReloadSource) => {
    if (source === ItemsReloadSource.UserTriggeredTagChange) {
      log(LoggingDomain.Selection, 'shouldCloseActiveItem true due to ItemsReloadSource.UserTriggeredTagChange')
      return true
    }

    const activeItemExistsInUpdatedResults = activeItem !== undefined && this.itemsIndexByUuid.has(activeItem.uuid)

    // A restored file tab can be open beside a notes-only list. A background
    // reload must not close it just because that list excludes files. Explicit
    // navigation above and actual item removal below still close the tab.
    if (activeItem && isFile(activeItem) && this.itemManager.findItem(activeItem.uuid)) {
      return false
    }

    const closeBecauseActiveItemIsFileAndDoesntExistInUpdatedResults =
      activeItem && isFile(activeItem) && !activeItemExistsInUpdatedResults

    if (closeBecauseActiveItemIsFileAndDoesntExistInUpdatedResults) {
      log(LoggingDomain.Selection, 'shouldCloseActiveItem closeBecauseActiveItemIsFileAndDoesntExistInUpdatedResults')
      return true
    }

    const firstItemInNewResults = this.getFirstNonProtectedItem()

    const closePreviousItemWhenSwitchingToFilesBasedView =
      firstItemInNewResults && isFile(firstItemInNewResults) && !activeItemExistsInUpdatedResults

    if (closePreviousItemWhenSwitchingToFilesBasedView) {
      log(LoggingDomain.Selection, 'shouldCloseActiveItem closePreviousItemWhenSwitchingToFilesBasedView')
      return true
    }

    const isSearching = this.noteFilterText.length > 0

    const closeBecauseActiveItemDoesntExistInCurrentSystemView =
      !activeItemExistsInUpdatedResults && !isSearching && this.navigationController.isInAnySystemView()

    if (closeBecauseActiveItemDoesntExistInCurrentSystemView) {
      if (activeItem && activeItem.uuid === this.keepActiveItemOpenUuid) {
        log(LoggingDomain.Selection, 'shouldCloseActiveItem false due to keepActiveItemOpenUuid')
        return false
      }
      log(LoggingDomain.Selection, 'shouldCloseActiveItem closePreviousItemWhenSwitchingToFilesBasedView')
      return true
    }

    log(LoggingDomain.Selection, 'shouldCloseActiveItem false')
    return false
  }

  private shouldSelectNextItemOrCreateNewNote = (activeItem: SNNote | FileItem | undefined) => {
    if (activeItem?.uuid === this.keepActiveItemOpenUuid) {
      return false
    }

    const selectedView = this.navigationController.selected

    const isActiveItemTrashed = activeItem?.trashed
    const isActiveItemArchived = activeItem?.archived

    if (isActiveItemTrashed) {
      const selectedSmartViewShowsTrashed =
        selectedView instanceof SmartView && selectedView.predicate.keypathIncludesString('trashed')

      const shouldShowTrashedNotes =
        this.navigationController.isInSystemView(SystemViewId.TrashedNotes) ||
        this.searchOptionsController.includeTrashed ||
        selectedSmartViewShowsTrashed ||
        this.displayOptions.includeTrashed

      return !shouldShowTrashedNotes
    }

    if (isActiveItemArchived) {
      const selectedSmartViewShowsArchived =
        selectedView instanceof SmartView && selectedView.predicate.keypathIncludesString('archived')

      const shouldShowArchivedNotes =
        this.navigationController.isInSystemView(SystemViewId.ArchivedNotes) ||
        this.searchOptionsController.includeArchived ||
        selectedSmartViewShowsArchived ||
        this.displayOptions.includeArchived

      return !shouldShowArchivedNotes
    }

    return false
  }

  private shouldSelectActiveItem = (activeItem: SNNote | FileItem) => {
    return !this.isItemSelected(activeItem)
  }

  private get isExploringNotes(): boolean {
    return this.paneController?.activeViewTab?.id === AppPaneId.NotesExplorer
  }

  shouldSelectFirstItem = (itemsReloadSource: ItemsReloadSource) => {
    if (this._isNativeMobileWeb.execute().getValue()) {
      return false
    }

    const item = this.getFirstNonProtectedItem()
    if (item && isFile(item)) {
      return false
    }

    const selectedTag = this.navigationController.selected
    const isDailyEntry = selectedTag && isTag(selectedTag) && selectedTag.isDailyEntry
    if (isDailyEntry) {
      return false
    }

    const userChangedTag = itemsReloadSource === ItemsReloadSource.UserTriggeredTagChange
    const hasNoSelectedItem = !this.selectedUuids.size

    return userChangedTag || hasNoSelectedItem
  }

  private async recomputeSelectionAfterItemsReload(itemsReloadSource: ItemsReloadSource) {
    const activeController = this.getActiveItemController()

    /**
     * Standard Red Notes (t99): an editor handover is in flight, so WHICHEVER controller is
     * active right now is not the one the user is going to be looking at — it is the outgoing
     * one, about to be replaced by the incoming one the moment it finishes initializing. Every
     * inference below reads the active item to decide what should be selected, so drawing any
     * conclusion here is deciding the user's selection from state that is one swap out of date.
     *
     * The severe form of this was: creating a note publishes UnselectAllNotes first, so
     * `hasNoSelectedItem` was true for the whole flow, and the group controller used to close
     * the outgoing controller BEFORE constructing the incoming one — so there was no active
     * controller at all. This method then took its `shouldSelectFirstItem` branch, which
     * SELECTS and then OPENS the first note in the list, starting a second concurrent open that
     * closed the brand-new note out from under the user mid-keystroke. Because NoteView is
     * keyed on `controller.runtimeId`, that unmounted the title input too: focus lost, and the
     * typed-but-not-yet-saved title gone with it.
     *
     * The ordering fix in ItemGroupController keeps the outgoing controller listed until the
     * incoming one is ready, which closes that hole for every reader. What remains, and what
     * this guard covers, is the milder form: acting on the OUTGOING note re-selects it, leaving
     * the list highlighting the note the user just navigated away from.
     *
     * Skipping is safe: the open in flight ends by pushing and activating its controller and
     * notifying observers, `openNote` publishes ActiveEditorChanged, and any later item
     * emission reloads again — so nothing is permanently left unselected by declining to guess
     * mid-handover. Where the user ends up is decided by the open they asked for, never by a
     * network response that happened to land inside it.
     */
    if (this.itemControllerGroup.isOpeningItemController) {
      log(LoggingDomain.Selection, 'Leaving selection unchanged: an item controller open is in flight')
      return
    }

    // A folder or search change updates explorer rows without opening the first result.
    if (this.isExploringNotes) {
      const item = activeController?.item
      if (activeController && item && !this.itemManager.findItem(item.uuid)) {
        this.closeItemController(activeController)
        this.deselectItem(item)
      }
      return
    }

    if (this.shouldLeaveSelectionUnchanged(activeController)) {
      log(LoggingDomain.Selection, 'Leaving selection unchanged')
      return
    }

    const activeItem = activeController?.item

    if (activeController && activeItem && this.shouldCloseActiveItem(activeItem, itemsReloadSource)) {
      this.closeItemController(activeController)

      this.deselectItem(activeItem)

      if (this.shouldSelectFirstItem(itemsReloadSource)) {
        // A table view is not a single-selection list, so it must NOT auto-advance
        // to the next item when the active item closes (e.g. when a view tab takes
        // focus).
        if (this.isTableViewEnabled && !isMobileScreen()) {
          return
        }

        log(LoggingDomain.Selection, 'Selecting next item after closing active one')
        this.selectNextItem({ userTriggered: false })
      } else if (this.paneController.isInMobileView && !this.itemManager.findItem(activeItem.uuid)) {
        log(LoggingDomain.Selection, 'Navigating back to item list because active note was deleted remotely')
        void this.paneController.setPaneLayout(PaneLayout.ItemSelection)
      }
    } else if (activeItem && this.shouldSelectActiveItem(activeItem)) {
      log(LoggingDomain.Selection, 'Selecting active item')
      await this.selectItem(activeItem.uuid).catch(console.error)
    } else if (this.shouldSelectFirstItem(itemsReloadSource)) {
      await this.selectFirstItem()
    } else if (this.shouldSelectNextItemOrCreateNewNote(activeItem)) {
      await this.selectNextItemOrCreateNewNote()
    } else {
      log(LoggingDomain.Selection, 'No selection change')
    }
  }

  reloadNotesDisplayOptions = () => {
    const tag = this.navigationController.selected

    // The model substring filter only sees the free-text portion; operators
    // (tag:, is:, created:, etc.) are enforced web-side in applyOperatorFilter.
    // When no operators are present this equals the full query, preserving the
    // original behavior exactly. We lowercase to match the model's behavior, but
    // case-sensitive matching (when enabled) is enforced by the operator predicate.
    const searchText = this.searchFreeText.toLowerCase()
    // "Searching" stays keyed off the raw box text so an operator-only query
    // (e.g. `is:pinned`) still counts as an active search.
    const isSearching = this.noteFilterText.trim().length
    let includeArchived: boolean
    let includeTrashed: boolean

    if (isSearching) {
      includeArchived = this.searchOptionsController.includeArchived
      includeTrashed = this.searchOptionsController.includeTrashed
    } else {
      includeArchived = this.displayOptions.includeArchived ?? false
      includeTrashed = this.displayOptions.includeTrashed ?? false
    }

    // When the advanced query explicitly asks for archived/trashed notes
    // (`is:archived` / `is:trashed`), the model must include them so the operator
    // predicate has something to narrow down — otherwise the result would always
    // be empty since the model would have pre-excluded them.
    for (const op of this.parsedSearchQuery.operators) {
      if (op.kind === 'is' && !op.negated) {
        if (op.flag === 'archived') {
          includeArchived = true
        } else if (op.flag === 'trashed') {
          includeTrashed = true
        }
      }
    }

    const selectedFolder = this.navigationController.selectedFolder
    const isFolderSelected = selectedFolder && selectedFolder.uuid === this.navigationController.selectedUuid
    const folderTagUuid = isFolderSelected && this.navigationController.selectedFolderTagUuid
    const activeTag = folderTagUuid ? this.itemManager.findItem<SNTag>(folderTagUuid) : tag

    const criteria: NotesAndFilesDisplayControllerOptions = {
      sortBy: this.displayOptions.sortBy,
      sortDirection: this.displayOptions.sortDirection,
      customOrder:
        this.displayOptions.sortBy === CollectionSort.Custom
          ? this.preferences.getValue(PrefKey.CustomNotesOrder, PrefDefaults[PrefKey.CustomNotesOrder])
          : undefined,
      tags: activeTag instanceof SNTag ? [activeTag] : [],
      views: !isFolderSelected && tag instanceof SmartView ? [tag] : [],
      folders: isFolderSelected ? [selectedFolder] : [],
      includeArchived,
      includeTrashed,
      includePinned: this.displayOptions.includePinned,
      includeProtected: this.displayOptions.includeProtected,
      searchQuery: {
        query: searchText,
        includeProtectedNoteText: this.searchOptionsController.includeProtectedContents,
      },
    }

    this.itemManager.setPrimaryItemDisplayOptions(criteria)
  }

  reloadDisplayPreferences = async ({
    userTriggered,
    streamReload,
  }: {
    userTriggered: boolean
    streamReload?: ItemsReloadSource
  }): Promise<{ didReloadItems: boolean }> => {
    const newDisplayOptions = {} as NotesAndFilesDisplayControllerOptions
    const newWebDisplayOptions = {} as WebDisplayOptions

    const selectedTag = this.navigationController.selected
    const isSystemTag = selectedTag && isSmartView(selectedTag) && isSystemView(selectedTag)
    const selectedTagPreferences = isSystemTag
      ? this.preferences.getValue(PrefKey.SystemViewPreferences)?.[selectedTag.uuid as SystemViewId]
      : selectedTag?.preferences

    this.isTableViewEnabled = Boolean(selectedTagPreferences?.useTableView)

    const currentSortBy = this.displayOptions.sortBy
    let sortBy =
      selectedTagPreferences?.sortBy ||
      this.preferences.getValue(PrefKey.SortNotesBy, PrefDefaults[PrefKey.SortNotesBy])
    if (sortBy === CollectionSort.UpdatedAt || (sortBy as string) === 'client_updated_at') {
      sortBy = CollectionSort.UpdatedAt
    }
    newDisplayOptions.sortBy = sortBy

    /**
     * Standard Red Notes: in Custom (manual) sort mode the order is driven by the
     * global CustomNotesOrder pref (an array of uuids), not by an item field.
     * Carry it so the model's display controller can order accordingly, and so a
     * drag-reorder (which rewrites the pref) reloads the list below.
     */
    newDisplayOptions.customOrder =
      sortBy === CollectionSort.Custom
        ? this.preferences.getValue(PrefKey.CustomNotesOrder, PrefDefaults[PrefKey.CustomNotesOrder])
        : undefined

    const currentSortDirection = this.displayOptions.sortDirection
    newDisplayOptions.sortDirection =
      useBoolean(
        selectedTagPreferences?.sortReverse,
        this.preferences.getValue(PrefKey.SortNotesReverse, PrefDefaults[PrefKey.SortNotesReverse]),
      ) === false
        ? 'dsc'
        : 'asc'

    newDisplayOptions.includeArchived = useBoolean(
      selectedTagPreferences?.showArchived,
      this.preferences.getValue(PrefKey.NotesShowArchived, PrefDefaults[PrefKey.NotesShowArchived]),
    )

    newDisplayOptions.includeTrashed = useBoolean(
      selectedTagPreferences?.showTrashed,
      this.preferences.getValue(PrefKey.NotesShowTrashed, PrefDefaults[PrefKey.NotesShowTrashed]),
    )

    newDisplayOptions.includePinned = !useBoolean(
      selectedTagPreferences?.hidePinned,
      this.preferences.getValue(PrefKey.NotesHidePinned, PrefDefaults[PrefKey.NotesHidePinned]),
    )

    newDisplayOptions.includeProtected = !useBoolean(
      selectedTagPreferences?.hideProtected,
      this.preferences.getValue(PrefKey.NotesHideProtected, PrefDefaults[PrefKey.NotesHideProtected]),
    )

    newWebDisplayOptions.hideNotePreview = useBoolean(
      selectedTagPreferences?.hideNotePreview,
      this.preferences.getValue(PrefKey.NotesHideNotePreview, PrefDefaults[PrefKey.NotesHideNotePreview]),
    )

    newWebDisplayOptions.hideDate = useBoolean(
      selectedTagPreferences?.hideDate,
      this.preferences.getValue(PrefKey.NotesHideDate, PrefDefaults[PrefKey.NotesHideDate]),
    )

    newWebDisplayOptions.hideTags = useBoolean(
      selectedTagPreferences?.hideTags,
      this.preferences.getValue(PrefKey.NotesHideTags, PrefDefaults[PrefKey.NotesHideTags]),
    )

    newWebDisplayOptions.hideEditorIcon = useBoolean(
      selectedTagPreferences?.hideEditorIcon,
      this.preferences.getValue(PrefKey.NotesHideEditorIcon, PrefDefaults[PrefKey.NotesHideEditorIcon]),
    )

    const customOrderChanged =
      (newDisplayOptions.customOrder ?? []).join(',') !== (this.displayOptions.customOrder ?? []).join(',')

    const displayOptionsChanged =
      newDisplayOptions.sortBy !== this.displayOptions.sortBy ||
      newDisplayOptions.sortDirection !== this.displayOptions.sortDirection ||
      customOrderChanged ||
      newDisplayOptions.includePinned !== this.displayOptions.includePinned ||
      newDisplayOptions.includeArchived !== this.displayOptions.includeArchived ||
      newDisplayOptions.includeTrashed !== this.displayOptions.includeTrashed ||
      newDisplayOptions.includeProtected !== this.displayOptions.includeProtected ||
      newWebDisplayOptions.hideNotePreview !== this.webDisplayOptions.hideNotePreview ||
      newWebDisplayOptions.hideDate !== this.webDisplayOptions.hideDate ||
      newWebDisplayOptions.hideEditorIcon !== this.webDisplayOptions.hideEditorIcon ||
      newWebDisplayOptions.hideTags !== this.webDisplayOptions.hideTags

    this.displayOptions = newDisplayOptions
    this.webDisplayOptions = newWebDisplayOptions

    // Relationships can change without any change to the selected tag's preferences.
    if (!displayOptionsChanged && streamReload === undefined) {
      return { didReloadItems: false }
    }

    this.reloadNotesDisplayOptions()

    await this.reloadItems(
      streamReload ??
        (userTriggered ? ItemsReloadSource.UserTriggeredTagChange : ItemsReloadSource.DisplayOptionsChange),
    )

    const didSortByChange = currentSortBy !== this.displayOptions.sortBy
    const didSortDirectionChange = currentSortDirection !== this.displayOptions.sortDirection
    const didSortPrefChange = didSortByChange || didSortDirectionChange

    if (didSortPrefChange && this.shouldSelectFirstItem(ItemsReloadSource.DisplayOptionsChange)) {
      await this.selectFirstItem()
    }

    return { didReloadItems: true }
  }

  async createNewNoteController(
    title?: string,
    createdAt?: Date,
    autofocusBehavior: TemplateNoteViewAutofocusBehavior = 'editor',
    openInNewTile = false,
    canCommit?: () => boolean,
    userTriggered = false,
  ) {
    const selectedTag = this.navigationController.selected

    /**
     * Standard Red Notes: mirrors the tag-inheritance above, for folders. A folder is
     * a distinct entity (SNFolder / FolderContentType), not a tag, so it never matched
     * the `instanceof SNTag` check and a new note never inherited the open folder. Use
     * the same "is the current selection actually this folder" guard the notes-list
     * display filter already relies on (see reloadNotesDisplayOptions above) so a stale
     * `selectedFolder_` left over from a previous folder selection — it is not reset
     * when a tag/smart view is selected — can't leak a folder assignment onto a note
     * created while a tag or smart view is active.
     */
    const selectedFolder = this.navigationController.selectedFolder
    const isFolderSelected = selectedFolder && selectedFolder.uuid === this.navigationController.selectedUuid
    const activeRegularTagUuid = isFolderSelected
      ? this.navigationController.selectedFolderTagUuid
      : selectedTag instanceof SNTag
        ? selectedTag.uuid
        : undefined

    const controller = await this.itemControllerGroup.createItemController({
      canCommit,
      templateOptions: {
        title,
        tag: activeRegularTagUuid,
        createdAt,
        autofocusBehavior,
        vault: this.vaultDisplayService.exclusivelyShownVault,
      },
      openInNewTile,
    })

    /**
     * Standard Red Notes (t99): shield the note we just created from the list-absence
     * close heuristic, exactly as every other "open a note that may not be in the current
     * view's results" call site does (Bookmarks, Home cards, Quick actions, the command
     * palette, Todo, Research, Constellation, Dashboard, Reminders, BaseEditor links).
     *
     * A brand-new note needs it as much as any of those, and for a reason unique to it:
     * NoteViewController.insertTemplatedNote sets `isTemplateNote = false` SYNCHRONOUSLY,
     * before `mutator.insertItem` has applied the note to the collection. For that window
     * the template shield (shouldLeaveSelectionUnchanged) is already gone while the note is
     * still absent from the list, which is precisely what arms
     * `closeBecauseActiveItemDoesntExistInCurrentSystemView` — in All Notes, the default
     * view. The note the user is typing into must not be closed for not yet existing.
     */
    if (controller instanceof NoteViewController) {
      this.keepActiveItemOpenForSystemView(controller.item.uuid)
      // A vault room needs the first server revision. An explicit create must
      // reach encrypted sync even if the user has not typed a single character.
      // Never materialize automatic placeholders or wait for network access here.
      if (
        userTriggered &&
        !controller.dealloced &&
        controller.isTemplateNote &&
        (controller.item.key_system_identifier || controller.item.shared_vault_uuid)
      ) {
        await controller.insertTemplatedNote()
        void this.sync.sync({ sourceDescription: 'Creating a vault note' }).catch(console.error)
      }
    }

    if (isFolderSelected && controller instanceof NoteViewController) {
      /**
       * Standard Red Notes (t97): moveNoteToFolder ends with a real `sync.sync()`
       * network call. By this point the controller has already been pushed/activated
       * and its change observers notified (see ItemGroupController.createItemController),
       * so the new note's editor is already mounted and the user can already be typing
       * into it. A rejection here (offline, a transient sync error, ...) must file as a
       * best-effort step, not take the whole note-creation call down with it and strand
       * the caller (e.g. ItemListController.createNewNote) mid-flow with an already-visible
       * but never-"created" controller.
       */
      try {
        await this.navigationController.moveNoteToFolder(controller.item, selectedFolder)
      } catch (error) {
        console.error('Failed to file newly created note into the currently open folder', error)
      }
    }

    return controller
  }

  /**
   * Standard Red Notes: gives feedback that an explicit, user-initiated note was
   * created — a short, deduped confirmation toast plus a brief row highlight keyed
   * off the new note's uuid. Reusing a fixed toast id means rapid creation replaces
   * the existing toast instead of stacking noisy ones. Never called for
   * placeholder/daily/auto creation.
   */
  flashNoteCreated = (uuid: UuidString) => {
    addLocalizedToast({ id: NoteCreatedToastId, type: ToastType.Success, autoClose: true, duration: 1500 }, () => ({
      message: i18n.t('notes:noteCreatedNotice'),
    }))

    this.recentlyCreatedNoteUuid = uuid

    if (this.recentlyCreatedNoteTimeout) {
      clearTimeout(this.recentlyCreatedNoteTimeout)
    }
    this.recentlyCreatedNoteTimeout = setTimeout(() => {
      this.clearRecentlyCreatedNote()
    }, NoteCreatedHighlightDurationMs)
  }

  clearRecentlyCreatedNote = () => {
    this.recentlyCreatedNoteUuid = undefined
    this.recentlyCreatedNoteTimeout = undefined
  }

  /**
   * Creates a brand new note and opens it as an additional tab/tile without closing
   * any currently open ones. Used by the "+" button in the tabbed/tiled editor, which
   * must always produce a new tab (unlike `openNoteInNewTile`, which is a no-op when the
   * highlighted note is already open).
   */
  openNewNoteInNewTile = async (): Promise<void> => {
    const useTitle = this.titleForNewNote()

    const controller = await this.createNewNoteController(useTitle, undefined, 'editor', true, undefined, true)

    this.scrollToItem(controller.item)

    this.flashNoteCreated(controller.item.uuid)

    await this.publishCrossControllerEventSync(CrossControllerEvent.ActiveEditorChanged)
  }

  titleForNewNote = (createdAt?: Date) => {
    if (this.isFiltering) {
      return this.noteFilterText
    }

    const selectedTag = this.navigationController.selected
    const isSystemTag = selectedTag && isSmartView(selectedTag) && isSystemView(selectedTag)
    const selectedTagPreferences = isSystemTag
      ? this.preferences.getValue(PrefKey.SystemViewPreferences)?.[selectedTag.uuid as SystemViewId]
      : selectedTag?.preferences

    const titleFormat =
      selectedTagPreferences?.newNoteTitleFormat ||
      this.preferences.getValue(PrefKey.NewNoteTitleFormat, PrefDefaults[PrefKey.NewNoteTitleFormat])

    if (titleFormat === NewNoteTitleFormat.CurrentNoteCount) {
      const number = this.notes.length + 1
      return i18n.isInitialized ? i18n.t('notes:numberedNewNoteTitle', { number }) : `Note ${number}`
    }

    if (titleFormat === NewNoteTitleFormat.CustomFormat) {
      const customFormat =
        this.navigationController.selected?.preferences?.customNoteTitleFormat ||
        this.preferences.getValue(PrefKey.CustomNoteTitleFormat, PrefDefaults[PrefKey.CustomNoteTitleFormat])

      try {
        return getDayjsFormattedString(createdAt, customFormat)
      } catch (error) {
        console.error(error)
        return formatDateAndTimeForNote(createdAt || new Date())
      }
    }

    if (titleFormat === NewNoteTitleFormat.Empty) {
      return ''
    }

    return formatDateAndTimeForNote(createdAt || new Date())
  }

  createNewNote = async (
    title?: string,
    createdAt?: Date,
    autofocusBehavior?: TemplateNoteViewAutofocusBehavior,
    /**
     * Standard Red Notes: whether this is an explicit user action (create button,
     * command, quick action). Only then do we show the confirmation toast + row
     * highlight. Placeholder/daily/auto creation pass false to avoid spam.
     */
    userTriggered = false,
    canCommit?: () => boolean,
  ) => {
    void this.publishCrossControllerEventSync(CrossControllerEvent.UnselectAllNotes)

    if (
      this.navigationController.isInSmartView() &&
      !this.navigationController.isInHomeView() &&
      !this.navigationController.isInSystemView(SystemViewId.UntaggedNotes)
    ) {
      await this.navigationController.selectHomeNavigationView()
    }

    const useTitle = title || this.titleForNewNote(createdAt)

    const controller = await this.createNewNoteController(
      useTitle,
      createdAt,
      autofocusBehavior,
      false,
      canCommit,
      userTriggered,
    )

    if (this.isExploringNotes && (userTriggered || canCommit?.())) {
      this.handOffEditorColumnToOpenedNote()
    }
    this.scrollToItem(controller.item)

    if (userTriggered) {
      this.flashNoteCreated(controller.item.uuid)
    }
  }

  createPlaceholderNote = () => {
    if (this.navigationController.isInSmartView() && !this.navigationController.isInHomeView()) {
      return
    }

    return this.createNewNote()
  }

  getFirstNonProtectedItem = () => {
    return this.items.find((item) => !item.protected && !this.protections.requiresPasscode(item))
  }

  get notesListScrollContainer() {
    return document.getElementById(ElementIdScrollContainer)
  }

  selectFirstItem = async () => {
    if (this.isExploringNotes) {
      return
    }
    const item = this.getFirstNonProtectedItem()

    if (this.isTableViewEnabled && !isMobileScreen()) {
      return
    }

    if (item) {
      log(LoggingDomain.Selection, 'Selecting first item', item.uuid)

      await this.selectItemWithScrollHandling(item, {
        userTriggered: false,
        scrollIntoView: false,
      })

      this.resetScrollPosition()
    }
  }

  selectNextItemOrCreateNewNote = async () => {
    const item = this.getFirstNonProtectedItem()

    if (item) {
      log(LoggingDomain.Selection, 'selectNextItemOrCreateNewNote')
      await this.selectItemWithScrollHandling(item, {
        userTriggered: false,
        scrollIntoView: false,
      }).catch(console.error)
    } else {
      await this.createNewNote()
    }
  }

  setNoteFilterText = (text: string) => {
    if (text === this.noteFilterText) {
      return
    }

    const wasFiltering = this.noteFilterText.trim().length > 0
    const isNowFiltering = text.trim().length > 0

    this.relevanceCache = undefined
    this.noteFilterText = text

    // Standard Red Notes: any AI contextual re-rank was computed for the previous
    // query text; once the query changes it no longer applies. Drop it so the list
    // falls back to the algorithmic order until the user runs "Search with AI"
    // again. (applyContextualAiOrdering also guards on query match, but clearing
    // here keeps the action's "active" UI state honest.)
    this.clearAiContextualOrder()

    // Standard Red Notes: auto-engage Relevance when a search begins, and revert
    // to the prior field sort when the query is cleared.
    if (isNowFiltering && !wasFiltering) {
      this.engageRelevanceSortForSearch()
    } else if (!isNowFiltering && wasFiltering) {
      this.disengageRelevanceSort()
    }

    this.handleFilterTextChanged()
  }

  /**
   * Standard Red Notes: whether a Relevance sort is meaningful right now (i.e. a
   * search query is active). The sort menu uses this to surface/enable the
   * Relevance option only while searching.
   */
  get isRelevanceSortAvailable(): boolean {
    return this.noteFilterText.trim().length > 0
  }

  setRelevanceSortActive = (active: boolean): void => {
    if (active) {
      this.explorerSort = undefined
    }
    this.relevanceSortActive = active
  }

  /**
   * User explicitly selects the Relevance sort from the display-options menu.
   * Only has an effect while searching. The underlying model field sort
   * (displayOptions.sortBy) is left untouched, so clearing the query (which
   * turns this flag off) automatically reverts to whatever field sort was active.
   */
  selectRelevanceSort = (): void => {
    if (!this.isRelevanceSortAvailable || this.relevanceSortActive) {
      return
    }
    this.setRelevanceSortActive(true)
    void this.reloadItems(ItemsReloadSource.DisplayOptionsChange)
  }

  /**
   * Leaving Relevance for a field sort while still searching: drop the relevance
   * flag so the model field sort (date/title/custom) takes over again.
   */
  exitRelevanceSort = (): void => {
    if (!this.relevanceSortActive) {
      return
    }
    this.setRelevanceSortActive(false)
    void this.reloadItems(ItemsReloadSource.DisplayOptionsChange)
  }

  /** Auto-engage Relevance as a search starts. */
  private engageRelevanceSortForSearch(): void {
    if (!this.relevanceSortActive) {
      this.setRelevanceSortActive(true)
    }
  }

  /**
   * Revert when the search query is cleared. Because the model field sort was
   * never changed, simply dropping the relevance flag restores the prior order.
   */
  private disengageRelevanceSort(): void {
    if (this.relevanceSortActive) {
      this.setRelevanceSortActive(false)
    }
  }

  handleEditorChange = async () => {
    const activeNote = this.itemControllerGroup.activeItemViewController?.item

    if (activeNote && activeNote.conflictOf) {
      void this._changeAndSaveItem.execute(activeNote, (mutator) => {
        mutator.conflictOf = undefined
      })
    }

    if (this.isFiltering) {
      this.desktopManager?.searchText(this.noteFilterText)
    }
  }

  resetScrollPosition = () => {
    /**
     * Writing scrollTop/scrollLeft forces a synchronous layout flush (the
     * browser must lay out to clamp the scroll offset). The app mounts at
     * DOMContentLoaded, and during boot this runs pre-`load` (initial tag
     * restore fires TagChanged → handleTagChange, and the first items reload
     * can call selectFirstItem) — triggering Firefox's "Layout was forced
     * before the page was fully loaded" warning. Pre-load the list container
     * has only just been mounted and is already at (0, 0), so the reset is a
     * behavioral no-op and can be safely skipped. Post-load behavior
     * (resetting scroll on tag change / first-item selection) is unchanged.
     */
    if (document.readyState !== 'complete') {
      return
    }
    if (this.notesListScrollContainer) {
      this.notesListScrollContainer.scrollTop = 0
      this.notesListScrollContainer.scrollLeft = 0
    }
  }

  private closeItemController(controller: NoteViewController | FileViewController): void {
    log(LoggingDomain.Selection, 'Closing item controller', controller.runtimeId)
    this.itemControllerGroup.closeItemController(controller)
  }

  /**
   * A removed decrypted vault item may still be retained by an open controller.
   * Close it synchronously before list filtering or selection heuristics can keep
   * it alive in a tag/search view.
   */
  private closeRemovedVaultItemControllers(removed: { uuid: UuidString }[]): void {
    const removedUuids = new Set(removed.map((item) => item.uuid))
    this.closeVaultItemControllers((item) => removedUuids.has(item.uuid))
  }

  private closeUnresolvableVaultItemControllers(): void {
    this.closeVaultItemControllers((item) => {
      try {
        return this.vaultDisplayService.getItemVault(item) === undefined
      } catch {
        return true
      }
    })
  }

  private closeVaultItemControllers(predicate: (item: SNNote | FileItem) => boolean): void {
    for (const controller of [...this.itemControllerGroup.itemControllers]) {
      const item = controller.item
      if (!item?.key_system_identifier || !predicate(item)) {
        continue
      }

      log(LoggingDomain.Selection, 'Closing retained vault item controller', controller.runtimeId)
      this.itemControllerGroup.closeItemController(controller, { securitySensitive: true })
    }
  }

  handleTagChange = async (userTriggered: boolean) => {
    this.clearKeepActiveItemOpenUuid()
    const activeNoteController = this.getActiveItemController()
    if (activeNoteController instanceof NoteViewController && activeNoteController.isTemplateNote) {
      this.closeItemController(activeNoteController)
    }

    this.resetScrollPosition()

    this.setShowDisplayOptionsMenu(false)

    this.setNoteFilterText('')

    this.desktopManager?.searchText()

    const { didReloadItems } = await this.reloadDisplayPreferences({ userTriggered })

    if (!didReloadItems) {
      this.reloadNotesDisplayOptions()
      void this.reloadItems(userTriggered ? ItemsReloadSource.UserTriggeredTagChange : ItemsReloadSource.TagChange)
    }
  }

  onFilterEnter = () => {
    /**
     * For Desktop, performing a search right away causes
     * input to lose focus. We wait until user explicity hits
     * enter before highlighting desktop search results.
     */
    this.searchSubmitted = true

    this.desktopManager?.searchText(this.noteFilterText)
  }

  get isCurrentNoteTemplate(): boolean {
    const controller = this.getActiveItemController()

    if (!controller) {
      return false
    }

    return controller instanceof NoteViewController && controller.isTemplateNote
  }

  public async insertCurrentIfTemplate(): Promise<void> {
    const controller = this.getActiveItemController()

    if (!controller) {
      return
    }

    if (controller instanceof NoteViewController && controller.isTemplateNote) {
      await controller.insertTemplatedNote()
    }
  }

  handleFilterTextChanged = () => {
    if (this.searchSubmitted) {
      this.searchSubmitted = false
    }

    this.reloadNotesDisplayOptions()

    const generation = ++this.noteSearchGeneration
    this.noteSearchPending = this.isFiltering
    void this.reloadItems(ItemsReloadSource.FilterTextChange)
      .catch(console.error)
      .finally(() => {
        if (this.noteSearchGeneration === generation) {
          runInAction(() => {
            this.noteSearchPending = false
          })
        }
      })
  }

  clearFilterText = () => {
    // setNoteFilterText already refreshes both the model and the visible list.
    // Preserve the explicit reset when the input was empty to begin with.
    if (this.noteFilterText === '') {
      this.handleFilterTextChanged()
    } else {
      this.setNoteFilterText('')
    }
    this.desktopManager?.searchText('')
  }

  get selectedItemsCount(): number {
    return this.selectedItems.size
  }

  get selectedFiles(): FileItem[] {
    return this.getFilteredSelectedItems<FileItem>(ContentType.TYPES.File)
  }

  get selectedFilesCount(): number {
    return this.selectedFiles.length
  }

  get firstSelectedItem() {
    return this.selectedItems.values().next().value
  }

  getSelectedItems = () => {
    const uuids = Array.from(this.selectedUuids)
    return uuids.map((uuid) => this.itemManager.findSureItem<SNNote | FileItem>(uuid)).filter((item) => !!item)
  }

  getFilteredSelectedItems = <T extends ListableContentItem = ListableContentItem>(contentType?: string): T[] => {
    return Array.from(this.selectedItems.values()).filter((item) => {
      return !contentType ? true : item.content_type === contentType
    }) as T[]
  }

  setSelectedItems = () => {
    const items = new Map<UuidString, ListableContentItem>()
    for (const uuid of this.selectedUuids) {
      const item = this.itemManager.findSureItem<ListableContentItem>(uuid)
      if (item) {
        items.set(item.uuid, item)
      }
    }
    this.selectedItems = items
  }

  setSelectedUuids = (selectedUuids: Set<UuidString>) => {
    log(LoggingDomain.Selection, 'Setting selected uuids', selectedUuids)
    this.selectedUuids = new Set(selectedUuids)
    this.setSelectedItems()
  }

  private removeSelectedItem = (uuid: UuidString) => {
    if (!this.selectedUuids.has(uuid)) {
      return
    }
    runInAction(() => {
      const next = new Set(this.selectedUuids)
      next.delete(uuid)
      this.selectedItems.delete(uuid)
      this.selectedUuids = next
    })
  }

  public deselectItem = (item: { uuid: ListableContentItem['uuid'] }): void => {
    log(LoggingDomain.Selection, 'Deselecting item', item.uuid)
    this.removeSelectedItem(item.uuid)

    if (item.uuid === this.lastSelectedItem?.uuid) {
      this.lastSelectedItem = undefined
    }
  }

  public isItemSelected = (item: ListableContentItem): boolean => {
    return this.selectedUuids.has(item.uuid)
  }

  private selectItemsRange = async ({
    selectedItem,
    startingIndex,
    endingIndex,
  }: {
    selectedItem?: ListableContentItem
    startingIndex?: number
    endingIndex?: number
  }): Promise<void> => {
    const items = this.items

    const lastSelectedItemIndex =
      startingIndex ?? (this.lastSelectedItem ? this.itemsIndexByUuid.get(this.lastSelectedItem.uuid) : undefined) ?? -1
    const selectedItemIndex =
      endingIndex ?? (selectedItem ? this.itemsIndexByUuid.get(selectedItem.uuid) : undefined) ?? -1

    let itemsToSelect: ListableContentItem[]
    if (lastSelectedItemIndex < 0 || selectedItemIndex < 0) {
      // The shift-range anchor (lastSelectedItem) can be removed by a delta sync
      // between clicks; then the lookup misses and `items.slice(-1, n)` selects a
      // bogus range (starting from the last item). Fall back to selecting just the
      // clicked item instead of producing a garbage range.
      const clickedItem = selectedItem ?? (selectedItemIndex >= 0 ? items[selectedItemIndex] : undefined)
      itemsToSelect = clickedItem ? [clickedItem] : []
    } else if (selectedItemIndex > lastSelectedItemIndex) {
      itemsToSelect = items.slice(lastSelectedItemIndex, selectedItemIndex + 1)
    } else {
      itemsToSelect = items.slice(selectedItemIndex, lastSelectedItemIndex + 1)
    }

    const authorizedItems = await this.protections.authorizeProtectedActionForItems(
      itemsToSelect,
      ChallengeReason.SelectProtectedNote,
    )

    if (!authorizedItems.length) {
      return
    }

    // Merge into the live selection after any challenge. Resolve selected models
    // and publish the final range once instead of rebuilding every prefix.
    runInAction(() => {
      const selection = new Set(this.selectedUuids)
      for (const item of authorizedItems) {
        selection.add(item.uuid)
      }
      this.setSelectedUuids(selection)
      this.lastSelectedItem = authorizedItems[authorizedItems.length - 1]
      if (this.selectedItemsCount > 1 && !this.isMultipleSelectionMode) {
        this.enableMultipleSelectionMode()
      }
    })
  }

  cancelMultipleSelection = () => {
    this.keyboardService.cancelAllKeyboardModifiers()

    this.isMultipleSelectionMode = false

    const firstSelectedItem = this.firstSelectedItem

    if (firstSelectedItem) {
      this.replaceSelection(firstSelectedItem)
    } else {
      this.deselectAll()
    }
  }

  replaceSelection = (item: ListableContentItem): void => {
    runInAction(() => this.setSelectedUuids(new Set([item.uuid])))
    this.lastSelectedItem = item
  }

  selectAll = () => {
    this.hasUserSelectionIntent = true
    const allItems = this.items.filter((item) => !item.protected && !this.protections.requiresPasscode(item))
    const lastItem = allItems[allItems.length - 1]
    this.setSelectedUuids(new Set(Uuids(allItems)))
    this.lastSelectedItem = lastItem
    this.enableMultipleSelectionMode()
  }

  deselectAll = (): void => {
    this.setSelectedUuids(new Set())

    this.lastSelectedItem = undefined
  }

  openSingleSelectedItem = async (
    { userTriggered, canCommit }: { userTriggered: boolean; canCommit?: () => boolean } = { userTriggered: true },
  ) => {
    if (userTriggered) {
      this.hasUserSelectionIntent = true
    }
    if (this.selectedItemsCount === 1) {
      const item = this.firstSelectedItem
      if (!item) {
        return
      }

      if (item.content_type === ContentType.TYPES.Note) {
        await this.openNote(item.uuid, canCommit)
      } else if (item.content_type === ContentType.TYPES.File) {
        await this.openFile(item.uuid)
        if (userTriggered && this.isExploringNotes && this.activeControllerItem?.uuid === item.uuid) {
          this.handOffEditorColumnToOpenedNote()
        }
      }
      if (!this.itemControllerGroup || (canCommit && !canCommit())) {
        return
      }
      this.recents.add(item.uuid)

      if (!this.paneController.isInMobileView || userTriggered) {
        void this.paneController.setPaneLayout(PaneLayout.Editing)
      }

      if (this.paneController.isInMobileView && userTriggered) {
        requestCloseAllOpenModalsAndPopovers()
      }
    }
  }

  enableMultipleSelectionMode = () => {
    this.isMultipleSelectionMode = true
  }

  /** Target menu actions without opening an editor, changing panes or recording a recent. */
  selectNoteForContextMenu = async (uuid: UuidString): Promise<boolean> => {
    const note = this.itemManager.findItem<SNNote>(uuid)
    if (!note || !isNote(note)) {
      return false
    }
    if (this.selectedUuids.has(uuid)) {
      return true
    }
    if (this.protections.requiresPasscode(note) && !this.protections.canAccessPasscodeProtectedItems()) {
      return false
    }
    if (!(await this.protections.authorizeItemAccess(note)) || this.itemManager.findItem(uuid) !== note) {
      return false
    }
    this.replaceSelection(note)
    return true
  }

  selectItemUsingInstance = async (
    item: ListableContentItem,
    userTriggered?: boolean,
  ): Promise<{ didSelect: boolean }> => {
    if (userTriggered) {
      this.hasUserSelectionIntent = true
    }
    const uuid = item.uuid

    log(LoggingDomain.Selection, 'Select item', uuid)

    const hasShift = this.keyboardService.activeModifiers.has(KeyboardModifier.Shift)
    const hasMoreThanOneSelected = this.selectedItemsCount > 1
    const requiresPasscode = this.protections.requiresPasscode(item)
    const isAuthorizedForAccess =
      (!requiresPasscode || userTriggered || this.protections.canAccessPasscodeProtectedItems()) &&
      (await this.protections.authorizeItemAccess(item))

    if (userTriggered && hasShift && !isMobileScreen()) {
      await this.selectItemsRange({ selectedItem: item })
    } else if (userTriggered && this.isMultipleSelectionMode) {
      if (this.selectedUuids.has(uuid)) {
        this.removeSelectedItem(uuid)
      } else if (isAuthorizedForAccess) {
        const current = this.itemManager.findSureItem<ListableContentItem>(uuid)
        if (current) {
          runInAction(() => {
            this.selectedItems.set(uuid, current)
            this.selectedUuids = new Set(this.selectedUuids).add(uuid)
            this.lastSelectedItem = current
          })
        }
      }
    } else {
      const shouldSelectNote =
        hasMoreThanOneSelected || !this.selectedUuids.has(uuid) || (userTriggered && this.isExploringNotes)
      if (shouldSelectNote && (isAuthorizedForAccess || (requiresPasscode && userTriggered))) {
        this.replaceSelection(item)
        await this.openSingleSelectedItem({ userTriggered: userTriggered ?? false })
      }
    }

    if (this.keepActiveItemOpenUuid && uuid !== this.keepActiveItemOpenUuid) {
      this.clearKeepActiveItemOpenUuid()
    }

    return {
      didSelect: this.selectedUuids.has(uuid),
    }
  }

  keepActiveItemOpenForSystemView = (noteUuid: UuidString): void => {
    this.keepActiveItemOpenUuid = noteUuid
  }

  private clearKeepActiveItemOpenUuid(): void {
    this.keepActiveItemOpenUuid = undefined
  }

  selectItem = async (
    uuid: UuidString,
    userTriggered?: boolean,
  ): Promise<{
    didSelect: boolean
  }> => {
    const item = this.itemManager.findItem<ListableContentItem>(uuid)

    if (!item) {
      return {
        didSelect: false,
      }
    }

    return this.selectItemUsingInstance(item, userTriggered)
  }

  selectItemWithScrollHandling = async (
    item: {
      uuid: ListableContentItem['uuid']
    },
    { userTriggered = false, scrollIntoView = true, animated = true },
  ): Promise<void> => {
    const { didSelect } = await this.selectItem(item.uuid, userTriggered)

    const avoidMobileScrollingDueToIncompatibilityWithPaneAnimations = isMobileScreen()

    if (didSelect && scrollIntoView && !avoidMobileScrollingDueToIncompatibilityWithPaneAnimations) {
      this.scrollToItem(item, animated)
    }
  }

  /**
   * Standard Red Notes: the windowed notes/files list (VirtualizedList inside
   * ContentList) only mounts the rows near the viewport, so a target row may not
   * be in the DOM. ContentList registers a scroll-to-uuid handler here that knows
   * how to scroll the virtual list to ANY index (mounting the row). When present
   * we prefer it; otherwise we fall back to the historical getElementById path
   * (used by the daily/table views, which are not windowed).
   */
  private scrollToUuidHandler: ((uuid: UuidString, animated: boolean) => boolean) | undefined

  registerListScrollHandler = (handler: ((uuid: UuidString, animated: boolean) => boolean) | undefined): void => {
    this.scrollToUuidHandler = handler
  }

  scrollToItem = (item: { uuid: ListableContentItem['uuid'] }, animated = true): void => {
    /**
     * Both scroll paths force a synchronous layout flush: the windowed-list
     * handler reads the container's clientHeight/scrollTop to compute the
     * target offset, and the fallback calls scrollIntoView. During boot this
     * can run BEFORE the window `load` event (e.g. the empty-vault placeholder
     * note created on CompletedFullSync selects + scrolls), which is exactly
     * the pre-load forced-layout condition Firefox warns about — and measures
     * against possibly not-yet-final styling. Defer the scroll to the `load`
     * event: the outcome (target row scrolled into view) is preserved, just
     * performed once layout is final. Post-load calls are unaffected.
     */
    if (document.readyState !== 'complete') {
      window.addEventListener('load', () => this.scrollToItem(item, animated), { once: true })
      return
    }
    if (this.scrollToUuidHandler?.(item.uuid, animated)) {
      return
    }
    const itemElement = document.getElementById(item.uuid)
    itemElement?.scrollIntoView({
      behavior: animated ? 'smooth' : 'auto',
    })
  }

  selectUuids = async (uuids: UuidString[], userTriggered = false, canCommit?: () => boolean) => {
    if (userTriggered) {
      this.hasUserSelectionIntent = true
    }
    const itemsForUuids = this.itemManager.findItems(uuids).filter((item) => !isFile(item))

    if (itemsForUuids.length < 1) {
      return
    }

    if (!userTriggered && itemsForUuids.some((item) => item.protected && isFile(item))) {
      return
    }

    this.setSelectedUuids(new Set(Uuids(itemsForUuids)))

    if (itemsForUuids.length === 1) {
      await this.openSingleSelectedItem({ userTriggered, canCommit })
    }
  }

  selectNextItem = ({ userTriggered } = { userTriggered: true }) => {
    const displayableItems = this.items

    const lastSelectedUuid = this.lastSelectedItem?.uuid
    // O(1) lookup via the uuid->index cache; falls back to -1 (matching the old
    // findIndex "not found") so an unselected/absent item starts from index 0.
    const currentIndex = lastSelectedUuid !== undefined ? (this.itemsIndexByUuid.get(lastSelectedUuid) ?? -1) : -1

    let nextIndex = currentIndex + 1

    while (nextIndex < displayableItems.length) {
      const nextItem = displayableItems[nextIndex]

      nextIndex++

      if (nextItem.protected || this.protections.requiresPasscode(nextItem)) {
        continue
      }

      this.selectItemWithScrollHandling(nextItem, { userTriggered }).catch(console.error)

      this.focusItemRowWhenAvailable(nextItem.uuid)

      return
    }
  }

  /**
   * Standard Red Notes: focus a list row by uuid. With the windowed list the row
   * may not be mounted yet at call time (a scroll was just requested to bring it
   * into view). Try immediately, then once more on the next animation frame after
   * the virtual list has had a chance to mount the scrolled-to slice.
   */
  private focusItemRowWhenAvailable = (uuid: UuidString): void => {
    const focusNow = () => {
      const element = document.getElementById(uuid)
      if (element) {
        element.focus()
        return true
      }
      return false
    }
    if (focusNow()) {
      return
    }
    requestAnimationFrame(() => {
      focusNow()
    })
  }

  /** Standard Red Notes: whether the notes list is currently in Custom (manual) sort mode. */
  get isCustomSortMode(): boolean {
    return !this.explorerSort && this.displayOptions.sortBy === CollectionSort.Custom
  }

  /**
   * Standard Red Notes: persist a new manual order for the notes list after a
   * drag-and-drop reorder. `orderedUuids` is the full visible ordering the user
   * produced; we seed the stored CustomNotesOrder with it (merging any other
   * known uuids not currently visible so they aren't lost), then save. The pref
   * change re-runs reloadDisplayPreferences which reloads the list.
   */
  setCustomNotesOrder = async (orderedUuids: UuidString[]): Promise<void> => {
    const previous = this.preferences.getValue(PrefKey.CustomNotesOrder, PrefDefaults[PrefKey.CustomNotesOrder])
    const visibleSet = new Set(orderedUuids)
    // Preserve previously-ordered uuids that aren't part of this visible reorder
    // (e.g. notes hidden by the current tag/search filter) by appending them.
    const preserved = previous.filter((uuid) => !visibleSet.has(uuid))
    const next = [...orderedUuids, ...preserved]
    await this.preferences.setValue(PrefKey.CustomNotesOrder, next)
  }

  /**
   * Standard Red Notes: move the dragged item so it sits immediately before the
   * target item in the current rendered order, then persist. Used by the notes
   * list drag-and-drop handlers.
   */
  reorderNoteByDrag = async (draggedUuid: UuidString, targetUuid: UuidString): Promise<void> => {
    if (draggedUuid === targetUuid) {
      return
    }
    const current = this.items.map((item) => item.uuid)
    const withoutDragged = current.filter((uuid) => uuid !== draggedUuid)
    const targetIndex = withoutDragged.indexOf(targetUuid)
    if (targetIndex === -1) {
      return
    }
    withoutDragged.splice(targetIndex, 0, draggedUuid)
    await this.setCustomNotesOrder(withoutDragged)
  }

  selectPreviousItem = () => {
    const displayableItems = this.items

    if (!this.lastSelectedItem) {
      return
    }

    // O(1) lookup via the uuid->index cache; falls back to -1 (matching the old
    // indexOf "not found").
    const currentIndex = this.itemsIndexByUuid.get(this.lastSelectedItem.uuid) ?? -1

    let previousIndex = currentIndex - 1

    while (previousIndex >= 0) {
      const previousItem = displayableItems[previousIndex]

      previousIndex--

      if (previousItem.protected || this.protections.requiresPasscode(previousItem)) {
        continue
      }

      this.selectItemWithScrollHandling(previousItem, { userTriggered: true }).catch(console.error)

      this.focusItemRowWhenAvailable(previousItem.uuid)

      return
    }
  }
}
