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
} from '@standardrednotes/snjs'
import { alertDialog, confirmDialog } from '@standardrednotes/ui-services'
import Icon from '@/Components/Icon/Icon'
import SyncResolutionMenu from '@/Components/SyncResolutionMenu/SyncResolutionMenu'
import { Translation } from 'react-i18next'
import type { TFunction } from 'i18next'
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
import { ToastType, addToast, updateToast, dismissToast } from '@standardrednotes/toast'
import { achievements, METRICS } from '@/Achievements'
import { getManualSyncModeEnabled, subscribeManualSyncMode } from '@/Utils/ManualSyncSetting'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import i18n from '@/Internationalization/i18n'
import { formatFooterStatus, type FooterStatusCopy } from './footerStatusCopy'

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
  failedSyncError?: { detail?: string }
  manualSyncMode: boolean
  syncingNow: boolean
}

type FooterStatusSource = 'sync' | 'backup' | 'database'
type PublishedFooterStatus = { source: FooterStatusSource; copy: FooterStatusCopy; label: string }

class Footer extends AbstractComponent<Props, State> {
  public user?: unknown
  private didCheckForOffline = false
  private completedInitialSync = false
  private showingDownloadStatus = false
  private publishedStatus?: PublishedFooterStatus
  private downloadCompletionTimeout?: ReturnType<typeof setTimeout>
  private backupCompletionTimeout?: ReturnType<typeof setTimeout>
  private loadingToastId?: string
  private loadingToastCopy?: FooterStatusCopy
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
          clearTimeout(this.backupCompletionTimeout)
          this.publishFooterStatus('backup', { key: 'footerBackupSaving' })
          break
        case WebAppEvent.EndedBackupDownload: {
          const result = data as { success?: boolean } | undefined
          const key = result?.success ? 'footerBackupSaved' : 'footerBackupFailed'
          this.publishFooterStatus('backup', { key })
          clearTimeout(this.backupCompletionTimeout)
          this.backupCompletionTimeout = setTimeout(() => this.clearFooterStatus('backup', key), 2000)
          break
        }
      }
    })
  }

  override deinit() {
    this.dismissLoadingToast()
    clearTimeout(this.downloadCompletionTimeout)
    clearTimeout(this.backupCompletionTimeout)
    i18n.off('languageChanged', this.refreshLocalizedMessages)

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

    const status = this.application.status
    this.removeStatusObserver = status.addEventObserver((event) => {
      if (event !== StatusServiceEvent.MessageChanged) {
        return
      }
      if (status.message !== this.state.arbitraryStatusMessage) {
        this.setState({ arbitraryStatusMessage: status.message })
      }
    })
    if (status.message) {
      this.setState({ arbitraryStatusMessage: status.message })
    }
    i18n.on('languageChanged', this.refreshLocalizedMessages)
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
          this.clearFooterStatus('sync')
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
          failedSyncError: { detail: (data as HttpErrorResponseBody | undefined)?.error?.message },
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
          this.publishFooterStatus('sync', { key: 'footerSyncing' })
        }
        break
    }
  }

  private publishFooterStatus(source: FooterStatusSource, copy: FooterStatusCopy): void {
    const status = this.application.status
    const label = formatFooterStatus(copy)
    this.publishedStatus = { source, copy, label }
    if (status.directMessage !== label) {
      status.setMessage(label)
    }
  }

  /** Clear only our matching operation's direct message. Other status messages may still be active. */
  private clearFooterStatus(source: FooterStatusSource, key?: FooterStatusCopy['key']): void {
    const current = this.publishedStatus
    if (!current || current.source !== source || (key && current.copy.key !== key)) {
      return
    }
    this.publishedStatus = undefined
    if (this.application.status.directMessage === current.label) {
      this.application.status.setMessage('')
    }
  }

  private refreshLocalizedMessages = (): void => {
    const current = this.publishedStatus
    if (current && this.application.status.directMessage === current.label) {
      this.publishFooterStatus(current.source, current.copy)
    }
    if (this.loadingToastId !== undefined && this.loadingToastCopy) {
      updateToast(this.loadingToastId, { message: formatFooterStatus(this.loadingToastCopy) })
    }
  }

  updateSyncStatus() {
    const syncStatus = this.application.sync.getSyncStatus()
    const stats = syncStatus.getStats()
    if (syncStatus.hasError()) {
      this.publishFooterStatus('sync', { key: 'footerSyncUnavailable' })
    } else if (stats.downloadCount > 20) {
      this.publishFooterStatus('sync', { key: 'footerDownloading', total: stats.downloadCount })
      this.showingDownloadStatus = true
    } else if (this.showingDownloadStatus) {
      this.showingDownloadStatus = false
      this.publishFooterStatus('sync', { key: 'footerDownloadComplete' })
      clearTimeout(this.downloadCompletionTimeout)
      this.downloadCompletionTimeout = setTimeout(() => {
        this.downloadCompletionTimeout = undefined
        this.clearFooterStatus('sync', 'footerDownloadComplete')
      }, 2000)
    } else if (stats.uploadTotalCount > 20) {
      this.publishFooterStatus('sync', {
        key: 'footerUploading',
        total: stats.uploadTotalCount,
        completion: stats.uploadCompletionCount / stats.uploadTotalCount,
      })
    } else if (syncStatus.syncInProgress && syncStatus.secondsSinceSyncStart >= 5) {
      this.publishFooterStatus('sync', { key: 'footerSyncDelayed' })
    } else {
      this.clearFooterStatus('sync')
    }
  }

  updateLocalDataStatus() {
    const syncStatus = this.application.sync.getSyncStatus()
    const stats = syncStatus.getStats()
    const encryption = this.application.isEncryptionAvailable()
    if (stats.localDataDone) {
      this.clearFooterStatus('database')
      this.dismissLoadingToast()
      return
    }
    this.publishFooterStatus('database', {
      key: encryption ? 'footerDecryptingData' : 'footerLoadingData',
      current: stats.localDataCurrent,
      total: stats.localDataTotal,
    })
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

    this.loadingToastCopy = { key: encryption ? 'footerDecryptingNotes' : 'footerLoadingNotes', current, total }
    const message = formatFooterStatus(this.loadingToastCopy)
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
    this.loadingToastCopy = undefined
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
    const application = this.application
    if (
      (await confirmDialog({
        title: () => i18n.t('settings:footerEncryptionUpgrade'),
        text: () => i18n.t('settings:footerEncryptionUpgradeDescription'),
        confirmButtonText: () => i18n.t('settings:footerEncryptionUpgradeAction'),
      })) &&
      this.application === application
    ) {
      preventRefreshing(i18n.t('settings:footerEncryptionUpgradeInProgress'), async () => {
        await application.upgradeProtocolVersion()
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
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('settings:footerManualSyncComplete') }))
    } catch (error) {
      console.error('Manual sync failed', error)
      addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:footerManualSyncFailed') }))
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
    alertDialog({ text: () => i18n.t('settings:footerUpdateReady') }).catch(console.error)
  }

  betaMessageClickHandler = () => {
    alertDialog({
      title: () => i18n.t('settings:footerBetaVersion'),
      text: () => i18n.t('settings:footerBetaWarning'),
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
    return <Translation ns="settings">{this.renderLocalized}</Translation>
  }

  private renderLocalized = (t: TFunction<'settings'>) => {
    const syncError = this.state.failedSyncError
    const syncErrorMessage = t('footerSyncErrorTryAgain')
    const syncErrorTooltip = syncError?.detail
      ? t('footerSyncErrorDetails', { detail: `\u2068${syncError.detail}\u2069` })
      : syncErrorMessage
    return (
      <div className="sn-component">
        <footer
          id="footer-bar"
          className="z-footer-bar border-border bg-contrast text-text hidden h-8 w-full items-center justify-between border-t px-3 select-none md:flex"
        >
          <div className="left flex h-full flex-shrink-0">
            <div className="sk-app-bar-item z-footer-bar-item relative ms-0 select-none">
              {isStaticDemo ? (
                <span className="flex h-full items-center text-sm font-semibold">{t('footerLocalDemo')}</span>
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

            <div className="z-footer-bar-item relative ms-1.5 select-none">
              {!isStaticDemo && <VaultSelectionButton />}
            </div>
            {/*
              Standard Red Notes: the topics/notes panel collapse-expand toggles.
              They live here rather than in the panel top bars so that no chrome
              sits above the note the user is reading; the footer is part of the
              layout flow, so these can never overlay content.
            */}
            <div className="z-footer-bar-item border-border relative ms-3 flex items-center border-s border-solid ps-3 select-none">
              <PanelToggleButtons />
            </div>
            {this.state.showBetaWarning && (
              <div className="z-footer-bar-item border-border relative ms-3 flex items-center border-s border-solid ps-3 select-none">
                <button
                  type="button"
                  onClick={this.betaMessageClickHandler}
                  className="title cursor-pointer text-xs font-bold"
                >
                  {t('footerBetaVersion')}
                </button>
              </div>
            )}
          </div>
          <div className="center max-h-full min-w-0 flex-1 overflow-hidden px-4">
            {this.state.arbitraryStatusMessage && (
              <div
                role="status"
                className="z-footer-bar-item text-neutral relative max-h-full items-center overflow-hidden text-xs font-bold text-ellipsis whitespace-nowrap select-none"
              >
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
            <div className="z-footer-bar-item relative me-3 flex flex-shrink-0 items-center select-none">
              <NotesFolderCounter application={this.application} />
            </div>
            {/*
              The footer itself is hidden below md (768px). To avoid crowding the
              footer on tablet widths (768–1023px), the verbose note-stats chip is
              only shown on lg+ where there is room; the connection-status dot stays
              visible at all footer widths.
            */}
            <div className="z-footer-bar-item relative me-3 hidden flex-shrink-0 items-center select-none lg:flex">
              <NoteStats application={this.application} />
            </div>
            {/*
              AI-usage chip: session token consumption and, when the server proxy
              enforces a daily request cap, used/limit with a near-limit warning
              color. Self-hides when AI hasn't been used and no cap is configured.
              Like NoteStats it is lg+ only to avoid crowding tablet footer widths.
            */}
            <div className="z-footer-bar-item relative me-3 hidden flex-shrink-0 items-center select-none lg:flex">
              {!isStaticDemo && <AssistantUsage application={this.application} />}
            </div>
            {this.state.manualSyncMode && (
              <div className="z-footer-bar-item relative me-3 flex flex-shrink-0 items-center select-none">
                <StyledTooltip label={t('footerManualSyncHint')} localizeLabel={false} type="description">
                  <button
                    type="button"
                    onClick={this.syncNowClickHandler}
                    disabled={this.state.syncingNow}
                    aria-busy={this.state.syncingNow}
                    className="text-warning hover:bg-contrast flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-bold disabled:opacity-60"
                    aria-label={t(this.state.syncingNow ? 'footerSyncing' : 'footerManualSyncAction')}
                  >
                    {this.state.syncingNow ? <Spinner className="h-4 w-4" /> : <Icon type="sync" size="small" />}
                    {t(this.state.syncingNow ? 'footerSyncing' : 'syncNowButton')}
                  </button>
                </StyledTooltip>
              </div>
            )}
            <div className="z-footer-bar-item relative me-3 flex flex-shrink-0 items-center select-none">
              <ConnectionStatusIndicator application={this.application} />
            </div>
            {syncError && (
              <StyledTooltip label={syncErrorTooltip} side="top" type="description" localizeLabel={false}>
                <div
                  tabIndex={syncError.detail ? 0 : undefined}
                  className="z-footer-bar-item text-neutral relative flex max-w-[40vw] items-center overflow-hidden text-xs font-bold text-ellipsis whitespace-nowrap select-none"
                >
                  {syncErrorMessage}
                </div>
              </StyledTooltip>
            )}
            {this.state.dataUpgradeAvailable && (
              <button
                type="button"
                onClick={this.securityUpdateClickHandler}
                className="z-footer-bar-item text-success relative flex cursor-pointer items-center text-xs font-bold select-none"
              >
                {t('footerEncryptionUpgrade')}
              </button>
            )}
            {this.state.newUpdateAvailable && (
              <button
                type="button"
                onClick={this.newUpdateClickHandler}
                className="z-footer-bar-item text-info relative ms-3 flex cursor-pointer items-center text-xs font-bold select-none"
              >
                {t('footerUpdateAvailable')}
              </button>
            )}
            {(this.state.outOfSync || this.state.showSyncResolution) && (
              <div className="z-footer-bar-item relative ms-3 flex flex-shrink-0 items-center select-none">
                {this.state.outOfSync && (
                  <button
                    type="button"
                    onClick={this.syncResolutionClickHandler}
                    className="text-warning text-xs font-bold"
                  >
                    {t('notes:potentiallyOutOfSync')}
                  </button>
                )}
                {this.state.showSyncResolution && <SyncResolutionMenu close={this.syncResolutionClickHandler} />}
              </div>
            )}
            {this.state.offline && (
              <div className="z-footer-bar-item relative ms-3 flex flex-shrink-0 items-center text-xs font-bold select-none">
                {t('auth:offline')}
              </div>
            )}
            {this.state.hasPasscode && (
              <StyledTooltip label={t('footerLockDescription')} type="description" side="top" localizeLabel={false}>
                <button
                  type="button"
                  id="lock-item"
                  onClick={this.lockClickHandler}
                  aria-label={t('account:lockApplication')}
                  className="z-footer-bar-item border-border hover:text-info relative ms-3 flex cursor-pointer items-center border-s border-solid ps-2 select-none"
                >
                  <Icon type="lock-filled" size="custom" className="h-4.5 w-4.5" />
                </button>
              </StyledTooltip>
            )}
          </div>
        </footer>
      </div>
    )
  }
}

export default Footer
