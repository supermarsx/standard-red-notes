import {
  RootQueryParam,
  RouteParserInterface,
  RouteServiceInterface,
  RouteType,
  WebApplicationInterface,
} from '@standardrednotes/ui-services'
import {
  ApplicationEvent,
  SessionsClientInterface,
  SubscriptionManagerInterface,
  SyncServiceInterface,
  UserServiceInterface,
} from '@standardrednotes/snjs'
import { dismissToast, ToastType } from '@standardrednotes/toast'

import { PurchaseFlowController } from '@/Controllers/PurchaseFlow/PurchaseFlowController'
import { AccountMenuController } from '@/Controllers/AccountMenu/AccountMenuController'
import { PreferencesController } from '@/Controllers/PreferencesController'
import { SyncStatusController } from '@/Controllers/SyncStatusController'
import { AccountMenuPane } from '@/Components/AccountMenu/AccountMenuPane'
import i18n from '@/Internationalization/i18n'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'

import { EventObserverInterface } from './EventObserverInterface'

const invitationFailureKeys = new Map([
  ['Could not accept invitation.', 'auth:subscriptionInviteFailed'],
  [
    'Could not find the subscription invitation. It may have been already accepted or declined.',
    'auth:subscriptionInviteMissing',
  ],
  [
    'Could not find the invitee in our user database. Please first register an account before accepting the invitation.',
    'auth:subscriptionInviteAccountMissing',
  ],
  [
    'The person that invited you does not have a running subscription with Standard Red Notes anymore.',
    'auth:subscriptionInviteInactive',
  ],
  [
    'The person that invited you does not have a running subscription with Standard Notes anymore.',
    'auth:subscriptionInviteInactive',
  ],
  ['Email must be a string', 'auth:subscriptionInviteFailed'],
])

export class ApplicationEventObserver implements EventObserverInterface {
  constructor(
    private application: WebApplicationInterface,
    private routeService: RouteServiceInterface,
    private purchaseFlowController: PurchaseFlowController,
    private accountMenuController: AccountMenuController,
    private preferencesController: PreferencesController,
    private syncStatusController: SyncStatusController,
    private syncClient: SyncServiceInterface,
    private sessionManager: SessionsClientInterface,
    private subscriptionManager: SubscriptionManagerInterface,
    private userService: UserServiceInterface,
  ) {}

  async handle(event: ApplicationEvent): Promise<void> {
    switch (event) {
      case ApplicationEvent.Launched:
        {
          const route = this.routeService.getRoute()
          switch (route.type) {
            case RouteType.Purchase:
              void this.purchaseFlowController.openPurchaseFlow()

              break
            case RouteType.Settings: {
              const user = this.sessionManager.getUser()
              if (user === undefined) {
                this.promptUserSignIn()

                break
              }

              this.preferencesController.openPreferences()
              this.preferencesController.setCurrentPane(route.settingsParams.panel)
              break
            }
            case RouteType.AcceptSubscriptionInvite: {
              const user = this.sessionManager.getUser()
              if (user === undefined) {
                this.promptUserSignIn()

                break
              }
              await this.acceptSubscriptionInvitation(route)

              break
            }
            case RouteType.UserRequest: {
              const user = this.sessionManager.getUser()
              if (user === undefined) {
                this.promptUserSignIn()

                break
              }
              await this.sendUserRequest(route)

              break
            }
            case RouteType.Invite: {
              if (this.sessionManager.getUser()) {
                this.routeService.removeQueryParameterFromURL(RootQueryParam.Invite)
              }

              break
            }
          }
        }
        break
      case ApplicationEvent.SignedIn:
        {
          const route = this.routeService.getRoute()
          switch (route.type) {
            case RouteType.Settings:
              this.preferencesController.openPreferences()
              this.preferencesController.setCurrentPane(route.settingsParams.panel)

              break
            case RouteType.AcceptSubscriptionInvite:
              await this.acceptSubscriptionInvitation(route)

              break
            case RouteType.UserRequest:
              await this.sendUserRequest(route)

              break
          }
        }
        break
      case ApplicationEvent.SyncStatusChanged:
        this.syncStatusController.update(this.syncClient.getSyncStatus())
        break
      case ApplicationEvent.LocalDataLoaded:
        if (this.application.isNativeMobileWeb()) {
          this.application.handleInitialMobileScreenshotPrivacy()
        }
        break
    }
  }

  private promptUserSignIn(): void {
    this.accountMenuController.setShow(true)
    this.accountMenuController.setCurrentPane(AccountMenuPane.SignIn)
  }

  private async acceptSubscriptionInvitation(route: RouteParserInterface): Promise<void> {
    const processingToastId = addLocalizedToast({ type: ToastType.Loading }, () => ({
      message: i18n.t('auth:subscriptionInviteAccepting'),
    }))
    const result = await this.subscriptionManager
      .acceptInvitation(route.subscriptionInviteParams.inviteUuid)
      .finally(() => dismissToast(processingToastId))

    if (result.success) {
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('auth:subscriptionInviteAccepted') }))
    } else {
      const detail = result.message?.trim() ?? ''
      const key =
        invitationFailureKeys.get(detail) ??
        (detail.startsWith('Given value is not a valid email address:') ? 'auth:subscriptionInviteFailed' : undefined)
      addLocalizedToast({ type: ToastType.Error }, () =>
        key || !detail
          ? { message: i18n.t(key ?? 'auth:subscriptionInviteFailed') }
          : { title: i18n.t('auth:subscriptionInviteFailed'), message: detail },
      )
    }

    this.routeService.removeQueryParameterFromURL(RootQueryParam.AcceptSubscriptionInvite)
  }

  private async sendUserRequest(route: RouteParserInterface): Promise<void> {
    const processingToastId = addLocalizedToast({ type: ToastType.Loading }, () => ({
      message: i18n.t('auth:userRequestProcessing'),
    }))
    const submitted = await this.userService
      .submitUserRequest(route.userRequestParams.requestType)
      .finally(() => dismissToast(processingToastId))

    addLocalizedToast({ type: submitted ? ToastType.Success : ToastType.Error }, () => ({
      message: i18n.t(submitted ? 'auth:userRequestSubmitted' : 'auth:userRequestFailed'),
    }))

    this.routeService.removeQueryParameterFromURL(RootQueryParam.UserRequest)
  }
}
