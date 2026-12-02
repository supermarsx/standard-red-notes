export default {
  syncOverviewTab: 'Overview',
  syncOverviewTitle: 'Sync',
  syncOverviewDescription: 'See what’s synced to your account versus kept on this device, and choose what stays local.',
  syncStatusLabel: 'Status',
  syncLastSuccessful: 'Last successful sync',
  syncSignedOut: 'Not signed in',
  syncItemType: 'Type',
  syncTotalsHeader: 'Synced · Local-only',
  syncNotesCountLabel: 'Notes',
  syncTagsCountLabel: 'Tags',
  syncFilesCountLabel: 'Files',
  syncTotalsLabel: 'Total',
  syncAccountTooltip: 'Synced to your account',
  syncLocalOnlyTitle: 'Kept on this device only',
  syncSyncedCount: '{{count, number}} synced',
  syncSyncedCount_one: '{{count, number}} synced',
  syncLocalCount: '{{count, number}} local-only',
  syncManualTitle: 'Manual sync',
  syncManualSwitch: 'Only sync when I press “Sync now”',
  syncManualDescription:
    'When on, automatic syncing is turned off: edits stay on this device and are not sent to your account until you sync manually. Background syncing, the periodic timer, and live updates from other devices are paused. Turn this off to resume automatic syncing.',
  syncManualWarning: 'Unsynced changes are at risk',
  syncManualWarningDescription:
    'While manual sync is on, your latest changes live only on this device. If this device is lost, wiped, or its data is cleared before you sync, those changes will be gone. Press “Sync now” regularly, and always before closing the app or switching devices.',
  syncNowButton: 'Sync now',
  syncNowDescription: 'Push local changes and pull the latest from your account.',
  syncNowSignIn: 'Sign in to an account to sync.',
  syncLastSyncedAt: 'Last synced {{date}}.',
  syncNoPreviousSync: 'No sync yet this session',
  syncWorking: 'Syncing…',
  syncNowFailed: 'Sync failed. Check your connection and try again.',
  syncNowComplete: 'Sync complete.',
  syncSelectiveTab: 'Selective sync',
  syncSelectiveDescription:
    'These items are excluded from future sync. Items made local-only before their first upload have no server copy. Items that were already synced may still have encrypted data on the server.',
  syncSelectiveSignedOut:
    'You’re not signed in, so everything is kept on this device. Sign in to an account to start syncing.',
  syncSelectiveEmpty: 'Every note, tag and file is syncing to your account.',
  syncThisItem: 'Sync this',
  syncConfigureSelective: 'Configure selective sync',
  syncConfigureSelectiveDescription:
    'Mark a tag or folder local-only before its notes first sync to keep those notes on this device.',
  syncSelectiveHelpTitle: 'How this works',
  syncSelectivePreUpload:
    'Choose which notes stay local before the first upload. Previously synchronized notes may already have an encrypted copy on the server.',
  syncSelectiveFileLimit:
    'You can keep individual notes and files local from their own options menu. Files over 100 MB are kept on this device automatically.',
  syncNoTagsOrFolders: 'You don’t have any tags or folders yet.',
  syncUntitledItem: 'Untitled',
  syncLocalOnlyBadge: 'local-only',
  syncNotesButton: 'Sync notes',
  syncKeepLocalButton: 'Keep local-only',
  syncAlreadySynced: 'Already synced',
  syncConflictsTab: 'Conflicts',
  syncItemKeptLocal: 'Item is now local-only (won’t sync).',
  syncItemWillSync: 'Item will now sync to your account.',
  syncItemChangeFailed: 'Could not change sync state for this item.',
  syncTagKeptLocal: 'Notes in this tag/folder are now local-only.',
  syncTagWillSync: 'Notes in this tag/folder will now sync.',
  syncTagChangeFailed: 'Could not change sync state for this tag/folder.',
  'syncState_local-only': 'Local only (no account)',
  syncState_online: 'Connected',
  'syncState_login-needed': 'Sign-in required',
  syncState_reconnecting: 'Online account (reconnecting…)',
  syncState_offline: 'Online account (currently offline)',
  syncConnectionTitle: 'Sync connection',
  syncTransportUsesSocket: 'Note syncing is running over the websocket.',
  syncTransportUsesHttp: 'Note syncing uses HTTP. Each save sends one request.',
  syncTransportReportedReason: 'Reported reason: {{code}}.',
  syncTransportLabel_uninstalled: 'HTTP',
  syncTransportDetail_uninstalled: 'This client uses HTTP for every request.',
  syncTransportLabel_standingBy: 'HTTP (standing by)',
  syncTransportDetail_standingBy:
    'Another tab is using this account’s WebSocket. This tab uses HTTP until the other tab closes.',
  syncTransportLabel_HTTP_ONLY: 'HTTP',
  syncTransportDetail_HTTP_ONLY: 'Sync, invitation and collaboration requests use HTTP.',
  syncTransportLabel_CONNECTING: 'Connecting',
  syncTransportDetail_CONNECTING: 'Opening the socket. Requests are on HTTP until it is authenticated.',
  syncTransportLabel_AUTHENTICATING: 'Authenticating',
  syncTransportDetail_AUTHENTICATING: 'The socket is open and presenting its ticket. No operations are negotiated yet.',
  syncTransportLabel_READY: 'WebSocket',
  syncTransportDetail_READY:
    'The WebSocket connection is active and carrying the operations negotiated with the server.',
  syncTransportLabel_DEGRADED: 'WebSocket (degraded)',
  syncTransportDetail_DEGRADED: 'The WebSocket connection is active. Some operations use HTTP.',
  syncTransportLabel_HTTP_FALLBACK: 'HTTP (fell back)',
  syncTransportDetail_HTTP_FALLBACK: 'Requests use HTTP until the next WebSocket connection attempt.',
  syncTransportLabel_HALF_OPEN: 'Reconnecting',
  syncTransportDetail_HALF_OPEN: 'The WebSocket connection is recovering. Requests use HTTP in the meantime.',
  'syncTransportReason_http-only': 'This client is configured never to use the socket.',
  'syncTransportReason_unsupported-browser': 'This browser has no worker or WebSocket support the transport can use.',
  'syncTransportReason_capability-unavailable':
    'The server ANSWERED that it does not advertise the socket sync capability.',
  'syncTransportReason_ticket-unavailable':
    'A ticket could not be obtained. Retryable — a network error or a restarting gateway.',
  'syncTransportReason_ticket-expired': 'The ticket aged out before it was redeemed.',
  'syncTransportReason_auth-failed': 'The gateway rejected the ticket at the handshake.',
  'syncTransportReason_proxy-failed':
    'The socket was refused or cut before it authenticated — commonly a proxy that does not upgrade.',
  'syncTransportReason_frame-too-large': 'A request exceeded the socket frame limit and was replayed over HTTP.',
  'syncTransportReason_result-too-large':
    'The committed result exceeded the frame limit, so it was collected over HTTP instead.',
  'syncTransportReason_ack-timeout': 'The gateway did not acknowledge in time.',
  'syncTransportReason_server-kill': 'The gateway closed the socket deliberately.',
  'syncTransportReason_reconnect-gap': 'The sync connection was interrupted and needs to reconnect.',
  syncTransportReason_backpressure: 'A socket send buffer or gateway queue reached its limit.',
  'syncTransportReason_outbox-unavailable':
    'The browser could not open or use the local sync journal. Pending saves are kept for recovery.',
  'syncTransportReason_multi-tab-not-owner': 'Another tab of this account holds the socket. Expected, and not a fault.',
  'syncTransportReason_worker-error': 'The sync worker itself failed.',
  'syncTransportReason_operation-unavailable':
    'The socket is up but did not negotiate the operation this request needed.',
  'syncTransportReason_live-sync-disabled':
    'An administrator turned Live sync (LIVE_SYNC_ENABLED) off for this account, so note syncing stays on HTTP. Invites, API RPC, collaboration and files are unaffected.',
  'syncTransportReason_rate-limited':
    'The gateway closed the socket because this client sent frames faster than its ingress rate limit allows. Retryable after a backoff.',
  'syncTransportReason_server-policy':
    'The gateway refused the socket on policy grounds without a more specific recognised cause. Check gateway diagnostics before changing origin settings.',
  'syncTransportReason_frame-out-of-order':
    'The gateway rejected an out-of-order socket frame. The connection will recover before retrying pending saves.',
  'syncTransportReason_invalid-envelope':
    'The gateway rejected an invalid socket protocol frame. Check that the client and server builds match.',
  'syncTransportReason_sequence-exhausted':
    'The socket reached its protocol sequence limit and needs a fresh connection.',
  'syncTransportReason_invite-ack-invalid':
    'The gateway rejected an invitation acknowledgement that did not match its pending batch.',
  'syncTransportReason_server-unavailable':
    'The gateway is restarting, draining, or a store it needs to admit a socket was not ready. Retryable, and usually short-lived.',
  'syncTransportReason_socket-limit':
    'This account already holds as many sync sockets as the deployment allows, counting its other devices, or this socket lost its reservation.',
  'syncTransportReason_save-refused':
    'The gateway refused a save before executing it (not authorized, read-only, content limit or not ready). That save went over HTTP and the socket stayed up; saves use HTTP for a backoff window before the socket is tried again.',
  conflictStrategy_ask: 'Ask me (review each conflict)',
  conflictStrategy_keepBoth: 'Keep both copies',
  conflictStrategy_keepLocal: 'Keep this version (local)',
  conflictStrategy_keepRemote: 'Keep the other version (remote)',
  conflictResolveFailed: 'Failed to resolve the conflict.',
  conflictUntitledNote: 'Untitled note',
  conflictRecovered: 'Recovered',
  conflictRecoveredDescription:
    'The original note was deleted or replaced during sync. This copy contains your unsaved changes. Keep it to clear the conflict flag, or delete it if you no longer need it.',
  conflictKeepRecovered: 'Keep this note',
  conflictDeleteRecovered: 'Delete this note',
  conflictKeptRecovered: 'Kept the recovered note.',
  conflictDeletedRecovered: 'Deleted the recovered note.',
  conflictAutoMerged: 'Conflict auto-merged.',
  conflictOverlapping: 'Overlapping changes were found. Edit the marked sections, then save the merge.',
  conflictAiUnusable: 'The AI returned an unusable merge. Combine the two versions manually.',
  conflictAiProposed: 'The AI proposed a merge. Review and edit it before saving.',
  conflictAiFailed: 'AI merge failed. Combine the two versions manually.',
  conflictMergedSaved: 'Merged note saved.',
  conflictBadge: 'Conflict',
  conflictOtherDiffLabel: 'Other version (remote / original)',
  conflictLocalDiffLabel: 'This version (local / conflicted copy)',
  conflictKeepBoth: 'Keep both',
  conflictKeptLocal: 'Kept this version.',
  conflictKeptRemote: 'Kept the other version.',
  conflictKeptBoth: 'Kept both copies.',
  conflictManualMerge: 'Manual merge',
  conflictAutoMerge: 'Auto merge',
  conflictAiMerging: 'AI merging…',
  conflictAiMerge: 'AI merge',
  conflictAiMergeTooltip: 'Send both versions to the AI and review its proposed merge',
  conflictAiReview: 'Review the AI’s proposed merge',
  conflictAiReviewDescription:
    'The AI provider you configured received both versions. The proposed merge may omit or alter content. Review and edit it carefully, then select “Save merged note” to apply it.',
  conflictEditMerge:
    'Edit the merged note below. Lines marked with <marker1/> / <marker2/> / <marker3/> contain overlapping changes that need manual review. The first line becomes the note title.',
  conflictSaveMerged: 'Save merged note',
  conflictCancel: 'Cancel',
  conflictTitle: 'Sync Conflicts',
  conflictIntroduction:
    'If you edit the same note on two devices before they sync, both copies are kept and the divergent version is marked as a conflict. Compare the versions below and choose how to resolve each conflict.',
  conflictDefaultStrategyTitle: 'Default resolution strategy',
  conflictDefaultStrategyDescription:
    'Your preference takes priority. If you choose “Ask me”, the server default applies when available. Otherwise, review the conflicts here.',
  conflictServerDefault: 'Server default: {{strategy}}.',
  conflictStrategyLabel: 'Strategy',
  conflictAutoResolve: 'Auto-resolve future conflicts',
  conflictAutoResolveDescription:
    'Resolve new conflicts automatically using the active strategy. The “Ask me” strategy always requires a manual review.',
  conflictAiAssistance: 'AI-assisted merge',
  conflictAiAssistanceDescription:
    'Use the AI assistant to combine two conflicting versions into a single note. This feature is off by default. You can review the proposed merge before applying it.',
  conflictAiPrivacy: 'AI merge sends both versions to an AI provider',
  conflictAiPrivacyDescription:
    'When you use AI merge, the provider you configured receives the full content of both versions. The data may travel without end-to-end encryption. Review the proposed merge before applying it. Keep this option off if either version contains sensitive information you prefer to keep private.',
  conflictAiEnable: 'Enable AI merge',
  conflictAiEnableDescription:
    'Adds an “AI merge” action to each conflict. Review and edit its proposal before applying it.',
  conflictAiAutoApply: 'Apply AI merges automatically (advanced)',
  conflictAiAutoApplyDescription:
    'When automatic resolution is active, AI merges can apply without review and overwrite the note. This option is off by default and requires AI merge.',
  conflictCurrent: 'Current conflicts',
  conflictCurrentWithCount: 'Current conflicts ({{count, number}})',
  conflictNone: 'You have no unresolved sync conflicts.',
  settingsCommentsTitle: 'Comments',
  settingsCommentIndicators: 'Show comment indicators',
  settingsCommentIndicatorsDescription:
    'Show comment markers in the editor. Comments remain available in the sidebar when hidden.',
  settingsCommentNotify: 'Notify other users by default',
  settingsCommentNotifyDescription:
    'Preselect “Notify other users” for new shared comments and replies. You can change it for each comment. Private comments never notify anyone.',
  settingsFileUploadPrivacy: 'File upload privacy',
  settingsStripImageMetadata: 'Strip image metadata on upload',
  settingsStripImageMetadataDescription:
    'Removes EXIF, GPS and other embedded metadata, such as camera details, location and timestamps, before images are encrypted and uploaded. JPEG and PNG are processed losslessly. Other formats are re-encoded, which may reduce quality or change the file format. Turn this off to upload the original images.',
  settingsReloadTitle: 'Reload app',
  settingsReloadSubtitle: 'Clear cached program files and restart the app',
  settingsReloadExplanation:
    'The app caches its scripts, styles and fonts so it can open offline. Clear the cache to download fresh copies if an update left outdated or broken files.',
  settingsReloadDataSafety:
    '<strong>Your notes and account are not affected.</strong> Notes, files, encryption keys, your session and any changes that haven’t synced yet are stored separately from this cache. You will not be signed out.',
  settingsReloadOffline:
    'You appear to be offline. Clearing the cache now means the app may not load again until you reconnect.',
  settingsReloadAction: 'Reload app and clear cached files',
  settingsReloadProgress: 'Reloading…',
  settingsReloadConfirm: 'Reload app and clear cached files?',
  settingsReloadConfirmDescription:
    'This clears the cached program files (scripts, styles, fonts) and restarts the app to download new copies.\n\nYour notes, files, account and unsynced changes are stored separately and are NOT affected.',
  settingsReloadConfirmOfflineDescription:
    'This clears the cached program files (scripts, styles, fonts) and restarts the app to download new copies.\n\nYour notes, files, account and unsynced changes are stored separately and are NOT affected.\n\nYou appear to be offline. The app may not load again until you reconnect, because the offline copy is what is being cleared.',
  settingsReloadError: 'Couldn’t clear the cached files. {{error}}',
  settingsReloadErrorTitle: 'Reload failed',
}
