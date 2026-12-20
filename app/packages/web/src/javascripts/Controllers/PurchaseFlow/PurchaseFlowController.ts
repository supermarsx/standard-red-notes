import {
  LegacyApiServiceInterface,
  MobileDeviceInterface,
  SessionsClientInterface,
  SubscriptionManagerInterface,
} from '@standardrednotes/services'
import { LoggingDomain, log } from '@/Logging'
import { AppleIAPProductId, InternalEventBusInterface } from '@standardrednotes/snjs'
import { action, makeObservable, observable } from 'mobx'
import { AbstractViewController } from '../Abstract/AbstractViewController'
import { PurchaseFlowPane } from './PurchaseFlowPane'
import { LoadPurchaseFlowUrl } from '@/Application/UseCase/LoadPurchaseFlowUrl'
import { IsNativeIOS, type WebAlertService } from '@standardrednotes/ui-services'
import i18n from '@/Internationalization/i18n'

export class PurchaseFlowController extends AbstractViewController {
  isOpen = false
  currentPane = PurchaseFlowPane.CreateAccount

  constructor(
    private sessions: SessionsClientInterface,
    private subscriptions: SubscriptionManagerInterface,
    private legacyApi: LegacyApiServiceInterface,
    private alerts: Pick<WebAlertService, 'alert'>,
    private mobileDevice: MobileDeviceInterface | undefined,
    private _loadPurchaseFlowUrl: LoadPurchaseFlowUrl,
    private _isNativeIOS: IsNativeIOS,
    eventBus: InternalEventBusInterface,
  ) {
    super(eventBus)

    makeObservable(this, {
      isOpen: observable,
      currentPane: observable,

      setCurrentPane: action,
      openPurchaseFlow: action,
      closePurchaseFlow: action,
    })
  }

  setCurrentPane = (currentPane: PurchaseFlowPane): void => {
    this.currentPane = currentPane
  }

  openPurchaseFlow = async (plan = AppleIAPProductId.ProPlanYearly) => {
    const user = this.sessions.getUser()
    if (!user) {
      this.isOpen = true
      return
    }

    if (this._isNativeIOS.execute().getValue()) {
      await this.beginIosIapPurchaseFlow(plan)
    } else {
      await this._loadPurchaseFlowUrl.execute()
    }
  }

  openPurchaseWebpage = async () => {
    const result = await this._loadPurchaseFlowUrl.execute()
    if (result.isFailed()) {
      console.error(result.getError())
      void this.alerts.alert(() => i18n.t('settings:purchaseFlowLoadFailed'))
    }
  }

  beginIosIapPurchaseFlow = async (plan: AppleIAPProductId): Promise<void> => {
    const result = await this.mobileDevice?.purchaseSubscriptionIAP(plan)

    log(LoggingDomain.Purchasing, 'BeginIosIapPurchaseFlow result', result)

    if (!result) {
      void this.alerts.alert(() => i18n.t('settings:purchaseIapFailed'))
      return
    }

    const showGenericError = () => {
      void this.alerts.alert(() => i18n.t('settings:purchaseConfirmFailed'))
    }

    log(LoggingDomain.Purchasing, 'Confirming result with our server')

    const token = await this.legacyApi.getNewSubscriptionToken()

    if (!token) {
      log(LoggingDomain.Purchasing, 'Unable to generate subscription token')
      showGenericError()
      return
    }

    const confirmResult = await this.subscriptions.confirmAppleIAP(result, token)

    log(LoggingDomain.Purchasing, 'Server confirm result', confirmResult)

    if (confirmResult) {
      void this.alerts.alert(
        () => i18n.t('settings:purchaseSuccessMessage'),
        () => i18n.t('settings:purchaseSuccessTitle'),
      )
    } else {
      showGenericError()
    }
  }

  closePurchaseFlow = (): void => {
    this.isOpen = false
  }
}
