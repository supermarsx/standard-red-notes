const backupDelivery = {
  nextcloudBackupDescription:
    'Upload encrypted backups of all your notes to your Nextcloud server on your chosen schedule. Nextcloud receives only end-to-end encrypted data. Use your account password to decrypt and restore a backup. Backups are separate from sync and require your server operator to enable Nextcloud backups.',
  nextcloudBackupSecurity: 'Security requirement',
  nextcloudBackupSecurityTitle: 'HTTPS and a dedicated app password are mandatory',
  nextcloudBackupSecurityDescription:
    'The Standard Red Notes server stores the app password you enter. This password grants access to your Nextcloud files. Your notes stay end-to-end encrypted. Anyone who controls either server can see the app password, upload times, and backup sizes. Use a dedicated Nextcloud app password with limited permissions and keep your main login password private. Revoke the app password in Nextcloud to stop uploads. Use the final HTTPS base URL. Redirects are rejected to protect your credentials.',
  nextcloudBackupSignIn: 'Sign in again before changing Nextcloud backup settings.',
  nextcloudBackupLoadFailed: 'Could not load the active Nextcloud backup settings. No changes were made.',
  nextcloudBackupRetry: 'Retry loading settings',
  nextcloudBackupUrl: 'Nextcloud URL',
  nextcloudBackupUrlHelp: 'Base address of your Nextcloud instance, for example {{example}}.',
  nextcloudBackupAppPassword: 'App password',
  nextcloudBackupAppPasswordHelp:
    'Create a dedicated Nextcloud app password under Settings → Security → Devices & sessions. Keep your login password private.',
  nextcloudBackupAppPasswordStored: 'An app password is currently stored.',
  nextcloudBackupAppPasswordMissing: 'No app password stored yet.',
  nextcloudBackupAppPasswordKeep: 'Leave blank to keep the current app password',
  nextcloudBackupAppPasswordEnter: 'Enter app password',
  nextcloudBackupFolder: 'Folder',
  nextcloudBackupFolderHelp:
    'Optional destination folder in your Nextcloud files, for example {{example}}. Leave blank to upload to your WebDAV account root.',
  nextcloudBackupFrequency: 'Frequency',
  nextcloudBackupFrequencyHelp: 'How often to upload a backup.',
  nextcloudBackupFrequencySelect: 'Select Nextcloud backup frequency',
  nextcloudBackupDisabled: 'No Nextcloud backups',
  nextcloudBackupUnsaved: 'Configuration not saved.',
  nextcloudBackupSaving: 'Saving…',
  nextcloudBackupSavedDisabled: 'Nextcloud backup settings saved. Scheduled uploads are disabled.',
  nextcloudBackupSavedEnabled: 'Nextcloud backup settings saved. Scheduled uploads are enabled.',
  nextcloudBackupSaveFailedDisabled:
    'Saving stopped at the first failed setting. Scheduled uploads remain disabled. Correct the error and save again.',
  nextcloudBackupSaveFailedActive:
    'Saving stopped before the active configuration changed. Correct the error and try again.',
  nextcloudBackupUpdateFailed: 'Could not update the Nextcloud backup setting.',
  nextcloudBackupErrorInvalidUrl: 'Enter a valid Nextcloud base URL.',
  nextcloudBackupErrorHttps: 'Nextcloud backups require HTTPS. HTTP would expose the app password.',
  nextcloudBackupErrorCredentialsInUrl: 'Remove credentials from the Nextcloud URL and use the app password field.',
  nextcloudBackupErrorQueryOrFragment: 'Use the final Nextcloud base URL without a query or fragment.',
  nextcloudBackupErrorFolder:
    'Use a folder path without empty segments, dots (.), double dots (..), backslashes or control characters.',
  nextcloudBackupErrorPasswordWhitespace: 'Remove leading or trailing whitespace from the app password.',
  nextcloudBackupErrorMissingUrl: 'Enter the final HTTPS Nextcloud base URL before enabling backups.',
  nextcloudBackupErrorMissingPassword:
    'Enter a dedicated Nextcloud app password with limited permissions before enabling backups.',
  reminderDeliveryTitle: 'Reminder delivery',
  reminderDeliveryDescription:
    'When a reminder is due, the server can deliver it over WhatsApp, Telegram, or email. In-app reminders stay end-to-end encrypted. With delivery enabled, the server receives the time and text of every reminder you set or update in plaintext. Turn delivery off to stop sharing new reminders. Your notes stay encrypted. Your server operator must enable and configure delivery. Revoking your account’s delivery access cancels deliveries that have yet to reach a provider, then erases the published history and saved destination from the server.',
  reminderDeliveryUnavailable: 'Reminder delivery is not enabled on this server.',
  reminderDeliveryRevocationOnly:
    'The operator has disabled new deliveries. You can still revoke access below to erase the data the server can read.',
  reminderDeliveryOptIn: 'Allow reminder delivery',
  reminderDeliveryOptInHelp:
    'Turn this off to cancel pending work and erase published reminder text, delivery history, and the saved destination from the server. Deliveries already in progress must finish before access can be revoked.',
  reminderDeliveryChannel: 'Delivery channel',
  reminderDeliveryPhone: 'Phone number',
  reminderDeliveryPhoneHelp:
    'Enter your phone number in international format with its country code, for example +15551234567.',
  reminderDeliveryTelegramId: 'Telegram chat ID',
  reminderDeliveryTelegramHelp:
    'Enter the numeric ID of your chat with the server’s Telegram bot. Message the bot, then use a tool such as @userinfobot to find the ID.',
  reminderDeliveryEmail: 'Email address',
  reminderDeliveryEmailHelp:
    'Reminders are sent to this address. You may use a different address from your account email.',
  reminderDeliveryEnable: 'Enable delivery',
  reminderDeliveryEnableHelp: 'Send due reminders through the selected channel.',
  reminderDeliveryPublished: 'Reminders published for delivery',
  reminderDeliveryPublishedHelp: 'These reminders are currently shared with the server for delivery.',
  reminderDeliveryEmpty: 'No reminders have been published for delivery.',
  reminderDeliveryDue: 'Due: {{date}}',
  reminderDeliveryUnknownDate: 'Unknown',
  reminderDeliveryDelivered: 'Delivered',
  reminderDeliveryPending: 'Pending',
  reminderDeliveryNeedsConfiguration: 'Set up a delivery channel and destination in Reminder delivery settings.',
  reminderDeliveryAccountDisabled: 'Reminder delivery is turned off for your account.',
  reminderDeliveryAwaitingProvider: 'Waiting for the delivery provider to accept the reminder.',
  reminderDeliveryRecipientRejected: 'The email server did not accept the recipient.',
  reminderDeliveryProviderTimedOut: 'The delivery provider did not respond in time.',
  reminderDeliveryProviderUnavailable: 'The server cannot deliver reminders through this channel right now.',
  reminderDeliveryProviderHttpError: 'The delivery provider returned an error (HTTP {{status}}).',
  reminderDeliveryAttemptFailed: 'The delivery attempt failed.',
  reminderDeliveryOptInFailed: 'Could not update reminder delivery access.',
  reminderDeliverySaveFailed: 'Could not save reminder delivery settings.',
  reminderDeliverySaved: 'Reminder delivery settings saved.',
  reminderDeliveryDestinationRequired: 'Enter a delivery destination.',
  reminderDeliveryInvalidPhone: 'Enter a valid international phone number, for example +15551234567.',
  reminderDeliveryInvalidTelegram: 'Enter a numeric Telegram chat ID.',
  reminderDeliveryInvalidEmail: 'Enter a valid email address.',
}

export default backupDelivery
