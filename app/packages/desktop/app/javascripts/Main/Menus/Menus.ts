import { AppState } from 'app/AppState'
import {
  app,
  BrowserWindow,
  ContextMenuParams,
  dialog,
  Menu,
  MenuItemConstructorOptions,
  shell,
  WebContents,
} from 'electron'
import { autorun } from 'mobx'
import { createLanguageNameFormatter } from '@web/Internationalization/Locales'
import { Store } from '../Store/Store'
import { StoreKeys } from '../Store/StoreKeys'
import { appMenu as str, contextMenu, getDesktopInterfaceLanguage, menuRoleLabel, updates } from '../Strings'
import { TrayManager } from '../TrayManager'
import { autoUpdatingAvailable, UpdateRepo, UpdateRepoReleasesUrl } from '../Types/Constants'
import { isLinux, isMac } from '../Types/Platforms'
import { checkForUpdate, openChangelog, showUpdateInstallationDialog } from '../UpdateManager'
import { isDev } from '../Utils/Utils'
import { SpellcheckerManager } from './../SpellcheckerManager'
import { MenuManagerInterface } from './MenuManagerInterface'

export const enum MenuId {
  SpellcheckerLanguages = 'SpellcheckerLanguages',
}

const Separator: MenuItemConstructorOptions = {
  type: 'separator',
}

function localizeMenuTemplate(template: MenuItemConstructorOptions[]): MenuItemConstructorOptions[] {
  return template.map((item) => {
    const localized = { ...item }
    if (item.label === undefined && item.role) {
      const label = menuRoleLabel(item.role, app.name)
      if (label !== undefined) {
        localized.label = label
      }
    }
    if (Array.isArray(item.submenu)) {
      localized.submenu = localizeMenuTemplate(item.submenu)
    }
    return localized
  })
}

export function buildContextMenu(webContents: WebContents, params: ContextMenuParams): Menu {
  if (!params.isEditable) {
    return buildMenu([
      {
        role: 'copy',
      },
    ])
  }

  return buildMenu([
    ...suggestionsMenu(params.selectionText, params.misspelledWord, params.dictionarySuggestions, webContents),
    Separator,
    {
      role: 'undo',
    },
    {
      role: 'redo',
    },
    Separator,
    {
      role: 'cut',
    },
    {
      role: 'copy',
    },
    {
      role: 'paste',
    },
    {
      role: 'pasteAndMatchStyle',
    },
    {
      role: 'selectAll',
    },
  ])
}

function buildMenu(template: MenuItemConstructorOptions[]): Menu {
  return Menu.buildFromTemplate(localizeMenuTemplate(template))
}

function suggestionsMenu(
  selection: string,
  misspelledWord: string,
  suggestions: string[],
  webContents: WebContents,
): MenuItemConstructorOptions[] {
  if (misspelledWord.length === 0) {
    return []
  }

  const learnSpelling = {
    label: contextMenu().learnSpelling,
    click() {
      webContents.session.addWordToSpellCheckerDictionary(misspelledWord)
    },
  }

  if (suggestions.length === 0) {
    return [
      {
        label: contextMenu().noSuggestions,
        enabled: false,
      },
      Separator,
      learnSpelling,
    ]
  }

  return [
    ...suggestions.map((suggestion) => ({
      label: suggestion,
      click() {
        webContents.replaceMisspelling(suggestion)
      },
    })),
    Separator,
    learnSpelling,
  ]
}

export function createMenuManager({
  window,
  appState,
  trayManager,
  store,
  spellcheckerManager,
  onNewWindow,
}: {
  window: Electron.BrowserWindow
  appState: AppState
  trayManager: TrayManager
  store: Store
  spellcheckerManager?: SpellcheckerManager
  onNewWindow?: () => void
}): MenuManagerInterface {
  let menu: Menu

  function reload() {
    menu = buildMenu([
      ...(isMac() ? [macAppMenu(app.name)] : []),
      editMenu(spellcheckerManager, reload),
      viewMenu(window, store, reload),
      windowMenu(store, trayManager, reload, onNewWindow),
      updateMenu(window, appState),
      ...(isLinux() ? [keyringMenu(window, store)] : []),
      helpMenu(window, shell),
    ])
    Menu.setApplicationMenu(menu)
  }
  autorun(() => {
    reload()
  })

  return {
    reload,
    popupMenu() {
      if (isDev()) {
        /** Check the state */
        if (!menu) {
          throw new Error('called popupMenu() before loading')
        }
      }
      menu?.popup()
    },
  }
}

