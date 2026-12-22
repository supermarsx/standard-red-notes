import { ShouldPersistNoteStateKey } from '@/Components/Preferences/Panes/General/Persistence'
import { boundedPriorities, MAX_VISIBLE_NOTES } from '@/Services/WorkspaceStartup/launchPriority'
import {
  ApplicationEvent,
  ContentType,
  InternalEventBusInterface,
  InternalEventHandlerInterface,
  InternalEventInterface,
  ItemManagerInterface,
  StorageServiceInterface,
  SyncServiceInterface,
} from '@standardrednotes/snjs'
import { PersistedStateValue, PersistenceKey, StorageKey } from '@standardrednotes/ui-services'
import { CrossControllerEvent } from '../CrossControllerEvent'
import { NavigationController } from '../Navigation/NavigationController'
import { ItemListController } from '../ItemList/ItemListController'

export class PersistenceService implements InternalEventHandlerInterface {
  private capturedStartupState = false
  private startupState?: PersistedStateValue
  private visibleUuids: string[] = []
  private lastPriority?: string

  constructor(
    private itemListController: ItemListController,
    private navigationController: NavigationController,
    private storage: StorageServiceInterface,
    private items: ItemManagerInterface,
    private sync: SyncServiceInterface,
    private eventBus: InternalEventBusInterface,
    private launchContext: () => { recent: string[]; tabs: string[] } = () => ({ recent: [], tabs: [] }),
  ) {
    eventBus.addEventHandler(this, ApplicationEvent.LocalDataLoaded)
    eventBus.addEventHandler(this, ApplicationEvent.LocalDataIncrementalLoad)
    eventBus.addEventHandler(this, CrossControllerEvent.HydrateFromPersistedValues)
    eventBus.addEventHandler(this, CrossControllerEvent.RequestValuePersistence)
    eventBus.addEventHandler(this, ApplicationEvent.SignedOut)
    eventBus.addEventHandler(this, ApplicationEvent.SignedIn)
  }

  async handleEvent(event: InternalEventInterface): Promise<void> {
    switch (event.type) {
      case ApplicationEvent.SignedOut:
      case ApplicationEvent.SignedIn:
        this.visibleUuids = []
        this.lastPriority = undefined
        break
      case ApplicationEvent.LocalDataLoaded: {
        // The first incremental batch may not contain the remembered note.
        // Retry after the complete database load even if a fallback was shown.
        this.hydratePersistedValues()
        break
      }

      case ApplicationEvent.LocalDataIncrementalLoad: {
        const canHydrate = this.items.getItems([ContentType.TYPES.Note, ContentType.TYPES.Tag]).length > 0

        if (!canHydrate) {
          return
        }

        this.hydratePersistedValues()
        break
      }

      case CrossControllerEvent.HydrateFromPersistedValues: {
        this.hydrateFromPersistedValues(event.payload as PersistedStateValue | undefined)
        break
      }

      case CrossControllerEvent.RequestValuePersistence: {
        this.persistCurrentState()
        break
      }
    }
  }

  get persistenceEnabled() {
    return this.storage.getValue(ShouldPersistNoteStateKey) ?? true
  }

  hydratePersistedValues = () => {
    if (!this.capturedStartupState) {
      this.startupState = this.persistenceEnabled ? this.getPersistedValues() : undefined
      this.capturedStartupState = true
    }
    this.eventBus.publish({
      type: CrossControllerEvent.HydrateFromPersistedValues,
      payload: this.persistenceEnabled ? this.startupState : undefined,
    })
  }

  persistCurrentState(): void {
    const values: PersistedStateValue = {
      [PersistenceKey.ItemListController]: this.itemListController.getPersistableValue(),
      [PersistenceKey.NavigationController]: this.navigationController.getPersistableValue(),
    }

    this.persistValues(values)
    this.refreshLaunchPriority()
  }

  updateVisibleNotes(uuids: string[]): void {
    this.visibleUuids = uuids.slice(0, MAX_VISIBLE_NOTES)
    this.refreshLaunchPriority()
  }

  refreshLaunchPriority(): void {
    // Never replace a remembered workspace with a temporary incremental-load fallback.
    if (!this.sync.isDatabaseLoaded()) {
      return
    }
    const priority = this.persistenceEnabled ? this.launchPriorities() : []
    const signature = JSON.stringify(priority)
    if (signature !== this.lastPriority) {
      this.sync.setLaunchPriorityUuids(priority)
      this.lastPriority = signature
    }
  }

  private launchPriorities(): string[] {
    const list = this.itemListController
    const { recent, tabs } = this.launchContext()
    const selected: string[] = []
    for (const uuid of list.selectedUuids) {
      selected.push(uuid)
      if (selected.length === 4) {
        break
      }
    }
    const lastOpened = recent.filter((uuid) => {
      const item = this.items.findItem(uuid)
      return item?.content_type === ContentType.TYPES.Note && !item.trashed
    })
    const tag = this.navigationController.getPersistableValue().selectedTagUuid
    // Reserve room for each source even after select-all or a large tab session.
    return boundedPriorities([
      list.activeControllerItem?.uuid ?? '',
      tag,
      ...selected,
      ...lastOpened.slice(0, 1),
      ...this.visibleUuids,
      ...list.launchPinnedUuids,
      ...lastOpened.slice(1, 6),
      ...tabs.slice(0, 4),
    ])
  }

  hydrateFromPersistedValues(values: PersistedStateValue | undefined): void {
    const navigationState = values?.[PersistenceKey.NavigationController]
    this.navigationController.hydrateFromPersistedValue(navigationState)

    const selectedItemsState = values?.[PersistenceKey.ItemListController]
    this.itemListController.hydrateFromPersistedValue(selectedItemsState)
  }

  persistValues(values: PersistedStateValue): void {
    if (!this.sync.isDatabaseLoaded()) {
      return
    }

    if (!this.persistenceEnabled) {
      return
    }

    this.storage.setValue(StorageKey.MasterStatePersistenceKey, values)
  }

  clearPersistedValues(): void {
    if (!this.sync.isDatabaseLoaded()) {
      return
    }

    void this.storage.removeValue(StorageKey.MasterStatePersistenceKey)
    this.visibleUuids = []
    this.sync.setLaunchPriorityUuids([])
    this.lastPriority = undefined
  }

  getPersistedValues(): PersistedStateValue {
    return this.storage.getValue(StorageKey.MasterStatePersistenceKey) as PersistedStateValue
  }
}
