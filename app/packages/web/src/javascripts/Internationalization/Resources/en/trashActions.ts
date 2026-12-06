const trashActions = {
  trashActionDraft: 'This is a placeholder note. Open another note to remove it from the list.',
  trashActionBar: 'Trash actions',
  trashActionRestoreSelected: 'Restore selected',
  trashActionDeleteSelected: 'Delete selected permanently',
  trashActionFailed: 'The Trash action could not finish. The remaining items are still in Trash.',
  trashActionLockedOne: 'Editing is disabled for this note. Enable editing before deleting it.',
  trashActionLockedMany:
    'Editing is disabled for one or more of these notes. Enable editing for all selected notes before deleting them.',
  trashActionPendingSave:
    'This note has unsaved changes. Reconnect or wait for collaboration to save them, then try moving the note to Trash again.',
  trashActionDeleteNamed: 'Permanently delete “{{name}}”?',
  trashActionDeleteOne: 'Permanently delete this note?',
  trashActionDeleteMany: 'Permanently delete the selected notes?',
  trashActionMoveNamed: 'Move “{{name}}” to Trash?',
  trashActionMoveOne: 'Move this note to Trash?',
  trashActionMoveMany: 'Move the selected notes to Trash?',
  trashActionEmptyConfirm: 'Permanently delete all notes and files in Trash? Notes in Trash: {{count, number}}.',
  trashActionRestoreOutcome: 'Notes restored: {{succeeded, number}} of {{total, number}}. Failed: {{failed, number}}.',
  trashActionDeleteOutcome:
    'Notes permanently deleted: {{succeeded, number}} of {{total, number}}. Failed: {{failed, number}}.',
  trashActionMoveOutcome:
    'Notes moved to Trash: {{succeeded, number}} of {{total, number}}. Failed: {{failed, number}}.',
  trashActionContentRemedy: 'Could not load content from this device. Open the affected notes, then try again.',
  trashActionDeleteRemedy: 'See the developer console for details, then try again.',
}

export default trashActions
