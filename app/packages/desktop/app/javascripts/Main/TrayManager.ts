import { Menu, Tray } from 'electron'
import { desktopIconPath, watchDesktopIcon } from './DesktopIcon'
import { Store } from './Store/Store'
import { StoreKeys } from './Store/StoreKeys'
import { AppName, tray as str } from './Strings'
import { isLinux, isWindows } from './Types/Platforms'

export interface TrayManager {
  shouldMinimizeToTray(): boolean
  createTrayIcon(): void
  destroyTrayIcon(): void
  reload(): void
}

export function createTrayManager(window: Electron.BrowserWindow, store: Store): TrayManager {
  let tray: Tray | undefined
  let stopWatchingIcon: (() => void) | undefined

  function showWindow() {
    window.show()

    if (isLinux()) {
      /* On some versions of GNOME the window may not be on top when
      restored. */
      window.setAlwaysOnTop(true)
      window.focus()
      window.setAlwaysOnTop(false)
    }
  }

  function destroyTrayIcon() {
    if (!tray) {
      return
    }

    window.off('hide', updateContextMenu)
    window.off('focus', updateContextMenu)
    window.off('blur', updateContextMenu)
    stopWatchingIcon?.()
    stopWatchingIcon = undefined
    tray.destroy()
    tray = undefined
  }

  function updateContextMenu() {
    if (!tray) {
      return
    }
    const visible = window.isVisible()
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { id: 'SHOW_WINDOW', label: str().show, visible: !visible, click: showWindow },
        { id: 'HIDE_WINDOW', label: str().hide, visible, click: () => window.hide() },
        { type: 'separator' },
        { role: 'quit', label: str().quit },
      ]),
    )
  }

  window.once('closed', destroyTrayIcon)

  return {
    shouldMinimizeToTray() {
      return store.get(StoreKeys.MinimizeToTray)
    },

    createTrayIcon() {
      if (tray) {
        return
      }
      tray = new Tray(desktopIconPath(256))
      stopWatchingIcon = watchDesktopIcon(256, (icon) => tray?.setImage(icon))
      tray.setToolTip(AppName)

      if (isWindows()) {
        /* On Windows, right-clicking invokes the menu, as opposed to
        left-clicking for the other platforms. So we map left-clicking
        to the conventional action of showing the app. */
        tray.on('click', showWindow)
      }

      updateContextMenu()

      window.on('hide', updateContextMenu)
      window.on('focus', updateContextMenu)
      window.on('blur', updateContextMenu)
    },

    destroyTrayIcon,
    reload: updateContextMenu,
  }
}
