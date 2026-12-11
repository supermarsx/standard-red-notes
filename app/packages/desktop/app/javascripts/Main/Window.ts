import { clearSensitiveDirectories } from '@standardnotes/electron-clear-data'
import { BrowserWindow, type IpcMainInvokeEvent, Menu, Rectangle, screen, Shell } from 'electron'
import fs from 'fs'
import { debounce } from 'lodash'
import path from 'path'
import { pathToFileURL } from 'url'
import { AppMessageType, MessageType, TestMenuItemSnapshot } from '../../../test/TestIpcMessage'
import { AppState } from '../../AppState'
import { MessageToWebApp } from '../Shared/IpcMessages'
import { RemoteBridgeInvokeChannel } from '../Shared/RemoteBridgeChannels'
import { desktopIconPath, watchDesktopIcon } from './DesktopIcon'
import { FilesBackupManager } from './FileBackups/FileBackupsManager'
import { Keychain } from './Keychain/Keychain'
import { MediaManager } from './Media/MediaManager'
import { MenuManagerInterface } from './Menus/MenuManagerInterface'
import { buildContextMenu, createMenuManager } from './Menus/Menus'
import { initializePackageManager } from './Packages/PackageManager'
import { RemoteBridge } from './Remote/RemoteBridge'
import { initializeSearchManager } from './Search/SearchManager'
import { createSpellcheckerManager } from './SpellcheckerManager'
import { Store } from './Store/Store'
import { StoreKeys } from './Store/StoreKeys'
import { createTrayManager, TrayManager } from './TrayManager'
import { Paths } from './Types/Paths'
import { isMac, isWindows } from './Types/Platforms'
import { checkForUpdate, setupUpdates } from './UpdateManager'
import { handleTestMessage, send } from './Utils/Testing'
import { isTesting, lowercaseDriveLetter } from './Utils/Utils'
import { initializeZoomManager } from './ZoomManager'
import { HomeServerManager } from './HomeServer/HomeServerManager'
import { FilesManager } from './File/FilesManager'
import { DirectoryManager } from './Directory/DirectoryManager'
import { configureFileSystemAccessPermissions } from '../../enableExperimentalWebFeatures'
import { SUPPORTED_LOCALE_CODES } from '@web/Internationalization/Locales'
import { setDesktopInterfaceLanguage } from './Strings'

const WINDOW_DEFAULT_WIDTH = 1100
const WINDOW_DEFAULT_HEIGHT = 800
const WINDOW_MIN_WIDTH = 300
const WINDOW_MIN_HEIGHT = 400

export interface WindowState {
  window: Electron.BrowserWindow
  menuManager: MenuManagerInterface
  trayManager: TrayManager
  applyInterfaceLanguage(): void
}

function hideWindowsTaskbarPreviewThumbnail(window: BrowserWindow) {
  if (isWindows()) {
    window.setThumbnailClip({ x: 0, y: 0, width: 1, height: 1 })
  }
}

function menuSnapshot(items: readonly Electron.MenuItem[]): TestMenuItemSnapshot[] {
  return items.map((item) => ({
    id: item.id || undefined,
    label: item.label,
    role: item.role || undefined,
    submenu: item.submenu ? menuSnapshot(item.submenu.items) : undefined,
  }))
}

/**
 * Points Chromium's spellchecker at a dictionary source that is NOT Standard
 * Notes' (previously https://dictionaries.standardnotes.org/9.4.4/). This
 * self-hosted fork must not phone home for `.bdic` Hunspell dictionaries.
 *
 * Resolution order:
 *  1. A build-/run-time override via the SPELLCHECK_DICTIONARY_URL env var
 *     (e.g. an operator's own static host or a local server). Must end with a
 *     trailing slash; Chromium appends `<lang>-<hash>.bdic`.
 *  2. Otherwise the dictionaries bundled WITH the app under the packaged
 *     `dictionaries/` directory (sibling of the compiled main process at
 *     `__dirname` === `app/dist`), served via a `file://` URL. Populate this
 *     directory at build time with `yarn dictionaries:download` (see
 *     scripts/download-dictionaries.mjs).
 *
 * If the bundled directory is empty/missing, the requested language simply
 * fails to load (spellcheck is disabled for it) instead of falling back to any
 * Standard Notes / Google host. macOS uses the OS spellchecker and ignores this
 * entirely.
 */
