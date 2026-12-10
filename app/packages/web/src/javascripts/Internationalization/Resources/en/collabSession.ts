import type { RoomDeniedReason } from '@/Components/SuperEditor/Collaboration/CollabChannel'

export const collabSessionDenials = {
  'collabSessionDenial-epoch-mismatch':
    'The collaboration room was reset while this note was joining. Retrying with the current room.',
  'collabSessionDenial-security-revoked':
    'Live collaboration was refused because access to this note was revoked or its encryption key changed.',
  'collabSessionDenial-rate-limited':
    'The collaboration gateway is rate-limiting this connection. Live collaboration will retry shortly.',
  'collabSessionDenial-relay-unhealthy':
    'The collaboration gateway relay is unavailable right now. Live collaboration will retry.',
  'collabSessionDenial-capability-invalid':
    'The collaboration gateway rejected the edit authorization for this note. Edit permission is required.',
  'collabSessionDenial-capability-expired':
    'The collaboration authorization expired. Checking current access and renewing the encrypted room.',
  'collabSessionDenial-room-full':
    'This note already has the maximum number of live collaborators. Live collaboration will retry.',
  'collabSessionDenial-reservation-expired':
    'The collaboration reservation expired before this note finished syncing. Live collaboration will retry.',
  'collabSessionDenial-room-limit':
    'This connection has reached its limit of live collaboration rooms. Live collaboration will retry.',
  'collabSessionDenial-policy': 'The server did not authorize an editor lease for this note.',
} satisfies Record<`collabSessionDenial-${RoomDeniedReason}`, string>

export const collabSessionReconnectReasons = {
  collabSessionRoomChangedDuringReconnect: 'The collaboration room epoch changed while collaboration was reconnecting.',
  collabSessionRoomResetAgain: 'The collaboration room was reset again while this note was joining. Sync and retry.',
  collabSessionIdentityChangedDuringReconnect:
    'The signed-in session or note encryption key changed while collaboration was reconnecting.',
  collabSessionReconnectAccessRevoked:
    'Live collaboration stopped because access to this note was revoked or its encryption key changed. Check note access before reconnecting.',
  collabSessionReconnectAuthorizationRejected:
    'The server rejected this note’s collaboration authorization. Check note access before reconnecting.',
  collabSessionReconnectEditingDenied:
    'The server did not authorize live editing for this note. Check note access before reconnecting.',
}

export const collabSessionProviderFailures = {
  collabSessionFailureNoteTransferLimit:
    'Live collaboration stopped because this note exceeds the safe realtime transfer limit.',
  collabSessionFailureProtocolIncompatible: 'Live collaboration stopped because the gateway protocol is incompatible.',
  collabSessionFailureLocalUpdateLimit:
    'Live collaboration stopped because a local update exceeds the safe realtime transfer limit.',
  collabSessionFailureLocalEncryptionQueueLimit:
    'Live collaboration stopped because local realtime changes exceeded the bounded encryption queue.',
  collabSessionFailurePendingLocalTransferLimit:
    'Live collaboration stopped because pending local changes exceed the safe realtime transfer limit.',
  collabSessionFailureLocalMergeFailed:
    'Live collaboration stopped because pending local changes could not be merged safely.',
  collabSessionFailurePresenceLimit:
    'Live collaboration stopped because local presence exceeds the safe realtime limit.',
  collabSessionFailureLocalRetryQueueLimit:
    'Live collaboration stopped because failed local changes exceeded the bounded retry queue.',
  collabSessionFailureFailedLocalTransferLimit:
    'Live collaboration stopped because failed local changes exceed the safe realtime transfer limit.',
  collabSessionFailureLocalRequeueFailed:
    'Live collaboration stopped because failed local changes could not be requeued safely.',
  collabSessionFailureDocumentUpdateStateLimit:
    'Live collaboration stopped because a document update exceeds the safe realtime state budget.',
  collabSessionFailureNoteStateLimit:
    'Live collaboration stopped because this note exceeds the safe realtime state budget.',
  collabSessionFailureRemoteStateLimit:
    'Live collaboration stopped because a remote update exceeds the safe realtime state budget.',
  collabSessionFailureRemoteTransferLimit:
    'Live collaboration stopped because a remote update exceeds the safe realtime transfer limit.',
  collabSessionFailureRoomEpochChanged:
    'Live collaboration stopped because the encrypted room epoch changed. Reconnect to continue.',
  collabSessionFailureSenderCapacity:
    'Live collaboration stopped because the encrypted room exceeded safe sender capacity.',
}

