const vaultInviteUi = {
  vaultInviteTrustedSender: 'Trusted sender',
  vaultInviteSenderId: 'Sender CollaborationID',
  vaultInviteAccept: 'Accept invite',
  vaultInviteUntrustedHelp: 'Add the sender as a trusted contact before accepting this invite.',
  vaultInviteAddTrustedContact: 'Add trusted contact',
  vaultInviteSending: 'Sending invites…',
  vaultInviteNoAccountKeys:
    'Your account does not have collaboration keys yet, so this invite cannot be encrypted. Open Preferences → Vaults and enable collaboration for this account, then try again.',
  vaultInviteNoVaultKey:
    "This vault's key is not available on this device, so there is nothing to share with the invitee. Unlock the vault in Preferences → Vaults and try again.",
  vaultInviteNoSelfContact:
    'Your own contact record could not be created, so the invitee would have no way to verify who invited them. Make sure you are signed in and that syncing has completed, then try again.',
  vaultInviteNoMembers:
    "This vault's current member list could not be loaded, so the invitee could not be told who else is in the vault. Check your connection and try again.",
  vaultInviteContactUnavailable: 'This contact is no longer available to invite.',
  vaultInviteUnexpectedError: 'An unexpected error occurred.',
  vaultInviteAcceptError: 'Could not accept vault invitation: {{reason}}',
  vaultInvitePartialError: '{{failed, number}} of {{total, number}} invites could not be sent:',
  vaultInviteOneError: 'The invite could not be sent:',
  vaultInviteAllError: 'None of the invites could be sent:',
  vaultInviteFailureDetail: '{{contact}}: {{reason}}',
  vaultInviteUnknownContact: 'Unknown contact',
}

export default vaultInviteUi
