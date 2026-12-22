import { isStaticDemo, staticDemoHost } from './StaticDemo'
import { isSettingsRpcRequest } from '@/Services/SyncTransport/SettingsRpcPolicy'
import { WebCrypto } from '@/Application/Crypto'
import { WebOrDesktopDevice } from '@/Application/Device/WebOrDesktopDevice'
import {
  DeinitSource,
  Platform,
  SNApplication,
  DesktopDeviceInterface,
  isDesktopDevice,
  DeinitMode,
  ApplicationEvent,
  PrefKey,
  PrefDefaults,
  SNTag,
  ContentType,
  DecryptedItemInterface,
  WebAppEvent,
  MobileDeviceInterface,
  MobileUnlockTiming,
  DecryptedItem,
  Environment,
  InternalFeatureService,
  InternalFeatureServiceInterface,
  NoteContent,
  SNNote,
  DesktopManagerInterface,
  FileItem,
  ApiVersion,
} from '@standardrednotes/snjs'
import { action, computed, makeObservable, observable } from 'mobx'
import { startAuthentication, startRegistration } from '@/Application/WebAuthnPrompts'
import { PanelResizedData } from '@/Types/PanelResizedData'
import { getBlobFromBase64, isDesktopApplication, isDev } from '@/Utils'
import {
  ArchiveManager,
  AutolockService,
  ChangelogService,
  Importer,
  IsGlobalSpellcheckEnabled,
  IsMobileDevice,
  IsNativeIOS,
  IsNativeMobileWeb,
  KeyboardService,
  PluginsServiceInterface,
  RouteServiceInterface,
  ThemeManager,
  VaultDisplayServiceInterface,
  WebApplicationInterface,
  alertDialog,
} from '@standardrednotes/ui-services'
import {
  InviteRealtimeEvent,
  InviteRealtimeEventConsumer,
  InviteRealtimeHandlerContext,
  InviteRealtimeInvalidationRouter,
  InviteRealtimeRawStorageCheckpointStore,
  InviteRealtimeSubscriptionCoordinator,
  PreferencePaneId,
  SyncEvent,
} from '@standardrednotes/services'
import { MobileWebReceiver, NativeMobileEventListener } from '../NativeMobileWeb/MobileWebReceiver'
import { setCustomViewportHeight } from '@/setViewportHeightWithFallback'
import { FeatureName } from '@/Controllers/FeatureName'
import { getManualSyncModeEnabled, subscribeManualSyncMode } from '@/Utils/ManualSyncSetting'
import { VisibilityObserver } from './VisibilityObserver'
import { LocalizedWebAlertService } from './LocalizedWebAlertService'
import { DevMode } from './DevMode'
import { ToastType, dismissToast } from '@standardrednotes/toast'
import i18n from 'i18next'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import { WebDependencies } from './Dependencies/WebDependencies'
import { WebProofOfWorkSolver } from '../Utils/ProofOfWork/WebProofOfWorkSolver'
import { Web_TYPES } from './Dependencies/Types'
import { ApplicationEventObserver } from '@/Event/ApplicationEventObserver'
import { PaneController } from '@/Controllers/PaneController/PaneController'
import { LinkingController } from '@/Controllers/LinkingController'
import { MomentsService } from '@/Controllers/Moments/MomentsService'
import { FeaturesController } from '@/Controllers/FeaturesController'
import { FilesController } from '@/Controllers/FilesController'
import { ItemListController } from '@/Controllers/ItemList/ItemListController'
import { AndroidBackHandler } from '@/NativeMobileWeb/AndroidBackHandler'
import { SubscriptionController } from '@/Controllers/Subscription/SubscriptionController'
import { PurchaseFlowController } from '@/Controllers/PurchaseFlow/PurchaseFlowController'
import { AccountMenuController } from '@/Controllers/AccountMenu/AccountMenuController'
import { PreferencesController } from '@/Controllers/PreferencesController'
import { NotesController } from '@/Controllers/NotesController/NotesController'
import { ImportModalController } from '@/Components/ImportModal/ImportModalController'
import { ExportModalController } from '@/Controllers/ExportModal/ExportModalController'
import { SyncStatusController } from '@/Controllers/SyncStatusController'
import { HistoryModalController } from '@/Controllers/NoteHistory/HistoryModalController'
import { NavigationController } from '@/Controllers/Navigation/NavigationController'
import { FilePreviewModalController } from '@/Controllers/FilePreviewModalController'
import { OpenSubscriptionDashboard } from './UseCase/OpenSubscriptionDashboard'
import { ItemGroupController } from '@/Components/NoteView/Controller/ItemGroupController'
import { NoAccountWarningController } from '@/Controllers/NoAccountWarningController'
import { NotificationsController } from '@/Controllers/NotificationsController'
import { SearchOptionsController } from '@/Controllers/SearchOptionsController'
import { PersistenceService } from '@/Controllers/Abstract/PersistenceService'
import { escapeHtmlString, removeFromArray } from '@standardrednotes/utils'
import { FileItemActionType } from '@/Components/AttachedFilesPopover/PopoverFileItemAction'
import { RecentActionsState } from './Recents'
import { RecentNotesState } from '@/Components/Preferences/Panes/RecentNotes/RecentNotesState'
import { SearchIndexRunner } from '@/Utils/Items/Search/SearchIndexRunner'
import { DecryptionPool } from '@/Utils/Items/Decryption/DecryptionPool'
import { AutoEmptyTrashService } from '@/Services/AutoEmptyTrash/AutoEmptyTrashService'
import { observeMcpRelay } from '@/Services/McpRelay'
import { observeTrashAlerts } from '@/Services/TrashAlerts'
import { UpdateCheckService } from '@/Services/UpdateCheck/UpdateCheckService'
import { WorkspaceStartupService } from '@/Services/WorkspaceStartup/WorkspaceStartupService'
import { SessionActivityService } from '@/Services/SessionActivity/SessionActivityService'
import { AutoVaultRulesService } from '@/Services/AutoVaultRules/AutoVaultRulesService'
import { PendingMfaApprovalsNotifier } from '@/Services/PendingMfaApprovals/PendingMfaApprovalsNotifier'
import { CommandService } from '../Components/CommandPalette/CommandService'
import { CrossTabCoordinator } from './CrossTab/CrossTabCoordinator'
import { reloadForeignDatabasePayloads } from './CrossTab/ReloadForeignDatabasePayloads'
import { WebDevice } from './Device/WebDevice'
import { AssistantConfigHttpError, assistantHttpError, assistantJsonHttpError } from '@/Assistant/AssistantHttpError'
import { ServerAvailabilityAlert, fetchWithServerAvailability } from '@/Services/ServerAvailabilityAlert'
import {
  AuthenticatedRpcError,
  deriveOpaqueSyncSessionScope,
  SyncCapability,
  SyncControlPlaneRefusal,
  SyncSaveLane,
  SyncTicketResponse,
  WebSocketSyncTransport,
} from '@/Services/SyncTransport/WebSocketSyncTransport'
import { LANE_STATE_CARRIER } from '@/Services/SyncTransport/LaneDegradationLedger'
import { syncFallbackDisposition } from '@/Services/SyncTransport/syncTransportProtocol'
import { reportServedBuildConnection } from '@/Services/UpdateCheck/ServedBuildWatcher'
import { createAuthenticatedJsonTransport } from '@/Services/SyncTransport/AuthenticatedJsonTransport'
import { CollaborationSaverRegistry } from '@/Components/SuperEditor/Collaboration/CollaborationSaverElection'
import { collaborationConflictPolicy } from '@/Components/SuperEditor/Collaboration/CollaborationConflictPolicy'
import { installTabCensusResponder } from '@/Utils/TabCensus'
import { InviteRealtimeApplicationLifecycle } from './InviteRealtimeApplicationLifecycle'
import { ClientSyncDiagnostics } from '@/Services/SyncTransport/ClientSyncDiagnostics'

export type WebEventObserver = (event: WebAppEvent, data?: unknown) => void

export class WebApplication extends SNApplication implements WebApplicationInterface {
  readonly clientSyncDiagnostics = new ClientSyncDiagnostics(() => this.sync.completedOnlineDownloadFirstSync)
  readonly enableUnfinishedFeatures: boolean = window?.enabledUnfinishedFeatures

  private readonly deps = new WebDependencies(this)

  private visibilityObserver?: VisibilityObserver
  private readonly webEventObservers: WebEventObserver[] = []
  private disposers: (() => void)[] = []

  public isSessionsModalVisible = false

  public devMode?: DevMode
  public recents = new RecentActionsState()
  // Standard Red Notes: tracks recently-opened notes for the "Recent Notes"
  // preferences pane. Created in createBackgroundServices() so it observes note
  // opens from app start, even while the preferences modal is closed.
  private _recentNotesState?: RecentNotesState
  // Standard Red Notes: background search-index runner (enable/disable, start/stop,
  // scheduler). Created on LocalDataLoaded (see wireSearchIndexRunner) so its
  // auto-start-on-launch fires app-wide; the getter caches it. Drives WHEN the
  // off-thread index is rebuilt.
  private _searchIndexRunner?: SearchIndexRunner
  // Standard Red Notes: auto-empty-trash maintenance service. Created in
  // createBackgroundServices() so it can react to the first full sync and
  // periodically purge aged trashed notes while the app is open.
  private _autoEmptyTrashService?: AutoEmptyTrashService
  // Standard Red Notes: self-hosted "Check for updates" scheduler. Created in
  // createBackgroundServices() so the launch-time auto check and the in-session
  // re-evaluation timer run from app start; torn down (timer cleared) in deinit.
  private _updateCheckService?: UpdateCheckService
  private _workspaceStartupService?: WorkspaceStartupService
  private _sessionActivityService?: SessionActivityService
  private _autoVaultRulesService?: AutoVaultRulesService
  // Standard Red Notes: push-MFA approvals app-wide notifier. Created in
  // createBackgroundServices() so a "new sign-in awaiting your approval" toast
  // reaches the user even when the Security preferences pane is closed;
  // torn down (socket observer + fallback-poll timer) in deinit.
  private _pendingMfaApprovalsNotifier?: PendingMfaApprovalsNotifier
  // Standard Red Notes: off-main-thread decryption worker pool. Installed onto the
  // ItemsEncryptionService so bulk decrypts (esp. cold-loading a large vault)
  // parallelize across CPU cores instead of blocking the main thread.
  private _decryptionPool?: DecryptionPool
  // Standard Red Notes: web/desktop proof-of-work solver, registered on the
  // session manager so a `proof-of-work-required` challenge during register /
  // sign-in is solved off the UI thread (Web Worker). Torn down in deinit.
  private _proofOfWorkSolver?: WebProofOfWorkSolver
  /** Dedicated worker owning the websocket account-sync transport. */
  private _webSocketSyncTransport?: WebSocketSyncTransport
  private serverAvailabilityAlert = new ServerAvailabilityAlert()
  /** Authenticated lifecycle owner for the durable invitation/account-state stream. */
  private _inviteRealtimeLifecycle?: InviteRealtimeApplicationLifecycle

