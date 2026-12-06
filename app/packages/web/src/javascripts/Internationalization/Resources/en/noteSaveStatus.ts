const noteSaveStatus = {
  noteSaveSaving: 'Saving…',
  noteSaveSaved: 'All changes saved',
  noteSaveSavedOffline: 'All changes saved offline',
  noteSaveLarge: 'Note is too large',
  noteSaveLargeDetail: 'It will be synced less often. Changes will be saved offline normally.',
  noteSaveSyncUnavailable: 'Sync Unreachable',
  noteSaveOfflineDetail: 'Changes saved offline',
  noteSaveClearSkipped: 'Clearing was not saved',
  noteSaveClearKept: 'The saved version is still available.',
  noteSaveDeleted: 'Note deleted',
  noteSaveRecoveredDetail:
    'This note was deleted, most likely on another device or in another tab. The text you had not yet saved was automatically kept as a new note titled "{{title}}". Further changes made in this editor will not be saved.',
  noteSaveReidentified: 'Note re-identified',
  noteSaveReidentifiedDetail:
    'This note was not deleted. It was automatically given a new identity, and its content is safe. It is now titled "{{title}}". This editor is no longer connected to it. Open the new copy to keep editing. Further changes made in this editor will not be saved.',
  noteSaveDeletedDetail:
    'This note was deleted, most likely on another device or in another tab. Further changes made in this editor will not be saved.',
  noteSaveClearQuestion: 'This edit removes all or nearly all of the note. Save the change?',
  noteSaveClearTitle: 'Confirm clearing the note',
  noteSaveClearAccept: 'Save anyway',
  noteSaveClearCancel: 'Keep saved version',
  noteSaveLocalIssue: 'Offline Saving Issue',
  noteSaveLocalDetail: 'Changes not saved',
  noteSaveRelayIssue: 'Not synced to collaborators',
  noteSaveRelayDetail: 'This note was saved on this device, but live collaboration updates could not be sent.',
}

export default noteSaveStatus