function configureSpellCheckerDictionarySource(session: Electron.Session): void {
  const override = process.env.SPELLCHECK_DICTIONARY_URL
  if (override && override.length > 0) {
    const normalized = override.endsWith('/') ? override : `${override}/`
    session.setSpellCheckerDictionaryDownloadURL(normalized)
    return
  }

  /**
   * `__dirname` resolves to `app/dist` in the packaged app; the webpack
   * CopyPlugin copies `app/dictionaries` -> `app/dist/dictionaries`. Build a
   * proper file:// URL (with a trailing slash) from that absolute path so it
   * works across platforms (Windows drive letters, spaces, etc.).
   */
  const dictionariesDir = path.join(__dirname, 'dictionaries')
  const fileUrl = pathToFileURL(dictionariesDir).href
  const normalized = fileUrl.endsWith('/') ? fileUrl : `${fileUrl}/`
  session.setSpellCheckerDictionaryDownloadURL(normalized)
}

export async function createWindowState({
  shell,
  appState,
  appLocale,
  teardown,
  onNewWindow,
}: {
  shell: Shell
  appLocale: string
  appState: AppState
  teardown: () => void
  /** Invoked when the user requests a new window (e.g. from the menu). */
  onNewWindow?: () => void
}): Promise<WindowState> {
  const window = await createWindow(appState.store)

  const services = await createWindowServices(window, appState, appLocale, onNewWindow)
  let interfaceLanguage: string | undefined
  const windowState: WindowState = {
    window,
    ...services,
    applyInterfaceLanguage() {
      const changed = interfaceLanguage && setDesktopInterfaceLanguage(interfaceLanguage)
      services.menuManager.reload()
      if (changed) {
        for (const state of appState.windows) {
          state.trayManager.reload()
        }
      }
      if (interfaceLanguage && appState.store.get(StoreKeys.LastInterfaceLanguage) !== interfaceLanguage) {
        try {
          appState.store.set(StoreKeys.LastInterfaceLanguage, interfaceLanguage)
        } catch (error) {
          console.error('Could not save the desktop interface language', error)
        }
      }
    },
  }

  /**
   * The RemoteBridge exposes an allowlisted set of main-process operations to
   * renderers over explicit IPC channels (see RemoteBridge.registerHandlers).
   * This replaces the previous @electron/remote based exposure
   * (`enable(window.webContents)` + `global.RemoteBridge` read via
   * `getGlobal('RemoteBridge')`), which handed the renderer a live
   * main-process object graph.
   *
   * A fresh bridge is built per window; `setActiveBridge` repoints the global
   * IPC handlers at the most-recently-created window's services (preserving the
   * prior "newest window wins" behavior) and registers the IPC channels exactly
   * once. Window-control calls still resolve the focused window at call time via
   * `BrowserWindow.getFocusedWindow()`.
   */
  const remoteBridge = new RemoteBridge(
    window,
    Keychain,
    services.packageManager,
    services.searchManager,
    {
      destroySensitiveDirectories: () => {
        const restart = true
        clearSensitiveDirectories(restart)
      },
    },
    services.menuManager,
    services.fileBackupsManager,
    services.mediaManager,
    services.homeServerManager,
    services.directoryManager,
    services.spellcheckerManager,
    (locale) => {
      if (locale !== interfaceLanguage) {
        interfaceLanguage = locale
        if (appState.windowState === windowState) {
          windowState.applyInterfaceLanguage()
        }
      }
    },
  )
  RemoteBridge.setActiveBridge(remoteBridge)

  const isAppFrame = ({ senderFrame }: IpcMainInvokeEvent) =>
    senderFrame === window.webContents.mainFrame && fileUrlsAreEqual(senderFrame.url, appState.startUrl)
  window.webContents.ipc.handle(RemoteBridgeInvokeChannel.SetInterfaceLanguage, (event, locale: unknown) => {
    if (isAppFrame(event) && typeof locale === 'string' && SUPPORTED_LOCALE_CODES.includes(locale)) {
      return remoteBridge.setInterfaceLanguage(locale)
    }
  })
  window.webContents.ipc.handle(RemoteBridgeInvokeChannel.DisplayAppMenu, (event) => {
    if (isAppFrame(event) && appState.windowState === windowState) {
      remoteBridge.displayAppMenu()
    }
  })

  /**
   * Only http(s) and mailto links may be handed to the OS via
   * shell.openExternal. We parse the URL and check the exact protocol instead of
   * a prefix match, so look-alikes (e.g. "httpevil:", "file:", "javascript:")
   * cannot slip through a `startsWith('http')` check.
   */
  const shouldOpenUrl = (url: string): boolean => {
    try {
      const protocol = new URL(url).protocol
      return protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:'
    } catch {
      return false
    }
  }

  appState.windows.add(windowState)
  appState.windowState = windowState
  windowState.applyInterfaceLanguage()

  window.on('closed', () => {
    appState.windows.delete(windowState)
    if (appState.windowState === windowState) {
      /** Hand "active window" off to any remaining window. */
      appState.windowState = appState.windows.values().next().value
      appState.windowState?.applyInterfaceLanguage()
    }
    teardown()
  })

  window.on('show', () => {
    void checkForUpdate(appState, appState.updates, false)
    hideWindowsTaskbarPreviewThumbnail(window)
  })

  window.on('focus', () => {
    /** Track the most-recently-focused window as the "active" one. */
    appState.windowState = windowState
    windowState.applyInterfaceLanguage()
    window.webContents.send(MessageToWebApp.WindowFocused, null)
    /**
     * Cross-window live sync (sync-mediated, not shared memory): notify every
     * OTHER open window that focus moved so they pull the latest state from the
     * server. The renderer maps WindowFocused -> windowGainedFocus() ->
     * WebAppEvent.WindowDidFocus, which the web app already handles by running
     * application.sync.sync(). This means an edit made in window A is persisted
     * + synced to the server, and switching to window B nudges B to sync and
     * pick up A's change. See the storage-sharing note below.
     */
    notifyOtherWindowsOfChange(appState, window)
  })

  window.on('blur', () => {
    window.webContents.send(MessageToWebApp.WindowBlurred, null)
  })

  window.once('ready-to-show', () => {
    window.show()
  })

  window.on('close', (event) => {
    if (!appState.willQuitApp && (isMac() || services.trayManager.shouldMinimizeToTray())) {
      /**
       * On MacOS, closing a window does not quit the app. On Window and Linux,
       * it only does if you haven't enabled minimize to tray.
       */
      event.preventDefault()
      /**
       * Handles Mac full screen issue where pressing close results
       * in a black screen.
       */
      if (window.isFullScreen()) {
        window.setFullScreen(false)
      }
      window.hide()
    }
  })

  configureSpellCheckerDictionarySource(window.webContents.session)

  /**
   * Scope renderer permissions (File System Access, media, notifications,
   * clipboard) to an explicit allowlist. This replaces the removed process-wide
   * `enable-experimental-web-platform-features` switch (see
   * enableExperimentalWebFeatures.ts). Idempotent across windows that share a
   * session.
   */
  configureFileSystemAccessPermissions(window.webContents.session)

  /** handle link clicks */
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (shouldOpenUrl(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  /**
   * handle link clicks (this event is fired instead of 'new-window' when
   * target is not set to _blank, such as with window.location.assign)
   */
  window.webContents.on('will-navigate', (event, url) => {
    /** Check for windowUrl equality in the case of window.reload() calls. */
    if (fileUrlsAreEqual(url, appState.startUrl)) {
      return
    }
    if (shouldOpenUrl(url)) {
      void shell.openExternal(url)
    }
    event.preventDefault()
  })

  window.webContents.on('context-menu', (_event, params) => {
    buildContextMenu(window.webContents, params).popup()
  })

  return windowState
}

/**
 * Broadcasts a "data may have changed elsewhere" nudge to every open window
 * except `source`. Each receiving renderer reacts by running a server sync, so
 * the change becomes visible across windows.
 *
 * STORAGE / CORRECTNESS NOTE: all app windows share the same Electron session
 * (same `userData`, same IndexedDB + localStorage). Each window still runs its
 * own independent snjs application instance against that shared local database.
 * We therefore deliberately do NOT attempt shared-memory "live" co-editing of
 * the local DB across windows -- two instances mutating the same IndexedDB
 * concurrently would race and risk corruption. Instead, cross-window sync is
 * SYNC-MEDIATED: the server (and the existing websocket gateway) is the source
 * of truth. A window persists + syncs its change, and the other windows are
 * nudged to sync and pull it down. Latency is therefore "as fast as a sync
 * round-trip" (near-real-time on focus / on demand), not instantaneous shared
 * state.
 */
export function notifyOtherWindowsOfChange(appState: AppState, source: Electron.BrowserWindow): void {
  for (const other of appState.windows) {
    if (other.window === source || other.window.isDestroyed()) {
      continue
    }
    other.window.webContents.send(MessageToWebApp.WindowFocused, null)
  }
}

async function createWindow(store: Store): Promise<Electron.BrowserWindow> {
  const useSystemMenuBar = store.get(StoreKeys.UseSystemMenuBar)
  const position = await getPreviousWindowPosition()
  const window = new BrowserWindow({
    ...position.bounds,
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    show: false,
    icon: desktopIconPath(512),
    titleBarStyle: isMac() || useSystemMenuBar ? 'hiddenInset' : undefined,
    frame: isMac() ? false : useSystemMenuBar,
    webPreferences: {
      spellcheck: true,
      /**
       * Hardened renderer settings. In production all of these resolve to the
       * secure values; nodeIntegration is only ever enabled under isTesting()
       * (where the test harness drives the renderer directly), and is false in
       * production. The remaining flags are pinned explicitly so a future
       * Electron default change cannot silently weaken the renderer sandbox.
       */
      nodeIntegration: isTesting(),
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      experimentalFeatures: false,
      preload: Paths.preloadJs,
    },
  })
  if (!isMac()) {
    window.once(
      'closed',
      watchDesktopIcon(512, (icon) => window.setIcon(icon)),
    )
  }
  if (position.isFullScreen) {
    window.setFullScreen(true)
  }

  if (position.isMaximized) {
    window.maximize()
  }
  persistWindowPosition(window)

  if (isTesting()) {
    /**
     * These register global (per-message-type) IPC handlers, so they must only
     * be registered once even though createWindow can now run multiple times.
     * Tests only ever drive a single window, so binding them to the first
     * window created is correct.
     */
    if (!testMessageHandlersRegistered) {
      testMessageHandlersRegistered = true
      handleTestMessage(MessageType.SpellCheckerLanguages, () => window.webContents.session.getSpellCheckerLanguages())
      handleTestMessage(MessageType.SetLocalStorageValue, async (key, value) => {
        await window.webContents.executeJavaScript(
          `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)})`,
        )
        window.webContents.session.flushStorageData()
      })
      handleTestMessage(MessageType.GetRendererStorageValue, (key) =>
        window.webContents.executeJavaScript(`localStorage.getItem(${JSON.stringify(key)})`),
      )
      handleTestMessage(MessageType.SetDocumentLanguage, (locale: string) =>
        window.webContents.executeJavaScript(
          `(() => {
            const previous = document.documentElement.lang;
            document.documentElement.lang = ${JSON.stringify(locale)};
            return previous;
          })()`,
        ),
      )
      handleTestMessage(MessageType.ClearRendererStorage, () =>
        window.webContents.executeJavaScript('window.device.removeAllRawStorageValues()'),
      )
    }
    window.webContents.once('did-finish-load', () => {
      send(AppMessageType.WindowLoaded)
    })
  }

  return window
}

let testMessageHandlersRegistered = false

async function createWindowServices(
  window: Electron.BrowserWindow,
  appState: AppState,
  appLocale: string,
  onNewWindow?: () => void,
) {
  const packageManager = await initializePackageManager(window.webContents)
  const searchManager = initializeSearchManager(window.webContents)
  initializeZoomManager(window, appState.store)

  const updateManager = setupUpdates(window, appState)
  const trayManager = createTrayManager(window, appState.store)
  const spellcheckerManager = createSpellcheckerManager(appState.store, window.webContents, appLocale)
  const mediaManager = new MediaManager()

  const filesManager = new FilesManager()
  const directoryManager = new DirectoryManager(filesManager)

  const homeServerManager = new HomeServerManager(window.webContents, filesManager)

  if (isTesting()) {
    handleTestMessage(MessageType.SpellCheckerManager, () => spellcheckerManager)
  }

  const menuManager = createMenuManager({
    appState,
    window,
    trayManager,
    store: appState.store,
    spellcheckerManager,
    onNewWindow,
  })

  const fileBackupsManager = new FilesBackupManager(appState, window.webContents, filesManager)

  if (isTesting()) {
    handleTestMessage(MessageType.AppMenuItems, () => menuSnapshot(Menu.getApplicationMenu()?.items ?? []))
    handleTestMessage(MessageType.ClickLanguage, (code: string) => {
      const language = spellcheckerManager?.languages().find((candidate) => candidate.code === code)
      if (!spellcheckerManager || !language) {
        throw new Error(`Unavailable spellchecker language: ${code}`)
      }
      if (language.enabled) {
        spellcheckerManager.removeLanguage(code)
      } else {
        spellcheckerManager.addLanguage(code)
      }
      menuManager.reload()
    })
    handleTestMessage(MessageType.GetLegacyTextBackupsLocation, () => fileBackupsManager.getLegacyTextBackupsLocation())
    handleTestMessage(MessageType.CopyDecryptScript, (location: string) =>
      fileBackupsManager.copyDecryptScript(location),
    )
    handleTestMessage(MessageType.SaveTextBackupData, (location: string, data: string) =>
      fileBackupsManager.saveTextBackupData(location, data),
    )
    handleTestMessage(MessageType.GetTextBackupsCount, (location: string) =>
      fileBackupsManager.getTextBackupsCount(location),
    )
    handleTestMessage(
      MessageType.SavePlaintextNoteBackup,
      (location: string, uuid: string, name: string, tags: string[], data: string) =>
        fileBackupsManager.savePlaintextNoteBackup(location, uuid, name, tags, data),
    )
    handleTestMessage(MessageType.PersistPlaintextBackupsMapping, (location: string) =>
      fileBackupsManager.persistPlaintextBackupsMappingFile(location),
    )
    handleTestMessage(MessageType.GetPlaintextBackupsMapping, (location: string) =>
      fileBackupsManager.getPlaintextBackupsMappingFile(location),
    )
  }

  return {
    updateManager,
    trayManager,
    spellcheckerManager,
    menuManager,
    packageManager,
    searchManager,
    fileBackupsManager,
    mediaManager,
    homeServerManager,
    directoryManager,
  }
}

/**
 * Check file urls for equality by decoding components
 * In packaged app, spaces in navigation events urls can contain %20
 * but not in windowUrl.
 */
function fileUrlsAreEqual(a: string, b: string): boolean {
  /** Catch exceptions in case of malformed urls. */
  try {
    /**
     * Craft URL objects to eliminate production URL values that can
     * contain "#!/" suffixes (on Windows)
     */
    let aPath = new URL(decodeURIComponent(a)).pathname
    let bPath = new URL(decodeURIComponent(b)).pathname
    if (isWindows()) {
      /** On Windows, drive letter casing is inconsistent */
      aPath = lowercaseDriveLetter(aPath)
      bPath = lowercaseDriveLetter(bPath)
    }
    return aPath === bPath
  } catch {
    return false
  }
}

interface WindowPosition {
  bounds: Rectangle
  isMaximized: boolean
  isFullScreen: boolean
}

async function getPreviousWindowPosition() {
  let position: WindowPosition
  try {
    position = JSON.parse(await fs.promises.readFile(path.join(Paths.userDataDir, 'window-position.json'), 'utf8'))
  } catch {
    return {
      bounds: {
        width: WINDOW_DEFAULT_WIDTH,
        height: WINDOW_DEFAULT_HEIGHT,
      },
    }
  }

  const options: Partial<Rectangle> = {}
  const bounds = position.bounds
  if (bounds) {
    /** Validate coordinates. Keep them if the window can fit on a screen */
    const area = screen.getDisplayMatching(bounds).workArea
    if (
      bounds.x >= area.x &&
      bounds.y >= area.y &&
      bounds.x + bounds.width <= area.x + area.width &&
      bounds.y + bounds.height <= area.y + area.height
    ) {
      options.x = bounds.x
      options.y = bounds.y
    }
    if (bounds.width <= area.width || bounds.height <= area.height) {
      options.width = bounds.width
      options.height = bounds.height
    }
  }

  return {
    isMaximized: position.isMaximized,
    isFullScreen: position.isFullScreen,
    bounds: {
      width: WINDOW_DEFAULT_WIDTH,
      height: WINDOW_DEFAULT_HEIGHT,
      ...options,
    },
  }
}

function persistWindowPosition(window: BrowserWindow) {
  let writingToDisk = false

  const saveWindowBounds = debounce(async () => {
    const position: WindowPosition = {
      bounds: window.getNormalBounds(),
      isMaximized: window.isMaximized(),
      isFullScreen: window.isFullScreen(),
    }

    if (writingToDisk) {
      return
    }

    writingToDisk = true
    try {
      await fs.promises.writeFile(Paths.windowPositionJson, JSON.stringify(position), 'utf-8')
    } catch (error) {
      console.error('Could not write to window-position.json', error)
    } finally {
      writingToDisk = false
    }
  }, 500)

  window.on('resize', saveWindowBounds)
  window.on('move', saveWindowBounds)
}
