/**
 * English strings for preference-pane bodies (General, Security, Appearance,
 * Backups, Sync, Plugins, Labs, etc. — the content inside each pane, distinct
 * from the `preferences` namespace which holds the pane titles/nav). Source of
 * truth: other locales fall back to these until translated.
 */
import styleProfileTransfer from './styleProfileTransfer'
import appUpdateNotice from './appUpdateNotice'
import { ACHIEVEMENTS } from '@/Achievements/achievementDefinitions'
import { englishNotificationCopy } from '../notificationCopy'
import { achievementDescriptionKey, achievementNameKey } from '@/Achievements/achievementCopy'
import achievementSettings from './achievementSettings'
import survivorSwitchDetails from './survivorSwitchDetails'
import documentationChrome from './documentationChrome'
import caldavDueDates from './caldavDueDates'
import syncExtras from './syncExtras'
import generalExtras from './generalExtras'
import autoEmptyTrash from './autoEmptyTrash'
import { coverSettingsCopy } from './noteCovers'
import notePaneLayouts from './notePaneLayouts'
import emailRemindersSettings from './emailRemindersSettings'
import panelSettings from './panelSettings'
import storageUsage from './storageUsage'
import componentPermissions from './componentPermissions'
import moments from './moments'
import adminRevisionPolicy from './adminRevisionPolicy'
import undecryptedItems from './undecryptedItems'
import mermaidHighlightSettings from './mermaidHighlightSettings'
import serverAccessKey from './serverAccessKey'
import preferencesEditorDefaults from './preferencesEditorDefaults'
import syncDiagnosticsExtras from './syncDiagnosticsExtras'
import conflictTab from './conflictTab'
import coreNotices from './coreNotices'
import adminDiagnosticsUi from './adminDiagnosticsUi'
import adminDiagnosticsChecks from './adminDiagnosticsChecks'
import { settingsLabels } from './fileAndPolicyLabels'
import paletteCommands from './paletteCommands'
import adminProfilesExtras from './adminProfilesExtras'
import adminProfileDetails from './adminProfileDetails'
import shortcutHelp from './shortcutHelp'
import adminServerShell from './adminServerShell'
import adminServiceControls from './adminServiceControls'
import adminHealthReport from './adminHealthReport'
import calendarAggregate from './calendarAggregate'
import calendarEditor from './calendarEditor'
import bookmarkAggregate from './bookmarkAggregate'
import dashboard from './dashboard'
import constellation from './constellation'
import searchIndexing from './searchIndexing'
import adminSecurityExtras from './adminSecurityExtras'
import adminFactorAndUsage from './adminFactorAndUsage'
import adminSecurityHelp from './adminSecurityHelp'
import adminUserLookup from './adminUserLookup'
import adminUserDirectory from './adminUserDirectory'
import adminUserAccess from './adminUserAccess'
import adminUserMetering from './adminUserMetering'
import adminUserRestrictions from './adminUserRestrictions'
import adminUserFeatures from './adminUserFeatures'
import assistantBehavior from './assistantBehavior'
import assistantDirectModels from './assistantDirectModels'
import adminRegistrationDetails from './adminRegistrationDetails'
import adminIntegrationDetails from './adminIntegrationDetails'
import adminGroupDetails from './adminGroupDetails'
import adminAccessPolicies from './adminAccessPolicies'
import adminEmailDeliveryDetails from './adminEmailDeliveryDetails'
import adminAuditUi from './adminAuditUi'
import adminProfileAssignments from './adminProfileAssignments'
import adminLogDetails from './adminLogDetails'
import { editorAppearanceDetails } from './editorAppearanceDetails'
import sessionControls from './sessionControls'
import otherSessionsSignOut from './otherSessionsSignOut'
import assistantConnectionModel from './assistantConnectionModel'
import adminCodexPairing from './adminCodexPairing'
import customThemeSettings from './customThemeSettings'
import { assistantVoiceDetails } from './assistantVoiceDetails'
import assistantVoiceSearchActions from './assistantVoiceSearchActions'
import interfaceAppearanceDetails from './interfaceAppearanceDetails'
import assistantSelectionTools from './assistantSelectionTools'
import { shortcutSettingsDetails } from './shortcutSettingsDetails'
import appPasswordSettings from './appPasswordSettings'
import backupDelivery from './backupDelivery'
import accountSafetySettings from './accountSafetySettings'
import pluginSettings from './pluginSettings'
import localBackup from './localBackup'
import importUi from './importUi'
import footerStatus from './footerStatus'
import homeServerSettings from './homeServerSettings'
import passcodeLock from './passcodeLock'
import passkeySecurity from './passkeySecurity'
import workflowsPane from './workflowsPane'
import totpSettings from './totpSettings'
import inviteSettings from './inviteSettings'
import recentNotesSettings from './recentNotesSettings'
import webhookSettings from './webhookSettings'
import mcpTokenSettings from './mcpTokenSettings'
import trustedDeviceSettings from './trustedDeviceSettings'
import { noteReminderDetails } from './noteReminderDetails'
import { reminderListDetails } from './reminderListDetails'
import { deviceStorageDetails } from './deviceStorageDetails'
import { adminAiConfiguration } from './adminAiConfiguration'
import { deviceStorageItems } from './deviceStorageItems'
import { caldavTokenSettings } from './caldavTokenSettings'
import { accountProfile } from './accountProfile'
import { accountRecovery } from './accountRecovery'
import { homeWorkspace } from './homeWorkspace'

