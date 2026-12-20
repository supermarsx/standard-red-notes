import { PreferencePaneId } from '@standardrednotes/services'
import type english from '@/Internationalization/Resources/en'

type SearchLabelKey =
  | keyof typeof english.settings
  | `account:${keyof typeof english.account}`
  | `auth:${keyof typeof english.auth}`
  | `navigation:${keyof typeof english.navigation}`
  | `notes:${keyof typeof english.notes}`
  | `preferences:${keyof typeof english.preferences}`
  | `sharing:${keyof typeof english.sharing}`

/** Search the same headings and controls that each pane presents in the current locale. */
export const PREFERENCES_SEARCH_LABEL_KEYS: Partial<Record<PreferencePaneId, readonly SearchLabelKey[]>> = {
  'whats-new': ['whatsNewFeatures', 'whatsNewFixes'],
  account: [
    'account:email',
    'account:signOut',
    'accountProfileTitle',
    'avatarTitle',
    'credentialsTitle',
    'deleteAccountSettingsTitle',
    'sessionTitle',
    'storageUsageTitle',
    'notes:files',
  ],
  general: [
    'autoEmptyTrashTitle',
    'trashAlertTitle',
    'editingBehavior',
    'preferences:languageTitle',
    'momentsTitle',
    'momentsPhotoJournal',
    'momentsEnabled',
    'momentsSelectTag',
    'momentsCapture',
    'notes:newNoteDefaults',
    'preferences:labs',
    'prefsEditorViewDefaults',
    'prefsPageLayoutDefaults',
    'prefsRecurrenceTitle',
    'prefsTodoHeadings',
    'prefsToolsTitle',
    'settingsCommentsTitle',
    'settingsFileUploadPrivacy',
    'navigation:smartViews',
    'spellcheckSettingsTitle',
    'startupBehavior',
    'timezone',
  ],
  security: [
    'accountRecoveryTitle',
    'appPasswordTitle',
    'biometricsLockTitle',
    'caldavTokensTitle',
    'encryption',
    'magicLinkTitle',
    'mcpTokenTitle',
    'noteProtectionsTitle',
    'passcodeLockTitle',
    'passkeyAccountTitle',
    'passkeyUnlock',
    'serverAccessKeyTitle',
    'sessionPrivacyTitle',
    'sessionPrivacyUserAgents',
    'totpTitle',
    'trustedDevicesTitle',
    'webhookTitle',
  ],
  appearance: [
    'appearanceBaseTheme',
    'appearanceInterfaceScale',
    'appearanceThemes',
    'editorAppearanceEditor',
    'editorAppearanceFont',
    'noteCoversAllow',
    'noteCoversTitle',
    'panelSettingsTags',
  ],
  backups: [
    'adminServerNextcloudBackups',
    'backupSettingsDownload',
    'emailBackupsFrequency',
    'emailBackupsTitle',
    'emailRemindersTitle',
    'localBackupEncryptedTextTitle',
    'localBackupFilesTitle',
    'localBackupPlaintextTitle',
    'reminderDeliveryTitle',
  ],
  assistant: [
    'assistantInternetTitle',
    'assistantModelOutput',
    'assistantModelPersona',
    'assistantPairTitle',
    'assistantTelegramTitle',
    'assistantVoiceRecording',
  ],
  shortcuts: ['auth:keyboardShortcuts'],
  plugins: ['pluginsBrowse', 'pluginsManage', 'pluginsInstallCustom'],
  achievements: ['achievementTrack', 'achievementRecordTime', 'achievementNotifications'],
  vaults: [
    'notes:autoVaultRulesTitle',
    'sharing:contacts',
    'sharing:addByEmail',
    'sharing:discoveryTitle',
    'sharing:discoveryAudience',
    'sharing:showMissingSurvivorAlert',
    'sharing:incomingInvites',
    'sharing:yourCollaborationIdHeading',
  ],
  admin: [
    'adminAiConfigTitle',
    'adminAuditTitle',
    'adminGroupCatalog',
    'adminGroups',
    'adminLogs',
    'adminUsers',
    'trashAlertTitle',
  ],
  'home-server': ['homeServerBackup', 'homeServerDataLocation', 'homeServerRemoteAccess'],
  'recent-notes': ['recentNotesClear', 'recentNotesHistory', 'recentNotesLimit', 'recentNotesRecord'],
  sharing: ['sharing:incomingInvites', 'sharing:overviewCollaborators', 'sharing:overviewTitle', 'sharing:shareLinks'],
  searchIndexing: ['indexingBackground', 'indexingPurge', 'indexingRebuild', 'indexingWorker'],
  invite: ['adminSignupCreateInviteHeading', 'adminSignupInviteExpiry', 'inviteList'],
  storage: ['deviceStorageBreakdown', 'deviceStorageExportAll', 'deviceStorageLargest', 'deviceStorageMaximum'],
  'survivor-switch': ['survivorSwitchCreateTitle', 'survivorSwitchIntervalInput', 'survivorSwitchRecipient'],
  sync: ['conflictTitle', 'syncConfigureSelective', 'syncLocalOnlyTitle', 'syncManualTitle', 'syncTroubleshooting'],
}