export const collabSessionSetupReasons = {
  collabSessionSetupProtectedNote: 'Unlock protected note access to use live collaboration.',
  collabSessionSetupAccountKeyMismatch:
    'Live collaboration stopped because the note and account encryption key do not match.',
  collabSessionSetupVaultKeyMismatch:
    'Live collaboration stopped because the note and vault encryption key do not match.',
  collabSessionSetupNoteTrashed: 'Live collaboration is disabled for notes in Trash.',
  collabSessionSetupInvalidRoomEpoch: 'The collaboration gateway did not provide a valid encrypted room epoch.',
  collabSessionSetupKeyChangedDuringStartup: 'The note encryption key changed while collaboration was starting.',
  collabSessionSetupVaultIdentitySyncing:
    'Live collaboration is waiting for this note’s vault identity and pending changes to finish syncing.',
  collabSessionSetupNoteChangedDuringSync: 'The note changed while collaboration was synchronizing.',
  collabSessionSetupKeyChangedDuringSync: 'The note encryption key changed while collaboration was synchronizing.',
  collabSessionSetupKeyChangedDuringReservation: 'The note encryption key changed while the editor lease was reserved.',
  collabSessionSetupKeyChangedBeforeActivation: 'The note encryption key changed before collaboration activation.',
  collabSessionSetupProtocolIncompatible: 'The collaboration gateway protocol is incompatible with this app.',
  collabSessionSetupActivationMismatch: 'The collaboration gateway activation did not match its reservation.',
  collabSessionSetupReservationTimeout: 'The encrypted collaboration room did not acknowledge the editor reservation.',
  collabSessionSetupReservationFailed: 'The encrypted collaboration room could not reserve an editor lease.',
  collabSessionSetupReservationUnavailable: 'The editor reservation is not available for activation.',
  collabSessionSetupReservationExpired: 'The collaboration reservation expired before this note finished preparing.',
  collabSessionSetupActivationTimeout: 'The encrypted collaboration room did not acknowledge editor activation.',
  collabSessionSetupActivationFailed: 'The encrypted collaboration room could not activate the editor lease.',
  collabSessionSetupEditorLeaseCanceled: 'The editor lease was cancelled.',
  collabSessionSetupRoomChangedDuringReservation:
    'The collaboration room epoch changed while the editor lease was reserved.',
  collabSessionSetupRoomChangedDuringActivation:
    'The collaboration room epoch changed while the editor lease was activated.',
}

const collabSession = {
  ...collabSessionDenials,
  ...collabSessionReconnectReasons,
  ...collabSessionSetupReasons,
  ...collabSessionProviderFailures,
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
  collabSessionReasonNoGateway:
    'Live collaboration is not available on this deployment because no realtime gateway is configured.',
  collabSessionReasonWaitingForNoteBody: 'Live collaboration is waiting for the full encrypted note body to load.',
  collabSessionReasonNoteMissing: 'Live collaboration stopped because the note no longer exists.',
  collabSessionReasonUnconfirmedRevision:
    'Live collaboration could not confirm a clean current server revision. Sync and retry.',
  collabSessionReasonUnstableRevision:
    'Live collaboration could not establish a stable current revision. Sync and retry.',
  collabSessionReasonSecureRoomFailed: 'Live collaboration could not establish a secure room.',
  collabSessionReasonAuthorizationThrottled:
    'Live collaboration is temporarily throttled. It will retry automatically.',
  collabSessionReasonAuthorizationDenied:
    'The server did not authorize live editing for this note. Edit permission is required.',
  collabSessionReasonAuthorizationUnavailable:
    'Live collaboration authorization is temporarily unavailable. It will retry automatically.',
  collabSessionReasonAuthorizationInvalid:
    'The collaboration gateway did not provide a valid encrypted room authorization.',
  collabSessionReasonWaitingForSaver: 'Live collaboration is read-only while the room is waiting for a socket saver.',
  collabSessionReasonWithAutoRetry: '{{reason}} Live collaboration will retry automatically.',
}

export default collabSession