  // Standard Red Notes: per-workspace cross-tab coordinator for SAVE INVALIDATION. Emits
  // the uuids this tab saves to the shared IndexedDB and, on a peer's save broadcast,
  // reloads only those rows into the in-memory collection without scheduling a server sync
  // or rebroadcasting the same write. (The KEYCHAIN coordinator lives
  // on WebDevice because the keychain is a single global blob, not per-workspace.)
  private _saveCrossTabCoordinator?: CrossTabCoordinator

  constructor(
    deviceInterface: WebOrDesktopDevice,
    // Accept a possibly-nullish platform: snjs throws "platform must be supplied"
    // if it ever reaches the base Application constructor undefined. We coerce to
    // a safe web default here — the single, permanent gate every creation path
    // funnels through — so a flaky platform detection can never crash app boot.
    platform: Platform | undefined,
    identifier: string,
    defaultSyncServerHost: string,
    webSocketUrl: string,
  ) {
    const resolvedPlatform: Platform = platform ?? Platform.LinuxWeb
    // The device can live in the Electron renderer bundle, so use this app's translator for database alerts.
    deviceInterface.setDatabaseAlertPresentation?.(
      (key, values) => {
        if (i18n.isInitialized) {
          return i18n.t(key, { ns: 'errors', ...values })
        }
      },
      (message) => alertDialog({ text: () => escapeHtmlString(message()) }),
    )
    super({
      environment: deviceInterface.environment,
      platform: resolvedPlatform,
      deviceInterface: deviceInterface,
      crypto: WebCrypto,
      alertService: new LocalizedWebAlertService(),
      identifier,
      defaultHost: isStaticDemo ? staticDemoHost : defaultSyncServerHost,
      appVersion: deviceInterface.appVersion,
      webSocketUrl: webSocketUrl,
      /**
       * iOS file:// based origin does not work with production cookies
       */
      apiVersion:
        resolvedPlatform === Platform.Ios || resolvedPlatform === Platform.Android ? ApiVersion.v0 : ApiVersion.v1,
      // Standard Red Notes: cold-load emits payloads in batches; each batch costs
      // a full display-controller resort + list reload + React render, so FEWER,
      // larger batches cut the dominant main-thread cost at scale (the per-batch
      // overhead, not decryption, bounds large-vault load). Decryption is now
      // off-thread (worker pool), so large batches don't freeze the UI.
      loadBatchSize: deviceInterface.environment === Environment.Mobile ? 250 : 5000,
      // Yield a frame between mobile batches without adding a quarter second per 250 records.
      sleepBetweenBatches: deviceInterface.environment === Environment.Mobile ? 16 : 5,
      // Standard Red Notes: INTENDED production default for web. The shared
      // framework default is `false` ("zero-risk"), but web deliberately overrides
      // to `true` for the memory benefit at scale — items decrypt on demand and
      // re-hydrate when accessed. Do NOT "fix" this back to the framework default.
      lazyDecryptEnabled: true,
      allowMultipleSelection: deviceInterface.environment !== Environment.Mobile,
      allowNoteSelectionStatePersistence: deviceInterface.environment !== Environment.Mobile,
      u2fAuthenticatorRegistrationPromptFunction: startRegistration as unknown as (
        registrationOptions: Record<string, unknown>,
      ) => Promise<Record<string, unknown>>,
      u2fAuthenticatorVerificationPromptFunction: startAuthentication as unknown as (
        authenticationOptions: Record<string, unknown>,
      ) => Promise<Record<string, unknown>>,
    })

    makeObservable(this, {
      dealloced: observable,

      preferencesController: computed,

      isSessionsModalVisible: observable,

      openSessionsModal: action,
      closeSessionsModal: action,
    })

    this.createBackgroundServices()
  }

  private createBackgroundServices(): void {
    // Standard Red Notes: register the proof-of-work solver so a
    // `proof-of-work-required` challenge during register / sign-in is solved in a
    // Web Worker (off the UI thread). No-op unless the server has PoW enabled
    // (opt-in; disabled by default), since the challenge is never issued.
    this._proofOfWorkSolver = new WebProofOfWorkSolver()
    this.sessions.setProofOfWorkSolver(this._proofOfWorkSolver)

    void this.autoVaultRulesService
    if (isStaticDemo) {
      this.disposers.push(
        this.addEventObserver(async () => {
          void import('./StaticDemoNotes')
            .then(({ seedStaticDemoNotes }) => seedStaticDemoNotes(this))
            .catch(console.error)
        }, ApplicationEvent.LocalDataLoaded),
      )
    } else {
      this.installWebSocketSyncTransport()
      void this.updateCheckService
      void this.pendingMfaApprovalsNotifier
    }

    void this.mobileWebReceiver
    void this.autolockService
    void this.persistence
    void this.workspaceStartupService
    void this.sessionActivityService
    if (this.environment !== Environment.Clipper) {
      void this.themeManager
    }
    void this.momentsService
    void this.routeService
    // Standard Red Notes: eagerly create the recent-notes tracker so it begins
    // observing note opens immediately.
    void this.recentNotesState
    // Standard Red Notes: eagerly create the auto-empty-trash service so it
    // subscribes to sync events from app start.
    void this.autoEmptyTrashService
    if (this.environment !== Environment.Clipper) {
      this.disposers.push(observeTrashAlerts(this), observeMcpRelay(this))
    }

    if (isDev) {
      this.devMode = new DevMode(this)
    }

    if (!this.isNativeMobileWeb()) {
      this.webOrDesktopDevice.setApplication(this)
      this.webOrDesktopDevice.observeDatabaseReadIssues?.(this.identifier, (operation, retryCode) => {
        if (retryCode) {
          this.clientSyncDiagnostics.databaseReadRetry(operation, retryCode)
        } else {
          this.clientSyncDiagnostics.databaseStalled(operation)
        }
      })
      this.wireCrossTabCoordination()
    }

    this.disposers.push(this.addEventObserver(this.clientSyncDiagnostics.observe))
    this.disposers.push(() => this.clientSyncDiagnostics.startupTimings.stop())
    this.disposers.push(
      this.sync.addEventObserver(async (event, data) => {
        if (event === SyncEvent.PaginatedSyncRequestCompleted) {
          this.clientSyncDiagnostics.recordItemConflicts(data)
        }
      }),
    )
    const online = () => this.clientSyncDiagnostics.record('browser-online')
    const offline = () => this.clientSyncDiagnostics.record('browser-offline')
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    this.disposers.push(() => {
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
    })

    const appEventObserver = this.deps.get<ApplicationEventObserver>(Web_TYPES.ApplicationEventObserver)
    this.disposers.push(this.addEventObserver(appEventObserver.handle.bind(appEventObserver)))

    if (this.isNativeMobileWeb()) {
      this.disposers.push(
        this.addEventObserver(async (event) => {
          this.mobileDevice.notifyApplicationEvent(event)
        }),
      )

      // eslint-disable-next-line no-console
      console.log = (...args) => {
        this.mobileDevice.consoleLog(...args)
      }
    }

    if (!isDesktopApplication()) {
      this.visibilityObserver = new VisibilityObserver((event) => {
        this.notifyWebEvent(event)
      })
    }

    this.wireManualSyncMode()

    this.installDecryptionPool()

    this.wireSearchIndexRunner()
    const applyShortcutProfile = () => {
      const userUuid = this.sessions.isSignedIn() ? this.sessions.getUser()?.uuid : undefined
      this.keyboardService.setShortcutProfile(`${this.platform}:${userUuid ?? `local:${this.identifier}`}`)
    }
    for (const event of [ApplicationEvent.LocalDataLoaded, ApplicationEvent.SignedIn, ApplicationEvent.SignedOut]) {
      this.disposers.push(this.addEventObserver(async () => applyShortcutProfile(), event))
    }
  }

  /**
   * Standard Red Notes: bring the background search-index runner to life once local
   * storage is available.
   *
   * The runner's constructor auto-starts the scheduler when the user left indexing
   * enabled (see SearchIndexRunner) — but only if the runner is actually created.
   * Unlike the other background services (recent-notes, auto-empty-trash, etc.) it
   * cannot be instantiated eagerly in createBackgroundServices(): its settings live
   * in app storage, which throws "before loading local storage" until LocalDataLoaded.
   * So we defer creation to that event. Without this, the runner was only ever created
   * when the Search & Indexing preferences pane was first opened, so "auto-start on
   * launch" never happened for users who never visited that pane.
   *
   * Merely touching the (idempotent, caching) getter constructs and self-starts it.
   */
  private wireSearchIndexRunner(): void {
    this.disposers.push(
      this.addEventObserver(async () => {
        void this.searchIndexRunner
      }, ApplicationEvent.LocalDataLoaded),
    )
  }

  /**
   * Standard Red Notes: BOOTSTRAP WIRING for cross-tab coordination.
   *
   * Two coordinators cooperate:
   *  - The KEYCHAIN coordinator (owned by WebDevice, global namespace) already installed
   *    its window 'storage' listener via getKeychainValue/setKeychainValue. We re-read its
   *    lock here to veto IndexedDB writes the instant another tab clears/rotates the key.
   *  - A per-workspace SAVE coordinator (created here, namespaced by this.identifier) that
   *    broadcasts the uuids we save and, on a peer's save, reloads just those database rows.
   *
   * We then forward both into the per-identifier Database as DatabaseCrossTabHooks. Only
   * runs on a real WebDevice (desktop/mobile use a different device with no keychain
   * coordinator); the whole thing degrades to a no-op if BroadcastChannel is unavailable
   * (the keychain storage-event safety net still works).
   */
  private wireCrossTabCoordination(): void {
    const device = this.device
    if (!(device instanceof WebDevice)) {
      return
    }

    const keychainCoordinator = device.getCrossTabCoordinator()

    this._saveCrossTabCoordinator = new CrossTabCoordinator({
      namespace: this.identifier,
      callbacks: {
        onForeignSave: (uuids) => reloadForeignDatabasePayloads(uuids, this.storage, this.payloads, this.encryption),
      },
    })

    device.setDatabaseCrossTabHooks(this.identifier, {
      emitSaved: (uuids: string[]) => this._saveCrossTabCoordinator?.emitPayloadsSaved(uuids),
      isWriteBlocked: () => keychainCoordinator.isLocked(),
    })
  }

