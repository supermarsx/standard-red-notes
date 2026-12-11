import { Language } from '../SpellcheckerManager'

export enum StoreKeys {
  ExtServerHost = 'extServerHost',
  UseSystemMenuBar = 'useSystemMenuBar',
  MenuBarVisible = 'isMenuBarVisible',
  MinimizeToTray = 'minimizeToTray',
  EnableAutoUpdate = 'enableAutoUpdates',
  NotifyUpdates = 'notifyUpdates',
  ZoomFactor = 'zoomFactor',
  SelectedSpellCheckerLanguageCodes = 'selectedSpellCheckerLanguageCodes',
  UseNativeKeychain = 'useNativeKeychain',
  LastRunVersion = 'LastRunVersion',
  LastInterfaceLanguage = 'lastInterfaceLanguage',

  HomeServerDataLocation = 'HomeServerDataLocation',

  LegacyTextBackupsLocation = 'backupsLocation',
  LegacyTextBackupsDisabled = 'backupsDisabled',

  LegacyFileBackupsEnabled = 'fileBackupsEnabled',
  LegacyFileBackupsLocation = 'fileBackupsLocation',
}

export interface StoreData {
  [StoreKeys.ExtServerHost]: string
  [StoreKeys.UseSystemMenuBar]: boolean
  [StoreKeys.MenuBarVisible]: boolean
  [StoreKeys.MinimizeToTray]: boolean
  [StoreKeys.EnableAutoUpdate]: boolean
  [StoreKeys.NotifyUpdates]: boolean
  [StoreKeys.UseNativeKeychain]: boolean | null
  [StoreKeys.ZoomFactor]: number
  [StoreKeys.SelectedSpellCheckerLanguageCodes]: Set<Language> | null
  [StoreKeys.LastRunVersion]: string
  [StoreKeys.LastInterfaceLanguage]?: string

  [StoreKeys.LegacyTextBackupsLocation]: string
  [StoreKeys.LegacyTextBackupsDisabled]: boolean

  [StoreKeys.LegacyFileBackupsEnabled]: boolean
  [StoreKeys.LegacyFileBackupsLocation]: string
}