/**
 * Static, easily-extendable keyword index for the Preferences search box.
 *
 * Each entry maps a {@link PreferencePaneId} to a list of keywords. The pane's
 * own human title (from `PREFERENCES_MENU_ITEMS`) is always searched in addition
 * to these keywords, so this map only needs to capture the *extra* terms that a
 * user might type to find a setting — primarily the section/subtitle labels that
 * live inside each pane.
 *
 * Why a static map (rather than live-enumerating each pane's `Title`/`Subtitle`
 * components): the panes are independent React trees that are only mounted when
 * selected, and many render their sections conditionally (desktop-only, vault
 * gated, admin gated, etc.). Crawling them at runtime would require mounting
 * every pane and is brittle. A hand-maintained keyword map is pragmatic, fast,
 * and trivially unit-testable. The trade-off: section labels here must be kept
 * roughly in sync with the panes by hand.
 *
 * To extend: add the pane's id and any synonyms / section titles a user might
 * search for. Keys are matched case-insensitively as substrings/fuzzy tokens by
 * `searchPreferences`.
 */
export const PREFERENCES_SEARCH_KEYWORDS: Partial<Record<PreferencePaneId, string[]>> = {
  'whats-new': ['changelog', 'updates', 'release notes', 'new features', 'version'],

  account: [
    'email',
    'change email',
    'password',
    'change password',
    'credentials',
    'sign out',
    'sign out all',
    'subscription',
    'sync',
    'delete account',
    'files',
    'storage',
    'encryption status',
  ],

  general: [
    'legacy note types',
    'old editors',
    'tools',
    'defaults',
    'new note defaults',
    'editor default',
    'spellcheck',
    'smart views',
    'labs',
    'experimental',
    'moments',
    'photo journal',
    'camera',
    'hourly photos',
    'automatic photo capture',
    'persistence',
    'local storage',
    'always open last note',
    'add to dock',
    // Standard Red Notes (t111): "Notes & editor" → Todos from headings. The words
    // someone would actually type for a feature they saw once in the Todos view.
    'todo',
    'todos',
    'heading',
    'headings',
    'heading sublevels',
    'outline',
    'indent',
    'nesting',
    'description',
    'heading descriptions',
    // Standard Red Notes (t111): "Notes & editor" → Recurring checklist tasks.
    'checklist',
    'recurring',
    'recurrence',
    'repeat',
    'repeating',
    'monthly',
    'generate',
    'auto-generate',
    'backfill',
    'missed occurrences',
    'overdue tasks',
    'occurrence cap',
  ],

  security: [
    'two factor',
    'two-factor',
    '2fa',
    'mfa',
    'authenticator',
    'passcode',
    'lock',
    'passkey',
    'unlock with passkey',
    'webauthn',
    'biometrics',
    'face id',
    'touch id',
    'encryption',
    'protections',
    'privacy',
    'trusted devices',
    'app passwords',
    'server access key',
    'mcp tokens',
    'u2f',
    'security keys',
    'fido',
    'magic link',
    'errored items',
    'multitasking privacy',
  ],

  backups: [
    'data backups',
    'email backups',
    'automatic backups',
    'file backups',
    'text backups',
    'plaintext backups',
    'import',
    'export',
    'restore',
    'download backup',
  ],

  appearance: [
    'loading indicators',
    'skeleton placeholders',
    'spinners',
    'theme',
    'themes',
    'dark mode',
    'light mode',
    'color',
    'colour',
    'font',
    'font size',
    'editor appearance',
    'monospace',
    'ligatures',
    'font ligatures',
    'line height',
    'margin',
    // Standard Red Notes (t111): Appearance → Note covers. Preferences is this
    // setting's ONLY home, so these keywords are the only way to find it.
    'cover',
    'covers',
    'note covers',
    'banner',
    'banner image',
    'cover image',
    'header image',
    'hero',
    'hidden cover',
    // Standard Red Notes (t111): Appearance → Tags panel (mini icon rail).
    'sidebar',
    'tags panel',
    'mini',
    'mini sidebar',
    'icons',
    'icon rail',
    'narrow',
    'compact',
    'collapse sidebar',
  ],

  assistant: ['ai', 'assistant', 'chat', 'prompt', 'language model'],

  shortcuts: ['keyboard', 'keyboard shortcuts', 'hotkeys', 'key bindings', 'commands'],

  plugins: ['extensions', 'add-ons', 'addons', 'install plugin', 'custom plugin', 'manage plugins', 'browse plugins'],

  accessibility: ['a11y', 'screen reader', 'contrast', 'reduce motion', 'font size'],

  'help-feedback': ['documentation', 'docs', 'help', 'support', 'feedback', 'faq'],

  vaults: [
    'vault',
    'vaults',
    'shared vaults',
    'contacts',
    'invites',
    'collaboration',
    'members',
    'missing survivor alert',
    'vault successor',
    'contact discovery',
    'add by email',
  ],

  admin: ['administration', 'server admin', 'users', 'roles', 'management'],

  'home-server': ['self host', 'self-hosted', 'server', 'database', 'environment', 'home server settings'],

  sharing: [
    'sharing',
    'share links',
    'public links',
    'read only',
    'read-only',
    'revoke',
    'shared vaults',
    'collaboration',
    'collaborators',
    'invites',
    'co-editing',
    'shared notes',
  ],

  'survivor-switch': ['dead man switch', 'inheritance', 'survivor', 'designate survivor', 'legacy'],

  'recent-notes': ['recent notes', 'history', 'recently opened', 'recently viewed'],

  searchIndexing: [
    'search',
    'search index',
    'indexing',
    'full text search',
    'full-text',
    'rebuild index',
    'purge index',
    'reindex',
    'scheduler',
    'on change',
    'idle',
    'interval',
    'inclusions',
    'exclusions',
    'whitelist',
    'blacklist',
    'index scope',
    'min query length',
    'query cache',
    'max indexed notes',
    'body length',
  ],

  invite: [
    'invite',
    'invite friends',
    'invite link',
    'invite links',
    'referral',
    'referrals',
    'refer a friend',
    'self-serve invite',
    'signup link',
    'sign up link',
    'invite people',
  ],

  sync: [
    'sync',
    'selective sync',
    'local only',
    'local-only',
    'offline',
    'device only',
    'synced',
    "what's synced",
    'exclude from sync',
    'keep on device',
    // Merged in from the former standalone "Sync Conflicts" pane.
    'sync conflicts',
    'conflict',
    'merge',
    'resolve conflicts',
    'duplicates',
  ],
}