  /**
   * Standard Red Notes: install the parallel decryption worker pool onto the
   * ItemsEncryptionService. The pool no-ops (isAvailable === false) when Workers
   * are unavailable, in which case the service keeps using its synchronous path,
   * so this is always safe. Failures here must never block app boot.
   *
   * The PrefKey.MaxDecryptionWorkers ceiling (0 == auto) is applied here. Because
   * the pool spawns workers LAZILY, constructing it before preferences load is
   * fine: it starts with a couple workers, and we re-apply the persisted pref once
   * LocalDataLoaded / PreferencesChanged fires (setMaxWorkers only raises/lowers
   * the lazy-growth ceiling — it never eagerly spins workers).
   */
  private installDecryptionPool(): void {
    if (typeof Worker === 'undefined') {
      return
    }
    try {
      const pool = new DecryptionPool({ maxWorkers: this.getMaxDecryptionWorkersPref() })
      if (!pool.isAvailable) {
        pool.destroy()
        return
      }
      this._decryptionPool = pool
      this.itemsEncryption.setDecryptionPool(pool)

      // Re-apply the persisted ceiling once preferences are available (the
      // constructor ran before LocalDataLoaded), and whenever it changes.
      const applyMax = () => {
        this._decryptionPool?.setMaxWorkers(this.getMaxDecryptionWorkersPref())
      }
      this.disposers.push(this.addEventObserver(async () => applyMax(), ApplicationEvent.LocalDataLoaded))
      this.disposers.push(this.addEventObserver(async () => applyMax(), ApplicationEvent.PreferencesChanged))
    } catch (error) {
      // Pool construction is best-effort; on any failure we leave the service on
      // its sync path. Never let this crash app launch.
      console.error('Failed to install decryption pool', error)
    }
  }

  /**
   * The configured decryption-worker ceiling. Returns undefined before preferences
   * load (DecryptionPool treats undefined the same as 0 == auto).
   */
  private getMaxDecryptionWorkersPref(): number | undefined {
    try {
      return this.getPreference(PrefKey.MaxDecryptionWorkers, PrefDefaults[PrefKey.MaxDecryptionWorkers])
    } catch {
      return undefined
    }
  }

  /**
   * Standard Red Notes: bridge the web-local "Manual sync" toggle into the snjs SyncService.
   *
   * The flag is stored web-locally (localStorage, see ManualSyncSetting). We push the current
   * value into SyncService as soon as the local database is loaded (the SyncService is ready
   * by then), and re-apply whenever the toggle changes (same-tab or cross-tab). When ON, the
   * sync engine suppresses automatic syncs; the user must trigger "Sync now" explicitly.
   */
  private wireManualSyncMode(): void {
    const apply = () => {
      try {
        this.sync.setManualSyncMode(getManualSyncModeEnabled())
      } catch {
        // SyncService not ready yet / app torn down; safe to ignore — it is re-applied on launch.
      }
    }

    this.disposers.push(
      this.addEventObserver(async () => {
        apply()
      }, ApplicationEvent.LocalDataLoaded),
    )

    this.disposers.push(subscribeManualSyncMode(apply))
  }

  /**
   * Standard Red Notes: the LIVE state of the realtime transport — which lane
   * this client is actually on right now, why it fell back if it did, and which
   * operations its socket negotiated at AUTHENTICATED.
   *
   * Exposed for the admin Diagnostics tab. The negotiated operation list is the
   * only trustworthy answer to "which capabilities do I have"; the server's
   * `/capabilities` endpoint carries just the static protocol descriptor, and the
   * per-operation subset is decided per connection from whichever adapters
   * composed at boot. Undefined when the transport was never installed (a build
   * or browser without it), which is distinct from being installed and HTTP_ONLY.
   */
  public get syncTransportStatus(): WebSocketSyncTransport['transportStatus'] | undefined {
    return this._webSocketSyncTransport?.transportStatus
  }

  /**
   * Standard Red Notes: whether a save made now would ride the realtime socket
   * (see `WebSocketSyncTransport.saveLane`). With no transport installed every save
   * goes over HTTP, so the lane reads unusable rather than undefined: the one
   * consumer, live collaboration, must never mistake "cannot know" for "socket".
   */
  public get syncSaveLane(): SyncSaveLane {
    return this._webSocketSyncTransport?.saveLane ?? { usable: false, code: 'SOCKET_NOT_READY' }
  }

  /** Observe `syncSaveLane`. Returns an unsubscribe; a no-op when no transport is installed. */
  public subscribeSyncSaveLane(listener: (lane: SyncSaveLane) => void): () => void {
    return this._webSocketSyncTransport?.subscribeSaveLane(listener) ?? (() => undefined)
  }

  public subscribeCollaborationSaveRefusals(
    listener: (room: string, fenceToken: string | undefined) => void,
  ): () => void {
    return this._webSocketSyncTransport?.subscribeSaveRefusals(listener) ?? (() => undefined)
  }

  public requireSocketSavesForItem(uuid: string): boolean {
    return this._webSocketSyncTransport?.requireSocketSavesForItem(uuid) ?? false
  }

  public releaseSocketSavesForItem(uuid: string, serverAcknowledged: boolean): void {
    this._webSocketSyncTransport?.releaseSocketSavesForItem(uuid, serverAcknowledged)
  }

  public setCollaborationSaver(room: string, canSave: boolean): void {
    this._webSocketSyncTransport?.setCollaborationSaver(room, canSave)
  }

  public async collaborationSaveFenceRequest(body: unknown): Promise<{ status: number; body: unknown }> {
    if (!this._webSocketSyncTransport) {
      throw new Error('The collaboration socket is unavailable.')
    }
    const response = await this._webSocketSyncTransport.openAuthenticatedRpcStream({
      method: 'POST',
      path: '/v1/collaboration/save-fence',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      idempotencyKey: crypto.randomUUID(),
      body,
    })
    return { status: response.status, body: response.body }
  }

  /**
   * Standard Red Notes: what this client has WATCHED the realtime lane do, as
   * opposed to where it is now.
   *
   * `syncTransportStatus` above cannot answer "did it ever fall back": a lane that
   * degraded and recovered reads identically to one that never moved, and the
   * operator who opens the Diagnostics pane has usually just watched it move.
   * Undefined when no transport is installed, which stays distinct from an
   * installed transport whose ledger is empty.
   */
  public get syncTransportLedger(): WebSocketSyncTransport['laneDegradationLedger'] | undefined {
    return this._webSocketSyncTransport?.laneDegradationLedger
  }

  /**
   * Standard Red Notes: which build this tab's sync WORKER says it is, for the
   * diagnostics pane to compare with the build of the page. Undefined when no
   * realtime transport is installed at all.
   */
  public get syncTransportWorkerBuild(): WebSocketSyncTransport['workerBuild'] | undefined {
    return this._webSocketSyncTransport?.workerBuild
  }

  public get syncTransportWorkerActivity(): WebSocketSyncTransport['syncWorkerActivity'] | undefined {
    return this._webSocketSyncTransport?.syncWorkerActivity
  }

  /**
   * Standard Red Notes: the socket's file lane, READ side only, for the
   * diagnostics pane's file round trip.
   *
   * Narrowed to the two members that check uses on purpose. It reads a throwaway
   * object back over the lane and never uploads over it: an upload on the socket
   * is accounted differently from one over HTTP, and a diagnostic must not be the
   * thing that moves the usage figure it reports.
   */
  public get syncTransportFileLane():
    Pick<WebSocketSyncTransport, 'isFileLaneAvailable' | 'downloadFileOverSocket'> | undefined {
    return this._webSocketSyncTransport
  }

