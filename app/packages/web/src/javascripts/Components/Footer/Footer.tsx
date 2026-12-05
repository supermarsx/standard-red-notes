import Spinner from '@/Components/Spinner/Spinner'
import { isStaticDemo } from '@/Application/StaticDemo'
import { WebApplication } from '@/Application/WebApplication'
import { WebApplicationGroup } from '@/Application/WebApplicationGroup'
import { AbstractComponent } from '@/Components/Abstract/PureComponent'
import { destroyAllObjectProperties, preventRefreshing } from '@/Utils'
import {
  ApplicationEvent,
  ApplicationDescriptor,
  WebAppEvent,
  StatusServiceEvent,
  HttpErrorResponseBody,
  getErrorMessageFromErrorResponseBody,
} from '@standardnotes/snjs'
import {
  STRING_NEW_UPDATE_READY,
  STRING_CONFIRM_APP_QUIT_DURING_UPGRADE,
  STRING_UPGRADE_ACCOUNT_CONFIRM_TEXT,
  STRING_UPGRADE_ACCOUNT_CONFIRM_TITLE,
  STRING_UPGRADE_ACCOUNT_CONFIRM_BUTTON,
} from '@/Constants/Strings'
import { alertDialog, confirmDialog } from '@standardnotes/ui-services'
import Icon from '@/Components/Icon/Icon'
import SyncResolutionMenu from '@/Components/SyncResolutionMenu/SyncResolutionMenu'
import { Fragment } from 'react'
import { Translation } from 'react-i18next'
import { AccountMenuPane } from '../AccountMenu/AccountMenuPane'
import { EditorEventSource } from '@/Types/EditorEventSource'
import QuickSettingsButton from './QuickSettingsButton'
import AccountMenuButton from './AccountMenuButton'
import StyledTooltip from '../StyledTooltip/StyledTooltip'
import AssistantButton from './AssistantButton'
import ConstellationButton from './ConstellationButton'
import PreferencesButton from './PreferencesButton'
import VaultSelectionButton from './VaultSelectionButton'
import ConnectionStatusIndicator from './ConnectionStatus'
import PanelToggleButtons from './PanelToggleButtons'
import NoteStats from './NoteStats'
import NotesFolderCounter from './NotesFolderCounter'
import AssistantUsage from './AssistantUsage'
import { ToastType, addToast, updateToast, dismissToast } from '@standardnotes/toast'
import { achievements, METRICS } from '@/Achievements'
import { getManualSyncModeEnabled, subscribeManualSyncMode } from '@/Utils/ManualSyncSetting'

type Props = {
  application: WebApplication
  applicationGroup: WebApplicationGroup
}

type State = {
  outOfSync: boolean
  dataUpgradeAvailable: boolean
  hasPasscode: boolean
  descriptors: ApplicationDescriptor[]
  showBetaWarning: boolean
  showSyncResolution: boolean
  newUpdateAvailable: boolean
  offline: boolean
  hasError: boolean
  arbitraryStatusMessage?: string
  failedSyncError?: string
  manualSyncMode: boolean
  syncingNow: boolean
}

class Footer extends AbstractComponent<Props, State> {
  public user?: unknown
  private didCheckForOffline = false
  private completedInitialSync = false
  private showingDownloadStatus = false
  private syncStatusMessage?: string
  private downloadCompletionTimeout?: ReturnType<typeof setTimeout>
  private loadingToastId?: string
  private localDataLoadStartedAt?: number
  private static readonly LOADING_TOAST_ID = 'database-load-progress'
  private static readonly LOADING_TOAST_MIN_ITEMS = 300
  private static readonly LOADING_TOAST_MIN_DURATION_MS = 400
  private webEventListenerDestroyer: () => void
  private removeStatusObserver!: () => void
  private removeManualSyncObserver?: () => void

  constructor(props: Props) {
    super(props, props.application)
    this.state = {
      hasError: false,
      offline: true,
      outOfSync: false,
      dataUpgradeAvailable: false,
      hasPasscode: false,
      descriptors: props.applicationGroup.getDescriptors(),
      showBetaWarning: false,
      showSyncResolution: false,
      newUpdateAvailable: false,
      manualSyncMode: getManualSyncModeEnabled(),
      syncingNow: false,
    }

    this.removeManualSyncObserver = subscribeManualSyncMode(() => {
      this.setState({ manualSyncMode: getManualSyncModeEnabled() })
    })

    this.webEventListenerDestroyer = props.application.addWebEventObserver((event, data) => {
      const statusService = this.application.status

      switch (event) {
        case WebAppEvent.NewUpdateAvailable:
          this.onNewUpdateAvailable()
          break
        case WebAppEvent.EditorDidFocus:
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          if ((data as any).eventSource === EditorEventSource.UserInteraction) {
            this.closeAccountMenu()
          }
          break
        case WebAppEvent.BeganBackupDownload:
          statusService.setMessage('Saving local backup…')
          break
        case WebAppEvent.EndedBackupDownload: {
          const successMessage = 'Successfully saved backup.'
          const errorMessage = 'Unable to save local backup.'
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          statusService.setMessage((data as any).success ? successMessage : errorMessage)

          const twoSeconds = 2000
          setTimeout(() => {
            if (statusService.message === successMessage || statusService.message === errorMessage) {
              statusService.setMessage('')
            }
          }, twoSeconds)
          break
        }
      }
    })
  }

