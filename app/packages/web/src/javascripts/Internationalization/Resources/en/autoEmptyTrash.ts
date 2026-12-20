const autoEmptyTrash = {
  trashAlertTitle: 'Trash alerts',
  trashAlertHelp: 'Warn me when Trash reaches either limit. Size includes note titles, text and files. Set a limit to 0 to turn it off. Alerts never delete items.',
  trashAlertAdminHelp: 'Default warning thresholds for all accounts. Personal settings take precedence. Set a limit to 0 to turn it off. Alerts never delete items.',
  trashAlertItems: 'Item count',
  trashAlertMiB: 'Estimated size (MiB)',
  trashAlertInherited: 'Using default ({{value}})',
  trashAlertReset: 'Use default ({{value}})',
  trashAlertMessage:
    'Trash reached your warning limit. Review your trashed notes and files. Item count: {{items}}. Estimated size: {{size}} MiB.',
  trashAlertSaveError: 'Could not save your trash alert settings.',
  autoEmptyTrashTitle: 'Auto-empty Trash',
  autoEmptyTrashSubtitle: 'Permanently delete trashed notes after they reach a chosen age',
  autoEmptyTrashSchedule:
    'This is off by default. When enabled, this device permanently deletes notes that have been in Trash longer than the selected time. The server cannot do this because your notes are end-to-end encrypted. Cleanup runs when you open the app and roughly once an hour while it stays open. It affects only notes already in Trash.',
  autoEmptyTrashWarning: 'Permanent deletion is irreversible.',
  autoEmptyTrashRetention:
    'An automatically deleted note can only be recovered from a separate backup. Select “{{off}}” to turn this off. The retention period starts when a note is moved to Trash. Notes without a recorded trash date stay there until you delete them manually.',
  autoEmptyTrashDuration: 'Time to keep notes in Trash before permanently deleting them',
  autoEmptyTrashOff: 'Never (off)',
}

export default autoEmptyTrash