  /**
   * Install websocket-preferred account sync for capable browsers. Capability
   * and one-use ticket requests stay on the authenticated main-thread client;
   * no long-lived session token is ever posted to the worker.
   */
  private installWebSocketSyncTransport(): void {
    const deviceId = getOrCreateSyncDeviceId(this.identifier)
    const transport = new WebSocketSyncTransport({
      deviceId,
      isItemServerAcknowledged: (uuid) => this.items.findItem(uuid)?.dirty === false,
      getCollaborationSaveFence: (uuid) => CollaborationSaverRegistry.get(uuid)?.saveFence,
      canSaveCollaborativeItem: (uuid) => {
        const saver = CollaborationSaverRegistry.get(uuid)
        return !saver || saver.isSaver
      },
      getConfiguredWebSocketUrl: () => this.sockets.getConfiguredWebSocketUrl(),
      onWebDeployment: (endpoint, deployment) =>
        reportServedBuildConnection(endpoint, this.getHost.execute().getValue(), deployment),
      getAuthenticatedSessionScope: () => this.getOpaqueAuthenticatedSyncSessionScope(),
      controlPlane: {
        getCapabilities: () => this.syncControlPlaneCapabilities(),
        createTicket: (requestedDeviceId) => this.syncControlPlaneTicket(requestedDeviceId),
        readCommittedSyncResult: async ({ id, digest }) => {
          const response = await this.http.get<unknown>(`/v1/items/sync-command/${encodeURIComponent(id)}`, undefined, {
            headers: [{ key: 'x-sync-command-digest', value: digest }],
          })
          return response.status === 200 ? response.data : undefined
        },
      },
    })
    this._webSocketSyncTransport = transport
    this.http?.setServerResponseStatusObserver?.((status) => this.serverAvailabilityAlert.observeStatus(status))
    this.http?.setSyncRequestObserver?.(this.clientSyncDiagnostics.recordSyncRequest)
    this.http?.setAuthenticatedJsonTransport?.(
      createAuthenticatedJsonTransport({
        getTransport: () => this._webSocketSyncTransport,
        getAccountScope: () => (this.sessions.isSignedIn() ? this.sessions.userUuid : undefined),
      }),
    )
    this.sync.setAccountSyncTransport(transport)
    this.sync.setConflictPolicy(collaborationConflictPolicy)
    this.sync.setOnlineUploadPolicy((uuid) => transport.isCollaborativeItemUploadAllowed(uuid))

    /**
     * Answer other tabs that ask where this one stands on the socket lane.
     *
     * Same-build tabs can share a worker; independent workers have their own
     * sockets. The census remains useful for older tabs standing by and reports two closed
     * facts about this tab, read at the moment of the question. See TabCensus.
     */
    this.disposers.push(
      installTabCensusResponder(() => {
        const status = transport.transportStatus
        const carrier = LANE_STATE_CARRIER[status.state]

        return {
          carrier,
          standingBy:
            carrier === 'http' &&
            status.fallbackReason !== undefined &&
            syncFallbackDisposition(status.fallbackReason) === 'deferred',
        }
      }),
    )

    /**
     * Offer the socket to file transfers. This installs a preference, not a
     * switch. Downloads re-check `isFileLaneAvailable()` per download, and that is
     * true only while a live socket has actually negotiated FILES_V1. Uploads go
     * further and decide on an ANSWERED open rather than on that check, so a lane
     * that drops between the check and the first byte still lands on HTTP. On a
     * deployment that does not advertise the lane — the usual case — nothing is
     * attempted and both directions run over HTTP exactly as before.
     */
    this.files.setFileSocketTransport?.({
      isFileLaneAvailable: () => transport.isFileLaneAvailable(),
      downloadFileOverSocket: (request) => transport.downloadFileOverSocket(request),
      uploadFileOverSocket: (request) => transport.uploadFileOverSocket(request),
    })
    this.disposers.push(() => this.files.setFileSocketTransport?.(undefined))

    const checkpointStore = new InviteRealtimeRawStorageCheckpointStore(this.webOrDesktopDevice)
    const invalidationRouter = new InviteRealtimeInvalidationRouter({
      reloadSharedVaultInvites: (events, context) => this.vaultInvites.handleInviteRealtimeEvents(events, context),
      refreshSubscriptionInvites: (events, context) => this.subscriptions.handleInviteRealtimeEvents(events, context),
      applyAccountStateEvents: (events, context) => this.applyInviteRealtimeAccountState(events, context),
    })
    const consumer = new InviteRealtimeEventConsumer(checkpointStore, (events, context) =>
      invalidationRouter.handle(events, context),
    )
    const coordinator = new InviteRealtimeSubscriptionCoordinator(transport, consumer, {
      reconcileSnapshot: async ({ context }) => {
        context.assertCurrent()
        await Promise.all([
          this.vaultInvites.reconcileInviteRealtimeSnapshot(context),
          this.subscriptions.reconcileInviteRealtimeSnapshot(context),
          this.sync.sync({
            awaitAll: true,
            // Security-sensitive realtime recovery must not be suppressed by the
            // optional manual-sync preference.
            isUserInitiated: true,
            sourceDescription: 'durable invite stream authoritative reconciliation',
          }),
        ])
        context.assertCurrent()
      },
      onError: (error) => {
        // The coordinator stands down instead of retrying when the transport reports the
        // failure as non-retryable, so the message must not promise a reconnect that will
        // never come — that reads as a hot loop in production logs.
        const standingDown = Boolean(
          error && typeof error === 'object' && 'retryable' in error && error.retryable === false,
        )
        console.error(
          standingDown
            ? 'Durable invite stream is unavailable in this deployment; standing down until the next launch or sign-in.'
            : 'Durable invite stream failed; reconnecting from its checkpoint.',
          error,
        )
      },
    })
    const lifecycle = new InviteRealtimeApplicationLifecycle({
      coordinator,
      isSignedIn: () => this.sessions.isSignedIn(),
      getSessionScope: () => this.getOpaqueAuthenticatedSyncSessionScope(),
    })
    this._inviteRealtimeLifecycle = lifecycle

    const startInviteRealtime = async () => {
      await lifecycle.startIfAuthenticated().catch((error) => {
        console.error('Could not start the durable invite stream.', error)
      })
    }
    this.disposers.push(this.addEventObserver(startInviteRealtime, ApplicationEvent.Launched))
    this.disposers.push(this.addEventObserver(startInviteRealtime, ApplicationEvent.SignedIn))
    this.disposers.push(this.armInviteRealtimeWakeSignals(startInviteRealtime, coordinator))
    this.disposers.push(
      this.addEventObserver(async () => {
        lifecycle.stop()
      }, ApplicationEvent.SignedOut),
    )
    if (typeof this.sockets.setCollaborationAuthorizationTransport === 'function') {
      this.disposers.push(
        this.sockets.setCollaborationAuthorizationTransport(
          (noteUuid, leaseRequestId, bootstrapChallenge, expectedRoomEpoch) =>
            transport.authorizeCollaborationRoom(noteUuid, leaseRequestId, bootstrapChallenge, expectedRoomEpoch),
        ),
      )
    }
    if (typeof this.sockets.onSyncTransportSessionRevoked === 'function') {
      this.disposers.push(
        this.sockets.onSyncTransportSessionRevoked(() => {
          lifecycle.stop()
          transport.notifySessionRevoked()
        }),
      )
    }
    this.disposers.push(() => lifecycle.stop())
  }

  /**
   * Sync control plane: capability probe. The server's answer is passed on
   * whole — the list it sent, or a refusal carrying the status and error body
   * for any non-success answer — so the transport can tell a permanent 404/501
   * ("no such endpoint here") from a retryable 503 ("stores still starting")
   * instead of treating every non-ok answer alike. A thrown fetch propagates:
   * a network failure proves nothing about the capability and must stay
   * retryable. `undefined` is reserved for a success answer that could not be
   * read.
   */
  private async syncControlPlaneCapabilities(): Promise<
    { capabilities: SyncCapability[] } | SyncControlPlaneRefusal | undefined
  > {
    const response = await this.observeSyncControlPlane('GET', '/v1/sockets/sync/capabilities', () =>
      this.serverGetJsonRequest<{ capabilities?: SyncCapability[] }>('/v1/sockets/sync/capabilities'),
    )
    if (!response.ok) {
      return this.syncControlPlaneRefusal(response)
    }
    return Array.isArray(response.data?.capabilities) ? { capabilities: response.data.capabilities } : undefined
  }

  /** Sync control plane: one-use ticket. Same contract as the capability probe. */
  private updateRequiredToast?: string

  private async syncControlPlaneTicket(
    deviceId: string,
  ): Promise<SyncTicketResponse | SyncControlPlaneRefusal | undefined> {
    const response = await this.observeSyncControlPlane('POST', '/v1/sockets/sync/ticket', () =>
      this.serverJsonRequest<SyncTicketResponse>('/v1/sockets/sync/ticket', { deviceId }),
    )
    if (response.status === 426 && !this.updateRequiredToast) {
      const error = (response.data as unknown as { error?: { code?: string; message?: string } })?.error
      if (error?.code === 'CLIENT_UPDATE_REQUIRED' && typeof error.message === 'string') {
        const message = error.message
        this.updateRequiredToast = addLocalizedToast({ type: ToastType.Regular, autoClose: false }, () => ({ message }))
      }
    } else if (response.ok && this.updateRequiredToast) {
      dismissToast(this.updateRequiredToast)
      this.updateRequiredToast = undefined
    }
    return response.ok ? response.data : this.syncControlPlaneRefusal(response)
  }

  private async observeSyncControlPlane<T>(
    method: 'GET' | 'POST',
    route: '/v1/sockets/sync/capabilities' | '/v1/sockets/sync/ticket',
    request: () => Promise<{ status: number; ok: boolean; data: T }>,
  ): Promise<{ status: number; ok: boolean; data: T }> {
    const finish = this.clientSyncDiagnostics.startControlPlaneRequest(method, route)
    try {
      const response = await request()
      finish({ status: response.status, error: response.ok ? undefined : response.data })
      return response
    } catch (error) {
      finish({ error })
      throw error
    }
  }

  /** Shape a non-success control-plane answer; `code`/`transient` come from the JSON error body when present. */
  private syncControlPlaneRefusal(response: { status: number; data: unknown }): SyncControlPlaneRefusal {
    const error = (response.data as { error?: { code?: unknown; transient?: unknown } } | null | undefined)?.error
    return {
      refused: true,
      status: response.status,
      ...(typeof error?.code === 'string' ? { code: error.code } : {}),
      transient: error?.transient === true,
    }
  }

