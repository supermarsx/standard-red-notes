const collabSession = {
  collabSessionOfflineSummary: 'Live collaboration is not running for this note.',
  collabSessionOffline: 'Live collaboration is not running',
  collabSessionOfflineDetail: 'This note is not being edited live. Changes to it are still saved and synced as usual.',
  collabSessionActive: 'Encrypted collaboration active',
  collabSessionActiveDetail: 'End-to-end encrypted live editing is on.',
  collabSessionReconnectSummary: 'Reconnecting encrypted collaboration. Your edits are still being saved.',
  collabSessionReconnect: 'Reconnecting encrypted collaboration',
  collabSessionReconnectDetail:
    'Live editing dropped and is reconnecting. Your edits are still saved as usual meanwhile.',
  collabSessionWaitSummary: "Waiting for a collaborator's copy of this note. Editing resumes when it arrives.",
  collabSessionWait: 'Waiting for a collaborator',
  collabSessionWaitDetail:
    "This note is being edited live elsewhere and a collaborator's copy has not arrived yet. The editor is read-only until it does. If no one answers, this device takes over shortly.",
  collabSessionPaused: 'Live collaboration paused',
  collabSessionPreparationPaused:
    'The encrypted room has not finished setting up, so live editing is paused. Your edits are still saved as usual.',
  collabSessionPrepareSummary: 'Preparing encrypted collaboration. You can keep editing.',
  collabSessionPrepare: 'Preparing encrypted collaboration',
  collabSessionPrepareDetail: 'Setting up the end-to-end encrypted room. You can keep editing while this finishes.',
  collabSessionUnavailable: 'Encrypted collaboration unavailable',
  collabPresenceJoined: '{{name}} joined this note.',
  collabPresenceLeft: '{{name}} left this note.',
  collabSessionRetrying: 'Reconnecting collaboration',
  collabSessionRestoring: 'Restoring collaboration',
  collabSessionRecoveryReason: 'The encrypted room has not recovered yet.',
  collabSessionRecoveryPausedDetail:
    '{{reason}} Editing resumes when a socket saver is ready. Check your connection if this continues.',
  collabSessionRecoveringDetail:
    'The encrypted room is recovering. Editing resumes when a socket saver is ready. Pending changes remain on this device.',
  collabSessionReadonlySummary: 'Preparing encrypted collaboration. Editing starts when a socket saver is ready.',
  collabSessionReadonlyDetail:
    'Editing is read-only until the encrypted room and its socket saver are ready. Check your connection if preparation does not finish.',
  collabSessionRetriesPaused:
    '{{reason}} Automatic retries have paused. They resume when you return to this tab or edit the note.',
  collabSessionSentence: '{{heading}}.',
  collabSessionWithReason: '{{heading}}. {{reason}}',
  collabSessionAttendanceMore: '{{names}} and {{more, number}} more',
  collabSessionAttending_one: '{{count, number}} collaborator here now: {{names}}.',
  collabSessionAttending_other: '{{count, number}} collaborators here now: {{names}}.',
  collabSessionAttendingReconnect_one: '{{count, number}} collaborator reconnecting: {{names}}.',
  collabSessionAttendingReconnect_other: '{{count, number}} collaborators reconnecting: {{names}}.',
  collabSessionAttendingReconnectAlso: '{{count, number}} reconnecting: {{names}}.',
  collabSessionAttendanceAccess_one: '{{count, number}} other person has access to this note.',
  collabSessionAttendanceAccess_other: '{{count, number}} other people have access to this note.',
  collabSessionAttendanceNobody: 'No one else is in this note right now.',
  collabSessionReasonAccess:
    'Live collaboration is available to signed-in note owners and write-authorized shared-vault editors.',
  collabSessionReasonCrypto: 'Live collaboration is unavailable because this client does not support WebCrypto.',
  collabSessionReasonSignIn: 'Sign in to use live collaboration.',
  collabSessionReasonTransport: 'Live collaboration is offline and will retry when the encrypted gateway reconnects.',
  collabSessionReasonKey: 'Unlock or sync the note encryption key to use live collaboration.',
}

export default collabSession
