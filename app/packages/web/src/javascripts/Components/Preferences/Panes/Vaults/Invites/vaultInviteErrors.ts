import i18n from '@/Internationalization/i18n'

// Service failures currently carry message strings. Match the first-party
// messages exactly so that diagnostics from the network remain intact.
const outboundFailureKeys = new Map([
  [
    'Your account does not have collaboration keys yet, so this invite cannot be encrypted. Open Preferences → Vaults and enable collaboration for this account, then try again.',
    'sharing:vaultInviteNoAccountKeys',
  ],
  [
    "This vault's key is not available on this device, so there is nothing to share with the invitee. Unlock the vault in Preferences → Vaults and try again.",
    'sharing:vaultInviteNoVaultKey',
  ],
  [
    'Your own contact record could not be created, so the invitee would have no way to verify who invited them. Make sure you are signed in and that syncing has completed, then try again.',
    'sharing:vaultInviteNoSelfContact',
  ],
  [
    "This vault's current member list could not be loaded, so the invitee could not be told who else is in the vault. Check your connection and try again.",
    'sharing:vaultInviteNoMembers',
  ],
  ['This contact is no longer available to invite.', 'sharing:vaultInviteContactUnavailable'],
  ['An unexpected error occurred.', 'sharing:vaultInviteUnexpectedError'],
])

export function describeSendVaultInviteFailure(message: string): string {
  const key = outboundFailureKeys.get(message)
  return key ? i18n.t(key) : message
}

export function describeAcceptVaultInviteFailure(message: string): string {
  if (message === 'Cannot accept untrusted invite') {
    return i18n.t('sharing:vaultInviteUntrustedHelp')
  }

  const prefix = 'Could not accept vault invitation: '
  return message.startsWith(prefix)
    ? i18n.t('sharing:vaultInviteAcceptError', { reason: message.slice(prefix.length) })
    : message
}