  /**
   * Re-arm the durable invite stream on environment wake signals. A transient
   * control-plane failure (a 5xx during a restart, a network blip at launch) can
   * reach the coordinator classified as permanent, and it then stands down until
   * the next launch or sign-in — so the user never learns that invites and
   * membership changes stopped being live. Connectivity returning or the tab
   * becoming visible is the natural moment to try again: `start` covers a
   * lifecycle that never got going (or whose start failed), `reconnectIfStopped`
   * covers a coordinator session that stood down or is mid-backoff. Free while
   * healthy — a live subscription returns before any async work.
   */
  private armInviteRealtimeWakeSignals(
    start: () => Promise<void>,
    coordinator: Pick<InviteRealtimeSubscriptionCoordinator, 'hasLiveSubscription' | 'reconnectIfStopped'>,
  ): () => void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return () => undefined
    }
    const rearm = () => {
      if (!this.sessions.isSignedIn() || coordinator.hasLiveSubscription()) {
        return
      }
      void start().then(() => {
        coordinator.reconnectIfStopped()
      })
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        rearm()
      }
    }
    window.addEventListener('online', rearm)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('online', rearm)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }

  /** Apply security-sensitive membership/application invalidations before ACKing their stream cursor. */
  private async applyInviteRealtimeAccountState(
    events: readonly InviteRealtimeEvent[],
    context: InviteRealtimeHandlerContext,
  ): Promise<void> {
    context.assertCurrent()
    if (!this.sessions.isSignedIn()) {
      throw new Error('Cannot reconcile account state without an authenticated session.')
    }
    const userUuid = this.sessions.userUuid
    const membershipEvents = events.filter((event) => event.kind === 'shared-vault-membership')
    const affectedSharedVaultUuids = [...new Set(membershipEvents.map((event) => event.sharedVaultUuid))]

    await Promise.all(affectedSharedVaultUuids.map((uuid) => this.vaultUsers.invalidateVaultUsersCache(uuid)))
    context.assertCurrent()

    const needsSubscriptionSnapshot = events.some(
      (event) => event.kind === 'application-state' && event.resource === 'subscriptions',
    )
    await Promise.all([
      this.sync.sync({
        awaitAll: true,
        // Membership revocation is an authorization boundary and must bypass
        // the user's optional suppression of background sync.
        isUserInitiated: true,
        sourceDescription: 'durable membership/application-state invalidation',
      }),
      ...(needsSubscriptionSnapshot ? [this.subscriptions.reconcileInviteRealtimeSnapshot(context)] : []),
    ])

    context.assertCurrent()
    if (!this.sessions.isSignedIn() || this.sessions.userUuid !== userUuid) {
      throw new Error('Authenticated session changed while reconciling account state.')
    }

    const revokedVaults = new Set(
      membershipEvents
        .filter((event) => event.memberUserUuid === userUuid && (event.action === 'left' || event.action === 'revoked'))
        .map((event) => event.sharedVaultUuid),
    )
    const staleAuthorization = this.vaults
      .getVaults()
      .find((vault) => vault.isSharedVaultListing() && revokedVaults.has(vault.sharing.sharedVaultUuid))
    if (staleAuthorization) {
      throw new Error('Shared-vault authorization remained after a durable membership revocation.')
    }
  }

  /**
   * Scope durable worker state to one authenticated session epoch. Modern
   * session tokens keep their UUID in the second colon-delimited segment while
   * rotating the secret segment, so access-token refresh preserves this scope.
   * The returned digest never exposes the user, session UUID, host, or token.
   */
  private async getOpaqueAuthenticatedSyncSessionScope(): Promise<string | undefined> {
    const user = this.sessions.getUser()
    const session = (this.sessions as unknown as { getSession?: () => unknown }).getSession?.()
    const accessToken = extractAccessToken(session)
    if (!user?.uuid || !accessToken || !globalThis.crypto?.subtle) {
      return undefined
    }
    let host: string
    try {
      host = new URL(this.getHost.execute().getValue()).origin
    } catch {
      host = this.getHost.execute().getValue()
    }
    return deriveOpaqueSyncSessionScope({
      applicationIdentifier: this.identifier,
      host,
      userUuid: user.uuid,
      accessToken,
    })
  }

  override deinit(mode: DeinitMode, source: DeinitSource): void {
    this._workspaceStartupService?.deinit()
    this._workspaceStartupService = undefined
    this._sessionActivityService?.deinit()
    this._sessionActivityService = undefined
    this._autoVaultRulesService?.deinit()
    this._autoVaultRulesService = undefined
    if (!this.isNativeMobileWeb()) {
      this.webOrDesktopDevice.removeApplication(this)
    }

    super.deinit(mode, source)

    for (const disposer of this.disposers) {
      disposer()
    }
    this.disposers.length = 0

    // Standard Red Notes: tear down the recent-notes observer.
    this._recentNotesState?.deinit()
    this._recentNotesState = undefined

    // Standard Red Notes: tear down the background search-index runner.
    this._searchIndexRunner?.deinit()
    this._searchIndexRunner = undefined

    // Standard Red Notes: tear down the auto-empty-trash service.
    this._autoEmptyTrashService?.deinit()
    this._autoEmptyTrashService = undefined

    // Standard Red Notes: tear down the update-check scheduler (clears its timer).
    this._updateCheckService?.deinit()
    this._updateCheckService = undefined

    // Standard Red Notes: tear down the push-MFA approvals notifier (removes the
    // socket observer and clears the fallback-poll timer).
    this._pendingMfaApprovalsNotifier?.deinit()
    this._pendingMfaApprovalsNotifier = undefined

    // Standard Red Notes: terminate the decryption worker pool.
    this._decryptionPool?.destroy()
    this._decryptionPool = undefined

    // Standard Red Notes: terminate the proof-of-work solver worker.
    this._proofOfWorkSolver?.destroy()
    this._proofOfWorkSolver = undefined

    this._webSocketSyncTransport?.deinit()
    this._webSocketSyncTransport = undefined
    this._inviteRealtimeLifecycle = undefined

    // Standard Red Notes: close the per-workspace save coordination channel. (The keychain
    // coordinator is closed by WebDevice.deinit via removeApplication above.)
    this._saveCrossTabCoordinator?.deinit()
    this._saveCrossTabCoordinator = undefined

    this.deps.deinit()

    try {
      this.webEventObservers.length = 0

      if (this.visibilityObserver) {
        this.visibilityObserver.deinit()
        ;(this.visibilityObserver as unknown) = undefined
      }
    } catch (error) {
      console.error('Error while deiniting application', error)
    }
  }

  public addWebEventObserver(observer: WebEventObserver): () => void {
    this.webEventObservers.push(observer)

    return () => {
      removeFromArray(this.webEventObservers, observer)
    }
  }

  public notifyWebEvent(event: WebAppEvent, data?: unknown): void {
    for (const observer of this.webEventObservers) {
      observer(event, data)
    }

    this.events.publish({ type: event, payload: data })
  }

  publishPanelDidResizeEvent(name: string, width: number, collapsed: boolean) {
    const data: PanelResizedData = {
      panel: name,
      collapsed,
      width,
    }

    this.notifyWebEvent(WebAppEvent.PanelResized, data)
  }

  public get desktopDevice(): DesktopDeviceInterface | undefined {
    if (isDesktopDevice(this.device)) {
      return this.device
    }

    return undefined
  }

  public getInternalFeatureService(): InternalFeatureServiceInterface {
    return InternalFeatureService.get()
  }

  isNativeIOS(): boolean {
    return this.deps.get<IsNativeIOS>(Web_TYPES.IsNativeIOS).execute().getValue()
  }

  get isMobileDevice(): boolean {
    return this.deps.get<IsMobileDevice>(Web_TYPES.IsMobileDevice).execute().getValue()
  }

  get hideOutboundSubscriptionLinks() {
    return this.isNativeIOS()
  }

  get mobileDevice(): MobileDeviceInterface {
    return this.device as MobileDeviceInterface
  }

  get webOrDesktopDevice(): WebOrDesktopDevice {
    return this.device as WebOrDesktopDevice
  }

  async checkForSecurityUpdate(): Promise<boolean> {
    return this.protocolUpgradeAvailable()
  }

  performDesktopTextBackup(): void | Promise<void> {
    return this.desktopManager?.saveDesktopBackup()
  }

  isGlobalSpellcheckEnabled(): boolean {
    return this.deps.get<IsGlobalSpellcheckEnabled>(Web_TYPES.IsGlobalSpellcheckEnabled).execute().getValue()
  }

  public getItemTags(item: DecryptedItemInterface) {
    return this.items.itemsReferencingItem<SNTag>(item).filter((ref) => {
      return ref.content_type === ContentType.TYPES.Tag
    })
  }

  public get version(): string {
    return (this.device as WebOrDesktopDevice).appVersion
  }

  async toggleGlobalSpellcheck() {
    const currentValue = this.isGlobalSpellcheckEnabled()
    return this.setPreference(PrefKey.EditorSpellcheck, !currentValue)
  }

  async handleMobileEnteringBackgroundEvent(): Promise<void> {
    await this.lockApplicationAfterMobileEventIfApplicable()
  }

  async handleMobileGainingFocusEvent(): Promise<void> {
    /** Optional override */
  }

  handleInitialMobileScreenshotPrivacy(): void {
    if (this.platform !== Platform.Android) {
      return
    }

    if (this.protections.getMobileScreenshotPrivacyEnabled()) {
      this.mobileDevice.setAndroidScreenshotPrivacy(true)
    } else {
      this.mobileDevice.setAndroidScreenshotPrivacy(false)
    }
  }

  async handleMobileLosingFocusEvent(): Promise<void> {
    if (this.protections.getMobileScreenshotPrivacyEnabled()) {
      this.mobileDevice.stopHidingMobileInterfaceFromScreenshots()
    }

    await this.lockApplicationAfterMobileEventIfApplicable()
  }

  async handleMobileResumingFromBackgroundEvent(): Promise<void> {
    if (this.protections.getMobileScreenshotPrivacyEnabled()) {
      this.mobileDevice.hideMobileInterfaceFromScreenshots()
    }
  }

  handleMobileColorSchemeChangeEvent() {
    void this.themeManager.handleMobileColorSchemeChangeEvent()
  }

  openSessionsModal = () => {
    this.isSessionsModalVisible = true
  }

  closeSessionsModal = () => {
    this.isSessionsModalVisible = false
  }

  handleMobileKeyboardWillChangeFrameEvent(frame: {
    height: number
    contentHeight: number
    isFloatingKeyboard: boolean
  }): void {
    if (frame.contentHeight > 0) {
      setCustomViewportHeight(frame.contentHeight, 'px', true)
    }
    if (frame.isFloatingKeyboard) {
      setCustomViewportHeight(100, 'vh', true)
    }
    this.notifyWebEvent(WebAppEvent.MobileKeyboardWillChangeFrame, frame)
  }

  handleMobileKeyboardDidHideEvent(): void {
    setCustomViewportHeight(100, 'vh', true)
  }

  handleOpenFilePreviewEvent({ id }: { id: string }): void {
    const file = this.items.findItem<FileItem>(id)
    if (!file) {
      return
    }
    this.filesController
      .handleFileAction({
        type: FileItemActionType.PreviewFile,
        payload: {
          file,
        },
      })
      .catch(console.error)
  }

  handleReceivedFileEvent(file: Parameters<WebApplicationInterface['handleReceivedFileEvent']>[0]): void {
    const filesController = this.filesController
    const blob = getBlobFromBase64(file.data, file.mimeType)
    const extension = file.extension?.replace(/^\./, '')
    const suffix = extension && /^[a-z0-9]{1,16}$/i.test(extension) ? `.${extension}` : ''
    const name = file.name?.trim() ? file.name : `${i18n.t('files:sharedIncomingFileName')}${suffix}`
    const mappedFile = new File([blob], name, { type: file.mimeType })
    filesController.uploadNewFile(mappedFile).catch(console.error)
  }

  async handleReceivedTextEvent({ text, title }: { text: string; title?: string | undefined }) {
    const titleForNote = title || this.itemListController.titleForNewNote()

    const note = this.items.createTemplateItem<NoteContent, SNNote>(ContentType.TYPES.Note, {
      title: titleForNote,
      text: text,
      references: [],
    })

    const insertedNote = await this.mutator.insertItem(note)

    this.itemListController.selectItem(insertedNote.uuid, true).catch(console.error)

    addLocalizedToast({ type: ToastType.Success }, () => ({
      message: i18n.t('notes:sharedTextNoteCreated'),
    }))
  }

  async handleReceivedLinkEvent({ link, title }: { link: string; title: string | undefined }) {
    const url = new URL(link)
    const paths = url.pathname.split('/')
    const finalPath = paths[paths.length - 1]
    const isImagePath = !!finalPath && /\.(png|svg|webp|jpe?g)/.test(finalPath)

    if (isImagePath) {
      const fetchToastUuid = addLocalizedToast({ type: ToastType.Loading }, () => ({
        message: i18n.t('files:sharedLinkImageFetching'),
      }))
      try {
        const imgResponse = await fetch(link)
        if (!imgResponse.ok) {
          throw new Error(`${imgResponse.status}: Could not fetch image`)
        }
        const imgBlob = await imgResponse.blob()
        const file = new File([imgBlob], finalPath, {
          type: imgBlob.type,
        })
        this.filesController.uploadNewFile(file).catch(console.error)
      } catch (error) {
        console.error(error)
      } finally {
        dismissToast(fetchToastUuid)
      }
      return
    }

    this.handleReceivedTextEvent({
      title: title,
      text: link,
    }).catch(console.error)
  }

  private async lockApplicationAfterMobileEventIfApplicable(): Promise<void> {
    const isLocked = await this.protections.isLocked()
    if (isLocked) {
      return
    }

    const hasBiometrics = this.protections.hasBiometricsEnabled()
    const hasPasscode = this.hasPasscode()
    const passcodeTiming = this.protections.getMobilePasscodeTiming()
    const biometricsTiming = this.protections.getMobileBiometricsTiming()

    const passcodeLockImmediately = hasPasscode && passcodeTiming === MobileUnlockTiming.Immediately
    const biometricsLockImmediately = hasBiometrics && biometricsTiming === MobileUnlockTiming.Immediately

    if (passcodeLockImmediately) {
      await this.lock()
    } else if (biometricsLockImmediately) {
      this.protections.softLockBiometrics()
    }
  }

  handleAndroidBackButtonPressed(): void {
    if (typeof this.androidBackHandler !== 'undefined') {
      this.androidBackHandler.notifyEvent()
    }
  }

  addAndroidBackHandlerEventListener(listener: () => boolean) {
    if (typeof this.androidBackHandler !== 'undefined') {
      return this.androidBackHandler.addEventListener(listener)
    }
    return
  }

  setAndroidBackHandlerFallbackListener(listener: () => boolean) {
    if (typeof this.androidBackHandler !== 'undefined') {
      this.androidBackHandler.setFallbackListener(listener)
    }
  }

  isAuthorizedToRenderItem(item: DecryptedItem): boolean {
    const authoritativeItem = this.items.isTemplateItem(item) ? item : this.items.findItem<DecryptedItem>(item.uuid)
    if (!authoritativeItem) {
      return false
    }

    if (authoritativeItem.key_system_identifier !== undefined) {
      const vault = this.vaults.getItemVault(authoritativeItem)
      if (!vault || this.vaultLocks.isVaultLocked(vault)) {
        // A retained item whose vault listing/key is gone must never fall back
        // to ordinary-item rendering while removal/lock lifecycle cleanup runs.
        return false
      }
    }

    if (this.protections.requiresPasscode(authoritativeItem)) {
      return this.protections.canAccessPasscodeProtectedItems()
    }

    if (authoritativeItem.protected && this.hasProtectionSources()) {
      return this.protections.hasUnprotectedAccessSession()
    }

    return true
  }

  get entitledToFiles(): boolean {
    return this.featuresController.entitledToFiles
  }

  showPremiumModal(featureName?: FeatureName): void {
    void this.featuresController.showPremiumAlert(featureName)
  }

  hasValidFirstPartySubscription(): boolean {
    return this.subscriptionController.hasFirstPartyOnlineOrOfflineSubscription()
  }

  async openPurchaseFlow() {
    await this.purchaseFlowController.openPurchaseFlow()
  }

  addNativeMobileEventListener = (listener: NativeMobileEventListener) => {
    if (!this.mobileWebReceiver) {
      return
    }

    return this.mobileWebReceiver.addReactListener(listener)
  }

  showAccountMenu(): void {
    this.accountMenuController.setShow(true)
  }

  hideAccountMenu(): void {
    this.accountMenuController.setShow(false)
  }

  /**
   * Full U2F clients are only web browser clients. They support adding and removing keys as well as authentication.
   * The desktop and mobile clients cannot support adding keys.
   */
  get isFullU2FClient(): boolean {
    return this.environment === Environment.Web
  }

  openPreferences(pane?: PreferencePaneId): void {
    this.preferencesController.openPreferences()
    if (pane) {
      this.preferencesController.setCurrentPane(pane)
    }
  }

  generateUUID(): string {
    return this.options.crypto.generateUUID()
  }

  /**
   * Dependency
   * Accessors
   */

  get routeService(): RouteServiceInterface {
    return this.deps.get<RouteServiceInterface>(Web_TYPES.RouteService)
  }

  get androidBackHandler(): AndroidBackHandler {
    return this.deps.get<AndroidBackHandler>(Web_TYPES.AndroidBackHandler)
  }

  get vaultDisplayService(): VaultDisplayServiceInterface {
    return this.deps.get<VaultDisplayServiceInterface>(Web_TYPES.VaultDisplayService)
  }

  get desktopManager(): DesktopManagerInterface | undefined {
    return this.deps.get<DesktopManagerInterface | undefined>(Web_TYPES.DesktopManager)
  }

  get autolockService(): AutolockService | undefined {
    return this.deps.get<AutolockService | undefined>(Web_TYPES.AutolockService)
  }

  get archiveService(): ArchiveManager {
    return this.deps.get<ArchiveManager>(Web_TYPES.ArchiveManager)
  }

  get paneController(): PaneController {
    return this.deps.get<PaneController>(Web_TYPES.PaneController)
  }

  get linkingController(): LinkingController {
    return this.deps.get<LinkingController>(Web_TYPES.LinkingController)
  }

  get changelogService(): ChangelogService {
    return this.deps.get<ChangelogService>(Web_TYPES.ChangelogService)
  }

  get pluginsService(): PluginsServiceInterface {
    return this.deps.get<PluginsServiceInterface>(Web_TYPES.PluginsService)
  }

  get momentsService(): MomentsService {
    return this.deps.get<MomentsService>(Web_TYPES.MomentsService)
  }

  get themeManager(): ThemeManager {
    return this.deps.get<ThemeManager>(Web_TYPES.ThemeManager)
  }

  get keyboardService(): KeyboardService {
    return this.deps.get<KeyboardService>(Web_TYPES.KeyboardService)
  }

  get commands(): CommandService {
    return this.deps.get<CommandService>(Web_TYPES.CommandService)
  }

  get featuresController(): FeaturesController {
    return this.deps.get<FeaturesController>(Web_TYPES.FeaturesController)
  }

  get filesController(): FilesController {
    return this.deps.get<FilesController>(Web_TYPES.FilesController)
  }

  get filePreviewModalController(): FilePreviewModalController {
    return this.deps.get<FilePreviewModalController>(Web_TYPES.FilePreviewModalController)
  }

  get notesController(): NotesController {
    return this.deps.get<NotesController>(Web_TYPES.NotesController)
  }

  get importModalController(): ImportModalController {
    return this.deps.get<ImportModalController>(Web_TYPES.ImportModalController)
  }

  get exportModalController(): ExportModalController {
    return this.deps.get<ExportModalController>(Web_TYPES.ExportModalController)
  }

  get navigationController(): NavigationController {
    return this.deps.get<NavigationController>(Web_TYPES.NavigationController)
  }

  get historyModalController(): HistoryModalController {
    return this.deps.get<HistoryModalController>(Web_TYPES.HistoryModalController)
  }

  get syncStatusController(): SyncStatusController {
    return this.deps.get<SyncStatusController>(Web_TYPES.SyncStatusController)
  }

  get itemListController(): ItemListController {
    return this.deps.get<ItemListController>(Web_TYPES.ItemListController)
  }

  get importer(): Importer {
    return this.deps.get<Importer>(Web_TYPES.Importer)
  }

  get subscriptionController(): SubscriptionController {
    return this.deps.get<SubscriptionController>(Web_TYPES.SubscriptionController)
  }

  get purchaseFlowController(): PurchaseFlowController {
    return this.deps.get<PurchaseFlowController>(Web_TYPES.PurchaseFlowController)
  }

  get persistence(): PersistenceService {
    return this.deps.get<PersistenceService>(Web_TYPES.PersistenceService)
  }

  get itemControllerGroup(): ItemGroupController {
    return this.deps.get<ItemGroupController>(Web_TYPES.ItemGroupController)
  }

  get noAccountWarningController(): NoAccountWarningController {
    return this.deps.get<NoAccountWarningController>(Web_TYPES.NoAccountWarningController)
  }

  get notificationsController(): NotificationsController {
    return this.deps.get<NotificationsController>(Web_TYPES.NotificationsController)
  }

  get searchOptionsController(): SearchOptionsController {
    return this.deps.get<SearchOptionsController>(Web_TYPES.SearchOptionsController)
  }

  get openSubscriptionDashboard(): OpenSubscriptionDashboard {
    return this.deps.get<OpenSubscriptionDashboard>(Web_TYPES.OpenSubscriptionDashboard)
  }

  get mobileWebReceiver(): MobileWebReceiver | undefined {
    return this.deps.get<MobileWebReceiver | undefined>(Web_TYPES.MobileWebReceiver)
  }

  get accountMenuController(): AccountMenuController {
    return this.deps.get<AccountMenuController>(Web_TYPES.AccountMenuController)
  }

  get preferencesController(): PreferencesController {
    return this.deps.get<PreferencesController>(Web_TYPES.PreferencesController)
  }

  // Standard Red Notes: the recently-opened-notes tracker backing the Recent Notes
  // preferences pane. Lazily instantiated and cached.
  get recentNotesState(): RecentNotesState {
    if (!this._recentNotesState) {
      this._recentNotesState = new RecentNotesState(this)
    }
    return this._recentNotesState
  }

  // Standard Red Notes: the background search-index runner backing the Search
  // Index preferences pane. Lazily instantiated and cached.
  get searchIndexRunner(): SearchIndexRunner {
    if (!this._searchIndexRunner) {
      this._searchIndexRunner = new SearchIndexRunner(this)
    }
    return this._searchIndexRunner
  }

  // Standard Red Notes: the auto-empty-trash maintenance service. Lazily
  // instantiated and cached.
  get autoEmptyTrashService(): AutoEmptyTrashService {
    if (!this._autoEmptyTrashService) {
      this._autoEmptyTrashService = new AutoEmptyTrashService(this)
    }
    return this._autoEmptyTrashService
  }

  // Standard Red Notes: the self-hosted "Check for updates" scheduler + client.
  // Lazily instantiated and cached.
  get updateCheckService(): UpdateCheckService {
    if (!this._updateCheckService) {
      this._updateCheckService = new UpdateCheckService(this)
    }
    return this._updateCheckService
  }

  get workspaceStartupService(): WorkspaceStartupService {
    return (this._workspaceStartupService ??= new WorkspaceStartupService(this))
  }

  get sessionActivityService(): SessionActivityService {
    return (this._sessionActivityService ??= new SessionActivityService(this))
  }

  get autoVaultRulesService(): AutoVaultRulesService {
    return (this._autoVaultRulesService ??= new AutoVaultRulesService(this))
  }

  // Standard Red Notes: the push-MFA approvals app-wide notifier. Lazily
  // instantiated and cached.
  get pendingMfaApprovalsNotifier(): PendingMfaApprovalsNotifier {
    if (!this._pendingMfaApprovalsNotifier) {
      this._pendingMfaApprovalsNotifier = new PendingMfaApprovalsNotifier(this)
    }
    return this._pendingMfaApprovalsNotifier
  }

  get isNativeMobileWebUseCase(): IsNativeMobileWeb {
    return this.deps.get<IsNativeMobileWeb>(Web_TYPES.IsNativeMobileWeb)
  }

  /**
   * Performs an authenticated streaming POST to the server-side Assistant LLM
   * proxy and returns the raw Response so the caller can read the SSE body.
   * The provider credential never reaches the browser. The official proxy
   * client sends prompts/tools while the server resolves provider/model from the
   * authenticated user's assigned/default profile.
   */
  public async assistantStreamRequest(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
    const idempotencyKey = createAssistantAttemptId()
    const transport = this._webSocketSyncTransport
    if (transport) {
      try {
        const response = await transport.openAuthenticatedRpcStream({
          method: 'POST',
          path,
          headers: {
            accept: 'text/event-stream',
            'content-type': 'application/json',
          },
          body,
          idempotencyKey,
          deadlineMs: 330_000,
          initialCreditBytes: 128 * 1024,
          stream: true,
          signal,
        })
        this.serverAvailabilityAlert?.observeStatus(response.status)
        return new Response(assistantRpcResponseBody(response.stream, response.body), {
          status: response.status,
          headers: response.headers,
        })
      } catch (error) {
        // HTTP is a compatibility path only when the worker facade proves no
        // request bytes crossed the authenticated socket. Ambiguous/post-send
        // failures retain their idempotency identity and surface to the caller;
        // replaying them here could double bill or run tools twice.
        if (!(error instanceof AuthenticatedRpcError) || !error.safeToFallback) {
          throw error
        }
      }
    }

    const host = this.getHost.execute().getValue()
    const session = (this.sessions as unknown as { getSession?: () => unknown }).getSession?.()
    const accessToken = extractAccessToken(session)

    const url = `${host.replace(/\/$/, '')}${path}`

    return fetchWithServerAvailability(this.serverAvailabilityAlert, url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'Idempotency-Key': idempotencyKey,
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(body),
      signal,
    })
  }

  /**
   * Authenticated GET helper for the server-side OCR config endpoint
   * (/v1/ocr/config). Returns whether server OCR is available FOR THIS USER
   * (operator env master switch AND the admin-managed per-user allow flag) plus
   * the server's default language. The client uses this to decide whether to
   * offer the "Run OCR on server" action alongside the default browser OCR.
   */
  public async ocrConfigRequest<T>(path: string): Promise<T> {
    return this.assistantConfigRequest<T>(path)
  }

  /**
   * Authenticated JSON POST to the server-side OCR endpoint (/v1/ocr/recognize).
   *
   * PRIVACY: this uploads DECRYPTED PDF page images to the server, which LEAVES
   * end-to-end encryption for that request — the server (and anyone controlling
   * it) can read that content, exactly like the AI proxy. Only ever called after
   * the user explicitly chooses "Run OCR on server" with the warning shown. The
   * default browser OCR path never sends anything off the device.
   */
  public async ocrRecognizeRequest<T>(
    path: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<{ status: number; ok: boolean; data: T }> {
    return this.serverJsonRequest<T>(path, body, signal)
  }

  /** Socket-first authenticated reads for Assistant configuration, models and usage. */
  public async assistantConfigRequest<T>(path: string): Promise<T> {
    const overSocket = await this.controlPlaneRpc<T>('GET', path)
    if (overSocket) {
      if (!overSocket.ok) {
        throw new AssistantConfigHttpError(
          overSocket.status,
          assistantJsonHttpError(overSocket.status, overSocket.data, 'proxy'),
        )
      }
      return overSocket.data
    }
    const host = this.getHost.execute().getValue()
    const session = (this.sessions as unknown as { getSession?: () => unknown }).getSession?.()
    const accessToken = extractAccessToken(session)
    const url = `${host.replace(/\/$/, '')}${path}`

    const response = await fetchWithServerAvailability(this.serverAvailabilityAlert, url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
    })

    if (!response.ok) {
      throw new AssistantConfigHttpError(response.status, await assistantHttpError(response, 'proxy'))
    }

    return (await response.json()) as T
  }

  /**
   * Authenticated JSON POST helper for server-mediated integrations (e.g. the
   * optional "Publish note to GitHub" feature). Sends the access token as a
   * Bearer header, like {@link assistantStreamRequest}, and returns the parsed
   * JSON response plus the HTTP status so callers can map errors.
   *
   * NOTE: the caller is responsible for the privacy disclosure — this can carry
   * decrypted note content and a GitHub PAT to the server.
   */
  /**
   * Standard Red Notes: carry the control-plane JSON helpers over the
   * authenticated websocket RPC lane (`API_RPC`) when the socket is up, and
   * return undefined to mean "use HTTP" when it is not.
   *
   * HTTP stays the fallback by design. An `AuthenticatedRpcError` is only
   * swallowed when `safeToFallback` proves no request bytes crossed the socket;
   * an ambiguous or post-send failure is rethrown rather than silently replayed
   * over HTTP, which for a POST could apply the same mutation twice.
   *
   * The socket handshake is excluded explicitly: `/v1/sockets/...` is what
   * *establishes* this transport, so routing it through the transport would be
   * circular. The gateway allows reviewed read-only item paths on this lane.
   * Durable item synchronization uses `SYNC_ITEMS` to preserve command identity.
   */
  private async controlPlaneRpc<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<{ status: number; ok: boolean; data: T } | undefined> {
    const transport = this._webSocketSyncTransport
    if (!transport || path.startsWith('/v1/sockets/')) {
      return undefined
    }

    const hasBody = body !== undefined
    try {
      const response = await transport.openAuthenticatedRpcStream({
        // Each reviewed mutation gets its own identity; uncertain settings or
        // Assistant operations are never replayed over HTTP.
        ...(method !== 'GET' &&
        (isSettingsRpcRequest(method, path, body) ||
          (method === 'POST' &&
            /^(?:\/v1\/assistant\/chats\/run-lease\/(?:acquire|renew|release)|\/v1\/web\/(?:search|fetch)|\/v1\/assistant\/subscription\/(?:start|complete|unpair|unpair-all))$/.test(
              path.split('?')[0],
            )))
          ? { idempotencyKey: crypto.randomUUID() }
          : {}),
        method,
        path,
        headers: {
          accept: 'application/json',
          ...(hasBody ? { 'content-type': 'application/json' } : {}),
        },
        ...(hasBody ? { body } : {}),
        signal,
      })

      /**
       * DEFENCE IN DEPTH, NOT THE REPAIR. This degradation keeps a control-plane
       * read working when the lane's credential is rejected; it does not make
       * the lane able to authenticate, and a lane that always lands here is
       * broken and must be fixed where it is broken.
       *
       * The known cause is that `SyncTicketIdentity` carries only an optional
       * `authorization` string and no cookies. A cookie-based session has
       * exactly one authentication route and it needs the request cookies, so
       * the sync, files and API_RPC lanes — none of which carry them — cannot
       * authenticate such a session at all, from the very first command. That
       * fix lives in the ticket identity and its three callers, not here.
       *
       * A header-based session degrades more slowly into the same place: the
       * socket replays the `Authorization` header captured when it was
       * TICKETED (`SyncWebSocketController.ticket` stores the raw header in the
       * ticket identity; `LoopbackSyncApiRpcAdapter` sets it verbatim on the
       * loopback request), while the worker is keyed on a scope that
       * `deriveOpaqueSyncSessionScope` deliberately keeps "stable when only
       * token secret material rotates". So a token rotation does not recycle
       * the socket and the lane then presents a dead token for the life of that
       * connection: 498 `expired-access-token` while auth's cooldown window
       * holds (120 s by default), then a flat 401 `invalid-auth`. HTTP reads
       * the live token per call and keeps working throughout, which is why note
       * syncing stayed healthy while every admin control-plane read answered
       * 401.
       *
       * Either way a 401/498 here is a statement about THIS LANE's credential,
       * not about the caller's session, so retry over HTTP. A caller who is
       * genuinely unauthenticated gets the same status back from the HTTP leg,
       * so this cannot mask a real auth failure — and no other status is
       * retried, so a healthy lane is never second-guessed.
       *
       * Only GET is eligible for this authentication fallback. Reviewed
       * settings and Assistant mutations carry idempotency identities, and a
       * returned/uncertain mutation is never sent a second time over HTTP.
       */
      this.serverAvailabilityAlert?.observeStatus(response.status)
      if (method === 'GET' && (response.status === 401 || response.status === 498)) {
        // Counted INSIDE the branch that discards the socket's answer, so the
        // counter cannot drift from the degradation it claims to measure. The
        // optional call is not defensive style: a diagnostic counter must never be
        // able to throw inside a control-plane read, and this helper is driven off
        // the prototype against hand-built transport doubles in its own tests.
        transport.recordControlPlaneRejection?.(response.status)
        return undefined
      }

      return {
        status: response.status,
        ok: response.status >= 200 && response.status < 300,
        data: (response.body ?? {}) as T,
      }
    } catch (error) {
      if (error instanceof AuthenticatedRpcError && error.safeToFallback) {
        return undefined
      }
      throw error
    }
  }

  public async serverJsonRequest<T>(
    path: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<{ status: number; ok: boolean; data: T }> {
    const overSocket = await this.controlPlaneRpc<T>('POST', path, body, signal)
    if (overSocket) {
      return overSocket
    }

    const host = this.getHost.execute().getValue()
    const session = (this.sessions as unknown as { getSession?: () => unknown }).getSession?.()
    const accessToken = extractAccessToken(session)
    const url = `${host.replace(/\/$/, '')}${path}`

    const response = await fetchWithServerAvailability(this.serverAvailabilityAlert, url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(path === '/v1/sockets/sync/ticket'
          ? { 'X-Application-Version': `${Environment[this.environment]}-${this.version}` }
          : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(body),
      signal,
    })

    let data: T
    try {
      data = (await response.json()) as T
    } catch {
      data = {} as T
    }

    return { status: response.status, ok: response.ok, data }
  }

  /**
   * Standard Red Notes: authenticated JSON request that DELIBERATELY never uses
   * the websocket RPC lane.
   *
   * The `/v1/sockets/*` family is refused on that lane by design — routing the
   * socket handshake through the transport it establishes is circular (see
   * `LoopbackSyncApiRpcAdapter`'s forbidden families). The refusal arrives as a
   * server ERROR frame, which is `safeToFallback: false`, so the ordinary helpers
   * THROW rather than retrying over HTTP. That is correct for real callers: the
   * transport only negotiates before a socket exists, so it never meets the
   * refusal.
   *
   * The admin Diagnostics probes are the exception. They exercise the handshake
   * endpoints ON PURPOSE, and can run while a socket is live — through the normal
   * helpers they would throw and be reported as a failed capability check exactly
   * when the deployment is healthiest. Diagnostics that lie when everything works
   * are worse than none, so these go straight to HTTP.
   */
  public async httpOnlyJsonRequest<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<{ status: number; ok: boolean; data: T }> {
    const host = this.getHost.execute().getValue()
    const session = (this.sessions as unknown as { getSession?: () => unknown }).getSession?.()
    const accessToken = extractAccessToken(session)
    const url = `${host.replace(/\/$/, '')}${path}`
    const hasBody = body !== undefined

    // Optional diagnostics may be unavailable even while sync is healthy.
    const availability = path.startsWith('/v1/client-health/') ? undefined : this.serverAvailabilityAlert
    const response = await fetchWithServerAvailability(availability, url, {
      method,
      headers: {
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      ...(hasBody ? { body: JSON.stringify(body) } : {}),
      signal,
    })

    let data: T
    try {
      data = (await response.json()) as T
    } catch {
      data = {} as T
    }

    return { status: response.status, ok: response.ok, data }
  }

  /**
   * Authenticated JSON mutation helper for the small set of server control-plane
   * endpoints whose REST contract requires PUT or DELETE. Keeping the method
   * allow-list here prevents a caller-controlled verb while preserving the same
   * authentication and non-JSON-response handling as {@link serverJsonRequest}.
   */
  public async serverJsonRequestWithMethod<T>(
    path: string,
    method: 'PUT' | 'DELETE',
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<{ status: number; ok: boolean; data: T }> {
    const overSocket = await this.controlPlaneRpc<T>(method, path, body, signal)
    if (overSocket) {
      return overSocket
    }

    const host = this.getHost.execute().getValue()
    const session = (this.sessions as unknown as { getSession?: () => unknown }).getSession?.()
    const accessToken = extractAccessToken(session)
    const url = `${host.replace(/\/$/, '')}${path}`
    const hasBody = body !== undefined

    const response = await fetchWithServerAvailability(this.serverAvailabilityAlert, url, {
      method,
      headers: {
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      ...(hasBody ? { body: JSON.stringify(body) } : {}),
      signal,
    })

    let data: T
    try {
      data = (await response.json()) as T
    } catch {
      data = {} as T
    }

    return { status: response.status, ok: response.ok, data }
  }

  /**
   * Authenticated JSON GET variant of {@link serverJsonRequest}. Unlike
   * {@link assistantConfigRequest} it returns the HTTP status alongside the
   * parsed body, so callers can distinguish "endpoint absent" (404 — e.g. a
   * server that has not deployed the feature yet) from an actual payload and
   * degrade gracefully instead of throwing on a non-JSON error page.
   */
  /**
   * {@link serverGetJsonRequest}, plus WHICH LANE CARRIED THE READ.
   *
   * The same two steps in the same order — the socket's control-plane lane when
   * it will take the request, plain HTTP otherwise — with the answer to "which"
   * returned instead of discarded. It exists for the diagnostics pane, whose
   * control-plane check used to report the lane by INFERENCE ("API_RPC is
   * negotiated, so the socket carries it"): true of a healthy socket, and exactly
   * wrong for the stranded one that check is there to catch, where the lane
   * refuses the read and HTTP quietly serves it.
   */
  public async serverGetJsonRequestObservingLane<T>(
    path: string,
    signal?: AbortSignal,
  ): Promise<{ status: number; ok: boolean; data: T; carriedBy: 'socket' | 'http' }> {
    const overSocket = await this.controlPlaneRpc<T>('GET', path, undefined, signal)
    if (overSocket) {
      return { ...overSocket, carriedBy: 'socket' }
    }

    return { ...(await this.httpOnlyJsonRequest<T>('GET', path, undefined, signal)), carriedBy: 'http' }
  }

  public async serverGetJsonRequest<T>(
    path: string,
    signal?: AbortSignal,
  ): Promise<{ status: number; ok: boolean; data: T }> {
    const overSocket = await this.controlPlaneRpc<T>('GET', path, undefined, signal)
    if (overSocket) {
      return overSocket
    }

    const host = this.getHost.execute().getValue()
    const session = (this.sessions as unknown as { getSession?: () => unknown }).getSession?.()
    const accessToken = extractAccessToken(session)
    const url = `${host.replace(/\/$/, '')}${path}`

    const response = await fetchWithServerAvailability(this.serverAvailabilityAlert, url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      signal,
    })

    let data: T
    try {
      data = (await response.json()) as T
    } catch {
      data = {} as T
    }

    return { status: response.status, ok: response.ok, data }
  }

  /**
   * Read the server-held ChatGPT/Codex subscription pairing status
   * (admin-gated on the server, GET /v1/assistant/subscription/status).
   *
   * The paired OAuth tokens are held server-side and are NEVER returned by the
   * server — this carries only non-secret metadata (paired flag, account label,
   * expiry, whether the env-token fallback is in use, whether re-pairing is
   * needed). Returns `paired: false` on any error so the UI degrades gracefully.
   */
  public async assistantSubscriptionStatus(subscriptionId = 'default'): Promise<AssistantSubscriptionStatus> {
    try {
      const result = await this.assistantConfigRequest<AssistantSubscriptionStatus>(
        `/v1/assistant/subscription/status?subscriptionId=${encodeURIComponent(subscriptionId)}`,
      )
      if (result.subscriptionId !== subscriptionId) {
        return {
          paired: false,
          subscriptionId,
          reason: 'The server returned pairing status for a different subscription id.',
        }
      }
      return result
    } catch {
      return { paired: false, subscriptionId, reason: 'Could not load pairing status from the server.' }
    }
  }

  /**
   * Begin a ChatGPT/Codex subscription pairing (admin-gated,
   * POST /v1/assistant/subscription/start). The server generates the PKCE
   * verifier/challenge/state server-side and returns only the browser
   * `authorizeUrl` (containing the challenge + state) plus the opaque `state`.
   * The PKCE verifier never leaves the server.
   */
  public async assistantSubscriptionStart(subscriptionId = 'default'): Promise<{
    status: number
    ok: boolean
    data: AssistantSubscriptionStart
  }> {
    return this.serverJsonRequest<AssistantSubscriptionStart>('/v1/assistant/subscription/start', { subscriptionId })
  }

  /**
   * Remove exactly one server-held subscription pairing (admin-gated,
   * POST /v1/assistant/subscription/unpair). The id is always explicit; this
   * helper can never clear every pairing accidentally.
   */
  public async assistantSubscriptionUnpair(
    subscriptionId = 'default',
    confirmReferencedProfiles = false,
    legacySubscriptionIdConfirmation?: string,
  ): Promise<{
    status: number
    ok: boolean
    data: { ok?: boolean }
  }> {
    return this.serverJsonRequest<{ ok?: boolean }>('/v1/assistant/subscription/unpair', {
      subscriptionId,
      confirmReferencedProfiles,
      ...(legacySubscriptionIdConfirmation ? { legacySubscriptionIdConfirmation } : {}),
    })
  }

  /**
   * Read the SRN-side metered token usage attributable to subscription-backed
   * (Codex/ChatGPT) proxy calls (admin-gated,
   * GET /v1/assistant/subscription/usage). This is NOT OpenAI's official
   * subscription quota — no such queryable endpoint exists — but the tokens SRN
   * has metered locally, over the same 5h + weekly rolling windows. Returns the
   * HTTP status so the card can distinguish an older server (404) from a payload.
   */
  public async assistantSubscriptionUsage(): Promise<{
    status: number
    ok: boolean
    data: AssistantSubscriptionUsage
  }> {
    return this.serverGetJsonRequest<AssistantSubscriptionUsage>('/v1/assistant/subscription/usage')
  }
}

/**
 * Non-secret status for the ChatGPT/Codex subscription pairing. Mirrors the
 * frozen /v1/assistant/subscription/status contract — it NEVER carries a token.
 */
export type AssistantSubscriptionStatus = {
  deviceOnly?: boolean
  paired: boolean
  subscriptionId?: string
  legacyInvalidId?: boolean
  storeUnreadable?: boolean
  mode?: string
  accountId?: string
  accountLabel?: string
  expiresAt?: number | string
  usingEnvFallback?: boolean
  needsRepair?: boolean
  needsRepairReason?: 'refresh-token-missing' | 'refresh-token-rejected'
  refreshRetryAt?: number
  refreshFailureCode?: 'network' | 'rate-limited' | 'provider-unavailable' | 'provider-error'
  referencedByProfiles?: { id: string; name: string }[]
  profileReferencesKnown?: boolean
  reason?: string
}

/** Response of POST /v1/assistant/subscription/start. */
export type AssistantSubscriptionStart = {
  authorizeUrl?: string
  state?: string
  subscriptionId?: string
}

/** One rolling window of SRN-metered subscription token usage. */
export type AssistantSubscriptionUsageWindow = {
  usedTokens: number
  limitTokens: number
  resetsAt: string
  unavailable?: boolean
}

/**
 * SRN-side (NOT official OpenAI) metered token usage for subscription-backed
 * calls. Response of GET /v1/assistant/subscription/usage.
 */
export type AssistantSubscriptionUsage = {
  source?: string
  subscriptionMode?: boolean
  tokens?: {
    fiveHour: AssistantSubscriptionUsageWindow
    weekly: AssistantSubscriptionUsageWindow
  }
}

function extractAccessToken(session: unknown): string | undefined {
  if (!session || typeof session !== 'object') {
    return undefined
  }
  const accessToken = (session as { accessToken?: unknown }).accessToken
  if (typeof accessToken === 'string') {
    return accessToken
  }
  if (
    accessToken &&
    typeof accessToken === 'object' &&
    typeof (accessToken as { value?: unknown }).value === 'string'
  ) {
    return (accessToken as { value: string }).value
  }
  return undefined
}

let assistantAttemptCounter = 0

function createAssistantAttemptId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `assistant-${globalThis.crypto.randomUUID()}`
  }
  const bytes = new Uint8Array(16)
  globalThis.crypto?.getRandomValues?.(bytes)
  assistantAttemptCounter += 1
  return `assistant-${[...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')}-${assistantAttemptCounter}`
}

