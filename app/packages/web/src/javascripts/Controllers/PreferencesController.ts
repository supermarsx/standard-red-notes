import { InternalEventBusInterface } from '@standardnotes/snjs'
import { action, makeObservable, observable, reaction } from 'mobx'
import { RootQueryParam, RouteServiceInterface } from '@standardnotes/ui-services'
import { AbstractViewController } from './Abstract/AbstractViewController'
import { PreferencePaneId } from '@standardnotes/services'
import type { PaneController } from './PaneController/PaneController'
import { SETTINGS_TAB_ID } from './PaneController/ViewTab'

const DEFAULT_PANE: PreferencePaneId = 'account'

export class PreferencesController extends AbstractViewController {
  currentPane: PreferencePaneId = DEFAULT_PANE
  paneRequest = 0

  constructor(
    private routeService: RouteServiceInterface,
    eventBus: InternalEventBusInterface,
    private paneController: PaneController,
  ) {
    super(eventBus)

    makeObservable(this, {
      currentPane: observable,
      paneRequest: observable,
      openPreferences: action,
      setCurrentPane: action,
    })

    this.disposers.push(
      reaction(
        () => paneController.viewTabs.some((tab) => tab.id === SETTINGS_TAB_ID),
        (open) => {
          if (!open) {
            this.currentPane = DEFAULT_PANE
            this.paneRequest = 0
            this.routeService.removeQueryParameterFromURL(RootQueryParam.Settings)
          }
        },
      ),
    )
  }

  setCurrentPane = (prefId: PreferencePaneId): void => {
    this.currentPane = prefId
    this.paneRequest += 1
  }

  openPreferences = (prefId?: PreferencePaneId): void => {
    if (prefId) {
      this.setCurrentPane(prefId)
    }
    this.paneController.openSettingsTab()
  }

  closePreferences = (): void => {
    this.paneController.closeViewTab(SETTINGS_TAB_ID)
  }
}
