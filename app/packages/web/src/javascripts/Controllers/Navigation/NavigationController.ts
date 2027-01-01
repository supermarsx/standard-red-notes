import {
  confirmDialog,
  CREATE_NEW_TAG_COMMAND,
  NavigationControllerPersistableValue,
  VaultDisplayService,
  VaultDisplayServiceEvent,
  type WebAlertService,
} from '@standardrednotes/ui-services'
import { SMART_TAGS_FEATURE_NAME } from '@/Constants/Constants'
import i18n from '@/Internationalization/i18n'
import {
  ContentType,
  SmartView,
  SNNote,
  SNTag,
  TagContent,
  TagMutator,
  NoteMutator,
  isNote,
  UuidString,
  isSystemView,
  FindItem,
  SystemViewId,
  InternalEventPublishStrategy,
  VectorIconNameOrEmoji,
  isTag,
  isFolderItem,
  PrefKey,
  ApplicationEvent,
  InternalEventBusInterface,
  InternalEventHandlerInterface,
  InternalEventInterface,
  ItemManagerInterface,
  SyncServiceInterface,
  MutatorClientInterface,
  PreferenceServiceInterface,
  ChangeAndSaveItem,
  SNFolder,
  FolderMutator,
  FolderContentType,
  FolderContent,
  requiresItemPasscode,
  FileItem,
  PrefDefaults,
  ProtectionsClientInterface,
  VaultListingInterface,
  escapeHtmlString,
  // Taken from snjs, not '@standardrednotes/utils': the prebuilt snjs bundle inlines its own copy of
  // utils, and UuidGenerator's installed generator lives on static state that is per-copy. The copy
  // EncryptionService initialises is the snjs one, so reading through any other copy is unreliable.
  UuidGenerator,
} from '@standardrednotes/snjs'
import { action, computed, makeObservable, observable, observableRef, reaction, runInAction } from 'mobx'
import { FeaturesController } from '../FeaturesController'
import { debounce, destroyAllObjectProperties } from '@/Utils'
import { isValidFutureSiblings, rootTags, tagSiblings } from './Utils'
import { AnyTag } from './AnyTagType'
import { CrossControllerEvent } from '../CrossControllerEvent'
import { AbstractViewController } from '../Abstract/AbstractViewController'
import { Persistable } from '../Abstract/Persistable'
import { TagListSectionType } from '@/Components/Tags/TagListSection'
import { PaneLayout } from '../PaneController/PaneLayout'
import { AppPaneId } from '@/Components/Panes/AppPaneMetadata'
import { TagsCountsState } from './TagsCountsState'
import { PaneController } from '../PaneController/PaneController'
import { RecentActionsState } from '../../Application/Recents'
import { CommandService } from '../../Components/CommandPalette/CommandService'
import {
  FolderCreationCoordinator,
  FolderCreationFinalizationError,
  FolderMigrationCoordinator,
  MAX_FOLDER_PATH_DEPTH,
  folderCreationIdentity,
  folderInsertLimitKey,
  folderCreationScope,
  normalizeFolderName,
} from './FolderCreationCoordinator'
import { applyHiddenToMutator, isMarkedHidden, isWithinHiddenSubtree } from './NavigationVisibility'

const folderCreationCoordinators = new WeakMap<ItemManagerInterface, FolderCreationCoordinator<SNFolder>>()
const folderMigrationCoordinator = new FolderMigrationCoordinator<ItemManagerInterface>()

function folderCreationCoordinatorFor(items: ItemManagerInterface): FolderCreationCoordinator<SNFolder> {
  let coordinator = folderCreationCoordinators.get(items)
  if (!coordinator) {
    coordinator = new FolderCreationCoordinator<SNFolder>()
    folderCreationCoordinators.set(items, coordinator)
  }
  return coordinator
}