  override deinit() {
    this.dismissLoadingToast()
    clearTimeout(this.downloadCompletionTimeout)

    this.removeStatusObserver()
    ;(this.removeStatusObserver as unknown) = undefined

    this.webEventListenerDestroyer()
    ;(this.webEventListenerDestroyer as unknown) = undefined

    if (this.removeManualSyncObserver) {
      this.removeManualSyncObserver()
      this.removeManualSyncObserver = undefined
    }

    super.deinit()

    destroyAllObjectProperties(this)
  }

  override componentDidMount(): void {
    super.componentDidMount()

    this.removeStatusObserver = this.application.status.addEventObserver((event, message) => {
      if (event !== StatusServiceEvent.MessageChanged) {
        return
      }
      if (message !== this.state.arbitraryStatusMessage) {
        this.setState({ arbitraryStatusMessage: message })
      }
    })
  }

  reloadUpgradeStatus() {
    this.application
      .checkForSecurityUpdate()
      .then((available) => {
        this.setState({
          dataUpgradeAvailable: available,
        })
      })
      .catch(console.error)
  }

  override async onAppLaunch() {
    super.onAppLaunch().catch(console.error)
    this.reloadPasscodeStatus().catch(console.error)
    this.reloadUser()
    this.reloadUpgradeStatus()
    this.updateOfflineStatus()
    this.findErrors()
  }

  reloadUser() {
    this.user = this.application.sessions.getUser()
  }

  async reloadPasscodeStatus() {
    const hasPasscode = this.application.hasPasscode()
    this.setState({
      hasPasscode: hasPasscode,
    })
  }

  override async onAppKeyChange() {
    super.onAppKeyChange().catch(console.error)
    this.reloadPasscodeStatus().catch(console.error)
  }

  override onAppEvent(eventName: ApplicationEvent, data?: unknown) {
    switch (eventName) {
      case ApplicationEvent.KeyStatusChanged:
        this.reloadUpgradeStatus()
        break
      case ApplicationEvent.EnteredOutOfSync:
        this.setState({
          outOfSync: true,
        })
        break
      case ApplicationEvent.ExitedOutOfSync:
        this.setState({
          outOfSync: false,
        })
        break
      case ApplicationEvent.CompletedFullSync:
        if (!this.completedInitialSync) {
          this.publishSyncMessage('')
          this.completedInitialSync = true
        }
        if (!this.didCheckForOffline) {
          this.didCheckForOffline = true
          if (this.state.offline && this.application.items.getNoteCount() === 0) {
            this.application.accountMenuController.setShow(true)
          }
        }
        this.findErrors()
        this.updateOfflineStatus()
        this.setState({
          failedSyncError: undefined,
        })
        break
      case ApplicationEvent.SyncStatusChanged:
      case ApplicationEvent.HighLatencySync:
        this.updateSyncStatus()
        break
      case ApplicationEvent.FailedSync:
        this.updateSyncStatus()
        this.findErrors()
        this.updateOfflineStatus()
        this.setState({
          failedSyncError: getErrorMessageFromErrorResponseBody(
            data as HttpErrorResponseBody,
            'Sync error. Please try again later.',
          ),
        })
        break
      case ApplicationEvent.LocalDataIncrementalLoad:
      case ApplicationEvent.LocalDataLoaded:
        this.updateLocalDataStatus()
        break
      case ApplicationEvent.SignedIn:
      case ApplicationEvent.SignedOut:
        this.reloadUser()
        break
      case ApplicationEvent.WillSync:
        if (!this.completedInitialSync) {
          this.publishSyncMessage('Syncing…')
        }
        break
    }
  }

  /** Routine saves stay quiet and must not erase backup or other footer messages. */
  private publishSyncMessage(message: string): void {
    const status = this.application.status
    if (!message) {
      const previous = this.syncStatusMessage
      this.syncStatusMessage = undefined
      if (previous && status.message === previous) {
        status.setMessage('')
      }
      return
    }
    this.syncStatusMessage = message
    if (status.message !== message) {
      status.setMessage(message)
    }
  }

