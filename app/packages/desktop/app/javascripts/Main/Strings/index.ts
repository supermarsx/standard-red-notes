import { isDev } from '../Utils/Utils'
import { DEFAULT_LOCALE, detectInterfaceLanguage, SUPPORTED_LOCALE_CODES } from '@web/Internationalization/Locales'
import { createEnglishStrings, englishMenuRoleLabels, englishPlaintextBackupNames } from './english'
import dialogCatalogs from './dialogCatalogs.json'
import homeServerConfigurationCatalogs from './homeServerConfigurationCatalogs.json'
import menuCatalogs from './menuCatalogs.json'
import menuRoleCatalogs from './menuRoleCatalogs.json'
import { Strings } from './types'

type StringTemplates<Value> = Value extends (value: never) => string
  ? string
  : Value extends object
    ? { [Key in keyof Value]: StringTemplates<Value[Key]> }
    : Value

type MenuCopy = Pick<StringTemplates<Strings>, 'appMenu' | 'contextMenu' | 'tray'>
type UpdateCopy = StringTemplates<Strings['updates']>
type DialogCopy = {
  extensions: Strings['extensions']
  selectFolder: Strings['selectFolder']
  plaintextBackup: Strings['plaintextBackup']
  updates: Omit<UpdateCopy, 'updateReady' | 'downloadNotification'> & {
    updateReady: Omit<UpdateCopy['updateReady'], 'noRecentBackupDetail'> & {
      backupInstructions: string
      backupFolderEmpty: string
      lastBackup: string
    }
    downloadNotificationBody: string
  }
}

const localizedMenus: Readonly<Partial<Record<string, MenuCopy>>> = menuCatalogs
const localizedMenuRoles: Readonly<Partial<Record<string, Strings['menuRoles']>>> = menuRoleCatalogs
const localizedDialogs: Readonly<Partial<Record<string, DialogCopy>>> = dialogCatalogs satisfies Readonly<
  Record<keyof typeof menuCatalogs, DialogCopy>
>

let strings: Strings
let interfaceLanguage: string | undefined

/**
 * MUST be called (once) before using any other export in this file.
 * @param locale The Electron application locale
 * @param preferredLanguages Ordered system languages if the app locale is unsupported
 * @param lastInterfaceLanguage Last active interface language, when available before the renderer starts
 * @see https://www.electronjs.org/docs/api/locales
 */
export function initializeStrings(
  locale: string,
  preferredLanguages: readonly string[] = [],
  lastInterfaceLanguage?: string,
): void {
  if (isDev()) {
    if (strings) {
      throw new Error('`strings` has already been initialized')
    }
  }

  if (strings) {
    return
  }

  setDesktopInterfaceLanguage(detectInterfaceLanguage([lastInterfaceLanguage ?? '', locale, ...preferredLanguages]))
}

export function setDesktopInterfaceLanguage(locale: string): boolean {
  if (!SUPPORTED_LOCALE_CODES.includes(locale) || locale === interfaceLanguage) {
    return false
  }
  strings = stringsForLocale(locale)
  interfaceLanguage = locale
  return true
}

export function getDesktopInterfaceLanguage(): string {
  return interfaceLanguage ?? DEFAULT_LOCALE
}

export function str(): Strings {
  if (isDev()) {
    if (!strings) {
      throw new Error('tried to access strings before they were initialized.')
    }
  }
  return strings
}

export function appMenu() {
  return str().appMenu
}

export function contextMenu() {
  return str().contextMenu
}

export function menuRoleLabel(role: string, appName: string, copy = str()): string | undefined {
  const key = role.toLowerCase()
  if (key === 'minimize' || key === 'close') {
    return copy.appMenu[key]
  }
  return copy.menuRoles[key]?.replace('{{appName}}', () => appName)
}

export function tray() {
  return str().tray
}

export function extensions() {
  return str().extensions
}

export function updates() {
  return str().updates
}

export function plaintextBackupNames(): Strings['plaintextBackup'] {
  return strings?.plaintextBackup ?? englishPlaintextBackupNames
}

type HomeServerConfigurationInfo = (typeof homeServerConfigurationCatalogs)['en-US']
const localizedHomeServerConfigurationInfo: Readonly<Partial<Record<string, HomeServerConfigurationInfo>>> =
  homeServerConfigurationCatalogs

export function homeServerConfigurationInfo(locale = getDesktopInterfaceLanguage()): HomeServerConfigurationInfo {
  return (
    localizedHomeServerConfigurationInfo[detectInterfaceLanguage([locale])] ?? homeServerConfigurationCatalogs['en-US']
  )
}

export function stringsForLocale(requestedLocale: string): Strings {
  const locale = detectInterfaceLanguage([requestedLocale])
  const copy = localizedMenus[locale]
  const dialogs = localizedDialogs[locale]
  if (!copy || !dialogs) {
    return createEnglishStrings(locale)
  }

  const { appMenu, contextMenu, tray } = copy
  const { finishedChecking, updateReady, updateNotification, downloadNotificationBody, ...updates } = dialogs.updates
  const { backupInstructions, backupFolderEmpty, lastBackup, ...ready } = updateReady
  const render = (template: string, value: string) => template.replace('{{value}}', () => value)
  return {
    extensions: dialogs.extensions,
    selectFolder: dialogs.selectFolder,
    plaintextBackup: dialogs.plaintextBackup,
    contextMenu,
    menuRoles: localizedMenuRoles[locale] ?? englishMenuRoleLabels,
    tray,
    appMenu: {
      ...appMenu,
      installPendingUpdate: (version) => render(appMenu.installPendingUpdate, version),
      lastUpdateCheck: (date) => render(appMenu.lastUpdateCheck, date.toLocaleString(locale)),
      version: (version) => render(appMenu.version, version),
      yourVersion: (version) => render(appMenu.yourVersion, version),
      latestVersion: (version) => render(appMenu.latestVersion, version),
      viewReleaseNotes: (version) => render(appMenu.viewReleaseNotes, version),
    },
    updates: {
      ...updates,
      finishedChecking: {
        ...finishedChecking,
        error: (description) => render(finishedChecking.error, description),
        updateAvailable: (version) => render(finishedChecking.updateAvailable, version),
        noUpdateAvailable: (version) => render(finishedChecking.noUpdateAvailable, version),
      },
      updateReady: {
        ...ready,
        message: (version) => render(ready.message, version),
        noRecentBackupDetail(lastBackupDate) {
          const detail =
            lastBackupDate === null
              ? backupFolderEmpty
              : render(lastBackup, new Date(lastBackupDate).toLocaleString(locale))
          return `${backupInstructions}\n${detail}`
        },
      },
      updateNotification: {
        title: updateNotification.title,
        body: (version) => render(updateNotification.body, version),
      },
      downloadNotification: {
        title: ready.title,
        body: downloadNotificationBody,
      },
    },
  }
}

export const AppName = 'Standard Red Notes'
export const LegacyAppName = 'Standard Notes'