const enum Roles {
  Undo = 'undo',
  Redo = 'redo',
  Cut = 'cut',
  Copy = 'copy',
  Paste = 'paste',
  PasteAndMatchStyle = 'pasteAndMatchStyle',
  SelectAll = 'selectAll',
  Reload = 'reload',
  ToggleDevTools = 'toggleDevTools',
  ResetZoom = 'resetZoom',
  ZoomIn = 'zoomIn',
  ZoomOut = 'zoomOut',
  ToggleFullScreen = 'togglefullscreen',
  Window = 'window',
  Minimize = 'minimize',
  Close = 'close',
  Help = 'help',
  About = 'about',
  Services = 'services',
  Hide = 'hide',
  HideOthers = 'hideOthers',
  UnHide = 'unhide',
  Quit = 'quit',
  StartSpeaking = 'startSpeaking',
  StopSpeaking = 'stopSpeaking',
  Zoom = 'zoom',
  Front = 'front',
}

const KeyCombinations = {
  CmdOrCtrlW: 'CmdOrCtrl + W',
  CmdOrCtrlM: 'CmdOrCtrl + M',
  CmdOrCtrlShiftN: 'CmdOrCtrl + Shift + N',
  AltM: 'Alt + m',
}

const enum MenuItemTypes {
  CheckBox = 'checkbox',
  Radio = 'radio',
}

const Urls = {
  Support: `https://github.com/${UpdateRepo.owner}/${UpdateRepo.repo}/issues`,
  Website: 'https://supermarsx.github.io/standard-red-notes/',
  GitHub: `https://github.com/${UpdateRepo.owner}/${UpdateRepo.repo}`,
  Discord: 'https://standardnotes.com/discord',
  Twitter: 'https://twitter.com/StandardNotes',
  GitHubReleases: UpdateRepoReleasesUrl,
}

function macAppMenu(appName: string): MenuItemConstructorOptions {
  return {
    role: 'appMenu',
    label: appName,
    submenu: [
      {
        role: Roles.About,
      },
      Separator,
      {
        role: Roles.Services,
        submenu: [],
      },
      Separator,
      {
        role: Roles.Hide,
      },
      {
        role: Roles.HideOthers,
      },
      {
        role: Roles.UnHide,
      },
      Separator,
      {
        role: Roles.Quit,
      },
    ],
  }
}

function editMenu(
  spellcheckerManager: SpellcheckerManager | undefined,
  reload: () => void,
): MenuItemConstructorOptions {
  if (isDev()) {
    /** Check for invalid state */
    if (!isMac() && spellcheckerManager === undefined) {
      throw new Error('spellcheckerManager === undefined')
    }
  }

  return {
    role: 'editMenu',
    label: str().edit,
    submenu: [
      {
        role: Roles.Undo,
      },
      {
        role: Roles.Redo,
      },
      Separator,
      {
        role: Roles.Cut,
      },
      {
        role: Roles.Copy,
      },
      {
        role: Roles.Paste,
      },
      {
        role: Roles.PasteAndMatchStyle,
      },
      {
        role: Roles.SelectAll,
      },
      ...(isMac() ? [Separator, macSpeechMenu()] : [spellcheckerMenu(spellcheckerManager!, reload)]),
    ],
  }
}

function macSpeechMenu(): MenuItemConstructorOptions {
  return {
    label: str().speech,
    submenu: [
      {
        role: Roles.StartSpeaking,
      },
      {
        role: Roles.StopSpeaking,
      },
    ],
  }
}

