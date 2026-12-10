import { compareVersions } from 'compare-versions'
import { BrowserWindow, dialog, Notification, shell } from 'electron'
import electronLog from 'electron-log'
import { autoUpdater } from 'electron-updater'
import https from 'https'
import { action, computed, makeObservable, observable } from 'mobx'
import { MessageType } from '../../../test/TestIpcMessage'
import { AppState } from '../../AppState'
import { MessageToWebApp } from '../Shared/IpcMessages'
import { StoreKeys } from './Store/StoreKeys'
import { updates as str } from './Strings'
import {
  autoUpdatingAvailable,
  UpdateRepo,
  UpdateRepoLatestReleaseApiUrl,
  UpdateRepoReleasesUrl,
} from './Types/Constants'
import { handleTestMessage } from './Utils/Testing'
import { isTesting } from './Utils/Utils'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function logError(...message: any) {
  console.error('updateManager:', ...message)
}

if (isTesting()) {
  // eslint-disable-next-line no-var
  var notifiedStateUpdate = false
}

/**
 * Poll interval for the lightweight "notify me about updates" check. Kept
 * deliberately slow (a few hours) so we don't hammer the GitHub API. A check
 * also runs once on launch. The current interval is four hours.
 */
const UPDATE_NOTIFY_INTERVAL_MS = 1000 * 60 * 60 * 4

/**
 * Normalize a GitHub release tag (which can carry a `v` prefix or, for the
 * monorepo, a scoped `@scope/pkg@x.y.z` form) down to a comparable semver-ish
 * version string. Returns null when no version could be extracted.
 */
export function parseVersionFromTag(tag: string | null | undefined): string | null {
  if (!tag) {
    return null
  }
  // Grab the last `x.y.z`(.w...) sequence in the tag.
  const match = tag.match(/(\d+\.\d+\.\d+(?:[.-][0-9A-Za-z.-]+)?)\s*$/)
  if (match) {
    return match[1]
  }
  // Fall back to stripping a leading `v`.
  const stripped = tag.replace(/^v/i, '').trim()
  return stripped.length > 0 ? stripped : null
}

/**
 * Pure, testable helper: is `remoteVersion` strictly newer than
 * `currentVersion`? Returns false on any unparseable/invalid input so callers
 * never alert or update on garbage.
 */
export function isRemoteVersionNewer(currentVersion: string, remoteTagOrVersion: string | null | undefined): boolean {
  const remote = parseVersionFromTag(remoteTagOrVersion)
  const current = parseVersionFromTag(currentVersion)
  if (!remote || !current) {
    return false
  }
  try {
    return compareVersions(remote, current) === 1
  } catch {
    return false
  }
}

/**
 * Fetch the latest release tag from the fork's public GitHub releases. No token
 * required. Resolves to null on any failure (offline, rate-limited, etc.) so
 * callers degrade gracefully without crashing.
 */
export function fetchLatestReleaseTag(): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const request = https.get(
        UpdateRepoLatestReleaseApiUrl,
        {
          headers: {
            'User-Agent': `${UpdateRepo.repo}-desktop`,
            Accept: 'application/vnd.github+json',
          },
          timeout: 15000,
        },
        (response) => {
          if (response.statusCode && (response.statusCode < 200 || response.statusCode >= 300)) {
            response.resume()
            resolve(null)
            return
          }
          let body = ''
          response.setEncoding('utf8')
          response.on('data', (chunk) => {
            body += chunk
          })
          response.on('end', () => {
            try {
              const parsed = JSON.parse(body)
              const tag = typeof parsed?.tag_name === 'string' ? parsed.tag_name : null
              resolve(tag)
            } catch {
              resolve(null)
            }
          })
        },
      )
      request.on('error', () => resolve(null))
      request.on('timeout', () => {
        request.destroy()
        resolve(null)
      })
    } catch {
      resolve(null)
    }
  })
}

export class UpdateState {
  latestVersion: string | null = null
  enableAutoUpdate: boolean
  notifyUpdates: boolean
  checkingForUpdate = false
  autoUpdateDownloaded = false
  lastCheck: Date | null = null

  constructor(private appState: AppState) {
    this.enableAutoUpdate = autoUpdatingAvailable && appState.store.get(StoreKeys.EnableAutoUpdate)
    this.notifyUpdates = appState.store.get(StoreKeys.NotifyUpdates)
    makeObservable(this, {
      latestVersion: observable,
      enableAutoUpdate: observable,
      notifyUpdates: observable,
      checkingForUpdate: observable,
      autoUpdateDownloaded: observable,
      lastCheck: observable,

      updateNeeded: computed,

      toggleAutoUpdate: action,
      toggleNotifyUpdates: action,
      setCheckingForUpdate: action,
      autoUpdateHasBeenDownloaded: action,
      checkedForUpdate: action,
    })

    if (isTesting()) {
      handleTestMessage(MessageType.UpdateState, () => ({
        lastCheck: this.lastCheck,
      }))
    }
  }

