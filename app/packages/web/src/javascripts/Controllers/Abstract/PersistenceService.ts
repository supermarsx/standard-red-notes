import { ShouldPersistNoteStateKey } from '@/Components/Preferences/Panes/General/Persistence'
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

  constructor(
    private itemListController: ItemListController,
    private navigationController: NavigationController,
    private storage: StorageServiceInterface,
    private items: ItemManagerInterface,
    private sync: SyncServiceInterface,
    private eventBus: InternalEventBusInterface,
  ) {
    eventBus.addEventHandler(this, ApplicationEvent.LocalDataLoaded)
    eventBus.addEventHandler(this, ApplicationEvent.LocalDataIncrementalLoad)
    eventBus.addEventHandler(this, CrossControllerEvent.HydrateFromPersistedValues)
    eventBus.addEventHandler(this, CrossControllerEvent.RequestValuePersistence)
  }

  async handleEvent(event: InternalEventInterface): Promise<void> {
    switch (event.type) {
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

    const selectedItemsState = values['selected-items-controller']
    const navigationSelectionState = values['navigation-controller']
    const launchPriorityUuids: string[] = []
    if (selectedItemsState.selectedUuids.length) {
      launchPriorityUuids.push(...selectedItemsState.selectedUuids)
    }
    if (navigationSelectionState.selectedTagUuid) {
      launchPriorityUuids.push(navigationSelectionState.selectedTagUuid)
    }

    this.sync.setLaunchPriorityUuids(launchPriorityUuids)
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
  }

  getPersistedValues(): PersistedStateValue {
    return this.storage.getValue(StorageKey.MasterStatePersistenceKey) as PersistedStateValue
  }
}