function assistantRpcResponseBody(stream: ReadableStream<Uint8Array> | undefined, body: unknown): BodyInit | null {
  if (stream) {
    return stream
  }
  if (body === undefined || body === null) {
    return null
  }
  return typeof body === 'string' ? body : JSON.stringify(body)
}

const SYNC_DEVICE_ID_STORAGE_KEY = 'standardnotes.sync-device-id.v1'
const SYNC_DEVICE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u

function getOrCreateSyncDeviceId(applicationIdentifier: string): string {
  try {
    const stored = globalThis.localStorage?.getItem(SYNC_DEVICE_ID_STORAGE_KEY)
    if (stored && SYNC_DEVICE_ID_PATTERN.test(stored)) {
      return stored
    }
  } catch {
    // A deterministic per-workspace fallback below still coordinates tabs.
  }

  let hash = 0x811c9dc5
  for (let index = 0; index < applicationIdentifier.length; index++) {
    hash ^= applicationIdentifier.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  const deviceId = `web-${(hash >>> 0).toString(16).padStart(8, '0')}`
  try {
    globalThis.localStorage?.setItem(SYNC_DEVICE_ID_STORAGE_KEY, deviceId)
  } catch {
    // Private/locked storage: the deterministic id remains stable across tabs.
  }
  return deviceId
}