  get updateNeeded(): boolean {
    if (this.latestVersion) {
      return isRemoteVersionNewer(this.appState.version, this.latestVersion)
    } else {
      return false
    }
  }

  toggleAutoUpdate(): void {
    this.enableAutoUpdate = !this.enableAutoUpdate
    this.appState.store.set(StoreKeys.EnableAutoUpdate, this.enableAutoUpdate)
    // Reflect the new preference onto electron-updater immediately so a freshly
    // disabled toggle stops downloading/installing right away.
    autoUpdater.autoDownload = this.enableAutoUpdate
    autoUpdater.autoInstallOnAppQuit = this.enableAutoUpdate
  }

  toggleNotifyUpdates(): void {
    this.notifyUpdates = !this.notifyUpdates
    this.appState.store.set(StoreKeys.NotifyUpdates, this.notifyUpdates)
  }

  setCheckingForUpdate(checking: boolean): void {
    this.checkingForUpdate = checking
  }

  autoUpdateHasBeenDownloaded(version: string | null): void {
    this.autoUpdateDownloaded = true
    this.latestVersion = version
  }

  checkedForUpdate(latestVersion: string | null): void {
    this.lastCheck = new Date()
    this.latestVersion = latestVersion
  }
}

let updatesSetup = false

export function setupUpdates(window: BrowserWindow, appState: AppState): void {
  if (!autoUpdatingAvailable) {
    return
  }
  if (updatesSetup) {
    /**
     * electron-updater is process-global, while the desktop app may have
     * several BrowserWindows. Additional windows reuse the one updater
     * registration instead of crashing when their services are initialized.
     */
    return
  }
  const { store } = appState

  autoUpdater.logger = electronLog

  /**
   * Point electron-updater at the fork's public GitHub releases. Setting the
   * feed programmatically means we don't rely on a build-time `app-update.yml`
   * pointing at the wrong (upstream) repository. No token is needed for public
   * release checks.
   */
  try {
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: UpdateRepo.owner,
      repo: UpdateRepo.repo,
    })
  } catch (error) {
    logError('Failed to set update feed URL', error)
  }

  const updateState = appState.updates

  /**
   * SAFETY: never auto-download or auto-install unless the user has explicitly
   * enabled auto-update. Defaults are off.
   */
  autoUpdater.autoDownload = updateState.enableAutoUpdate
  autoUpdater.autoInstallOnAppQuit = updateState.enableAutoUpdate

  autoUpdater.on('update-downloaded', (info: { version?: string }) => {
    updateState.autoUpdateHasBeenDownloaded(info.version || null)

    let sentToTrackedWindow = false
    for (const windowState of appState.windows) {
      if (windowState.window.isDestroyed()) {
        continue
      }
      windowState.window.webContents.send(MessageToWebApp.UpdateAvailable, null)
      sentToTrackedWindow = true
    }

    /**
     * The first update check can theoretically complete before createWindowState
     * has inserted the initial window into appState.windows.
     */
    if (!sentToTrackedWindow && !window.isDestroyed()) {
      window.webContents.send(MessageToWebApp.UpdateAvailable, null)
    }
  })

  autoUpdater.on('error', logError)
  autoUpdater.on('update-available', (info: { version?: string }) => {
    updateState.checkedForUpdate(info.version || null)
    // Keep electron-updater's behavior in sync with the persisted preference.
    autoUpdater.autoInstallOnAppQuit = updateState.enableAutoUpdate
    autoUpdater.autoDownload = updateState.enableAutoUpdate
    // If the user only wants notifications (auto-install off), surface an alert.
    if (!updateState.enableAutoUpdate && updateState.notifyUpdates && info.version) {
      maybeNotifyUpdateAvailable(updateState, info.version)
    }
  })
  autoUpdater.on('update-not-available', (info: { version?: string }) => {
    updateState.checkedForUpdate(info.version || null)
  })

  updatesSetup = true

  if (isTesting()) {
    handleTestMessage(MessageType.AutoUpdateEnabled, () => store.get(StoreKeys.EnableAutoUpdate))
    handleTestMessage(MessageType.CheckForUpdate, () => checkForUpdate(appState, updateState))
    // eslint-disable-next-line block-scoped-var
    handleTestMessage(MessageType.UpdateManagerNotifiedStateChange, () => notifiedStateUpdate)
  } else {
    // Auto-update check (only acts when enabled).
    void checkForUpdate(appState, updateState)
    // Lightweight notify-only poll (independent of auto-update), on launch and
    // then on a slow interval.
    void checkForUpdateNotification(appState, updateState)
    setInterval(() => {
      void checkForUpdateNotification(appState, updateState)
    }, UPDATE_NOTIFY_INTERVAL_MS)
  }
}