  updateSyncStatus() {
    const syncStatus = this.application.sync.getSyncStatus()
    const stats = syncStatus.getStats()
    if (syncStatus.hasError()) {
      this.publishSyncMessage('Unable to Sync')
    } else if (stats.downloadCount > 20) {
      const text = `Downloading ${stats.downloadCount} items. Keep app open.`
      this.publishSyncMessage(text)
      this.showingDownloadStatus = true
    } else if (this.showingDownloadStatus) {
      this.showingDownloadStatus = false
      this.publishSyncMessage('Download Complete.')
      clearTimeout(this.downloadCompletionTimeout)
      this.downloadCompletionTimeout = setTimeout(() => {
        this.downloadCompletionTimeout = undefined
        if (this.syncStatusMessage === 'Download Complete.') {
          this.publishSyncMessage('')
        }
      }, 2000)
    } else if (stats.uploadTotalCount > 20) {
      const completionPercentage =
        stats.uploadCompletionCount === 0 ? 0 : stats.uploadCompletionCount / stats.uploadTotalCount

      const stringPercentage = completionPercentage.toLocaleString(undefined, {
        style: 'percent',
      })

      this.publishSyncMessage(`Syncing ${stats.uploadTotalCount} items (${stringPercentage} complete)`)
    } else if (syncStatus.syncInProgress && syncStatus.secondsSinceSyncStart >= 5) {
      this.publishSyncMessage('Syncing… Taking longer than usual.')
    } else {
      this.publishSyncMessage('')
    }
  }

  updateLocalDataStatus() {
    const statusManager = this.application.status
    const syncStatus = this.application.sync.getSyncStatus()
    const stats = syncStatus.getStats()
    const encryption = this.application.isEncryptionAvailable()
    if (stats.localDataDone) {
      statusManager.setMessage('')
      this.dismissLoadingToast()
      return
    }
    const notesString = `${stats.localDataCurrent}/${stats.localDataTotal} items...`
    const loadingStatus = encryption ? `Decrypting ${notesString}` : `Loading ${notesString}`
    statusManager.setMessage(loadingStatus)
    this.updateLoadingToast(stats.localDataCurrent, stats.localDataTotal, encryption)
  }

  /**
   * Surfaces cold database-load progress as a single, in-place-updating toast so users can
   * see a large vault loading. Suppressed for trivially small/fast loads to avoid a flash.
   */
  private updateLoadingToast(current: number, total: number, encryption: boolean) {
    if (this.localDataLoadStartedAt === undefined) {
      this.localDataLoadStartedAt = Date.now()
    }

    const elapsedMs = Date.now() - this.localDataLoadStartedAt
    const shouldShow = total >= Footer.LOADING_TOAST_MIN_ITEMS && elapsedMs >= Footer.LOADING_TOAST_MIN_DURATION_MS

    if (!shouldShow && this.loadingToastId === undefined) {
      return
    }

    const verb = encryption ? 'Decrypting' : 'Loading'
    const message = `${verb} notes… (${current.toLocaleString()} / ${total.toLocaleString()})`
    const progress = total > 0 ? Math.min(100, Math.floor((current / total) * 100)) : 0

    if (this.loadingToastId === undefined) {
      this.loadingToastId = addToast({
        id: Footer.LOADING_TOAST_ID,
        type: ToastType.Progress,
        message,
        progress,
        pauseOnWindowBlur: false,
      })
    } else {
      updateToast(this.loadingToastId, { message, progress })
    }
  }

  private dismissLoadingToast() {
    this.localDataLoadStartedAt = undefined
    if (this.loadingToastId !== undefined) {
      dismissToast(this.loadingToastId)
      this.loadingToastId = undefined
    }
  }

  updateOfflineStatus() {
    this.setState({
      offline: this.application.sessions.isSignedOut(),
    })
  }

  findErrors() {
    this.setState({
      hasError: this.application.sync.getSyncStatus().hasError(),
    })
  }

  securityUpdateClickHandler = async () => {
    if (
      await confirmDialog({
        title: STRING_UPGRADE_ACCOUNT_CONFIRM_TITLE(),
        text: STRING_UPGRADE_ACCOUNT_CONFIRM_TEXT(),
        confirmButtonText: STRING_UPGRADE_ACCOUNT_CONFIRM_BUTTON(),
      })
    ) {
      preventRefreshing(STRING_CONFIRM_APP_QUIT_DURING_UPGRADE(), async () => {
        await this.application.upgradeProtocolVersion()
      }).catch(console.error)
    }
  }