function spellcheckerMenu(spellcheckerManager: SpellcheckerManager, reload: () => void): MenuItemConstructorOptions {
  const formatName = createLanguageNameFormatter(getDesktopInterfaceLanguage())
  return {
    id: MenuId.SpellcheckerLanguages,
    label: str().spellcheckerLanguages,
    submenu: spellcheckerManager.languages().map(({ name, code, enabled }): MenuItemConstructorOptions => ({
      ...{},
      label: formatName(code, name),
      type: MenuItemTypes.CheckBox,
      checked: enabled,
      click: () => {
        if (enabled) {
          spellcheckerManager.removeLanguage(code)
        } else {
          spellcheckerManager.addLanguage(code)
        }
        reload()
      },
    })),
  }
}

function viewMenu(window: Electron.BrowserWindow, store: Store, reload: () => void): MenuItemConstructorOptions {
  return {
    label: str().view,
    submenu: [
      {
        role: Roles.Reload,
      },
      {
        role: Roles.ToggleDevTools,
      },
      Separator,
      {
        role: Roles.ResetZoom,
      },
      {
        role: Roles.ZoomIn,
      },
      {
        role: Roles.ZoomOut,
      },
      Separator,
      {
        role: Roles.ToggleFullScreen,
      },
      ...(isMac() ? [] : [Separator, ...menuBarOptions(window, store, reload)]),
    ],
  }
}

function menuBarOptions(window: Electron.BrowserWindow, store: Store, reload: () => void) {
  const useSystemMenuBar = store.get(StoreKeys.UseSystemMenuBar)
  let isMenuBarVisible = store.get(StoreKeys.MenuBarVisible)
  window.setMenuBarVisibility(isMenuBarVisible)
  return [
    {
      visible: !isMac() && useSystemMenuBar,
      label: str().hideMenuBar,
      accelerator: KeyCombinations.AltM,
      click: () => {
        isMenuBarVisible = !isMenuBarVisible
        window.setMenuBarVisibility(isMenuBarVisible)
        store.set(StoreKeys.MenuBarVisible, isMenuBarVisible)
      },
    },
    {
      label: str().useThemedMenuBar,
      type: MenuItemTypes.CheckBox,
      checked: !useSystemMenuBar,
      click: () => {
        store.set(StoreKeys.UseSystemMenuBar, !useSystemMenuBar)
        reload()
        void dialog.showMessageBox({
          title: str().preferencesChanged.title,
          message: str().preferencesChanged.message,
          buttons: [updates().finishedChecking.acknowledge],
        })
      },
    },
  ]
}

function windowMenu(
  store: Store,
  trayManager: TrayManager,
  reload: () => void,
  onNewWindow?: () => void,
): MenuItemConstructorOptions {
  return {
    role: Roles.Window,
    submenu: [
      ...(onNewWindow
        ? [
            {
              label: str().newWindow,
              accelerator: KeyCombinations.CmdOrCtrlShiftN,
              click() {
                onNewWindow()
              },
            } as MenuItemConstructorOptions,
            Separator,
          ]
        : []),
      {
        role: Roles.Minimize,
      },
      {
        role: Roles.Close,
      },
      Separator,
      ...(isMac() ? macWindowItems() : [minimizeToTrayItem(store, trayManager, reload)]),
    ],
  }
}

function macWindowItems(): MenuItemConstructorOptions[] {
  return [
    {
      label: str().close,
      accelerator: KeyCombinations.CmdOrCtrlW,
      role: Roles.Close,
    },
    {
      label: str().minimize,
      accelerator: KeyCombinations.CmdOrCtrlM,
      role: Roles.Minimize,
    },
    {
      label: str().zoom,
      role: Roles.Zoom,
    },
    Separator,
    {
      label: str().bringAllToFront,
      role: Roles.Front,
    },
  ]
}

function minimizeToTrayItem(store: Store, trayManager: TrayManager, reload: () => void) {
  const minimizeToTray = trayManager.shouldMinimizeToTray()
  return {
    label: str().minimizeToTrayOnClose,
    type: MenuItemTypes.CheckBox,
    checked: minimizeToTray,
    click() {
      store.set(StoreKeys.MinimizeToTray, !minimizeToTray)
      if (trayManager.shouldMinimizeToTray()) {
        trayManager.createTrayIcon()
      } else {
        trayManager.destroyTrayIcon()
      }
      reload()
    },
  }
}

