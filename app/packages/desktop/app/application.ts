import { App, Shell, Event } from 'electron'
import { AppState } from './AppState'
import { desktopIconPath, watchDesktopIcon } from './javascripts/Main/DesktopIcon'
import { createExtensionsServer } from './javascripts/Main/ExtensionsServer'
import { Keychain } from './javascripts/Main/Keychain/Keychain'
import { StoreKeys } from './javascripts/Main/Store/StoreKeys'
import { AppName, initializeStrings, LegacyAppName } from './javascripts/Main/Strings'
import { isLinux, isMac, isWindows } from './javascripts/Main/Types/Platforms'
import { setupTesting } from './javascripts/Main/Utils/Testing'
import { isDev, isTesting } from './javascripts/Main/Utils/Utils'
import { createWindowState, WindowState } from './javascripts/Main/Window'
import { describeSecondInstance } from './javascripts/Shared/SecondInstance'

const deepLinkScheme = 'standardrednotes'
const isDesktopDeepLink = (value: string) => /^(?:standardrednotes|standardnotes):/i.test(value)

export function initializeApplication(args: { app: Electron.App; ipcMain: Electron.IpcMain; shell: Shell }): void {
  const { app } = args

  // Resolve the previous profile path before changing the name used by menus
  // and notifications. Explicit --user-data-path and Snap overrides still win.
  app.name = LegacyAppName
  const userData = app.getPath('userData')
  app.name = AppName
  if (app.getPath('userData') !== userData) {
    app.setPath('userData', userData)
  }
  if (isWindows()) {
    app.setAppUserModelId('org.standardrednotes.app')
  }

  if (isTesting()) {
    setupTesting()
  }

  const state = new AppState(app)

  void setupDeepLinking(app)

  registerSingleInstanceHandler(app, state)

  registerAppEventListeners({
    ...args,
    state,
  })

  if (isDev() && !isTesting()) {
    /** Expose the app's state as a global variable. Useful for debugging */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(global as any).appState = state

    setTimeout(() => {
      state.windowState?.window.webContents.openDevTools()
    }, 500)
  }
}

function focusWindow(appState: AppState) {
  const window = appState.windowState?.window

  if (window) {
    if (!window.isVisible()) {
      window.show()
    }
    if (window.isMinimized()) {
      window.restore()
    }
    window.focus()
  }
}

/**
 * Creates an additional app window loading the same renderer entry. Used both
 * for the initial window and for the "New Window" menu command. Each window is
 * an independent renderer/snjs instance; they coordinate via server sync (see
 * notifyOtherWindowsOfChange in Window.ts), not shared local state.
 */
export async function openNewWindow(args: { app: App; shell: Shell; state: AppState }): Promise<WindowState> {
  const { app, shell, state } = args

  const windowState = await createWindowState({
    shell,
    appState: state,
    appLocale: app.getLocale(),
    teardown() {
      /**
       * `teardown` runs on window 'closed'. The Window module already removed
       * this window from state.windows and reassigned state.windowState; nothing
       * further is required here, but the hook is kept for parity/extension.
       */
    },
    onNewWindow() {
      void openNewWindow(args)
    },
  })

  await windowState.window.loadURL(state.startUrl)

  return windowState
}

function registerSingleInstanceHandler(app: Electron.App, appState: AppState) {
  app.on('second-instance', (_event: Event, argv: string[], _workingDirectory: string, additionalData: unknown) => {
    if (isWindows()) {
      appState.deepLinkUrl = argv.find(isDesktopDeepLink)
    }

    console.warn(describeSecondInstance(appState.version, additionalData))

    /* Someone tried to run a second instance, we should focus our window. */
    focusWindow(appState)
  })
}

function registerAppEventListeners(args: {
  app: Electron.App
  ipcMain: Electron.IpcMain
  shell: Shell
  state: AppState
}) {
  const { app, state } = args

  app.on('window-all-closed', () => {
    /**
     * Only quit once every window is gone. On macOS the app conventionally
     * stays alive with no windows. On other platforms, closing the last window
     * quits (modulo minimize-to-tray, which preventDefaults the close so the
     * window never reaches 'closed'/'window-all-closed').
     */
    if (!isMac()) {
      app.quit()
    }
  })

  app.on('before-quit', () => {
    state.willQuitApp = true
  })

  app.on('activate', () => {
    /**
     * macOS: clicking the dock icon. If any windows exist, surface the active
     * one; if none remain (all were closed), open a fresh window.
     */
    if (state.windows.size === 0) {
      void openNewWindow({ app: args.app, shell: args.shell, state })
      return
    }

    const windowState = state.windowState ?? state.windows.values().next().value
    windowState?.window.show()
  })

  app.on('open-url', (event, url) => {
    if (!isDesktopDeepLink(url)) {
      return
    }
    event.preventDefault()
    state.deepLinkUrl = url
    focusWindow(state)
  })

  app.on('ready', () => {
    if (!state.isPrimaryInstance) {
      console.warn(
        `Another instance of ${AppName} already holds the single-instance lock. ` +
          `Quitting this process (version ${state.version}) and focusing the running instance. ` +
          'If you just rebuilt, note that the window you are about to see is the OLD build.',
      )
      app.quit()
      return
    }

    const dock = app.dock
    if (dock) {
      dock.setIcon(desktopIconPath(512))
      app.once(
        'will-quit',
        watchDesktopIcon(512, (icon) => dock.setIcon(icon)),
      )
    }
    void finishApplicationInitialization(args)
  })
}

async function setupDeepLinking(app: Electron.App) {
  if (!app.isDefaultProtocolClient(deepLinkScheme)) {
    app.setAsDefaultProtocolClient(deepLinkScheme)
  }
}

async function finishApplicationInitialization({ app, shell, state }: { app: App; shell: Shell; state: AppState }) {
  initializeStrings(
    app.getLocale(),
    app.getPreferredSystemLanguages(),
    state.store.get(StoreKeys.LastInterfaceLanguage),
  )
  const keychainWindow = await Keychain.ensureKeychainAccess(state.store)

  const windowState = await createWindowState({
    shell,
    appState: state,
    appLocale: app.getLocale(),
    teardown() {
      /**
       * Window tracking (removal from state.windows and reassignment of the
       * active state.windowState) is handled by the Window module's 'closed'
       * handler, so nothing is needed here for the first window either.
       */
    },
    onNewWindow() {
      void openNewWindow({ app, shell, state })
    },
  })

  if (state.isRunningVersionForFirstTime()) {
    await windowState.window.webContents.session.clearCache()
  }

  const host = createExtensionsServer()
  state.store.set(StoreKeys.ExtServerHost, host)

  /**
   * Close the keychain window after the main window is created, otherwise the
   * app will quit automatically
   */
  keychainWindow?.close()

  if ((isWindows() || isLinux()) && windowState.trayManager.shouldMinimizeToTray()) {
    windowState.trayManager.createTrayIcon()
  }

  void windowState.window.loadURL(state.startUrl)
}