  accountMenuClickHandler = () => {
    this.application.accountMenuController.toggleShow()
  }

  syncResolutionClickHandler = () => {
    this.setState({
      showSyncResolution: !this.state.showSyncResolution,
    })
  }

  closeAccountMenu = () => {
    this.application.accountMenuController.setShow(false)
    this.application.accountMenuController.setCurrentPane(AccountMenuPane.GeneralMenu)
  }

  lockClickHandler = () => {
    this.application.lock().catch(console.error)
  }

  // Explicit user-initiated sync from the footer affordance (shown in manual sync mode).
  syncNowClickHandler = async () => {
    if (this.state.syncingNow) {
      return
    }
    this.setState({ syncingNow: true })
    achievements.increment(METRICS.manualSyncTotal)
    try {
      await this.application.sync.sync({ isUserInitiated: true })
      addToast({ type: ToastType.Success, message: 'Sync complete.' })
    } catch (error) {
      console.error('Manual sync failed', error)
      addToast({ type: ToastType.Error, message: 'Sync failed. Check your connection and try again.' })
    } finally {
      this.setState({ syncingNow: false })
    }
  }

  onNewUpdateAvailable = () => {
    this.setState({
      newUpdateAvailable: true,
    })
  }

  newUpdateClickHandler = () => {
    this.setState({
      newUpdateAvailable: false,
    })
    this.application.alerts.alert(STRING_NEW_UPDATE_READY).catch(console.error)
  }

  betaMessageClickHandler = () => {
    alertDialog({
      title: 'You are using a beta version of the app',
      text: 'If you wish to go back to a stable version, make sure to sign out ' + 'of this beta app first.',
    }).catch(console.error)
  }

  clickOutsideAccountMenu = () => {
    this.application.accountMenuController.closeAccountMenu()
  }

  openPreferences = (openWhatsNew: boolean) => {
    if (openWhatsNew) {
      this.application.preferencesController.setCurrentPane('whats-new')
    }
    this.application.preferencesController.openPreferences()
  }