let lastNotifiedVersion: string | null = null

function maybeNotifyUpdateAvailable(state: UpdateState, version: string): void {
  // Avoid re-notifying for the same version within a session.
  if (lastNotifiedVersion === version) {
    return
  }
  lastNotifiedVersion = version
  state.checkedForUpdate(version)

  if (!Notification.isSupported()) {
    return
  }

  try {
    const notification = new Notification({
      title: str().updateNotification.title,
      body: str().updateNotification.body(version),
    })
    notification.on('click', () => {
      openChangelog(state)
    })
    notification.show()
  } catch (error) {
    logError('Failed to show update notification', error)
  }
}

/**
 * Notify-only check: hits the fork's GitHub releases API directly and, if a
 * newer version exists and the user opted into notifications, shows a
 * non-intrusive system notification. Independent of auto-update; never
 * downloads or installs anything. Fails quietly when offline.
 */
export async function checkForUpdateNotification(appState: AppState, state: UpdateState): Promise<void> {
  if (!state.notifyUpdates) {
    return
  }

  const tag = await fetchLatestReleaseTag()
  if (!tag) {
    // Offline / failed lookup: degrade quietly.
    return
  }

  const version = parseVersionFromTag(tag)
  state.checkedForUpdate(version)

  if (version && isRemoteVersionNewer(appState.version, version)) {
    maybeNotifyUpdateAvailable(state, version)
  }
}

export function openChangelog(state: UpdateState): void {
  const url = UpdateRepoReleasesUrl
  const latestVersion = state.latestVersion
  if (latestVersion) {
    void shell.openExternal(`${url}/tag/v${latestVersion}`)
  } else {
    void shell.openExternal(url)
  }
}

function quitAndInstall(window: BrowserWindow) {
  setTimeout(() => {
    // index.js prevents close event on some platforms
    window.removeAllListeners('close')
    window.close()
    autoUpdater.quitAndInstall(false)
  }, 0)
}

export async function showUpdateInstallationDialog(parentWindow: BrowserWindow, appState: AppState): Promise<void> {
  if (!appState.updates.latestVersion) {
    return
  }

  const result = await dialog.showMessageBox(parentWindow, {
    type: 'info',
    title: str().updateReady.title,
    message: str().updateReady.message(appState.updates.latestVersion),
    buttons: [str().updateReady.installLater, str().updateReady.quitAndInstall],
    cancelId: 0,
  })

  const buttonIndex = result.response
  if (buttonIndex === 1) {
    quitAndInstall(parentWindow)
  }
}

export async function checkForUpdate(appState: AppState, state: UpdateState, userTriggered = false): Promise<void> {
  if (!autoUpdatingAvailable) {
    return
  }

  if (state.enableAutoUpdate || userTriggered) {
    state.setCheckingForUpdate(true)

    try {
      // Only allow electron-updater to download as part of the check when the
      // user has enabled auto-update; a user-triggered manual check should not
      // silently download/install when auto-update is off.
      const result =
        userTriggered && state.enableAutoUpdate
          ? await autoUpdater.checkForUpdatesAndNotify(str().downloadNotification)
          : await autoUpdater.checkForUpdates()

      if (!result) {
        return
      }

      state.checkedForUpdate(result.updateInfo.version)

      if (userTriggered) {
        let message
        if (state.updateNeeded && state.latestVersion) {
          message = str().finishedChecking.updateAvailable(state.latestVersion)
        } else {
          message = str().finishedChecking.noUpdateAvailable(appState.version)
        }

        void dialog.showMessageBox({
          title: str().finishedChecking.title,
          message,
          buttons: [str().finishedChecking.acknowledge],
        })
      }
    } catch (error) {
      if (userTriggered) {
        void dialog.showMessageBox({
          title: str().finishedChecking.title,
          message: str().finishedChecking.error(JSON.stringify(error)),
          buttons: [str().finishedChecking.acknowledge],
        })
      }
    } finally {
      state.setCheckingForUpdate(false)
    }
  }
}
