export default {
  adminUserRestrictionBan: 'Account ban',
  adminUserRestrictionBanAction: 'Ban user',
  adminUserRestrictionUpdateBan: 'Update ban',
  adminUserRestrictionUnban: 'Unban user',
  adminUserRestrictionBanType: 'Ban type',
  adminUserRestrictionExpires: 'Banned until',
  adminUserRestrictionReasonOptional: 'Reason (optional)',
  adminUserRestrictionReason: 'Reason: {{reason}}',
  adminUserRestrictionBanReasonExample: 'e.g. spam / abuse report #123',
  adminUserRestrictionExpiryRequired: 'Choose a date and time for the temporary ban to expire.',
  adminUserRestrictionExpiryInvalid: 'Choose a valid future date and time for the temporary ban to expire.',
  adminUserRestrictionBanHelp:
    'A permanent ban blocks sign-in until lifted. A temporary ban lifts automatically. A shadow ban limits sync without notifying the user.',
  adminUserRestrictionBanPermanentConfirm:
    'Permanently ban {{email}}? They will be signed out and blocked from accessing their account until you lift the ban.',
  adminUserRestrictionBanTemporaryConfirm:
    'Temporarily ban {{email}} until {{date}}? They will be signed out and blocked from accessing their account until then. Access will then be restored automatically.',
  adminUserRestrictionBanShadowConfirm:
    'Shadow-ban {{email}}? They can still sign in and sync, with smaller sync pages and content transfers and no real-time updates. They will receive no notification.',
  adminUserRestrictionUnbanConfirm: 'Unban {{email}}? They will regain full access to their account.',
  adminUserRestrictionBanError: 'Failed to update ban status.',
  adminUserRestrictionBanSuccess: 'User has been banned.',
  adminUserRestrictionUnbanSuccess: 'User has been unbanned.',
  adminUserRestrictionBanAccessBlocked: 'Sign-in is blocked and existing sessions are rejected.',
  adminUserRestrictionBanAccessLimited:
    'The user can still sign in and sync. Sync is limited and real-time updates are disabled. They receive no notification.',
  adminUserRestrictionBanExpiry: 'Ban expires: {{date}}',
  adminUserRestrictionSuspension: 'Account suspension',
  adminUserRestrictionSuspend: 'Suspend user',
  adminUserRestrictionUpdateSuspension: 'Update suspension',
  adminUserRestrictionUnsuspend: 'Unsuspend user',
  adminUserRestrictionSuspensionHelp:
    'Suspension signs the user out immediately and blocks access until you lift it. They must sign in again when access is restored. Suspension is managed separately from a ban.',
  adminUserRestrictionSuspensionActive:
    'The account is suspended. The user is signed out and cannot sign in until you lift the suspension.',
  adminUserRestrictionSuspendedSince: 'Suspended since: {{date}}',
  adminUserRestrictionSuspensionReasonExample: 'e.g. account review pending',
  adminUserRestrictionSuspendConfirm:
    'Suspend {{email}}? They will be signed out immediately and existing sessions will stop working. This is reversible. They must sign in again after you lift the suspension.',
  adminUserRestrictionUnsuspendConfirm:
    'Unsuspend {{email}}? They will be able to sign in again and regain full access to their account.',
  adminUserRestrictionSuspendError: 'Failed to suspend user.',
  adminUserRestrictionUnsuspendError: 'Failed to unsuspend user.',
  adminUserRestrictionSuspendSuccess: 'User has been suspended and signed out.',
  adminUserRestrictionUnsuspendSuccess: 'User has been unsuspended.',
}