const settings = {
  ...styleProfileTransfer,
  ...assistantSelectionTools,
  ...shortcutSettingsDetails,
  ...appPasswordSettings,
  ...backupDelivery,
  ...accountSafetySettings,
  ...pluginSettings,
  ...localBackup,
  ...importUi,
  ...accountProfile,
  deleteAccountSettingsTitle: 'Delete account',
  deleteAccountSettingsHelp: 'Account deletion is permanent and signs you out on all devices.',
  deleteAccountSettingsAction: 'Delete my account',
  deleteAccountConfirm:
    'Permanently delete your account and its data? You’ll be asked to confirm your account password before deletion.',
  deleteAccountSuccess:
    'The server accepted the deletion request. You’ve been signed out of this account on this device.',
  deleteAccountFailed: 'Could not delete the account. Try again.',
  deleteAccountUnconfirmed: 'Could not confirm account deletion. Check your connection before trying again.',
  deleteAccountReadOnly:
    'This session is read-only. Sign in with a session that can make changes before deleting the account.',
  deleteAccountUpdateRequired: 'Update Standard Red Notes before deleting your account.',
  passwordChangeChecking: 'Checking sync, messages and vault invitations…',
  passwordChangeCheckFailed:
    'Could not finish the checks before changing your password. Check your connection and try again.',
  passwordChangePendingInvites:
    'You have pending vault invitations. Changing your password will delete them. Accept or decline them before continuing if you want to respond.',
  passwordChangeWorking: 'Updating password…',
  passwordChangePendingClose: 'Wait for the password change to finish before closing this window.',
  passwordChangeSuccess: 'Your password has been changed.',
  passwordChangeNewRequired: 'Enter a new password.',
  passwordChangeEmailMissing:
    'Your account email is unavailable on this device. Reconnect your account before changing the password.',
  passwordChangeSyncFailed: 'Sync failed during the password change. Sync your account and try again.',
  passwordChangeFailed: 'Could not change your password. Try again.',
  passwordChangeUnconfirmed:
    'Could not confirm the password change. Keep both passwords available and stay signed in until you verify syncing and sign-in.',
  credentialsTitle: 'Credentials',
  credentialsSignedInAs: 'You’re signed in as <address />.',
  credentialsPasswordChangedAt: 'Current password set on {{date}}.',
  credentialsChangePassword: 'Change password',
  changeEmailTitle: 'Change email',
  changeEmailNewAddress: 'New email address',
  credentialsContinue: 'Continue',
  changeEmailWorking: 'Updating email…',
  changeEmailPendingClose: 'Wait for the email change to finish before closing this window.',
  changeEmailTaken: 'That email address is already in use. Try a different one.',
  changeEmailSyncFailed: 'Sync failed during the email change. Sync your account and try again.',
  changeEmailFailed: 'Could not change your email address. Try again.',
  changeEmailUnconfirmed: 'Could not confirm the email change. Check your account email before trying again.',
  changeEmailSuccess: 'Your email address has been changed.',
  credentialsUpdateApps: 'Keep Standard Red Notes up to date on all your devices.',
  emailMuteSignIn: 'Mute sign-in notification emails',
  emailMuteSignInHelp: 'Turn off email notifications when someone signs in to your account.',
  accountEmailLanguage: 'Account email language',
  emailMuteMarketing: 'Mute marketing emails',
  emailMuteMarketingHelp: 'Turn off emails about offers and promotions.',
  avatarTitle: 'Profile picture',
  avatarInitials: 'Profile initials',
  avatarDescription:
    'Your profile picture appears here and in the account menu. If you haven’t added a photo, the app shows your initials.',
  avatarChange: 'Change photo',
  avatarUpload: 'Upload photo',
  avatarRemove: 'Remove photo',
  avatarProcessing: 'Processing image…',
  avatarFormats: 'PNG, JPEG, WebP or GIF, up to {{size}}.',
  avatarDeviceOnly:
    'The photo is stored on this device. Use Contact discovery to share, change or remove a shared copy.',
  avatarNoFile: 'No file selected.',
  avatarInvalidType: 'Choose a PNG, JPEG, WebP or GIF image.',
  avatarSourceTooLarge: 'The image is too large. Choose a file no larger than {{size}}.',
  avatarDecodeFailed: 'Could not read the selected image.',
  avatarProcessFailed: 'Could not process the image. Try a different photo.',
  avatarSaveFailed: 'Could not update your profile picture. Try again.',
  clearWorkspace: 'Clear workspace',
  clearWorkspaceQuestion: 'Clear this workspace?',
  signOutWorkspaceQuestion: 'Sign out of this workspace?',
  workspaceRemovalUnsynced:
    'Unsynced items: {{count, number}}. If you sign out, these changes will be lost forever. Are you sure you want to sign out?',
  sessionRevokedNotice: 'Your session has been revoked and all local data has been removed from this device.',
  storageDecryptionFailedTitle: 'Storage error',
  storageDecryptionFailedDetail:
    'The app could not decrypt local storage. Restart the app and try again. If the problem persists and you have an account, you can reinstall the app and sign in again. Otherwise, contact {{email}} for support.',
  protectionKeepAppOpen: 'Keep the app open until this process finishes.',
  protectionAddingPasscode: 'Setting passcode…',
  protectionChangingPasscode: 'Changing passcode…',
  protectionRemovingPasscode: 'Removing passcode…',
  protectionUpgradingAccount: 'Upgrading account encryption…',
  protectionUpgradingLocal: 'Upgrading local encryption…',
  protectionAccountUpgraded:
    'Your encryption has been upgraded. Other devices where you’re signed in may ask for your credentials again.',
  protectionLocalUpgraded: 'Your encryption has been upgraded.',
  protectionUpgradeFailed: 'Could not upgrade encryption. Try again.',
  workspaceRemovalConfirmation:
    'This removes the workspace and its data from this device. Data already synced to your account stays there.',
  workspaceRemovalOtherSessions:
    'Other workspaces are signed in, so logs and other session metadata may remain on this device. To clear app data for all workspaces, choose “{{signOutAll}}” under “{{switchWorkspace}}”.',
  workspaceRemovalBackups:
    'Local backups are enabled for this workspace. Review those files to decide what you want to keep.',
  workspaceRemovalViewBackups: 'View backup files',
  ...accountRecovery,
  ...homeWorkspace,
  ...footerStatus,
  ...homeServerSettings,
  ...passcodeLock,
  ...passkeySecurity,
  ...totpSettings,
  ...inviteSettings,
  ...recentNotesSettings,
  ...webhookSettings,
  ...mcpTokenSettings,
  ...trustedDeviceSettings,
  ...noteReminderDetails,
  ...reminderListDetails,
  ...deviceStorageDetails,
  ...adminAiConfiguration,
  ...deviceStorageItems,
  ...caldavTokenSettings,
  ...interfaceAppearanceDetails,
  ...customThemeSettings,
  ...assistantConnectionModel,
  ...adminCodexPairing,
  ...assistantVoiceDetails,
  ...assistantVoiceSearchActions,
  ...syncExtras,
  ...caldavDueDates,
  ...generalExtras,
  ...autoEmptyTrash,
  ...coverSettingsCopy,
  ...notePaneLayouts,
  ...emailRemindersSettings,
  ...panelSettings,
  ...storageUsage,
  ...componentPermissions,
  ...moments,
  ...adminRevisionPolicy,
  ...undecryptedItems,
  ...mermaidHighlightSettings,
  ...serverAccessKey,
  ...preferencesEditorDefaults,
  ...syncDiagnosticsExtras,
  ...conflictTab,
  ...coreNotices,
  ...adminDiagnosticsUi,
  ...adminDiagnosticsChecks,
  ...settingsLabels,
  ...paletteCommands,
  ...adminProfilesExtras,
  ...adminProfileDetails,
  ...shortcutHelp,
  ...adminServerShell,
  ...adminServiceControls,
  ...adminHealthReport,
  ...constellation,
  ...searchIndexing,
  ...adminSecurityExtras,
  ...adminFactorAndUsage,
  ...adminSecurityHelp,
  ...adminUserLookup,
  ...adminUserDirectory,
  ...adminUserAccess,
  ...adminUserMetering,
  ...adminUserRestrictions,
  ...adminUserFeatures,
  ...assistantBehavior,
  ...assistantDirectModels,
  ...adminRegistrationDetails,
  ...adminIntegrationDetails,
  ...adminGroupDetails,
  ...adminAccessPolicies,
  ...adminEmailDeliveryDetails,
  ...adminAuditUi,
  ...adminProfileAssignments,
  ...adminLogDetails,
  ...editorAppearanceDetails,
  ...sessionControls,
  ...otherSessionsSignOut,
  demoPreparing: 'Preparing demo…',
  demoPreparationFailed: 'Could not prepare the demo. The demo link may be invalid or expired.',
  localDatabaseWriteFailed: 'Unable to write to the local database. Restart the app and try again.',
  syncRateLimited: 'Too many requests. Try again later.',
  applicationEventFailed: 'Something went wrong handling an app event. Restart the app if problems persist.',
  storageHealthQuotaExceeded:
    'Local storage could not save data because the browser quota was exceeded or disk space is low. Free space on this computer, then retry saving. Do not clear this site’s data: it may contain unsynced notes.',
  storageHealthDatabaseUnavailable:
    'The local sync database is unavailable on this device. Check free disk space and browser storage permissions, then retry. Do not clear this site’s data: it may contain unsynced notes.',
  storageHealthNearQuota:
    'This site is nearing its browser storage quota. Free disk space before local saves fail. This estimate measures the site’s quota, not the computer’s remaining disk space. Do not clear site data containing unsynced notes.',
  storageHealthSettings: 'Storage settings',
  storageHealthCapExceeded:
    'Local storage usage ({{usage}}) exceeds your configured limit of {{limit}}. Saving and syncing can continue. Free up space or raise the limit in Settings → Storage.',
  localDatabaseLoadFailed:
    'This browser could not load your locally stored notes. Close any other tabs for this app and reload this page. Keep site data to preserve any unsynced notes.',
  importPlanTitle: 'Review import',
  importPlanNote: 'Note',
  importPlanTopic: 'Topic',
  importPlanFile: 'Attachment',
  importPlanPreviewButton: 'Preview import',
  importPlanBackButton: 'Back to files',
  importPlanNewTopic: 'New import topic',
  importPlanDestination: 'Destination for imported notes: {{topic}}',
  importPlanUnreadable: 'This file will be skipped. {{reason}}',
  importPlanBackupEntries: 'Backup entries: {{total, number}}. Existing item IDs: {{existing, number}}.',
  importPlanBackupUndo:
    'Backup restore may update existing items. Batch undo applies to new items from other import formats.',
  importPlanBackupEncrypted: 'Encrypted entries are resolved during restore.',
  importPlanSummary:
    'Will create: {{created, number}}. Skipped: {{skipped, number}}. Matching names: {{sameName, number}}.',
  importPlanNoItems: 'No importable items found in this file.',
  importPlanUntitled: 'Untitled',
  importPlanNameMatch: 'Matching name — will create a separate item',
  importPlanMore: '{{count, number}} more',
  importPlanSkipped: 'Skipped {{name}}. {{reason}}',
  importPlanLinks: 'Relationships to create ({{count, number}})',
  importPlanReading: 'Preparing your import preview…',
  importPlanUndoWorking: 'Undoing the import…',
  importPlanApplying: 'Importing files…',
  importPlanUnavailable: 'Could not finish the import operation. Check your account and permissions.',
  importPlanReceipt: 'Import {{id}} · {{count, number}} items eligible for undo in this session',
  importPlanUndoButton: 'Undo last import',
  importPlanUndoConfirm:
    'Move the imported notes and attachments to Trash and remove the topics created by this import?',
  importPlanUndoDone: 'Import undone. Imported notes and attachments are in Trash.',
  importPlanUndoFailure: 'The import could not be fully undone.',
  importPlanUndoBlocked: 'This batch contains changed or unavailable items. No items were removed.',
  newTab: 'New tab',
  renameTab: 'Rename tab',
  closeNote: 'Close note',
  tabControls: 'Tab controls',
  tabOptions: 'Tab options',
  tabContextMenu: 'Tab context menu',
  pendingSync: 'Pending sync',
  pendingSyncDetail: 'This editor is retained until the server acknowledges its collaboration changes.',
  lockedTabName: '{{title}} — locked: another note will not replace this tab',
  unlockNamedTab: 'Unlock {{title}}',
  lockNamedTab: 'Lock {{title}}',
  unlockTab: 'Unlock tab',
  lockTab: 'Lock tab',
  unlockTabDetail: 'Unlock this tab so another note can replace it',
  lockTabDetail: 'Lock this tab so another note cannot replace it',
  closeOthers: 'Close others',
  closeRight: 'Close following tabs',
  closeAll: 'Close all',
  unsplit: 'Unsplit',
  split: 'Split',
  singleNoteView: 'Return to single note view',
  splitSideBySide: 'Split: show notes side by side',
  adminUsers: 'Users',
  adminGroups: 'Groups & roles',
  adminServer: 'Server',
  adminAi: 'AI',
  adminLogs: 'Logs',
  adminClientHealth: 'Client health',
  healthShare: 'Share client health with this server',
  healthHelp: 'On by default. Turn off for this account on this device to stop sending platform, version, build and counts of activity, errors and sync conflicts. The server estimates affected sessions by day and keeps seven days of summaries. Reports exclude note content, error messages and stack traces.',
  healthStorage: 'Could not save your choice. Check local storage access.',
  adminDiagnostics: 'Diagnostics',
  administrator: 'Administrator',
  constellation: 'Constellation',
  openNotes: 'Open notes',
  workspaceCloseTile: 'Close tile',
  workspaceSplitNeedsTab: 'Open a tab to split',
  workspaceSplitNeedsSpace: 'Splitting is unavailable on small screens',
  workspaceSplitNeedsNoteTab: 'Switch to a note tab to split',
  workspaceOpenNavigationMenu: 'Open navigation menu',
  workspaceHideItemsList: 'Hide items list',
  workspaceShowItemsList: 'Show items list',
  workspaceSelectedNotesCount: 'Selected notes: {{count, number}}',
  workspaceSelectedNotesActions: 'Actions apply to all selected notes.',
  workspacePinSelectedNotes: 'Pin selected notes',
  workspaceUnpinSelectedNotes: 'Unpin selected notes',
  workspaceMoveTopicToRoot: 'Drop the topic here to move it out of its folder.',
  labsPaneGestures: 'Pane switch gestures',
  labsPaneGesturesDetail: 'Swipe to move between panes.',
  labsPrivateVaults: 'Private vaults',
  labsPrivateVaultsDetail: 'Keep notes, files, and topics in separate encrypted vaults.',
  labsNoExperimentalFeatures: 'No experimental features available.',
  closeTab: 'Close {{title}}',
  startupBehavior: 'When opening the app, show...',
  resumeTabs: 'Resume my last work with all open tabs',
  startupNewNote: 'A new note',
  specificView: 'A specific view',
  startupView: 'Startup view',
  timezone: 'Timezone',
  preferredTimezone: 'Your preferred timezone',
  timezoneDescription:
    'Choose the timezone used by date and time widgets such as the clock block. Select “Follow system” to use your device’s timezone automatically.',
  followSystemTimezone: 'Follow system ({{zone}})',
  currentTimezone: 'Currently using {{zone}}',
  noFoldersFound: 'No folders found. Try a different search.',
  emptyTopics: 'No topics yet. Create one with the + above.',
  emptyTopicsFolders: 'No topics or folders. Create one using the add button above.',
  updates: 'Updates',
  webAppUpdates: 'Web app updates',
  webAppUpdatesDetail:
    'When your administrator deploys a new version, the web app detects it automatically and offers to refresh. You can finish editing before reloading.',
  serverReleaseChecks: 'Server releases',
  serverReleaseChecksDetail:
    'Optionally check whether a newer server release is available from your administrator’s configured source.',
  appVersion: 'App version',
  serverVersion: 'Server version',
  updateNeverChecked: 'No update check has run on this device yet.',
  updateNotConfigured: 'The server administrator can set UPDATE_CHECK_URL to enable release checks.',
  ...appUpdateNotice,
  updateCheckFailed: "Couldn't reach your server. Try again later.",
  updateSourceUnreachable: "The server couldn't reach the configured update source.",
  updateSourceInvalid: 'The configured update source returned an unrecognized response.',
  serverReleaseAvailableUnversioned: 'A newer release is available from the configured server release channel.',
  serverReleaseAvailable: 'Version {{version}} is available.',
  viewRelease: 'View release',
  upToDate: 'Up to date.',
  lastChecked: 'Last checked on this device on {{date}}.',
  checking: 'Checking…',
  checkForUpdates: 'Check for updates',
  checkAutomatically: 'Check for server releases automatically',
  autoCheckDetail: 'This device checks on app launch and periodically while the app is open, following your schedule.',
  schedule: 'Schedule',
  selectUpdateInterval: 'Select how often to check for server releases',
  showWhatsNew: 'Show What’s New in preferences',
  showWhatsNewDetail: 'Display release notes and their unread badge in the preferences menu.',
  'every-load': 'Every load',
  'every-hour': 'Every hour',
  'every-6-hours': 'Every 6 hours',
  'every-12-hours': 'Every 12 hours',
  'every-day': 'Every day',
  'every-3-days': 'Every 3 days',
  'every-week': 'Every week',
  'every-2-weeks': 'Every 2 weeks',
  'every-month': 'Every month',
  'every-3-months': 'Every 3 months',
  'every-6-months': 'Every 6 months',
  'every-year': 'Every year',
  never: 'Never',
  home: 'Home',
  bookmarks: 'Bookmarks',
  ...bookmarkAggregate,
  ...dashboard,
  research: 'Research',
  templates: 'Templates',
  workflows: 'Workflows',
  ...workflowsPane,
  ...englishNotificationCopy,
  notifications: 'Notifications',
  notificationCount_one: '{{count}} notification',
  notificationCount_other: '{{count}} notifications',
  reminders: 'Reminders',
  calendar: 'Calendar',
  ...calendarAggregate,
  ...calendarEditor,
  todos: 'Todos',
  lockAndClear: 'Lock the app and clear unencrypted data from memory',
  openAssistant: 'Open AI assistant',
  assistant: 'Assistant',
  accessibility: 'Accessibility',
  shortcuts: 'Shortcuts',
  vaults: 'Vaults',
  sharing: 'Sharing',
  admin: 'Admin',
  survivorSwitch: 'Survivor Switch',
  ...survivorSwitchDetails,
  sync: 'Sync',
  syncTroubleshooting: 'Troubleshooting',
  syncDiagIntro: 'See whether this device can load local notes and reach account sync.',
  syncDiagStartupWaiting: 'This device is taking longer than usual to start.',
  syncDiagLocalDatabase: 'Local notes database',
  syncDiagLastSync: 'Account sync',
  syncDiagTransport: 'Connection state',
  syncDiagReason: 'Reported reason',
  syncDiagBrowserOnline: 'Browser reports online',
  syncDiagManualSync: 'Manual sync mode',
  syncDiagYes: 'Yes',
  syncDiagNo: 'No',
  syncDiagNone: 'No result yet',
  syncDiagReady: 'Loaded',
  syncDiagLoadFailed: 'Could not load notes',
  syncDiagWaiting: 'Waiting for local notes',
  syncDiagWaitingStorage: 'Waiting for local storage',
  syncDiagSignedOut: 'Signed out',
  syncDiagOffline: 'Browser is offline',
  syncDiagLastFailed: 'Last attempt failed',
  syncDiagRetry: 'Try sync again',
  syncDiagRetrying: 'Trying sync…',
  syncDiagRecentEvents: 'Recent events in this tab',
  syncDiagTransportHistory: 'Connection history',
  syncDiagNoEvents: 'No sync events have been recorded yet.',
  syncDiagReport: 'Support report',
  syncDiagPrivacy:
    'The report contains browser and sync status. Note contents, identifiers, and credentials are excluded.',
  syncDiagCopy: 'Copy report',
  syncDiagView: 'View report',
  syncDiagHide: 'Hide report',
  syncDiagCopied: 'Report copied.',
  syncDiagCopyFailed: 'Clipboard unavailable. Select and copy the report below.',
  'syncDiagEvent_startup-began': 'Starting the app',
  'syncDiagEvent_startup-failed': 'Startup failed',
  'syncDiagEvent_storage-ready': 'App storage initialized',
  'syncDiagEvent_startup-prepared': 'Ready to unlock',
  'syncDiagEvent_workspace-unlocked': 'Workspace unlocked',
  'syncDiagEvent_signed-in': 'Signed in',
  'syncDiagEvent_local-notes-loaded': 'Local notes loaded',
  'syncDiagEvent_database-stalled': 'Local database stopped responding',
  'syncDiagEvent_database-read-retrying': 'Retrying local database read',
  'syncDiagEvent_local-read-failed': 'Local database read failed',
  'syncDiagEvent_local-write-failed': 'Local database write failed',
  'syncDiagEvent_sync-started': 'Sync started',
  'syncDiagEvent_initial-sync-completed': 'Initial sync completed',
  'syncDiagEvent_full-sync-completed': 'Sync completed',
  'syncDiagEvent_sync-failed': 'Sync failed',
  'syncDiagEvent_session-invalid': 'Session needs sign-in',
  'syncDiagEvent_rate-limited': 'Sync rate limited',
  'syncDiagEvent_sync-slow': 'Sync is taking longer than usual',
  'syncDiagEvent_retry-requested': 'Manual retry requested',
  'syncDiagEvent_retry-failed': 'Manual retry failed',
  'syncDiagEvent_browser-online': 'Browser went online',
  'syncDiagEvent_browser-offline': 'Browser went offline',
  recentNotes: 'Recent Notes',
  searchIndexing: 'Search & Indexing',
  achievements: 'Achievements',
  ...achievementSettings,
  ...Object.fromEntries(
    ACHIEVEMENTS.flatMap(({ id, name, description }) => [
      [achievementNameKey(id), name],
      [achievementDescriptionKey(id), description],
    ]),
  ),
  ...documentationChrome,
  storage: 'Storage',
  inviteFriends: 'Invite friends',
  preferencesHeader: 'Your preferences for Standard Red Notes',
  closePreferences: 'Close preferences',
  menu: 'Menu',
  searchSettings: 'Search settings',
  noSettingsFound: 'No settings found',
  notesEditor: 'Notes & editor',
  privacyData: 'Privacy & data',
  toolsLabs: 'Tools & labs',
  styleProfiles: 'Style profiles',
  encryption: 'Encryption',
  encryptionStatusAccount:
    'End-to-end encryption is enabled. Your device encrypts your data before syncing it to your private cloud.',
  encryptionStatusLocal: 'Encryption is enabled. Your passcode protects data before it is saved to this device.',
  encryptionStatusOff: 'Encryption is off. Sign in, create an account, or add an app passcode to turn it on.',
  encryptionCountNotes: 'Notes: {{count, number}}',
  encryptionCountTags: 'Tags: {{count, number}}',
  encryptionCountArchived: 'Archived notes: {{count, number}}',
  encryptionCountDeleted: 'Notes in Trash: {{count, number}}',
  encryptionCountFiles: 'Files: {{count, number}}',
  biometricsLockTitle: 'Biometric lock',
  biometricsLockEnable: 'Turn on biometric lock',
  biometricsLockDisable: 'Turn off biometric lock',
  biometricsLockRequire: 'Require biometrics',
  mobileAppSwitcherPrivacy: 'App switcher privacy',
  mobileScreenshotPrivacy: 'App switcher and screenshot privacy',
  mobileScreenPrivacyEnable: 'Turn on screen privacy',
  mobileScreenPrivacyDisable: 'Turn off screen privacy',
  appLock: 'App lock',
  twoFactor: 'Two-factor',
  tokensDevices: 'Tokens & devices',
  privacyRecovery: 'Privacy & recovery',
  connected: 'Connected',
  reconnecting: 'Reconnecting',
  loginNeeded: 'Sign-in required',
  localOnly: 'Local only',
  statusReconnect: 'Reconnecting — attempting to reach the server.',
  statusOffline: 'Offline — changes are saved locally and will sync when you reconnect.',
  statusLoginNeeded: 'Sign in again to resume syncing.',
  statusLocal: 'Your notes are saved only on this device. Sign in to sync them across devices.',
  statusConnected: 'Connected to the server.',
  statusLastSynced: 'Connected — last synced {{time}}.',
  quickSettings: 'Quick settings',
  openQuickSettings: 'Open quick settings menu',
  toggleDarkMode: 'Toggle dark mode',
  organizeFoldersTopics: 'Organize folders and topics',
  hiddenFoldersTopics: 'Show hidden folders and topics ({{count, number}})',
  stopShowingHidden: 'Stop showing hidden folders and topics',
  emptyFolders: 'No folders yet. Create one with the + above.',
  detectInterfaceLanguage: 'Detect automatically',
  interfaceLanguageManaged: 'Your administrator has set the interface language to {{language}}.',
  interfaceLanguagePolicy: 'Interface language',
  interfaceLanguageUserChoice: 'Let users choose',
  interfaceLanguageAutoForEveryone: 'Detect automatically for everyone',
  editingBehavior: 'Editing behavior',
  formBuilder: 'Form builder',
  formBuilderHelp: 'Show the Form ribbon for creating fields and exporting fillable PDFs.',
  formBuilderDisableForEveryone: 'Disable for everyone',
  formBuilderEnableForEveryone: 'Enable for everyone',
  hideForAccount: 'Hide',
  showForAccount: 'Show',
  applicationPolicies: 'Application policies',
  brandingTitle: 'Branding',
  brandingPreview: 'Preview',
  brandingCopyLight: 'Copy light mode to dark mode',
  brandingUnsaved: 'Save to apply these changes for everyone.',
  brandingDiscard: 'Discard changes',
  brandingPickColor: 'Choose accent color',
  brandingInvalidImage: 'Use an HTTPS image URL or a path starting with /.',
  brandingInvalidName: 'Remove hidden control characters.',
  brandingImageError: 'Image unavailable',
  brandingDescription: 'Customize this deployment’s web identity for light and dark mode.',
  brandingName: 'App name',
  brandingShortName: 'Short name for the home screen',
  brandingLight: 'Light mode',
  brandingDark: 'Dark mode',
  brandingLogo: 'Logo URL',
  brandingFavicon: 'Browser tab icon URL',
  brandingAppIcon: 'Installed web app icon URL',
  brandingAccent: 'Accent color',
  brandingAssetHelp:
    'Use an HTTPS image URL or a path starting with /. For the installed web app, use a square 512 px PNG or a scalable SVG. Enter colors as #RRGGBB. Blank fields use the default branding.',
  brandingRetry: 'Try again',
  brandingReset: 'Restore defaults',
  brandingSaved: 'Branding saved.',
  brandingLoadError: 'Could not load this deployment’s branding.',
  brandingSaveError: 'Could not save branding. Check the image URLs and accent colors and try again.',
  accountEditorPolicies: 'Account editor and display policies',
  inheritServerPolicy: 'Use server policy',
  accountEditorPoliciesHelp: 'Account policies override the server’s display settings for this user.',
  accountEditorPoliciesLoadError: 'Could not load account policies.',
  accountEditorPoliciesSaveError: 'Could not save account policies.',
  singleTabBar: 'Single-tab bar',
  showLegacyNoteTypes: 'Show legacy note types',
  showLegacyNoteTypesHelp:
    'Offer the older Markdown, checklist, and code editors when choosing a note type. Existing notes keep their editor.',
  hideLegacyNoteTypesForEveryone: 'Hide for everyone',
  showLegacyNoteTypesForEveryone: 'Show for everyone',
  loadingAppearance: 'Loading indicators',
  useSkeletonLoaders: 'Use skeleton placeholders',
  useSkeletonLoadersHelp: 'Show placeholders while content loads. Turn this off to use spinners.',
  loadingPreferenceSaveFailed: 'Could not save the loading indicator preference.',
  loadingAppearanceUserChoice: 'Let users choose',
  loadingAppearanceSkeletons: 'Use skeletons for everyone',
  loadingAppearanceSpinners: 'Use spinners for everyone',
  localMultiCursor: 'Edit with multiple cursors',
  localMultiCursorHelp:
    'In a Super note, Alt-click or click the middle mouse button to add a cursor. Type to edit at every cursor.',
  allowLocalMultiCursor: 'Allow multi-cursor editing',
  localCursorStatus: 'One cursor.',
  localCursorStatusMultiple: '{{count, number}} cursors. Press Escape to return to one cursor.',
  notesPresentation: 'Notes layout',
  notesExplorerTab: 'Notes explorer tab',
  notesSidePanel: 'Notes side panel',
  hideSingleTabBar: 'Hide the tab bar when only one tab is open',
  carryRecurringSubtasks: 'Carry subtasks into recurring occurrences',
  carryRecurringSubtasksHelp: 'You can change this for individual recurring tasks in the Checklist ribbon.',
  editorControlsManaged: 'Your administrator manages the disabled settings.',
  editorPreferenceSaveFailed: 'Your editor preference could not be saved.',
}

export default settings