export class NavigationController
  extends AbstractViewController
  implements Persistable<NavigationControllerPersistableValue>, InternalEventHandlerInterface
{
  tags: SNTag[] = []
  folders: SNFolder[] = []
  smartViews: SmartView[] = []
  starredTags: SNTag[] = []
  selectedFolder_: SNFolder | undefined = undefined
  selectedFolderTagUuid: string | undefined = undefined
  editingFolder_: SNFolder | undefined = undefined
  addingSubfolderTo: SNFolder | undefined = undefined
  contextMenuFolder: SNFolder | undefined = undefined
  allNotesCount_ = 0
  selectedUuid: AnyTag['uuid'] | undefined = undefined
  selected_: AnyTag | undefined = undefined
  selectedLocation: TagListSectionType | undefined = undefined
  previouslySelected_: AnyTag | undefined = undefined
  editing_: SNTag | SmartView | undefined = undefined
  addingSubtagTo: SNTag | undefined = undefined
  tagToScrollIntoView: AnyTag | undefined = undefined

  contextMenuOpen = false
  contextMenuClickLocation: { x: number; y: number } = { x: 0, y: 0 }
  contextMenuTag: SNTag | undefined = undefined
  contextMenuTagSection: TagListSectionType | undefined = undefined

  searchQuery = ''

  /**
   * Standard Red Notes: while true the sidebar also renders the folders and tags the user
   * has marked hidden, so a hidden row can be found again and unhidden.
   *
   * Deliberately NOT persisted. Hiding is housekeeping, so the useful default on every
   * launch is the tidy sidebar the user asked for; a reveal that outlived the session would
   * quietly undo the feature and the user would have no idea which rows were supposed to be
   * hidden. Losing the reveal costs nothing, because "Organize folders & tags" lists every
   * folder and tag unconditionally — hidden ones included — so a hidden row is never
   * unreachable even with this off.
   */
  showHiddenNavigationItems = false

  // Standard Red Notes: cached custom (manual drag) orderings for the navigation
  // sidebar, mirrored from preferences as observable state so reorders re-render.
  customFoldersOrder_: string[] = []
  customTagsOrder_: string[] = []

  private readonly tagsCountsState: TagsCountsState
  private readonly folderCreationCoordinator: FolderCreationCoordinator<SNFolder>
  private readonly ownedFolderCreationScopes = new Set<string>()
  private folderCreationGeneration = 0

  constructor(
    private featuresController: FeaturesController,
    private vaultDisplayService: VaultDisplayService,
    private commands: CommandService,
    private paneController: PaneController,
    private sync: SyncServiceInterface,
    private mutator: MutatorClientInterface,
    private items: ItemManagerInterface,
    private preferences: PreferenceServiceInterface,
    private alerts: Pick<WebAlertService, 'alert'>,
    private _changeAndSaveItem: ChangeAndSaveItem,
    private recents: RecentActionsState,
    eventBus: InternalEventBusInterface,
    private readonly getFolderCreationAccountUuid: () => string | undefined = () => undefined,
    private readonly protections?: ProtectionsClientInterface,
    private readonly hasAppPasscode: () => boolean = () => true,
  ) {
    super(eventBus)

    eventBus.addEventHandler(this, VaultDisplayServiceEvent.VaultDisplayOptionsChanged)
    eventBus.addEventHandler(this, ApplicationEvent.PreferencesChanged)
    eventBus.addEventHandler(this, ApplicationEvent.SignedIn)
    eventBus.addEventHandler(this, ApplicationEvent.PreparingForSignOut)
    eventBus.addEventHandler(this, ApplicationEvent.SignedOut)
    eventBus.addEventHandler(this, ApplicationEvent.KeyStatusChanged)
    eventBus.addEventHandler(this, ApplicationEvent.UnprotectedSessionExpired)

    this.tagsCountsState = new TagsCountsState(items)
    this.folderCreationCoordinator = folderCreationCoordinatorFor(items)
    this.smartViews = items.getSmartViews()
    this.folders = items.getItems<SNFolder>(FolderContentType)

    makeObservable(this, {
      tags: observable,
      folders: observable,
      starredTags: observable,
      smartViews: observableRef,

      selectedFolder_: observableRef,
      selectedFolderTagUuid: observable,
      selectedFolder: computed,
      setSelectedFolder: action,
      editingFolder_: observableRef,
      editingFolder: computed,
      setEditingFolder: action,
      addingSubfolderTo: observableRef,
      setAddingSubfolderTo: action,
      contextMenuFolder: observableRef,
      setContextMenuFolder: action,
      createFolder: action,
      removeFolder: action,
      createNewFolderTemplate: action,
      allNotesCount_: observable,
      allNotesCount: computed,
      setAllNotesCount: action,

      selected_: observable,
      selectedLocation: observable,
      previouslySelected_: observableRef,
      previouslySelected: computed,
      editing_: observableRef,
      selected: computed,
      selectedUuid: observable,
      editingTag: computed,

      addingSubtagTo: observable,
      setAddingSubtagTo: action,

      assignParent: action,

      rootTags: computed,
      allLocalRootFolders: computed,
      allLocalRootTags: computed,
      allLocalFlatTags: computed,
      tagsCount: computed,

      showHiddenNavigationItems: observable,
      setShowHiddenNavigationItems: action,
      visibleStarredTags: computed,
      hiddenTagsCount: computed,
      hiddenFoldersCount: computed,

      customFoldersOrder_: observableRef,
      customTagsOrder_: observableRef,
      reloadCustomOrders: action,

      createNewTemplate: action,
      undoCreateNewTag: action,
      save: action,
      remove: action,

      contextMenuOpen: observable,
      contextMenuClickLocation: observable,
      setContextMenuOpen: action,
      setContextMenuClickLocation: action,
      contextMenuTag: observable,
      setContextMenuTag: action,

      hydrateFromPersistedValue: action,

      searchQuery: observable,
      setSearchQuery: action,
    })

    this.disposers.push(
      this.items.streamItems([ContentType.TYPES.Tag, ContentType.TYPES.SmartView], ({ changed, removed }) => {
        this.reloadTags()

        if (this.contextMenuTag && FindItem(removed, this.contextMenuTag.uuid)) {
          this.setContextMenuTag(undefined)
        }

        runInAction(() => {
          if (this.selectedFolderTagUuid && FindItem(removed, this.selectedFolderTagUuid)) {
            this.selectedFolderTagUuid = undefined
          }
          const currentSelectedTag = this.selected_

          if (!currentSelectedTag) {
            return
          }

          const updatedReference =
            FindItem(changed, currentSelectedTag.uuid) || FindItem(this.smartViews, currentSelectedTag.uuid)
          if (updatedReference) {
            this.setSelectedTagInstance(updatedReference as AnyTag)
          }

          if (isSystemView(currentSelectedTag as SmartView)) {
            return
          }

          if (FindItem(removed, currentSelectedTag.uuid)) {
            this.setSelectedTagInstance(this.smartViews[0])
          }
        })
      }),
    )

    this.disposers.push(
      this.items.streamItems<SNFolder>([FolderContentType], ({ removed }) => {
        this.reloadFolders()

        if (this.contextMenuFolder && FindItem(removed, this.contextMenuFolder.uuid)) {
          this.setContextMenuFolder(undefined)
        }

        runInAction(() => {
          const currentSelectedFolder = this.selectedFolder_
          if (!currentSelectedFolder) {
            return
          }
          const updated = this.folders.find((folder) => folder.uuid === currentSelectedFolder.uuid)
          if (updated) {
            this.selectedFolder_ = updated
            if (this.selectedUuid === currentSelectedFolder.uuid) {
              this.selected_ = updated as unknown as AnyTag
            }
          } else if (FindItem(removed, currentSelectedFolder.uuid)) {
            void this.selectHomeNavigationView()
          }
        })

        this.leaveLockedFolder()
        void this.runFolderMigrationIfNeeded()
      }),
    )

    this.disposers.push(
      this.items.addNoteCountChangeObserver((tagUuid) => {
        if (!tagUuid) {
          this.setAllNotesCount(this.items.allCountableNotesCount())
        } else {
          const tag = this.items.findItem(tagUuid)
          if (tag) {
            if (isFolderItem(tag)) {
              this.tagsCountsState.updateFolders([tag])
            } else if (isTag(tag)) {
              this.tagsCountsState.update([tag])
            }
          }
        }
      }),
    )
    this.setAllNotesCount(this.items.allCountableNotesCount())

    this.disposers.push(
      reaction(
        () => this.selectedUuid,
        () => {
          eventBus.publish({
            type: CrossControllerEvent.RequestValuePersistence,
            payload: undefined,
          })
        },
      ),
    )

    this.disposers.push(
      this.commands.addWithShortcut(
        CREATE_NEW_TAG_COMMAND,
        'General',
        'Create new tag',
        () => this.createNewTemplate(),
        'add',
        'settings:commandTitle_global-create-tag',
      ),
    )

    this.setDisplayOptionsAndReloadTags = debounce(this.setDisplayOptionsAndReloadTags, 50)

    this.reloadCustomOrders()
  }

  private reloadFolders(): void {
    runInAction(() => {
      this.folders = this.items.getItems<SNFolder>(FolderContentType)
      this.tagsCountsState.updateFolders(this.folders)
    })
  }

  private reloadTags(): void {
    runInAction(() => {
      this.tags = this.items.getDisplayableTags()
      this.tagsCountsState.update(this.tags)
      this.starredTags = this.tags.filter((tag) => tag.starred)
      this.smartViews = this.items.getSmartViews().filter((view) => {
        if (!this.isSearching) {
          return true
        }
        return !isSystemView(view)
      })
    })
  }

  async handleEvent(event: InternalEventInterface): Promise<void> {
    if (event.type === ApplicationEvent.UnprotectedSessionExpired) {
      this.leaveLockedFolder()
    } else if (event.type === VaultDisplayServiceEvent.VaultDisplayOptionsChanged) {
      this.releaseOwnedFolderCreationScopes()
      this.reloadTags()
      if (this.selectedUuid) {
        this.findAndSetTag(this.selectedUuid)
      } else {
        this.selectHomeNavigationView().catch(console.error)
      }
    } else if (event.type === ApplicationEvent.PreferencesChanged) {
      // Standard Red Notes: refresh cached custom folder/tag orderings so the
      // navigation lists re-render after a drag-reorder (or remote pref sync).
      this.reloadCustomOrders()
    } else if (
      event.type === ApplicationEvent.SignedIn ||
      event.type === ApplicationEvent.PreparingForSignOut ||
      event.type === ApplicationEvent.SignedOut ||
      event.type === ApplicationEvent.KeyStatusChanged
    ) {
      this.releaseOwnedFolderCreationScopes()
    }
  }

  private leaveLockedFolder(): void {
    const folder = this.selectedFolder
    if (
      folder &&
      folder.uuid === this.selectedUuid &&
      this.protections?.requiresPasscode(folder) &&
      !this.protections.canAccessPasscodeProtectedItems()
    ) {
      void this.selectHomeNavigationView().catch(console.error)
    }
  }

  /**
   * An ordinary prototype method rather than an arrow field so the hidden-selection rule
   * below can be exercised off `Object.create(NavigationController.prototype)`, the way
   * `NavigationController.filesRedirect.spec.ts` builds this controller. Only ever called as
   * `this.findAndSetTag(...)`, so nothing depends on it being bound.
   */
  private findAndSetTag(uuid: UuidString) {
    const tagToSelect = [...this.tags, ...this.smartViews].find((tag) => tag.uuid === uuid)
    if (!tagToSelect) {
      return
    }

    /**
     * Standard Red Notes: a hidden tag has no row in the sidebar, so restoring it as the
     * selection would open the app on a list with nothing marked selected and no way to
     * tell what is being shown. Reopening the app counts as ordinary navigation, which is
     * exactly what hidden excludes, so fall back to the home view instead.
     */
    if (isTag(tagToSelect) && !this.showHiddenNavigationItems && this.isTagInHiddenSubtree(tagToSelect)) {
      void this.selectHomeNavigationView()
      return
    }

    void this.setSelectedTag(tagToSelect, isTag(tagToSelect) ? (tagToSelect.starred ? 'favorites' : 'all') : 'views')
  }

  private selectHydratedTagOrDefault = () => {
    if (this.selectedUuid && !this.selected_) {
      this.findAndSetTag(this.selectedUuid)
    }

    if (!this.selectedUuid) {
      void this.selectHomeNavigationView()
    }
  }

  getPersistableValue = (): NavigationControllerPersistableValue => {
    return {
      selectedTagUuid: this.selectedUuid ? this.selectedUuid : SystemViewId.AllNotes,
    }
  }

  hydrateFromPersistedValue = (state: NavigationControllerPersistableValue | undefined) => {
    const uuidsToPreventHydrationOf: string[] = [SystemViewId.Files]

    if (!state || uuidsToPreventHydrationOf.includes(state.selectedTagUuid)) {
      void this.selectHomeNavigationView()
      return
    }

    if (state.selectedTagUuid) {
      this.selectedUuid = state.selectedTagUuid
      this.selectHydratedTagOrDefault()
    }
  }

  override deinit() {
    this.releaseOwnedFolderCreationScopes()
    super.deinit()
    ;(this.featuresController as unknown) = undefined
    ;(this.tags as unknown) = undefined
    ;(this.folders as unknown) = undefined
    ;(this.selectedFolder_ as unknown) = undefined
    ;(this.editingFolder_ as unknown) = undefined
    ;(this.smartViews as unknown) = undefined
    ;(this.selected_ as unknown) = undefined
    ;(this.previouslySelected_ as unknown) = undefined
    ;(this.editing_ as unknown) = undefined
    ;(this.addingSubtagTo as unknown) = undefined
    ;(this.featuresController as unknown) = undefined

    destroyAllObjectProperties(this)
  }

  async createSubtagAndAssignParent(parent: SNTag, title: string) {
    const hasEmptyTitle = title.length === 0

    if (hasEmptyTitle) {
      this.setAddingSubtagTo(undefined)
      return
    }

    const createdTag = await this.mutator.createTagOrSmartView<SNTag>(
      title,
      this.vaultDisplayService.exclusivelyShownVault,
    )

    const futureSiblings = this.items.getTagChildren(parent)

    if (!isValidFutureSiblings(futureSiblings, createdTag)) {
      this.setAddingSubtagTo(undefined)
      this.remove(createdTag, false).catch(console.error)
      return
    }

    this.assignParent(createdTag.uuid, parent.uuid, true).catch(console.error)

    this.sync.sync().catch(console.error)

    runInAction(() => {
      void this.setSelectedTag(createdTag as SNTag, 'all')
    })

    this.setAddingSubtagTo(undefined)
  }

  public isInSmartView(): boolean {
    return this.selected instanceof SmartView
  }

  public isInHomeView(): boolean {
    return this.selected instanceof SmartView && this.selected.uuid === SystemViewId.AllNotes
  }

  /** Files are managed in the Files tab; selecting this view redirects there. */
  isTagFilesView(tag: AnyTag): boolean {
    return tag.uuid === SystemViewId.Files
  }

  tagUsesTableView(tag: AnyTag): boolean {
    const isSystemView = tag instanceof SmartView && Object.values(SystemViewId).includes(tag.uuid as SystemViewId)
    const useTableView = isSystemView
      ? this.preferences.getValue(PrefKey.SystemViewPreferences)?.[tag.uuid as SystemViewId]
      : tag?.preferences
    return Boolean(useTableView)
  }

  public isInAnySystemView(): boolean {
    return (
      this.selected instanceof SmartView && Object.values(SystemViewId).includes(this.selected.uuid as SystemViewId)
    )
  }

  public isInSystemView(id: SystemViewId): boolean {
    return this.selected instanceof SmartView && this.selected.uuid === id
  }

  public get selectedAsTag(): SNTag | undefined {
    if (!this.selected || !isTag(this.selected)) {
      return undefined
    }
    return this.selected
  }

  setAddingSubtagTo(tag: SNTag | undefined): void {
    this.addingSubtagTo = tag
  }

  setContextMenuOpen(open: boolean): void {
    this.contextMenuOpen = open
  }

  setContextMenuClickLocation(location: { x: number; y: number }): void {
    this.contextMenuClickLocation = location
  }

  setContextMenuTag(tag: SNTag | undefined, section: TagListSectionType = 'all'): void {
    this.contextMenuTag = tag
    if (tag) {
      this.contextMenuFolder = undefined
    }
    this.contextMenuTagSection = section
  }

  /**
   * Standard Red Notes: stable-sort a sibling group of folders/tags by a persisted
   * custom order (array of uuids). Items present in the order sort by ascending
   * index; items absent keep their existing relative order and are appended at the
   * end. Sorting per-sibling-group preserves the parent/child hierarchy — a single
   * global order array is reused at every level. Template (in-progress create) rows
   * are never reordered and remain at the front via the callers below.
   */
  private applyCustomOrder<T extends { uuid: string }>(items: T[], order: string[]): T[] {
    if (order.length === 0) {
      return items
    }
    const indexOf = new Map<string, number>()
    order.forEach((uuid, index) => indexOf.set(uuid, index))
    return [...items]
      .map((item, originalIndex) => ({ item, originalIndex }))
      .sort((a, b) => {
        const aIndex = indexOf.has(a.item.uuid) ? (indexOf.get(a.item.uuid) as number) : Number.MAX_SAFE_INTEGER
        const bIndex = indexOf.has(b.item.uuid) ? (indexOf.get(b.item.uuid) as number) : Number.MAX_SAFE_INTEGER
        if (aIndex !== bIndex) {
          return aIndex - bIndex
        }
        return a.originalIndex - b.originalIndex
      })
      .map((entry) => entry.item)
  }

  private get customTagsOrder(): string[] {
    return this.customTagsOrder_
  }

  private get customFoldersOrder(): string[] {
    return this.customFoldersOrder_
  }

  /**
   * Standard Red Notes: refresh the cached custom orderings from preferences. Held
   * as observable state (rather than read inline) so that MobX re-renders the
   * navigation lists when the user reorders (which rewrites these prefs). Called on
   * construction and whenever preferences change.
   */
  public reloadCustomOrders(): void {
    runInAction(() => {
      this.customFoldersOrder_ = this.preferences.getValue(
        PrefKey.CustomFoldersOrder,
        PrefDefaults[PrefKey.CustomFoldersOrder],
      )
      this.customTagsOrder_ = this.preferences.getValue(PrefKey.CustomTagsOrder, PrefDefaults[PrefKey.CustomTagsOrder])
    })
  }

  /**
   * Standard Red Notes: hidden folders & tags.
   *
   * `NavigationVisibility.ts` states what hidden does and does not mean; the rules this
   * controller enforces are:
   *
   *  - A hidden folder/tag's ROW is left out of every sidebar list (roots, children and the
   *    flat favorites section), and so are the rows of everything beneath it.
   *  - Nothing about the NOTES changes. `this.tags` and `this.folders` stay complete, note
   *    counts stay correct, and every note remains reachable through All Notes, search, the
   *    note's own tag list and any smart view that matches it. Hiding takes away a shortcut,
   *    not access, which is why it is safe to hide a folder that still holds notes.
   *  - The reveal path is never gated on remembering what was hidden: `showHiddenNavigationItems`
   *    puts the rows back temporarily, and "Organize folders & tags" lists every folder and
   *    tag unconditionally, hidden ones included.
   */
  public setShowHiddenNavigationItems(show: boolean): void {
    this.showHiddenNavigationItems = show
  }

  /**
   * The tag's parent as the sidebar resolves it, preferring the loaded (observable) instance
   * so that hiding a parent re-renders its children. Falls back to the store's instance when
   * the parent is not in the displayable set (a vault scope or an active search can exclude
   * it) — a subtree must stay hidden in those views too.
   *
   * Declared as ordinary prototype methods rather than arrow fields so the class can be
   * exercised off `Object.create(NavigationController.prototype)` the way
   * `NavigationController.filesRedirect.spec.ts` already does; instance fields would be
   * absent there and the sidebar getters below would call undefined.
   */
  private tagParentOf(tag: SNTag): SNTag | undefined {
    const parent = this.items.getDisplayableTagParent(tag)
    if (!parent) {
      return undefined
    }
    return this.tags.find((candidate) => candidate.uuid === parent.uuid) ?? parent
  }

  private folderParentOf(folder: SNFolder): SNFolder | undefined {
    if (!folder.parentId) {
      return undefined
    }
    return this.folders.find((candidate) => candidate.uuid === folder.parentId)
  }

  /** True when the user marked this exact tag hidden (says nothing about its ancestors). */
  public isTagHidden(tag: SNTag): boolean {
    return isMarkedHidden(tag)
  }

  public isFolderHidden(folder: SNFolder): boolean {
    return isMarkedHidden(folder)
  }

  /** True when this tag is hidden itself or sits anywhere under a hidden tag. */
  public isTagInHiddenSubtree(tag: SNTag): boolean {
    return isWithinHiddenSubtree(tag, (candidate) => this.tagParentOf(candidate))
  }

  public isFolderInHiddenSubtree(folder: SNFolder): boolean {
    return isWithinHiddenSubtree(folder, (candidate) => this.folderParentOf(candidate))
  }

  private shouldRenderTagRow(tag: SNTag): boolean {
    return this.showHiddenNavigationItems || !this.isTagInHiddenSubtree(tag)
  }

  private shouldRenderFolderRow(folder: SNFolder): boolean {
    return this.showHiddenNavigationItems || !this.isFolderInHiddenSubtree(folder)
  }

  /** How many tags/folders carry the flag — used to say so on the reveal toggle. */
  public get hiddenTagsCount(): number {
    return this.tags.filter((tag) => isMarkedHidden(tag)).length
  }

  public get hiddenFoldersCount(): number {
    return this.folders.filter((folder) => isMarkedHidden(folder)).length
  }

  /**
   * The favorites section is flat, so it cannot rely on an unrendered parent to keep a
   * hidden subtree off screen — it has to apply the same rule itself.
   */
  public get visibleStarredTags(): SNTag[] {
    return this.starredTags.filter((tag) => this.shouldRenderTagRow(tag))
  }

  public async setTagHidden(tag: SNTag, hidden: boolean): Promise<void> {
    await this._changeAndSaveItem.execute<TagMutator>(tag, (mutator) => {
      applyHiddenToMutator(mutator, hidden)
    })
  }

  public async setFolderHidden(folder: SNFolder, hidden: boolean): Promise<void> {
    await this._changeAndSaveItem.execute<FolderMutator>(folder, (mutator) => {
      applyHiddenToMutator(mutator, hidden)
    })
  }

  public get allLocalRootTags(): SNTag[] {
    const ordered = this.applyCustomOrder(
      this.rootTags.filter((tag) => this.shouldRenderTagRow(tag)),
      this.customTagsOrder,
    )
    if (this.editing_ instanceof SNTag && this.items.isTemplateItem(this.editing_)) {
      return [this.editing_, ...ordered]
    }
    return ordered
  }

  /** Root-level folders (no parent folder) for the hierarchical Folders section. */
  public get allLocalRootFolders(): SNFolder[] {
    const roots = this.applyCustomOrder(
      this.folders.filter((folder) => !folder.parentId && this.shouldRenderFolderRow(folder)),
      this.customFoldersOrder,
    )
    if (this.editingFolder_ && this.items.isTemplateItem(this.editingFolder_) && !this.editingFolder_.parentId) {
      return [this.editingFolder_, ...roots]
    }
    return roots
  }

  /**
   * Standard Red Notes: persist a new sibling ordering after a drag-reorder.
   * `orderedSiblingUuids` is the desired order of the reordered group; we merge it
   * ahead of any previously-ordered uuids not in this group so other levels keep
   * their order. The pref change streams back through observers and re-renders.
   */
  public async reorderFolderSiblings(orderedSiblingUuids: string[]): Promise<void> {
    await this.persistSiblingOrder(PrefKey.CustomFoldersOrder, this.customFoldersOrder, orderedSiblingUuids)
  }

  public async reorderTagSiblings(orderedSiblingUuids: string[]): Promise<void> {
    await this.persistSiblingOrder(PrefKey.CustomTagsOrder, this.customTagsOrder, orderedSiblingUuids)
  }

  private async persistSiblingOrder(
    key: PrefKey.CustomFoldersOrder | PrefKey.CustomTagsOrder,
    previous: string[],
    orderedSiblingUuids: string[],
  ): Promise<void> {
    const groupSet = new Set(orderedSiblingUuids)
    const preserved = previous.filter((uuid) => !groupSet.has(uuid))
    await this.preferences.setValue(key, [...orderedSiblingUuids, ...preserved])
  }

  /**
   * Standard Red Notes: compute the new sibling order when `draggedUuid` is dropped
   * onto `targetUuid` within `siblings` (placing the dragged item immediately before
   * the target), then persist it. Used by the folders/tags drag-reorder handlers.
   */
  public async reorderSiblingByDrag(
    kind: 'folders' | 'tags',
    siblings: { uuid: string }[],
    draggedUuid: string,
    targetUuid: string,
  ): Promise<void> {
    if (draggedUuid === targetUuid) {
      return
    }
    const order = siblings.map((sibling) => sibling.uuid)
    if (!order.includes(draggedUuid) || !order.includes(targetUuid)) {
      return
    }
    const without = order.filter((uuid) => uuid !== draggedUuid)
    const targetIndex = without.indexOf(targetUuid)
    without.splice(targetIndex, 0, draggedUuid)
    if (kind === 'folders') {
      await this.reorderFolderSiblings(without)
    } else {
      await this.reorderTagSiblings(without)
    }
  }

  /** All tags (labels), shown flat. Tags are never folders anymore. */
  public get allLocalFlatTags(): SNTag[] {
    const flat = this.tags.filter((tag) => this.shouldRenderTagRow(tag))
    if (this.editing_ instanceof SNTag && this.items.isTemplateItem(this.editing_)) {
      return [this.editing_, ...flat]
    }
    return flat
  }

  /**
   * Subfolders of a folder. The Folders tree shows folders only; a folder's notes appear in
   * the note list.
   *
   * Hidden subfolders are left out here, as they are from `allLocalRootFolders`. Both
   * getters are also what the "move to folder" pickers and the files folder bar enumerate,
   * which is intended: a hidden folder is not offered anywhere the user browses or chooses
   * a folder. The consequence — a hidden folder cannot be picked as a move destination
   * until it is revealed — is the honest reading of "not directly accessed", and the reveal
   * is one toggle away.
   */
  public getFolderChildren(folder: SNFolder): SNFolder[] {
    if (this.items.isTemplateItem(folder) || this.isSearching) {
      return []
    }
    return this.applyCustomOrder(
      this.folders.filter((candidate) => candidate.parentId === folder.uuid && this.shouldRenderFolderRow(candidate)),
      this.customFoldersOrder,
    )
  }

  /**
   * Standard Red Notes: the ordered sibling group of a folder (its parent's
   * children, or the root folders) — used to compute a drag-reorder.
   */
  public getFolderSiblings(folder: SNFolder): SNFolder[] {
    if (folder.parentId) {
      return this.folders.filter((candidate) => candidate.parentId === folder.parentId)
    }
    return this.folders.filter((candidate) => !candidate.parentId)
  }

  /** Standard Red Notes: the ordered sibling group of a tag (its parent's children, or the root tags). */
  public getTagSiblings(tag: SNTag): SNTag[] {
    const parent = this.items.getDisplayableTagParent(tag)
    if (parent) {
      const childUuids = this.items.getTagChildren(parent).map((child) => child.uuid)
      return this.tags.filter((candidate) => childUuids.includes(candidate.uuid))
    }
    return this.rootTags
  }

  /** The single folder a note lives in (its location), if any. */
  public getNoteFolder(note: SNNote): SNFolder | undefined {
    return this.folders.find((folder) => folder.noteReferences.some((ref) => ref.uuid === note.uuid))
  }

  public requiresNotePasscode(note: SNNote): boolean {
    return requiresItemPasscode(
      note,
      (item) => {
        if (this.folders.length === 0) {
          return []
        }
        return this.items.itemsReferencingItem(item, FolderContentType)
      },
      (uuid) => this.items.findItem(uuid),
    )
  }

  private async authorizeFolderChanges(folders: SNFolder[]): Promise<boolean> {
    const protections = this.protections
    if (!protections) {
      return true
    }
    const locked = folders.find((folder) => protections.requiresPasscode(folder))
    if (!locked) {
      return true
    }
    if (!this.hasAppPasscode()) {
      await this.alerts.alert(() => i18n.t('settings:folderPasscodeRequired'))
      return false
    }
    return protections.authorizeItemAccess(locked)
  }

  /**
   * Move a note into a folder (its exclusive location), or out of all folders when
   * `folder` is undefined. Folder membership is single-valued — unlike tags, which
   * stay many-to-many labels.
   */
  public async moveNoteToFolder(note: SNNote, folder: SNFolder | undefined): Promise<void> {
    const currentFolders = this.folders.filter((candidate) =>
      candidate.noteReferences.some((ref) => ref.uuid === note.uuid),
    )
    if (
      this.protections &&
      !(await this.authorizeFolderChanges(folder ? [...currentFolders, folder] : currentFolders))
    ) {
      return
    }
    for (const current of currentFolders) {
      if (current.uuid !== folder?.uuid) {
        await this.mutator.changeItem<FolderMutator>(current, (m) => m.removeNote(note))
      }
    }
    if (folder) {
      await this.mutator.changeItem<FolderMutator>(folder, (m) => m.addNote(note))
    }
    await this.sync.sync()
  }

  /** The single folder a file lives in (its location), if any. */
  public getFileFolder(file: FileItem): SNFolder | undefined {
    return this.folders.find((folder) => folder.isReferencingItem(file))
  }

  /**
   * Move a file into a folder (its exclusive location), or out of all folders when
   * `folder` is undefined. Mirrors `moveNoteToFolder` but uses the generic relationship
   * mutators since folders track files via generic references (not `noteReferences`).
   */
  public async moveFileToFolder(file: FileItem, folder: SNFolder | undefined): Promise<void> {
    const currentFolders = this.folders.filter((candidate) => candidate.isReferencingItem(file))
    if (
      this.protections &&
      !(await this.authorizeFolderChanges(folder ? [...currentFolders, folder] : currentFolders))
    ) {
      return
    }
    for (const current of currentFolders) {
      if (current.uuid !== folder?.uuid) {
        await this.mutator.changeItem<FolderMutator>(current, (m) => m.removeItemAsRelationship(file))
      }
    }
    if (folder) {
      await this.mutator.changeItem<FolderMutator>(folder, (m) => m.e2ePendingRefactor_addItemAsRelationship(file))
    }
    await this.sync.sync()
  }

  /**
   * Collects the member notes of a tag or folder. Both `SNTag` and `SNFolder` expose
   * `noteReferences` (the notes they reference). We resolve those references to live note
   * items, skipping any that no longer exist.
   */
  public memberNotesOfTagOrFolder(tagOrFolder: SNTag | SNFolder): SNNote[] {
    const noteUuids = tagOrFolder.noteReferences.map((ref) => ref.uuid)
    return this.items.findItems<SNNote>(noteUuids).filter(isNote)
  }

  public tagOrFolderHasAnyLocalOnlyNotes(tagOrFolder: SNTag | SNFolder): boolean {
    return this.memberNotesOfTagOrFolder(tagOrFolder).some((note) => note.localOnly)
  }

  public canEnableLocalOnlyForTagOrFolder(tagOrFolder: SNTag | SNFolder): boolean {
    return this.memberNotesOfTagOrFolder(tagOrFolder).every((note) => note.localOnly || note.neverSynced)
  }

  /**
   * Applies (or clears) local-only for every member note. Enabling is allowed
   * only while every affected note has never synced; otherwise a server copy
   * would remain and the "device only" privacy contract would be false.
   */
  public async setTagOrFolderNotesLocalOnly(tagOrFolder: SNTag | SNFolder, localOnly: boolean): Promise<boolean> {
    const notes = this.memberNotesOfTagOrFolder(tagOrFolder)
    if (notes.length === 0) {
      return false
    }

    if (localOnly && !this.canEnableLocalOnlyForTagOrFolder(tagOrFolder)) {
      await this.alerts.alert(() => i18n.t('settings:localOnlyAlreadySynced'))
      return false
    }

    await this.mutator.changeItems<NoteMutator, SNNote>(notes, (mutator) => {
      mutator.localOnly = localOnly
    })

    await this.sync.sync()
    return true
  }

  public get selectedFolder(): SNFolder | undefined {
    return this.selectedFolder_
  }

  setContextMenuFolder(folder: SNFolder | undefined, section: TagListSectionType = 'folders'): void {
    this.contextMenuFolder = folder
    if (folder) {
      this.contextMenuTag = undefined
    }
    this.contextMenuTagSection = section
  }

  setAddingSubfolderTo(folder: SNFolder | undefined): void {
    this.addingSubfolderTo = folder
  }

  public get editingFolder(): SNFolder | undefined {
    return this.editingFolder_
  }

  setEditingFolder(folder: SNFolder | undefined): void {
    runInAction(() => {
      this.editingFolder_ = folder
    })
  }

  /**
   * Select a folder so the note list filters to the notes it references. We publish the
   * same TagChanged event the tag selection uses so ItemListController re-runs its display
   * options (which now include the selected folder as a criterion). The selected tag/view
   * is cleared so only the folder filter applies.
   */
  public async setSelectedFolder(
    folder: SNFolder,
    options?: { userTriggered: boolean; scrollIntoView?: boolean; tag?: SNTag },
  ): Promise<void> {
    const { userTriggered = false } = options || {}

    if (this.items.isTemplateItem(folder)) {
      return
    }

    if (this.protections && !(await this.authorizeFolderChanges([folder]))) {
      return
    }

    if (userTriggered) {
      this.paneController.setPaneLayout(PaneLayout.ItemSelection)
    }

    this.previouslySelected_ = this.selected_

    await runInAction(async () => {
      this.selectedFolder_ = folder
      this.selectedFolderTagUuid = options?.tag?.uuid
      this.selected_ = folder as unknown as AnyTag
      this.selectedUuid = folder.uuid
      this.selectedLocation = 'folders'

      this.recents.add(folder.uuid)

      await this.eventBus.publishSync(
        {
          type: CrossControllerEvent.TagChanged,
          payload: { tag: folder, previousTag: this.previouslySelected_, userTriggered },
        },
        InternalEventPublishStrategy.SEQUENCE,
      )
    })
  }

  /** Create a new SNFolder, optionally nested under `parent`, then select it. */
  public async createFolder(title: string, parent?: SNFolder): Promise<void> {
    const normalized = normalizeFolderName(title)
    if (!normalized) {
      this.setAddingSubfolderTo(undefined)
      this.setEditingFolder(undefined)
      return
    }

    const generation = this.folderCreationGeneration
    try {
      const created = await this.createFolderExactlyOnce(normalized.display, parent)
      if (this.dealloced || generation !== this.folderCreationGeneration) {
        return
      }

      const inserted = this.items.findItem<SNFolder>(created.uuid) || created
      if (parent) {
        this.setFolderExpanded(parent, true)
      }
      runInAction(() => {
        void this.setSelectedFolder(inserted, { userTriggered: true })
      })
    } finally {
      // Clear the inline editor on every terminal path. Leaving the template
      // mounted after an error lets focus/remount feedback submit it again.
      if (generation === this.folderCreationGeneration) {
        runInAction(() => {
          this.setAddingSubfolderTo(undefined)
          this.setEditingFolder(undefined)
        })
      }
    }
  }

  /**
   * Standard Red Notes: create a folder and return the live item, without
   * selecting it. Used by bulk/folder uploads which create many folders quickly
   * and should not hijack the user's current selection or close the inline editor.
   */
  public async createFolderReturning(
    title: string,
    parent?: SNFolder,
    vaultOverride?: VaultListingInterface,
  ): Promise<SNFolder | undefined> {
    const normalized = normalizeFolderName(title)
    if (!normalized) {
      return undefined
    }
    const generation = this.folderCreationGeneration
    const created = await this.createFolderExactlyOnce(normalized.display, parent, vaultOverride)
    if (this.dealloced || generation !== this.folderCreationGeneration) {
      return undefined
    }
    return this.items.findItem<SNFolder>(created.uuid) || created
  }

  /** Find an existing sibling folder by its normalized title and exact parent. */
  public findFolderByTitle(
    title: string,
    parent?: SNFolder,
    vaultOverride?: VaultListingInterface,
  ): SNFolder | undefined {
    const normalized = normalizeFolderName(title)
    if (!normalized) {
      return undefined
    }
    const requestedVaultUuid = this.getFolderCreationVault(parent, vaultOverride)?.uuid
    return this.items.getItems<SNFolder>(FolderContentType).find((folder) => {
      const candidate = normalizeFolderName(folder.title)
      let candidateVaultUuid: string | undefined
      try {
        candidateVaultUuid = this.vaultDisplayService.getItemVault(folder)?.uuid
      } catch {
        candidateVaultUuid = undefined
      }
      return (
        candidate?.identity === normalized.identity &&
        candidateVaultUuid === requestedVaultUuid &&
        (parent ? folder.parentId === parent.uuid : !folder.parentId)
      )
    })
  }

  private async createFolderExactlyOnce(
    title: string,
    parent?: SNFolder,
    vaultOverride?: VaultListingInterface,
  ): Promise<SNFolder> {
    const vault = this.getFolderCreationVault(parent, vaultOverride)
    const scope = this.getFolderCreationScope(vault)
    const identity = folderCreationIdentity(this.getFolderPath(parent), title)
    this.ownedFolderCreationScopes.add(scope)
    const operationId = UuidGenerator.GenerateUuid()

    return this.folderCreationCoordinator.createOnce({
      scope,
      identity,
      // `identity` resolves the ancestor path through local items, so it is only as stable as that
      // store. The insert ceiling must key on something that is not, or a store that has lost the
      // ancestors makes every attempt look like a different folder and the ceiling never fires.
      insertLimitKey: folderInsertLimitKey(parent?.uuid, title),
      operationId,
      findExisting: () => this.findFolderByTitle(title, parent, vault),
      isCurrent: (folder) => this.items.findItem<SNFolder>(folder.uuid) !== undefined,
      create: async () => {
        return this.mutator.createItem<SNFolder, FolderContent>(
          FolderContentType,
          {
            title,
          } as unknown as FolderContent,
          true,
          vault,
        )
      },
      finalize: async (created, stableOperationId) => {
        try {
          if (parent && created.parentId !== parent.uuid) {
            const currentParent = this.items.findItem<SNFolder>(parent.uuid) || parent
            await this.mutator.changeItem<FolderMutator>(created, (mutator) => mutator.makeChildOf(currentParent))
          }
        } catch (error) {
          throw new FolderCreationFinalizationError('definitive', 'Folder parent assignment failed.', error)
        }
        try {
          await this.sync.sync({ sourceDescription: 'folder:create', operationId: stableOperationId })
        } catch (error) {
          throw new FolderCreationFinalizationError('ambiguous', 'Folder sync outcome is unknown.', error)
        }
        this.reloadFolders()
      },
      resolveAmbiguous: (created) => {
        const current = this.items.findItem<SNFolder>(created.uuid)
        return Boolean(current && !current.dirty)
      },
    })
  }

  private getFolderCreationScope(vault?: VaultListingInterface): string {
    let accountUuid: string | undefined
    try {
      accountUuid = this.getFolderCreationAccountUuid()
    } catch {
      accountUuid = undefined
    }

    return folderCreationScope(accountUuid, vault?.uuid)
  }

  private getFolderCreationVault(
    parent?: SNFolder,
    vaultOverride?: VaultListingInterface,
  ): VaultListingInterface | undefined {
    if (vaultOverride) {
      return vaultOverride
    }
    try {
      const parentVault = parent ? this.vaultDisplayService.getItemVault(parent) : undefined
      if (parentVault) {
        return parentVault
      }
    } catch {
      // A concurrently removed parent has no resolvable vault; use the current
      // display scope below and let the hierarchy generation guard settle it.
    }
    return this.vaultDisplayService.exclusivelyShownVault
  }

  private getFolderPath(parent?: SNFolder): string[] {
    if (!parent) {
      return []
    }

    const path: string[] = []
    const seen = new Set<string>()
    let current: SNFolder | undefined = parent
    while (current) {
      if (seen.has(current.uuid)) {
        throw new Error('Folder creation stopped because the parent hierarchy contains a cycle.')
      }
      if (path.length >= MAX_FOLDER_PATH_DEPTH) {
        throw new Error(`Folder paths cannot exceed ${MAX_FOLDER_PATH_DEPTH} levels.`)
      }
      seen.add(current.uuid)
      path.unshift(current.title)
      current = current.parentId ? this.items.findItem<SNFolder>(current.parentId) : undefined
    }
    return path
  }

  private releaseOwnedFolderCreationScopes(): void {
    this.folderCreationGeneration += 1
    for (const scope of this.ownedFolderCreationScopes) {
      this.folderCreationCoordinator.releaseScope(scope)
    }
    this.ownedFolderCreationScopes.clear()
  }

  /**
   * Standard Red Notes: resolve a folder path (ordered list of folder-name
   * segments) into the deepest folder, creating any missing folders along the way
   * and reusing existing folders with matching titles. Returns undefined for an
   * empty path. Used to recreate a dropped/selected directory tree.
   */
  public async ensureFolderPath(segments: string[]): Promise<SNFolder | undefined> {
    if (segments.length > MAX_FOLDER_PATH_DEPTH) {
      throw new Error(`Folder paths cannot exceed ${MAX_FOLDER_PATH_DEPTH} levels.`)
    }
    const generation = this.folderCreationGeneration
    let parent: SNFolder | undefined
    for (const segment of segments) {
      if (this.dealloced || generation !== this.folderCreationGeneration) {
        return undefined
      }
      const title = segment.trim()
      if (title.length === 0) {
        continue
      }
      const existing = this.findFolderByTitle(title, parent)
      parent = existing ?? (await this.createFolderReturning(title, parent))
      if (!parent) {
        return undefined
      }
    }
    return parent
  }

  /** Begin the inline-create flow for a new root folder (renders an editable template row). */
  public createNewFolderTemplate(): void {
    if (this.editingFolder_ && this.items.isTemplateItem(this.editingFolder_)) {
      return
    }
    const template = this.items.createTemplateItem<FolderContent, SNFolder>(FolderContentType, {
      title: '',
    } as unknown as FolderContent)
    runInAction(() => {
      this.selectedLocation = 'folders'
      this.editingFolder_ = template
    })
  }

  public setFolderExpanded(folder: SNFolder, expanded: boolean, previous = folder.expanded): void {
    if (previous === expanded) {
      return
    }
    this._changeAndSaveItem
      .execute<FolderMutator>(folder, (mutator) => {
        mutator.expanded = expanded
      })
      .catch(console.error)
  }

  public setFolderIcon(folder: SNFolder, icon: VectorIconNameOrEmoji): void {
    this._changeAndSaveItem
      .execute<FolderMutator>(folder, (mutator) => {
        mutator.iconString = icon as string
      })
      .catch(console.error)
  }

  public setFolderColor(folder: SNFolder, color: string | undefined): void {
    this._changeAndSaveItem
      .execute<FolderMutator>(folder, (mutator) => {
        mutator.color = color
      })
      .catch(console.error)
  }

  public async renameFolder(folder: SNFolder, newTitle: string): Promise<void> {
    const trimmed = newTitle.trim()
    if (trimmed.length === 0 || trimmed === folder.title) {
      return
    }
    await this._changeAndSaveItem.execute<FolderMutator>(folder, (mutator) => {
      mutator.title = trimmed
    })
  }

  /** Re-parent a folder under another folder, or to the root when `parent` is undefined. */
  public async assignFolderParent(folderUuid: string, parentUuid: string | undefined): Promise<void> {
    const folder = this.items.findItem<SNFolder>(folderUuid)
    if (!folder) {
      return
    }

    if (folder.parentId === parentUuid) {
      return
    }

    // Prevent cycles: a folder cannot become a descendant of itself.
    if (parentUuid) {
      let cursor: SNFolder | undefined = this.folders.find((f) => f.uuid === parentUuid)
      while (cursor) {
        if (cursor.uuid === folderUuid) {
          return
        }
        cursor = cursor.parentId ? this.folders.find((f) => f.uuid === cursor?.parentId) : undefined
      }
    }

    const parent = parentUuid ? this.items.findItem<SNFolder>(parentUuid) : undefined
    if (this.protections && !(await this.authorizeFolderChanges(parent ? [folder, parent] : [folder]))) {
      return
    }

    const revealParent = parent && !parent.expanded && this.getFolderChildren(parent).length === 0
    await this.mutator.changeItem<FolderMutator>(folder, (mutator) => {
      if (parent) {
        mutator.makeChildOf(parent)
      } else {
        mutator.unsetParent()
      }
    })

    if (parent && revealParent) {
      this.setFolderExpanded(parent, true)
    }
    await this.sync.sync()
  }

  public async removeFolder(folder: SNFolder, userTriggered: boolean): Promise<void> {
    if (this.protections && !(await this.authorizeFolderChanges([folder]))) {
      return
    }
    let shouldDelete = !userTriggered
    if (userTriggered) {
      const title = escapeHtmlString(folder.title)
      shouldDelete = await confirmDialog({
        title: () => i18n.t('notes:topicContextDeleteConfirmTitle', { title }),
        text: () => i18n.t('notes:topicContextDeleteFolderHelp'),
        confirmButtonStyle: 'danger',
      })
    }
    if (!shouldDelete) {
      return
    }

    // Re-parent any direct children to this folder's parent so they are not orphaned.
    const parent = folder.parentId ? this.items.findItem<SNFolder>(folder.parentId) : undefined
    const children = this.folders.filter((candidate) => candidate.parentId === folder.uuid)
    for (const child of children) {
      await this.mutator.changeItem<FolderMutator>(child, (mutator) => {
        if (parent) {
          mutator.makeChildOf(parent)
        } else {
          mutator.unsetParent()
        }
      })
    }

    await this.mutator.deleteItem(folder)
    await this.sync.sync()

    if (this.selectedUuid === folder.uuid) {
      await this.setSelectedTag(this.smartViews[0], 'views')
    }
  }

  private folderMigrationStarted = false

  private async runFolderMigrationIfNeeded(): Promise<void> {
    // Re-entrancy guard. This runs from the folder streamItems callback, and the
    // migration below CREATES folders — each insert re-fires that callback and
    // re-enters this method while the localStorage flag is still unset and the legacy
    // folder-tags still exist, duplicating folders nonstop. Set an in-memory guard
    // SYNCHRONOUSLY (before any await) so re-entrant calls bail out immediately. A
    // fresh page load (new controller instance) still retries if a prior run failed
    // before persisting the flag.
    if (this.folderMigrationStarted) {
      return
    }
    this.folderMigrationStarted = true
    // NavigationController can be recreated while the shared ItemManager and an
    // earlier migration are still alive. Guard the shared observer source too;
    // a per-controller boolean alone cannot stop that second owner from reacting
    // to the first owner's inserted folders.
    try {
      await folderMigrationCoordinator.run(this.items, () => this.performFolderMigrationIfNeeded())
    } finally {
      // A failed migration must be retryable by a replacement controller that
      // shares this ItemManager. The synchronous guard above still blocks every
      // observer callback emitted while this pass is active.
      this.folderMigrationStarted = false
    }
  }

  private async performFolderMigrationIfNeeded(): Promise<void> {
    const MIGRATION_FLAG = 'srn_folders_migrated_v1'
    try {
      if (typeof localStorage === 'undefined' || localStorage.getItem(MIGRATION_FLAG)) {
        return
      }
    } catch {
      return
    }

    const allLegacyFolderTags = this.items
      .getItems<SNTag>(ContentType.TYPES.Tag)
      .filter((tag) => (tag as unknown as { isFolder?: boolean }).isFolder === true)

    if (allLegacyFolderTags.length === 0) {
      try {
        localStorage.setItem(MIGRATION_FLAG, '1')
      } catch {
        /* ignore */
      }
      return
    }

    const legacyTagsByUuid = new Map(allLegacyFolderTags.map((tag) => [tag.uuid, tag]))
    const tagUuidToNewFolder = new Map<string, SNFolder>()
    const visiting = new Set<string>()

    const migrateTag = async (tag: SNTag): Promise<SNFolder> => {
      const migrated = tagUuidToNewFolder.get(tag.uuid)
      if (migrated) {
        return migrated
      }
      if (visiting.has(tag.uuid)) {
        throw new Error('Folder migration stopped because the legacy hierarchy contains a cycle.')
      }
      visiting.add(tag.uuid)

      try {
        const parentTag = this.items.getTagParent(tag)
        const legacyParent = parentTag ? legacyTagsByUuid.get(parentTag.uuid) : undefined
        const parentFolder = legacyParent ? await migrateTag(legacyParent) : undefined
        let vault: VaultListingInterface | undefined
        try {
          vault = this.vaultDisplayService.getItemVault(tag)
        } catch {
          vault = undefined
        }

        // This is the same account+vault+normalized-parent-path coordinator used
        // by the inline UI. A user create racing migration therefore shares one
        // insert promise/UUID instead of producing a second folder.
        const folder = await this.createFolderReturning(tag.title, parentFolder, vault)
        if (!folder) {
          throw new Error('Folder migration was interrupted by an account or vault scope change.')
        }
        tagUuidToNewFolder.set(tag.uuid, folder)

        const existingNoteUuids = new Set(folder.noteReferences.map((reference) => reference.uuid))
        const referencedNotes = tag.noteReferences
          .filter((reference) => !existingNoteUuids.has(reference.uuid))
          .map((reference) => this.items.findItem<SNNote>(reference.uuid))
          .filter((note): note is SNNote => note !== undefined)
        const shouldMergeMetadata =
          referencedNotes.length > 0 ||
          (!folder.iconString && Boolean(tag.iconString)) ||
          (!folder.color && Boolean(tag.color)) ||
          (!folder.expanded && tag.expanded)
        if (shouldMergeMetadata) {
          await this.mutator.changeItem<FolderMutator>(folder, (mutator) => {
            for (const note of referencedNotes) {
              mutator.addNote(note)
            }
            if (!folder.iconString && tag.iconString) {
              mutator.iconString = tag.iconString as string
            }
            if (!folder.color && tag.color) {
              mutator.color = tag.color
            }
            if (!folder.expanded && tag.expanded) {
              mutator.expanded = true
            }
          })
        }
        return folder
      } finally {
        visiting.delete(tag.uuid)
      }
    }

    try {
      for (const tag of allLegacyFolderTags) {
        await migrateTag(tag)
      }

      const allMigrated = allLegacyFolderTags.every((tag) => tagUuidToNewFolder.has(tag.uuid))
      if (allMigrated) {
        for (const tag of allLegacyFolderTags) {
          await this.mutator.deleteItem(tag)
        }
      } else {
        console.warn('Folder migration: not all folder-tags were recreated; leaving originals intact.')
      }

      await this.sync.sync({
        sourceDescription: 'folder:migration',
        operationId: UuidGenerator.GenerateUuid(),
      })
      this.reloadFolders()
    } catch (error) {
      console.error('Folder migration failed; leaving legacy folder-tags intact.', error)
      // Do not set the flag so we can retry on a future run; avoid data loss.
      return
    }

    if (tagUuidToNewFolder.size === allLegacyFolderTags.length) {
      try {
        localStorage.setItem(MIGRATION_FLAG, '1')
      } catch {
        /* ignore */
      }
    }
  }

  public getNotesCount(tag: SNTag): number {
    return this.tagsCountsState.counts.get(tag.uuid) || 0
  }

  public getFolderNotesCount(folder: SNFolder): number {
    return this.tagsCountsState.folderCounts.get(folder.uuid) || 0
  }

  /**
   * Standard Red Notes: the displayable parent of a tag (or undefined for a root
   * tag). Exposed publicly so the bulk-organize modal can show a tag's parent title
   * and detect duplicate (title, parent) pairs without reaching into the item store.
   */
  public getTagParentForDisplay(tag: SNTag): SNTag | undefined {
    return this.items.getDisplayableTagParent(tag)
  }

  /**
   * Standard Red Notes: bulk-delete folders in one batch + one sync (the modal
   * confirms once, so no per-item confirm dialog). Mirrors `removeFolder`'s
   * child-reparenting so subfolders are not orphaned, but defers syncing to the end.
   */
  public async bulkDeleteFolders(folders: SNFolder[]): Promise<void> {
    if (this.protections && !(await this.authorizeFolderChanges(folders))) {
      return
    }
    for (const folder of folders) {
      const parent = folder.parentId ? this.items.findItem<SNFolder>(folder.parentId) : undefined
      const children = this.folders.filter((candidate) => candidate.parentId === folder.uuid)
      for (const child of children) {
        await this.mutator.changeItem<FolderMutator>(child, (mutator) => {
          if (parent) {
            mutator.makeChildOf(parent)
          } else {
            mutator.unsetParent()
          }
        })
      }
      await this.mutator.deleteItem(folder)
    }
    await this.sync.sync()
    this.reloadFolders()
  }

  /** Standard Red Notes: bulk-delete tags in one batch + one sync (modal confirms once). */
  public async bulkDeleteTags(tags: SNTag[]): Promise<void> {
    for (const tag of tags) {
      await this.mutator.deleteItem(tag)
    }
    await this.sync.sync()
  }

  /**
   * Standard Red Notes: bulk-reparent folders under `parentUuid` (or to the root when
   * undefined) in one batch + one sync. Skips any folder that would move under itself
   * or one of its own descendants, mirroring the cycle guard in `assignFolderParent`.
   */
  public async bulkMoveFolders(folders: SNFolder[], parentUuid: string | undefined): Promise<void> {
    const parent = parentUuid ? this.items.findItem<SNFolder>(parentUuid) : undefined
    if (this.protections && !(await this.authorizeFolderChanges(parent ? [...folders, parent] : folders))) {
      return
    }

    for (const folder of folders) {
      if (folder.parentId === parentUuid) {
        continue
      }

      // Prevent cycles: a folder cannot become a descendant of itself.
      if (parentUuid) {
        let cursor: SNFolder | undefined = this.folders.find((f) => f.uuid === parentUuid)
        let createsCycle = false
        while (cursor) {
          if (cursor.uuid === folder.uuid) {
            createsCycle = true
            break
          }
          cursor = cursor.parentId ? this.folders.find((f) => f.uuid === cursor?.parentId) : undefined
        }
        if (createsCycle) {
          continue
        }
      }

      await this.mutator.changeItem<FolderMutator>(folder, (mutator) => {
        if (parent) {
          mutator.makeChildOf(parent)
        } else {
          mutator.unsetParent()
        }
      })
    }

    await this.sync.sync()
    this.reloadFolders()
  }

  /**
   * Standard Red Notes: bulk-reparent tags under `parentUuid` (or to the root when
   * undefined) in one batch + one sync. Mirrors `assignParent`'s parent resolution.
   */
  public async bulkMoveTags(tags: SNTag[], parentUuid: string | undefined): Promise<void> {
    const futureParent = parentUuid ? (this.items.findItem(parentUuid) as SNTag | undefined) : undefined

    for (const tag of tags) {
      if (futureParent) {
        if (futureParent.uuid === tag.uuid) {
          continue
        }
        await this.mutator.setTagParent(futureParent, tag)
      } else {
        await this.mutator.unsetTagParent(tag)
      }
    }

    await this.sync.sync()
  }

  /**
   * Standard Red Notes: hide/show many folders or tags in one batch + one sync, mirroring
   * how `bulkMoveFolders`/`bulkMoveTags` defer syncing to the end. Lives alongside them
   * because "Organize folders & tags" is the surface that always lists hidden rows, and so
   * is where a sidebar that has grown too long actually gets tidied.
   */
  public async bulkSetFoldersHidden(folders: SNFolder[], hidden: boolean): Promise<void> {
    if (folders.length === 0) {
      return
    }

    for (const folder of folders) {
      await this.mutator.changeItem<FolderMutator>(folder, (mutator) => {
        applyHiddenToMutator(mutator, hidden)
      })
    }

    await this.sync.sync()
    this.reloadFolders()
  }

  public async bulkSetTagsHidden(tags: SNTag[], hidden: boolean): Promise<void> {
    if (tags.length === 0) {
      return
    }

    for (const tag of tags) {
      await this.mutator.changeItem<TagMutator>(tag, (mutator) => {
        applyHiddenToMutator(mutator, hidden)
      })
    }

    await this.sync.sync()
  }

  getChildren(tag: SNTag): SNTag[] {
    if (this.items.isTemplateItem(tag)) {
      return []
    }

    if (this.isSearching) {
      return []
    }

    const children = this.items.getTagChildren(tag)

    const childrenUuids = children.map((childTag) => childTag.uuid)
    const childrenTags = this.tags.filter(
      (candidate) => childrenUuids.includes(candidate.uuid) && this.shouldRenderTagRow(candidate),
    )
    return this.applyCustomOrder(childrenTags, this.customTagsOrder)
  }

  isValidTagParent(parent: SNTag, tag: SNTag): boolean {
    return this.items.isValidTagParent(parent, tag)
  }

  public hasParent(tagUuid: UuidString): boolean {
    const item = this.items.findItem(tagUuid)
    return !!item && !!(item as SNTag).parentId
  }

  public async assignParent(tagUuid: string, futureParentUuid: string | undefined, revealChild = false): Promise<void> {
    const tag = this.items.findItem(tagUuid) as SNTag

    const currentParent = this.items.getTagParent(tag)
    const currentParentUuid = currentParent?.uuid

    if (currentParentUuid === futureParentUuid) {
      return
    }

    const futureParent = futureParentUuid && (this.items.findItem(futureParentUuid) as SNTag)

    if (!futureParent) {
      const futureSiblings = rootTags(this.items)
      if (!isValidFutureSiblings(futureSiblings, tag)) {
        return
      }
      await this.mutator.unsetTagParent(tag)
    } else {
      const futureSiblings = this.items.getTagChildren(futureParent)
      if (!isValidFutureSiblings(futureSiblings, tag)) {
        return
      }
      await this.mutator.setTagParent(futureParent, tag)
      if (revealChild || futureSiblings.length === 0) {
        this.setExpanded(futureParent, true)
      }
    }

    await this.sync.sync()
  }

  get rootTags(): SNTag[] {
    return this.tags.filter((tag) => !this.items.getDisplayableTagParent(tag))
  }

  get tagsCount(): number {
    return this.tags.length
  }

  setAllNotesCount(allNotesCount: number) {
    this.allNotesCount_ = allNotesCount
  }

  public get allNotesCount(): number {
    return this.allNotesCount_
  }

  public get previouslySelected(): AnyTag | undefined {
    return this.previouslySelected_
  }

  public get selected(): AnyTag | undefined {
    return this.selected_
  }

  public async setPanelWidthForTag(tag: SNTag, width: number): Promise<void> {
    await this._changeAndSaveItem.execute<TagMutator>(tag, (mutator) => {
      mutator.preferences = {
        ...mutator.preferences,
        panelWidth: width,
      }
    })
  }

  public async setSelectedTag(
    tag: AnyTag | undefined,
    location: TagListSectionType,
    options?: { userTriggered: boolean; scrollIntoView?: boolean },
  ) {
    const { userTriggered = false, scrollIntoView = false } = options || {}

    /**
     * Files are managed in the Files tab, not as a navigation selection. The
     * sidebar and command-palette entries that selected the Files system view are
     * gone, but saved state can still ask for it — a quick action or Home card
     * configured before the merge stores the view's uuid and resolves it here.
     * Redirecting at this single choke point covers every such route rather than
     * leaving them to land on a files list with no folder chips or upload.
     */
    if (tag && this.isTagFilesView(tag)) {
      this.paneController.openPaneTab(AppPaneId.Files)
      return
    }

    if (tag && tag.conflictOf) {
      this._changeAndSaveItem
        .execute(tag, (mutator) => {
          mutator.conflictOf = undefined
        })
        .catch(console.error)
    }

    // The Files view returned above, so only an explicit table-view tag reaches this.
    if (tag && this.tagUsesTableView(tag) && (userTriggered || this.paneController.notesPanelEnabled)) {
      this.paneController.setPaneLayout(PaneLayout.TableView)
    } else if (userTriggered) {
      this.paneController.setPaneLayout(PaneLayout.ItemSelection)
    }

    this.previouslySelected_ = this.selected_

    await runInAction(async () => {
      this.setSelectedTagInstance(tag)
      this.selectedLocation = location

      if (tag && this.items.isTemplateItem(tag)) {
        return
      }

      if (tag) {
        this.recents.add(tag.uuid)
      }

      await this.eventBus.publishSync(
        {
          type: CrossControllerEvent.TagChanged,
          payload: { tag, previousTag: this.previouslySelected_, userTriggered: userTriggered },
        },
        InternalEventPublishStrategy.SEQUENCE,
      )
      if (userTriggered && scrollIntoView) {
        this.tagToScrollIntoView = tag
      }
    })
  }

  public async selectHomeNavigationView(): Promise<void> {
    await this.setSelectedTag(this.homeNavigationView, 'views')
  }

  get homeNavigationView(): SmartView {
    return this.smartViews[0]
  }

  private setSelectedTagInstance(tag: AnyTag | undefined): void {
    runInAction(() => {
      this.selectedFolderTagUuid = undefined
      this.selected_ = tag
      this.selectedUuid = tag ? tag.uuid : undefined
    })
  }

  public setExpanded(tag: SNTag, expanded: boolean, previous = tag.expanded) {
    if (previous === expanded) {
      return
    }
    this._changeAndSaveItem
      .execute<TagMutator>(tag, (mutator) => {
        mutator.expanded = expanded
      })
      .catch(console.error)
  }

  public async setFavorite(tag: SNTag, favorite: boolean) {
    return this._changeAndSaveItem
      .execute<TagMutator>(tag, (mutator) => {
        mutator.starred = favorite
      })
      .catch(console.error)
  }

  public setIcon(tag: SNTag, icon: VectorIconNameOrEmoji) {
    this._changeAndSaveItem
      .execute<TagMutator>(tag, (mutator) => {
        mutator.iconString = icon as string
      })
      .catch(console.error)
  }

  public setColor(tag: SNTag, color: string | undefined) {
    this._changeAndSaveItem
      .execute<TagMutator>(tag, (mutator) => {
        mutator.color = color
      })
      .catch(console.error)
  }

  public get editingTag(): SNTag | SmartView | undefined {
    return this.editing_
  }

  public setEditingTag(editingTag: SNTag | SmartView | undefined) {
    runInAction(() => {
      this.editing_ = editingTag
      if (this.selected !== editingTag) {
        void this.setSelectedTag(editingTag, this.selectedLocation || 'all')
      }
    })
  }

  public createNewTemplate() {
    const isAlreadyEditingATemplate = this.editing_ && this.items.isTemplateItem(this.editing_)

    if (isAlreadyEditingATemplate) {
      return
    }

    const newTag = this.items.createTemplateItem<TagContent, SNTag>(ContentType.TYPES.Tag)

    runInAction(() => {
      this.selectedLocation = 'all'
      this.editing_ = newTag
    })
  }

  public undoCreateNewTag() {
    this.editing_ = undefined
    const previousTag = this.previouslySelected_ || this.smartViews[0]
    void this.setSelectedTag(previousTag, this.selectedLocation || 'views')
  }

  public async remove(tag: SNTag | SmartView, userTriggered: boolean) {
    let shouldDelete = !userTriggered
    if (userTriggered) {
      const title = escapeHtmlString(tag.title)
      shouldDelete = await confirmDialog({
        title: () => i18n.t('notes:topicContextDeleteConfirmTitle', { title }),
        text: () => i18n.t('notes:topicContextDeleteTopicHelp'),
        confirmButtonStyle: 'danger',
      })
    }
    if (shouldDelete) {
      this.mutator
        .deleteItem(tag)
        .then(() => this.sync.sync())
        .catch(console.error)
      await this.setSelectedTag(this.smartViews[0], 'views')
    }
  }

  public async save(tag: SNTag | SmartView, newTitle: string) {
    const isTemplateChange = this.items.isTemplateItem(tag)

    const latestVersion = isTemplateChange ? tag : this.items.findSureItem(tag.uuid)

    const hasEmptyTitle = newTitle.length === 0
    const hasNotChangedTitle = newTitle === latestVersion.title

    const siblings = latestVersion instanceof SNTag ? tagSiblings(this.items, latestVersion) : []
    const hasDuplicatedTitle = siblings.some((other) => other.title.toLowerCase() === newTitle.toLowerCase())

    runInAction(() => {
      this.editing_ = undefined
    })

    if (hasEmptyTitle || hasNotChangedTitle) {
      if (isTemplateChange) {
        this.undoCreateNewTag()
      }
      return
    }

    if (hasDuplicatedTitle) {
      if (isTemplateChange) {
        this.undoCreateNewTag()
      }
      this.alerts.alert(() => i18n.t('notes:topicContextDuplicateName')).catch(console.error)
      return
    }

    if (isTemplateChange) {
      const isSmartViewTitle = this.items.isSmartViewTitle(newTitle)

      if (isSmartViewTitle) {
        if (!this.featuresController.hasSmartViews) {
          await this.featuresController.showPremiumAlert(SMART_TAGS_FEATURE_NAME)
          return
        }
      }

      const insertedTag = await this.mutator.createTagOrSmartView<SNTag>(
        newTitle,
        this.vaultDisplayService.exclusivelyShownVault,
      )
      this.sync.sync().catch(console.error)
      runInAction(() => {
        void this.setSelectedTag(insertedTag, this.selectedLocation || 'views')
      })
    } else {
      await this._changeAndSaveItem.execute<TagMutator>(latestVersion, (mutator) => {
        mutator.title = newTitle
      })
    }
  }

  private setDisplayOptionsAndReloadTags = () => {
    this.items.setTagsAndViewsDisplayOptions({
      searchQuery: {
        query: this.searchQuery,
        includeProtectedNoteText: false,
        shouldCheckForSomeTagMatches: false,
      },
    })
    this.reloadTags()
  }

  public setSearchQuery = (query: string) => {
    this.searchQuery = query
    this.setDisplayOptionsAndReloadTags()
  }

  public get isSearching(): boolean {
    return this.searchQuery.length > 0
  }
}
