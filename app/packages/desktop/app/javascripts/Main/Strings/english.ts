import { Strings } from './types'

export const englishMenuRoleLabels = {
  undo: 'Undo',
  redo: 'Redo',
  cut: 'Cut',
  copy: 'Copy',
  paste: 'Paste',
  pasteandmatchstyle: 'Paste and Match Style',
  selectall: 'Select All',
  reload: 'Reload',
  toggledevtools: 'Toggle Developer Tools',
  resetzoom: 'Actual Size',
  zoomin: 'Zoom In',
  zoomout: 'Zoom Out',
  togglefullscreen: 'Toggle Full Screen',
  window: 'Window',
  help: 'Help',
  about: 'About {{appName}}',
  services: 'Services',
  hide: 'Hide {{appName}}',
  hideothers: 'Hide Others',
  unhide: 'Show All',
  quit: 'Quit {{appName}}',
  startspeaking: 'Start Speaking',
  stopspeaking: 'Stop Speaking',
} as const

export const englishPlaintextBackupNames = { untitled: 'Untitled', untagged: 'Untagged' }

export function createEnglishStrings(locale = 'en-US'): Strings {
  return {
    menuRoles: englishMenuRoleLabels,
    selectFolder: 'Select Folder',
    plaintextBackup: englishPlaintextBackupNames,
    appMenu: {
      edit: 'Edit',
      view: 'View',
      hideMenuBar: 'Hide Menu Bar',
      useThemedMenuBar: 'Use Themed Menu Bar',
      minimizeToTrayOnClose: 'Minimize To Tray On Close',
      backups: 'Backups',
      enableAutomaticUpdates: 'Enable Automatic Updates',
      notifyAboutUpdates: 'Notify Me About Updates',
      automaticUpdatesDisabled: 'Automatic Updates Disabled',
      disableAutomaticBackups: 'Disable Automatic Backups',
      enableAutomaticBackups: 'Enable Automatic Backups',
      reportIssue: 'Report an Issue',
      website: 'Website',
      gitHub: 'GitHub',
      discord: 'Upstream Discord',
      twitter: 'Upstream Twitter',
      toggleErrorConsole: 'Toggle Error Console',
      openDataDirectory: 'Open Data Directory',
      clearCacheAndReload: 'Clear Cache and Reload',
      speech: 'Speech',
      newWindow: 'New Window',
      close: 'Close',
      minimize: 'Minimize',
      zoom: 'Zoom',
      bringAllToFront: 'Bring All to Front',
      checkForUpdate: 'Check for Update',
      checkingForUpdate: 'Checking for update…',
      updateAvailable: '(1) Update Available',
      updates: 'Updates',
      releaseNotes: 'Release Notes',
      openDownloadLocation: 'Open Download Location',
      downloadingUpdate: 'Downloading Update…',
      manuallyDownloadUpdate: 'Manually Download Update',
      spellcheckerLanguages: 'Spellchecker Languages',
      installPendingUpdate(versionNumber: string) {
        return `Install Pending Update (${versionNumber})`
      },
      lastUpdateCheck(date: Date) {
        return `Last checked ${date.toLocaleString(locale)}`
      },
      version(number: string) {
        return `Version: ${number}`
      },
      yourVersion(number: string) {
        return `Your Version: ${number}`
      },
      latestVersion(number: string) {
        return `Latest Version: ${number}`
      },
      viewReleaseNotes(versionNumber: string) {
        return `View ${versionNumber} Release Notes`
      },
      preferencesChanged: {
        title: 'Preference Changed',
        message:
          'Your menu bar preference has been saved. Please restart the ' + 'application for the change to take effect.',
      },
      security: {
        security: 'Security',
        useKeyringtoStorePassword: 'Use password storage to store password',
        enabledKeyringAccessMessage:
          "Standard Red Notes will try to use your system's password storage " +
          'facility to store your password the next time you start it.',
        enabledKeyringQuitNow: 'Quit Now',
        enabledKeyringPostpone: 'Postpone',
      },
    },
    contextMenu: {
      learnSpelling: 'Learn Spelling',
      noSuggestions: 'No Suggestions',
    },
    tray: {
      show: 'Show',
      hide: 'Hide',
      quit: 'Quit',
    },
    extensions: {
      missingExtension:
        'The extension was not found on your system, possibly because it is ' +
        "still downloading. If the extension doesn't load, " +
        'try uninstalling then reinstalling the extension.',
      unableToLoadExtension:
        'Unable to load extension. Please restart the application and ' +
        'try again. If the issue persists, try uninstalling then ' +
        'reinstalling the extension.',
    },
    updates: {
      automaticUpdatesEnabled: {
        title: 'Automatic Updates Enabled.',
        message:
          'Automatic updates have been enabled. Please note that ' +
          'this functionality is currently in beta, and that you are advised ' +
          'to periodically check in and ensure you are running the ' +
          'latest version.',
      },
      finishedChecking: {
        title: 'Finished checking for updates.',
        acknowledge: 'OK',
        error(description: string) {
          return (
            'An issue occurred while checking for updates. ' +
            'Please try again.\nIf this issue persists please contact ' +
            `support with the following information: ${description}`
          )
        },
        updateAvailable(newVersion: string) {
          return (
            `A new update is available (version ${newVersion}). ` +
            'You can wait for the app to update itself, or manually ' +
            'download and install this update.'
          )
        },
        noUpdateAvailable(currentVersion: string) {
          return `Your version (${currentVersion}) is the latest available version.`
        },
      },
      updateReady: {
        title: 'Update Ready',
        message(version: string) {
          return `A new update (version ${version}) is ready to install.`
        },
        quitAndInstall: 'Quit and Install',
        installLater: 'Install Later',
        noRecentBackupMessage:
          'An update is ready to install, but your backups folder does not ' +
          'appear to contain a recent enough backup. Please download a ' +
          'backup manually before proceeding with the installation.',
        noRecentBackupDetail(lastBackupDate: number | null) {
          const downloadInstructions =
            'You can download a backup from the Account menu ' + 'in the bottom-left corner of the app.'
          const lastAutomaticBackup =
            lastBackupDate === null
              ? 'Your backups folder is empty.'
              : `Your latest automatic backup is from ${new Date(lastBackupDate).toLocaleString(locale)}.`
          return `${downloadInstructions}\n${lastAutomaticBackup}`
        },
        noRecentBackupChecbox: 'I have downloaded a backup, proceed with installation',
      },
      errorDownloading: {
        title: 'Error Downloading',
        message: 'An error occurred while trying to download your ' + 'update file. Please try again.',
      },
      updateNotification: {
        title: 'Update Available',
        body(newVersion: string) {
          return `A new version (${newVersion}) is available. Click to view the release.`
        },
      },
      downloadNotification: {
        title: 'Update Ready',
        body: '{appName} version {version} has been downloaded and will be automatically installed on exit.',
      },
      unknownVersionName: 'Unknown',
    },
  }
}
