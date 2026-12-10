export const SUPER_COLLABORATION_CONDITIONAL_REASON =
  'Live collaboration is available to signed-in note owners and write-authorized shared-vault editors.'
export const SUPER_COLLABORATION_CRYPTO_UNAVAILABLE_REASON =
  'Live collaboration is unavailable because this client does not support WebCrypto.'
export const SUPER_COLLABORATION_SIGN_IN_REASON = 'Sign in to use live collaboration.'
export const SUPER_COLLABORATION_VAULT_KEY_REASON = 'Unlock or sync the note encryption key to use live collaboration.'
export const SUPER_COLLABORATION_TRANSPORT_REASON =
  'Live collaboration is offline and will retry when the encrypted gateway reconnects.'
export const SUPER_COLLABORATION_NO_GATEWAY_REASON =
  'Live collaboration is not available on this deployment because no realtime gateway is configured.'
export const COLLABORATION_WAITING_FOR_NOTE_BODY =
  'Live collaboration is waiting for the full encrypted note body to load.'
export const COLLABORATION_NOTE_MISSING = 'Live collaboration stopped because the note no longer exists.'
export const COLLABORATION_UNCONFIRMED_REVISION =
  'Live collaboration could not confirm a clean current server revision. Sync and retry.'
export const COLLABORATION_UNSTABLE_REVISION =
  'Live collaboration could not establish a stable current revision. Sync and retry.'
export const COLLABORATION_SECURE_ROOM_FAILED = 'Live collaboration could not establish a secure room.'
export const COLLABORATION_AUTHORIZATION_THROTTLED =
  'Live collaboration is temporarily throttled. It will retry automatically.'
export const COLLABORATION_AUTHORIZATION_DENIED =
  'The server did not authorize live editing for this note. Edit permission is required.'
export const COLLABORATION_AUTHORIZATION_UNAVAILABLE =
  'Live collaboration authorization is temporarily unavailable. It will retry automatically.'
export const COLLABORATION_AUTHORIZATION_INVALID =
  'The collaboration gateway did not provide a valid encrypted room authorization.'
export const COLLABORATION_WAITING_FOR_SAVER =
  'Live collaboration is read-only while the room is waiting for a socket saver.'
export const COLLABORATION_AUTO_RETRY_SUFFIX = ' Live collaboration will retry automatically.'

export type SuperCollaborationAvailability =
  | {
      available: false
      reason: string
    }
  | {
      available: true
    }

export type SuperCollaborationAvailabilityContext = {
  authenticated: boolean
  encryptionKeyAvailable: boolean
}

/**
 * Central fail-closed availability decision.
 *
 * With no context this reports whether the runtime can perform the required
 * client-only cryptography. Note-level callers pass the full context so
 * signed-out sessions and locked/missing keys stay on ordinary encrypted note
 * persistence. Transport liveness is deliberately handled by the provider: a
 * mounted Y.Doc must survive a transient disconnect so offline edits can merge
 * when the socket reconnects.
 */
export function getSuperCollaborationAvailability(
  context?: SuperCollaborationAvailabilityContext,
): SuperCollaborationAvailability {
  if (!globalThis.crypto?.subtle) {
    return { available: false, reason: SUPER_COLLABORATION_CRYPTO_UNAVAILABLE_REASON }
  }

  if (!context) {
    return { available: true }
  }
  if (!context.authenticated) {
    return { available: false, reason: SUPER_COLLABORATION_SIGN_IN_REASON }
  }
  if (!context.encryptionKeyAvailable) {
    return { available: false, reason: SUPER_COLLABORATION_VAULT_KEY_REASON }
  }

  return { available: true }
}