  override render() {
    return (
      <div className="sn-component">
        <footer
          id="footer-bar"
          className="z-footer-bar border-border bg-contrast text-text hidden h-8 w-full items-center justify-between border-t px-3 select-none md:flex"
        >
          <div className="left flex h-full flex-shrink-0">
            <div className="sk-app-bar-item z-footer-bar-item relative ml-0 select-none">
              {isStaticDemo ? (
                <span className="flex h-full items-center text-sm font-semibold">Local demo</span>
              ) : (
                <AccountMenuButton
                  hasError={this.state.hasError}
                  controller={this.application.accountMenuController}
                  mainApplicationGroup={this.props.applicationGroup}
                  onClickOutside={this.clickOutsideAccountMenu}
                  toggleMenu={this.accountMenuClickHandler}
                  user={this.user}
                />
              )}
            </div>

            <div className="z-footer-bar-item relative select-none">
              <PreferencesButton openPreferences={this.openPreferences} />
            </div>

            <div className="z-footer-bar-item relative select-none">
              <QuickSettingsButton application={this.application} />
            </div>

            <div className="z-footer-bar-item relative select-none">
              {!isStaticDemo && <AssistantButton application={this.application} />}
            </div>

            <div className="z-footer-bar-item relative select-none">
              <ConstellationButton application={this.application} />
            </div>

            <div className="z-footer-bar-item relative ml-1.5 select-none">
              {!isStaticDemo && <VaultSelectionButton />}
            </div>
            {/*
              Standard Red Notes: the topics/notes panel collapse-expand toggles.
              They live here rather than in the panel top bars so that no chrome
              sits above the note the user is reading; the footer is part of the
              layout flow, so these can never overlay content.
            */}
            <div className="z-footer-bar-item border-border relative ml-3 flex items-center border-l border-solid pl-3 select-none">
              <PanelToggleButtons />
            </div>
            {this.state.showBetaWarning && (
              <Fragment>
                <div className="z-footer-bar-item border-border relative ml-3 flex items-center border-l border-solid pl-3 select-none">
                  <a onClick={this.betaMessageClickHandler} className="no-decoration title text-xs font-bold">
                    You are using a beta version of the app
                  </a>
                </div>
              </Fragment>
            )}
          </div>
          <div className="center max-h-full min-w-0 flex-1 overflow-hidden px-4">
            {this.state.arbitraryStatusMessage && (
              <div className="z-footer-bar-item text-neutral relative max-h-full items-center overflow-hidden text-xs font-bold text-ellipsis whitespace-nowrap select-none">
                {this.state.arbitraryStatusMessage}
              </div>
            )}
          </div>
          <div className="right flex h-full flex-shrink-0">
            {/*
              Standard Red Notes: total notes/folders counter. Shown from md+
              (whenever the footer is visible); it's compact enough not to crowd
              tablet widths the way the verbose note-stats chip would.
            */}
            <div className="z-footer-bar-item relative mr-3 flex flex-shrink-0 items-center select-none">
              <NotesFolderCounter application={this.application} />
            </div>
            {/*
              The footer itself is hidden below md (768px). To avoid crowding the
              footer on tablet widths (768–1023px), the verbose note-stats chip is
              only shown on lg+ where there is room; the connection-status dot stays
              visible at all footer widths.
            */}
            <div className="z-footer-bar-item relative mr-3 hidden flex-shrink-0 items-center select-none lg:flex">
              <NoteStats application={this.application} />
            </div>
            {/*
              AI-usage chip: session token consumption and, when the server proxy
              enforces a daily request cap, used/limit with a near-limit warning
              color. Self-hides when AI hasn't been used and no cap is configured.
              Like NoteStats it is lg+ only to avoid crowding tablet footer widths.
            */}
            <div className="z-footer-bar-item relative mr-3 hidden flex-shrink-0 items-center select-none lg:flex">
              {!isStaticDemo && <AssistantUsage application={this.application} />}
            </div>
            {this.state.manualSyncMode && (
              <div className="z-footer-bar-item relative mr-3 flex flex-shrink-0 items-center select-none">
                <StyledTooltip label="Manual sync is on — your changes only reach your account when you sync">
                  <button
                    onClick={this.syncNowClickHandler}
                    disabled={this.state.syncingNow}
                    className="text-warning hover:bg-contrast flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-bold disabled:opacity-60"
                    aria-label="Sync now (manual sync mode is on)"
                  >
                    {this.state.syncingNow ? <Spinner className="h-4 w-4" /> : <Icon type="sync" size="small" />}
                    {this.state.syncingNow ? 'Syncing…' : 'Sync now'}
                  </button>
                </StyledTooltip>
              </div>
            )}
            <div className="z-footer-bar-item relative mr-3 flex flex-shrink-0 items-center select-none">
              <ConnectionStatusIndicator application={this.application} />
            </div>
            {this.state.failedSyncError && (
              <div
                title={`Sync error: ${this.state.failedSyncError}`}
                className="z-footer-bar-item text-neutral relative flex max-w-[40vw] items-center overflow-hidden text-xs font-bold text-ellipsis whitespace-nowrap select-none"
              >
                Sync error: {this.state.failedSyncError}
              </div>
            )}
            {this.state.dataUpgradeAvailable && (
              <div
                onClick={this.securityUpdateClickHandler}
                className="z-footer-bar-item text-success relative flex items-center text-xs font-bold select-none"
              >
                Encryption upgrade available.
              </div>
            )}
            {this.state.newUpdateAvailable && (
              <div
                onClick={this.newUpdateClickHandler}
                className="z-footer-bar-item text-info relative ml-3 flex items-center text-xs font-bold select-none"
              >
                New update available.
              </div>
            )}
            {(this.state.outOfSync || this.state.showSyncResolution) && (
              <div className="z-footer-bar-item relative ml-3 flex flex-shrink-0 items-center select-none">
                {this.state.outOfSync && (
                  <button
                    type="button"
                    onClick={this.syncResolutionClickHandler}
                    className="text-warning text-xs font-bold"
                  >
                    <Translation ns="notes">{(t) => t('potentiallyOutOfSync')}</Translation>
                  </button>
                )}
                {this.state.showSyncResolution && <SyncResolutionMenu close={this.syncResolutionClickHandler} />}
              </div>
            )}
            {this.state.offline && (
              <div className="z-footer-bar-item relative ml-3 flex flex-shrink-0 items-center text-xs font-bold select-none">
                Offline
              </div>
            )}
            {this.state.hasPasscode && (
              <StyledTooltip label="Lock application">
                <div
                  id="lock-item"
                  onClick={this.lockClickHandler}
                  title="Locks application and wipes unencrypted data from memory."
                  data-localize-tooltip=""
                  className="z-footer-bar-item border-border hover:text-info relative ml-3 flex cursor-pointer items-center border-l border-solid pl-2 select-none"
                >
                  <Icon type="lock-filled" size="custom" className="h-4.5 w-4.5" />
                </div>
              </StyledTooltip>
            )}
          </div>
        </footer>
      </div>
    )
  }
}

export default Footer
