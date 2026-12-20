import { InternalEventBusInterface } from '@standardrednotes/snjs'
import { action, makeObservable, observable, reaction } from 'mobx'
import { RootQueryParam, RouteServiceInterface } from '@standardrednotes/ui-services'
import { AbstractViewController } from './Abstract/AbstractViewController'
import { PreferencePaneId } from '@standardrednotes/services'
import type { PaneController } from './PaneController/PaneController'
import { SETTINGS_TAB_ID } from './PaneController/ViewTab'

const DEFAULT_PANE: PreferencePaneId = 'account'

export class PreferencesController extends AbstractViewController {
  currentPane: PreferencePaneId = DEFAULT_PANE
  requestedSubtab?: string
  paneRequest = 0
  conflictReview: { request: number; copyUuid?: string } | undefined = undefined

  constructor(
    private routeService: RouteServiceInterface,
    eventBus: InternalEventBusInterface,
    private paneController: PaneController,
  ) {
    super(eventBus)

    makeObservable(this, {
      currentPane: observable,
      requestedSubtab: observable,
      paneRequest: observable,
      conflictReview: observable,
      openPreferences: action,
      openSyncConflicts: action,
      setCurrentPane: action,
    })

    this.disposers.push(
      reaction(
        () => paneController.viewTabs.some((tab) => tab.id === SETTINGS_TAB_ID),
        (open) => {
          if (!open) {
            this.currentPane = DEFAULT_PANE
            this.requestedSubtab = undefined
            this.paneRequest = 0
            this.conflictReview = undefined
            this.routeService.removeQueryParameterFromURL(RootQueryParam.Settings)
          }
        },
      ),
    )
  }

  setCurrentPane = (prefId: PreferencePaneId): void => {
    this.requestedSubtab = undefined
    this.currentPane = prefId
    this.paneRequest += 1
  }

  openPreferences = (prefId?: PreferencePaneId, subtab?: string): void => {
    if (prefId) {
      this.setCurrentPane(prefId)
      this.requestedSubtab = subtab
    }
    this.paneController.openSettingsTab()
  }

  openSyncConflicts = (copyUuid?: string): void => {
    this.openPreferences('sync')
    this.conflictReview = { request: this.paneRequest, copyUuid }
  }

  closePreferences = (): void => {
    this.paneController.closeViewTab(SETTINGS_TAB_ID)
  }
}
