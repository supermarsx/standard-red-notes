/**
 * English strings for error and status messages (toasts, inline validation,
 * failure notices, retry prompts). Source of truth: other locales fall back to
 * these until translated.
 */
import { componentRecovery } from './componentRecovery'

const errors = {
  componentMissing: 'Could not find extension {{id}}. Restart the app and try again.',
  componentMissingTitle: 'An unexpected error occurred',
  componentUnreachable: 'Could not communicate with {{name}}. Restart the extension and try again.',
  componentBridgeUnavailable: 'Could not establish a connection with an extension. Restart the app and try again.',
  componentReadOnly: '{{name}} cannot save changes while it is locked.',
  componentLockedNote: 'Editing is disabled for the note you’re trying to save.',
  componentLockedItems: 'Editing is disabled for one or more items ({{count, number}}).',
  componentLockedNotes: 'Editing is disabled for these notes ({{count, number}}).',
  componentDeletionTargetMissing: 'The item you’re trying to delete could not be found.',
  componentDeleteOne: 'Are you sure you want to delete this item?',
  componentDeleteMany: 'Delete the selected items ({{count, number}})?',
  crossVaultLink: 'These items belong to different vaults and cannot be linked.',
  revisionMissingKey: 'This revision is missing its key and cannot be recovered.',
  revisionMissingMetadata:
    'Your current keys could not decrypt this revision, and it lacks the metadata needed to try other keys. Contact {{email}} for help recovering it.',
  extensionActionFailed: 'An issue occurred while processing this action. Please try again.',
  fileCleanupPending:
    'The file “{{name}}” was removed, but its stored data could not be deleted from the server. The app will retry on your next sync.',
  ...componentRecovery,
  databaseOpenIssue: 'Offline database issue: {{code}}',
  databaseOpenFailed:
    'Could not open your offline database. If you’re using a private browser window, switch to a regular window. If the app is open in another window, close that window and reload this page.',
  databaseDeletionBlocked:
    'Your browser is blocking the app from deleting the local database. Close any other app windows and try again. If the problem persists, clear the app’s local data to sign out.',
  databaseSaveFailed:
    'Could not save your changes locally due to a system issue. Error code: {{code}}. Error name: {{name}}.',
}

export default errors
