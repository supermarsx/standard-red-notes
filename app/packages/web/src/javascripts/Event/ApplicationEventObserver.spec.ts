/**
 * @jest-environment jsdom
 */

import { RootQueryParam, RouteServiceInterface, RouteParserInterface, RouteType } from '@standardrednotes/ui-services'
import { toastStore, ToastType } from '@standardrednotes/toast'
import {
  ApplicationEvent,
  SessionsClientInterface,
  SubscriptionManagerInterface,
  SyncOpStatus,
  SyncServiceInterface,
  User,
  UserServiceInterface,
} from '@standardrednotes/snjs'
import { UserRequestType } from '@standardnotes/common'

import { AccountMenuController } from '@/Controllers/AccountMenu/AccountMenuController'
import { PreferencesController } from '@/Controllers/PreferencesController'
import { PurchaseFlowController } from '@/Controllers/PurchaseFlow/PurchaseFlowController'
import { SyncStatusController } from '@/Controllers/SyncStatusController'
import { AccountMenuPane } from '@/Components/AccountMenu/AccountMenuPane'

import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ApplicationEventObserver } from './ApplicationEventObserver'
import { WebApplication } from '@/Application/WebApplication'

jest.mock('@standardrednotes/toast', () => jest.requireActual('@standardrednotes/toast/src/index'))

