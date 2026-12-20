import {
  AbstractService,
  ApplicationEvent,
  ApplicationInterface,
  InternalEventBusInterface,
} from '@standardrednotes/services'

import { RootQueryParam } from './RootQueryParam'
import { RouteParser } from './RouteParser'
import { RouteParserInterface } from './RouteParserInterface'
import { RouteServiceEvent } from './RouteServiceEvent'
import { RouteServiceInterface } from './RouteServiceInterface'

export class RouteService
  extends AbstractService<RouteServiceEvent, RouteParserInterface>
  implements RouteServiceInterface
{
  private unsubApp!: () => void

  constructor(
    private application: ApplicationInterface,
    protected override internalEventBus: InternalEventBusInterface,
  ) {
    super(internalEventBus)
    this.addAppEventObserver()
  }

  override deinit() {
    super.deinit()
    ;(this.application as unknown) = undefined
    this.unsubApp()
  }

  getRoute(): RouteParserInterface {
    return new RouteParser(window.location.href)
  }

  get isDotOrg(): boolean {
    return window.location.host === 'app.standardnotes.org'
  }

  removeQueryParameterFromURL(param: RootQueryParam): void {
    const url = new URL(window.location.href)
    url.searchParams.delete(param)
    window.history.replaceState(window.history.state, document.title, url.toString())
  }

  private addAppEventObserver() {
    this.unsubApp = this.application.addEventObserver(async (event: ApplicationEvent) => {
      if (event === ApplicationEvent.LocalDataLoaded) {
        void this.notifyRouteChange()
      }
    })
  }

  private notifyRouteChange() {
    void this.notifyEvent(RouteServiceEvent.RouteChanged, this.getRoute())
  }
}