function updateMenu(window: BrowserWindow, appState: AppState) {
  const updateState = appState.updates
  let label
  if (updateState.checkingForUpdate) {
    label = str().checkingForUpdate
  } else if (updateState.updateNeeded) {
    label = str().updateAvailable
  } else {
    label = str().updates
  }
  const submenu: MenuItemConstructorOptions[] = []
  const structure = { label, submenu }

  if (autoUpdatingAvailable) {
    if (updateState.autoUpdateDownloaded && updateState.latestVersion) {
      submenu.push({
        label: str().installPendingUpdate(updateState.latestVersion),
        click() {
          void showUpdateInstallationDialog(window, appState)
        },
      })
    }

    submenu.push({
      type: 'checkbox',
      checked: updateState.enableAutoUpdate,
      label: str().enableAutomaticUpdates,
      click() {
        updateState.toggleAutoUpdate()
      },
    })

    submenu.push({
      type: 'checkbox',
      checked: updateState.notifyUpdates,
      label: str().notifyAboutUpdates,
      click() {
        updateState.toggleNotifyUpdates()
      },
    })

    submenu.push(Separator)
  }

  const latestVersion = updateState.latestVersion

  submenu.push({
    label: str().yourVersion(appState.version),
  })

  submenu.push({
    label: latestVersion ? str().latestVersion(latestVersion) : str().releaseNotes,
    click() {
      openChangelog(updateState)
    },
  })

  if (latestVersion) {
    submenu.push({
      label: str().viewReleaseNotes(latestVersion),
      click() {
        openChangelog(updateState)
      },
    })
  }

  if (autoUpdatingAvailable) {
    submenu.push(Separator)

    if (!updateState.checkingForUpdate) {
      submenu.push({
        label: str().checkForUpdate,
        click() {
          void checkForUpdate(appState, updateState, true)
        },
      })
    }

    if (updateState.lastCheck && !updateState.checkingForUpdate) {
      submenu.push({
        label: str().lastUpdateCheck(updateState.lastCheck),
      })
    }
  }

  return structure
}

function helpMenu(window: Electron.BrowserWindow, shell: Electron.Shell) {
  return {
    role: Roles.Help,
    submenu: [
      {
        label: str().reportIssue,
        click() {
          void shell.openExternal(Urls.Support)
        },
      },
      {
        label: str().website,
        click() {
          void shell.openExternal(Urls.Website)
        },
      },
      {
        label: str().gitHub,
        click() {
          void shell.openExternal(Urls.GitHub)
        },
      },
      {
        label: str().discord,
        click() {
          void shell.openExternal(Urls.Discord)
        },
      },
      {
        label: str().twitter,
        click() {
          void shell.openExternal(Urls.Twitter)
        },
      },
      Separator,
      {
        label: str().toggleErrorConsole,
        click() {
          window.webContents.toggleDevTools()
        },
      },
      {
        label: str().openDataDirectory,
        click() {
          const userDataPath = app.getPath('userData')
          void shell.openPath(userDataPath)
        },
      },
      {
        label: str().clearCacheAndReload,
        async click() {
          await window.webContents.session.clearCache()
          window.reload()
        },
      },
      Separator,
      {
        label: str().version(app.getVersion()),
        click() {
          void shell.openExternal(Urls.GitHubReleases)
        },
      },
    ],
  }
}

/** It's called keyring on Ubuntu */
function keyringMenu(window: BrowserWindow, store: Store): MenuItemConstructorOptions {
  const useNativeKeychain = store.get(StoreKeys.UseNativeKeychain)
  return {
    label: str().security.security,
    submenu: [
      {
        enabled: !useNativeKeychain,
        checked: useNativeKeychain ?? false,
        type: 'checkbox',
        label: str().security.useKeyringtoStorePassword,
        async click() {
          store.set(StoreKeys.UseNativeKeychain, true)
          const { response } = await dialog.showMessageBox(window, {
            message: str().security.enabledKeyringAccessMessage,
            buttons: [str().security.enabledKeyringQuitNow, str().security.enabledKeyringPostpone],
          })
          if (response === 0) {
            app.quit()
          }
        },
      },
    ],
  }
}