describe('ApplicationEventObserver', () => {
  let application: WebApplication
  let routeService: RouteServiceInterface
  let purchaseFlowController: PurchaseFlowController
  let accountMenuController: AccountMenuController
  let preferencesController: PreferencesController
  let syncStatusController: SyncStatusController
  let syncClient: SyncServiceInterface
  let sessionManager: SessionsClientInterface
  let subscriptionManager: SubscriptionManagerInterface
  let userService: UserServiceInterface

  const createObserver = () =>
    new ApplicationEventObserver(
      application,
      routeService,
      purchaseFlowController,
      accountMenuController,
      preferencesController,
      syncStatusController,
      syncClient,
      sessionManager,
      subscriptionManager,
      userService,
    )

  const activeToasts = () => toastStore.get().filter((toast) => !toast.dismissed)

  beforeAll(() => {
    initializeI18n()
  })

  afterEach(() => toastStore.set([]))

  beforeEach(async () => {
    await changeLanguage('en-US')
    application = {} as jest.Mocked<WebApplication>

    routeService = {} as jest.Mocked<RouteServiceInterface>
    routeService.getRoute = jest.fn().mockReturnValue({
      type: RouteType.None,
    } as jest.Mocked<RouteParserInterface>)
    routeService.removeQueryParameterFromURL = jest.fn()

    purchaseFlowController = {} as jest.Mocked<PurchaseFlowController>
    purchaseFlowController.openPurchaseFlow = jest.fn()

    accountMenuController = {} as jest.Mocked<AccountMenuController>
    accountMenuController.setShow = jest.fn()
    accountMenuController.setCurrentPane = jest.fn()

    preferencesController = {} as jest.Mocked<PreferencesController>
    preferencesController.openPreferences = jest.fn()
    preferencesController.setCurrentPane = jest.fn()

    syncStatusController = {} as jest.Mocked<SyncStatusController>
    syncStatusController.update = jest.fn()

    syncClient = {} as jest.Mocked<SyncServiceInterface>
    syncClient.getSyncStatus = jest.fn().mockReturnValue({} as jest.Mocked<SyncOpStatus>)

    sessionManager = {} as jest.Mocked<SessionsClientInterface>
    sessionManager.getUser = jest.fn().mockReturnValue({} as jest.Mocked<User>)

    subscriptionManager = {} as jest.Mocked<SubscriptionManagerInterface>
    subscriptionManager.acceptInvitation = jest.fn()

    userService = {} as jest.Mocked<UserServiceInterface>
    userService.submitUserRequest = jest.fn().mockResolvedValue(true)
  })

  describe('Upon Application Launched', () => {
    it('should open up the purchase flow', async () => {
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.Purchase,
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(purchaseFlowController.openPurchaseFlow).toHaveBeenCalled()
    })

    it('should open up settings if user is logged in', async () => {
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.Settings,
        settingsParams: {
          panel: 'general',
        },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(preferencesController.openPreferences).toHaveBeenCalled()
      expect(preferencesController.setCurrentPane).toHaveBeenCalledWith('general')
    })

    it('should open up sign in if user is not logged in and tries to access settings', async () => {
      sessionManager.getUser = jest.fn().mockReturnValue(undefined)
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.Settings,
        settingsParams: {
          panel: 'general',
        },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(accountMenuController.setShow).toHaveBeenCalledWith(true)
      expect(accountMenuController.setCurrentPane).toHaveBeenCalledWith(AccountMenuPane.SignIn)
      expect(preferencesController.openPreferences).not.toHaveBeenCalled()
      expect(preferencesController.setCurrentPane).not.toHaveBeenCalled()
    })

    it('should open up sign in if user is not logged in and to accept subscription invitation', async () => {
      sessionManager.getUser = jest.fn().mockReturnValue(undefined)
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.AcceptSubscriptionInvite,
        subscriptionInviteParams: {
          inviteUuid: '1-2-3',
        },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(accountMenuController.setShow).toHaveBeenCalledWith(true)
      expect(accountMenuController.setCurrentPane).toHaveBeenCalledWith(AccountMenuPane.SignIn)
      expect(subscriptionManager.acceptInvitation).not.toHaveBeenCalled()
      expect(activeToasts()).toHaveLength(0)
    })

    it('should accept subscription invitation if user is logged in', async () => {
      subscriptionManager.acceptInvitation = jest.fn().mockResolvedValue({ success: true })
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.AcceptSubscriptionInvite,
        subscriptionInviteParams: {
          inviteUuid: '1-2-3',
        },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(subscriptionManager.acceptInvitation).toHaveBeenCalledWith('1-2-3')
      expect(activeToasts()).toMatchObject([
        { type: ToastType.Success, message: 'Successfully joined a shared subscription.' },
      ])
      expect(routeService.removeQueryParameterFromURL).toHaveBeenCalledWith(RootQueryParam.AcceptSubscriptionInvite)
    })

    it('should show accept subscription invitation failure if user is logged in and accepting fails', async () => {
      subscriptionManager.acceptInvitation = jest.fn().mockResolvedValue({ success: false, message: 'Oops!' })

      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.AcceptSubscriptionInvite,
        subscriptionInviteParams: {
          inviteUuid: '1-2-3',
        },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(subscriptionManager.acceptInvitation).toHaveBeenCalledWith('1-2-3')
      expect(activeToasts()).toMatchObject([
        { type: ToastType.Error, title: 'Could not accept the subscription invitation.', message: 'Oops!' },
      ])
      expect(routeService.removeQueryParameterFromURL).toHaveBeenCalledWith(RootQueryParam.AcceptSubscriptionInvite)
    })

    it.each(['Standard Red Notes', 'Standard Notes'])('localizes inactive invitations from %s', async (product) => {
      subscriptionManager.acceptInvitation = jest.fn().mockResolvedValue({
        success: false,
        message: `The person that invited you does not have a running subscription with ${product} anymore.`,
      })
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.AcceptSubscriptionInvite,
        subscriptionInviteParams: { inviteUuid: '1-2-3' },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(activeToasts()).toMatchObject([
        { type: ToastType.Error, message: 'The person who invited you no longer has an active subscription.' },
      ])
    })

    it('updates a pending invitation and localizes the known failure when it completes', async () => {
      type Acceptance = Awaited<ReturnType<SubscriptionManagerInterface['acceptInvitation']>>
      let finish!: (result: Acceptance) => void
      subscriptionManager.acceptInvitation = jest.fn().mockReturnValue(
        new Promise<Acceptance>((resolve) => {
          finish = resolve
        }),
      )
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.AcceptSubscriptionInvite,
        subscriptionInviteParams: { inviteUuid: '1-2-3' },
      } as jest.Mocked<RouteParserInterface>)

      const accepting = createObserver().handle(ApplicationEvent.Launched)
      const pendingId = activeToasts()[0].id
      expect(activeToasts()).toMatchObject([
        { id: pendingId, type: ToastType.Loading, message: 'Accepting invitation…' },
      ])
      await changeLanguage('fr')
      expect(activeToasts()).toMatchObject([
        { id: pendingId, type: ToastType.Loading, message: 'Acceptation de l’invitation…' },
      ])

      finish({
        success: false,
        message: 'Could not find the subscription invitation. It may have been already accepted or declined.',
      })
      await accepting
      expect(activeToasts()).toMatchObject([
        {
          type: ToastType.Error,
          message: 'L’invitation à l’abonnement est introuvable. Elle a peut-être déjà été acceptée ou refusée.',
        },
      ])
      await changeLanguage('pt-PT')
      expect(activeToasts()).toMatchObject([
        {
          type: ToastType.Error,
          message: 'Não foi possível encontrar o convite para a subscrição. Pode já ter sido aceite ou recusado.',
        },
      ])
      expect(subscriptionManager.acceptInvitation).toHaveBeenCalledTimes(1)
    })

    it('leaves a signed-out signup invitation for the dedicated landing', async () => {
      sessionManager.getUser = jest.fn().mockReturnValue(undefined)
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.Invite,
        inviteParams: {
          token: 'raw-invite-token',
        },
      } as unknown as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(accountMenuController.setShow).not.toHaveBeenCalled()
      expect(routeService.removeQueryParameterFromURL).not.toHaveBeenCalled()
    })

    it('should NOT open the create-account pane on an invite launch when the user is already logged in', async () => {
      sessionManager.getUser = jest.fn().mockReturnValue({} as jest.Mocked<User>)
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.Invite,
        inviteParams: {
          token: 'raw-invite-token',
        },
      } as unknown as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(accountMenuController.setShow).not.toHaveBeenCalled()
      expect(accountMenuController.setCurrentPane).not.toHaveBeenCalled()
      expect(routeService.removeQueryParameterFromURL).toHaveBeenCalledWith(RootQueryParam.Invite)
    })

    it('should open up sign in if user is not logged in and tries to send request', async () => {
      sessionManager.getUser = jest.fn().mockReturnValue(undefined)
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.UserRequest,
        userRequestParams: {
          requestType: UserRequestType.ExitDiscount,
        },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(accountMenuController.setShow).toHaveBeenCalledWith(true)
      expect(accountMenuController.setCurrentPane).toHaveBeenCalledWith(AccountMenuPane.SignIn)
      expect(userService.submitUserRequest).not.toHaveBeenCalled()
      expect(activeToasts()).toHaveLength(0)
    })

    it('should send user request if user is logged in', async () => {
      userService.submitUserRequest = jest.fn().mockResolvedValue(true)
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.UserRequest,
        userRequestParams: {
          requestType: UserRequestType.ExitDiscount,
        },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(userService.submitUserRequest).toHaveBeenCalledWith('exit-discount')
      expect(activeToasts()).toMatchObject([
        {
          type: ToastType.Success,
          message: 'We have received your request. Please check your email for further instructions.',
        },
      ])
      expect(routeService.removeQueryParameterFromURL).toHaveBeenCalledWith(RootQueryParam.UserRequest)
    })

    it('should show sending request failure if user is logged in and sending fails', async () => {
      userService.submitUserRequest = jest.fn().mockResolvedValue(false)
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.UserRequest,
        userRequestParams: {
          requestType: UserRequestType.ExitDiscount,
        },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.Launched)

      expect(userService.submitUserRequest).toHaveBeenCalledWith('exit-discount')
      expect(activeToasts()).toMatchObject([
        {
          type: ToastType.Error,
          message: 'We could not process your request. Please try again or contact support if the issue persists.',
        },
      ])
      expect(routeService.removeQueryParameterFromURL).toHaveBeenCalledWith(RootQueryParam.UserRequest)
    })

    it('uses the active language through an in-flight account request', async () => {
      let finish!: (submitted: boolean) => void
      userService.submitUserRequest = jest.fn().mockReturnValue(
        new Promise<boolean>((resolve) => {
          finish = resolve
        }),
      )
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.UserRequest,
        userRequestParams: { requestType: UserRequestType.ExitDiscount },
      } as jest.Mocked<RouteParserInterface>)

      const sending = createObserver().handle(ApplicationEvent.Launched)
      expect(activeToasts()).toMatchObject([{ type: ToastType.Loading, message: 'Processing your request…' }])
      await changeLanguage('pt-PT')
      expect(activeToasts()).toMatchObject([{ type: ToastType.Loading, message: 'A processar o seu pedido…' }])
      finish(true)
      await sending
      expect(activeToasts()).toMatchObject([
        { type: ToastType.Success, message: 'Recebemos o seu pedido. Consulte o seu e-mail para obter instruções.' },
      ])
      expect(userService.submitUserRequest).toHaveBeenCalledTimes(1)
    })
  })

  describe('Upon Signing In', () => {
    it('should open up settings', async () => {
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.Settings,
        settingsParams: {
          panel: 'general',
        },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.SignedIn)

      expect(preferencesController.openPreferences).toHaveBeenCalled()
      expect(preferencesController.setCurrentPane).toHaveBeenCalledWith('general')
    })

    it('should accept subscription invitation', async () => {
      subscriptionManager.acceptInvitation = jest.fn().mockResolvedValue({ success: true })
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.AcceptSubscriptionInvite,
        subscriptionInviteParams: {
          inviteUuid: '1-2-3',
        },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.SignedIn)

      expect(subscriptionManager.acceptInvitation).toHaveBeenCalledWith('1-2-3')
      expect(activeToasts()).toMatchObject([
        { type: ToastType.Success, message: 'Successfully joined a shared subscription.' },
      ])
      expect(routeService.removeQueryParameterFromURL).toHaveBeenCalledWith(RootQueryParam.AcceptSubscriptionInvite)
    })

    it('should send user request', async () => {
      userService.submitUserRequest = jest.fn().mockResolvedValue(true)
      routeService.getRoute = jest.fn().mockReturnValue({
        type: RouteType.UserRequest,
        userRequestParams: {
          requestType: UserRequestType.ExitDiscount,
        },
      } as jest.Mocked<RouteParserInterface>)

      await createObserver().handle(ApplicationEvent.SignedIn)

      expect(userService.submitUserRequest).toHaveBeenCalledWith('exit-discount')
      expect(activeToasts()).toMatchObject([
        {
          type: ToastType.Success,
          message: 'We have received your request. Please check your email for further instructions.',
        },
      ])
      expect(routeService.removeQueryParameterFromURL).toHaveBeenCalledWith(RootQueryParam.UserRequest)
    })
  })

  describe('Upon Sync Status Changing', () => {
    it('should inform the sync controller', async () => {
      await createObserver().handle(ApplicationEvent.SyncStatusChanged)

      expect(syncStatusController.update).toHaveBeenCalled()
    })
  })

  describe('Upon Database Loaded', () => {
    it('should handle mobile screenshot privacy setting', async () => {
      application.isNativeMobileWeb = jest.fn().mockReturnValue(true)
      application.handleInitialMobileScreenshotPrivacy = jest.fn()

      await createObserver().handle(ApplicationEvent.LocalDataLoaded)

      expect(application.handleInitialMobileScreenshotPrivacy).toHaveBeenCalled()
    })
  })
})
