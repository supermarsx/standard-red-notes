export default {
  adminUserFeatureNotRead: 'not read yet',
  adminUserFeatureReading: 'reading…',
  adminUserFeatureLoadError: 'Could not load this user’s feature settings.',
  adminUserFeatureReadFailed: 'could not be read',
  adminUserFeatureUnsupported: 'not reported by this server',
  adminUserFeatureNotReported: 'Not reported',
  adminUserFeatureNotSet: 'Not set',
  adminUserFeatureInvalid: 'Invalid ({{value}})',
  adminUserFeatureNoAllowance: 'No allowance ({{size}})',
  adminUserFeatureUnlimitedNoRecord: 'Unlimited (none stored, no subscription record)',
  adminUserFeatureEvidenceNotRead: 'These figures have not been read for this user yet.',
  adminUserFeatureEvidenceReading: 'Reading this user’s storage figures from the server…',
  adminUserFeatureEvidenceFailed: 'The read failed, so neither figure above is a measurement.',
  adminUserFeatureEvidenceFailedDetail: 'The read failed ({{detail}}), so neither figure above is a measurement.',
  adminUserFeatureEvidenceUnsupported:
    'This server answered without any storage figures for this user, so neither figure above is a measurement.',
  adminUserFeatureEvidenceAccountScope:
    'This account has no subscription record, so its figures are kept under the account’s own uuid (the normal arrangement when entitlements are included rather than provisioned). That is where the server read them from.',
  adminUserFeatureEvidenceCounterMissing:
    'The server holds no FILE_UPLOAD_BYTES_USED figure for this user, so the usage above is NOT a measured zero. That counter is written only when an upload succeeds, and upload tokens are issued with zero bytes used until it exists — so an account whose uploads have never worked looks exactly like an account with no files. Recalculate storage quota below measures it from the files actually stored.',
  adminUserFeatureEvidenceCounterInvalid:
    'The server sent a usage figure that cannot be a size. Recalculate storage quota below replaces it.',
  adminUserFeatureEvidenceCounterZero:
    'The server reports zero stored file bytes for this user — a measured zero, not a missing figure.',
  adminUserFeatureEvidenceDefaultUnlimited:
    'No per-user limit is stored and this account has no subscription record, so upload tokens are minted with an unlimited allowance. Set an explicit limit to cap it.',
  adminUserFeatureEvidencePlanLimit:
    'No per-user limit is stored, so the subscription plan’s own default applies. That default is 0 bytes — every upload refused — for a plan whose role grants no file-storage permission, so this is not the same as an unlimited allowance. Set an explicit limit, or Unlimited, to settle it.',
  adminUserFeatureEvidenceNoAllowance:
    'A stored limit of 0 bytes refuses every upload. That is an allowance of nothing, not an absent limit.',
  adminUserFeatureEvidenceLimitInvalid:
    'The stored limit cannot be a size; -1 is the only value the files server reads as unlimited.',
  adminUserFeatureAllowance: 'File upload allowance',
  adminUserFeatureReadout: 'Upload quota counter: {{used}}, limit: {{limit}}.',
  adminUserFeatureCounterDifference:
    'The server-reported upload quota counter may differ from the measured uploaded file data above.',
  adminUserFeatureRetry: 'Retry storage read',
  adminUserFeatureLimitExample: 'e.g. 5',
  adminUserFeatureLimitAmount: 'Storage limit amount',
  adminUserFeatureLimitUnit: 'Storage limit unit',
  adminUserFeatureSaveLimit: 'Save storage limit',
  adminUserFeatureAllowanceAbout: 'About the upload allowance',
  adminUserFeatureAllowanceDetail:
    "Maximum total size of this user's files stored on the server. A new limit applies to new uploads; upload tokens issued before the change keep the previous limit until they expire. Notes and saved revisions are not charged against it.",
  adminUserFeatureAllowanceNoRecord:
    'This account has no subscription record, so its limit is stored under the account’s own uuid. With none stored, upload tokens are minted with an unlimited allowance.',
  adminUserFeatureSaveUnread: 'This user’s current storage limit has not been read, so a new one cannot be saved yet.',
  adminUserFeatureSaveInvalid: 'Enter a storage limit greater than zero, or choose Unlimited.',
  adminUserFeatureSaveFailed: 'Failed to update storage limit.',
  adminUserFeatureSaveSuccess: 'Storage limit saved. It applies to new uploads.',
  adminUserFeatureCollaborationHelp: 'Allow this user to create shared vaults and invite collaborators.',
  adminUserFeatureCollaborationFailed: 'Failed to update collaboration access.',
  adminUserFeatureLiveSyncHelp:
    "Push real-time updates to this user's other devices. Disabling keeps manual sync working: their socket still carries invitations, collaboration and API calls, and note syncing falls back to HTTP with the code LIVE_SYNC_DISABLED.",
  adminUserFeatureLiveSyncFailed: 'Failed to update live sync access.',
  adminUserFeatureOcrHelp:
    'Allow server-side PDF OCR. It sends decrypted page images to the server, where they can be read outside end-to-end encryption, like the AI assistant. Browser OCR stays on the user’s device. Requires OCR_SERVER_ENABLED. Off by default.',
  adminUserFeatureOcrFailed: 'Failed to update server OCR access.',
  adminUserFeatureWorkflowsHelp:
    'Show the operator-configured n8n link. n8n still uses its own account and permissions. An operator creates and stores Standard Red Notes MCP credentials separately. Requires WORKFLOWS_ENABLED. Off by default.',
  adminUserFeatureWorkflowsFailed: 'Failed to update workflows access.',
  adminUserFeatureNextcloudHelp:
    'Allow scheduled encrypted backups to the user’s Nextcloud. The server and Nextcloud cannot read their contents. This server stores the app password, which grants access to Nextcloud files. Both services can see upload times and sizes. Use a dedicated, low-privilege Nextcloud app password. Requires NEXTCLOUD_BACKUPS_ENABLED and the user’s URL, folder, frequency and app password. Off by default.',
  adminUserFeatureNextcloudStatus:
    'Current schedule: {{frequency}}. App password: {{status}}. The password itself is never shown.',
  adminUserFeatureNextcloudFailed: 'Failed to update Nextcloud backup access.',
  adminUserFeatureFrequencyDaily: 'Daily',
  adminUserFeatureFrequencyWeekly: 'Weekly',
  adminUserFeatureFrequencyMonthly: 'Monthly',
  adminUserFeatureFrequencyDisabled: 'Disabled',
}
