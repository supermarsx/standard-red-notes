export default {
  adminUserAccessEditing: 'Editing: {{email}} ({{uuid}})',
  adminUserAccessRoles: 'Roles & permissions',
  adminUserAccessDirectRoles: 'Direct roles: {{roles}}',
  adminUserAccessGroupRoles: 'Via groups: {{roles}}',
  adminUserAccessPermissionCount: 'Effective permissions: {{count, number}}',
  adminUserAccessShowPermissions: 'Show permissions',
  adminUserAccessHidePermissions: 'Hide permissions',
  adminUserAccessNoPermissions: '(none)',
  adminUserAccessPermissionsUnavailable: 'Effective roles and permissions could not be loaded for this user.',
  adminUserAccessAccess: 'Administrator access',
  adminUserAccessHasAccess: 'This user holds the admin (internal team) role and has full administrative access.',
  adminUserAccessOfferAccess:
    'Grant the admin (internal team) role to give this user full administrative access, including this panel.',
  adminUserAccessGrantConfirm:
    'Grant the admin (internal team) role to {{email}}? They will gain full administrative access to this instance, including users, bans, groups, server settings and the audit log.',
  adminUserAccessRevokeConfirm:
    'Revoke the admin (internal team) role from {{email}}? They will lose access to this admin panel. You cannot revoke your own admin role.',
  adminUserAccessGrantSuccess: 'Admin role granted. It takes effect when their session refreshes.',
  adminUserAccessRevokeSuccess: 'Admin role revoked. It takes effect when their session refreshes.',
  adminUserAccessRoleError: 'Failed to update admin role.',
  adminUserAccessDelete: 'Delete account',
  adminUserAccessDeleteWarning:
    'This permanently removes the account and all of its notes, files and revisions. Removal completes across services shortly after confirmation.',
  adminUserAccessDeleteEnterEmail: 'To confirm, type the user’s exact email ({{email}}) below.',
  adminUserAccessDeleteEmail: 'Account email to confirm deletion',
  adminUserAccessDeleteConfirm:
    'Permanently delete {{email}}? This removes the account and all of its notes, files and revisions across every service. This cannot be undone. Removal completes across services shortly after you confirm.',
  adminUserAccessDeleteSuccess: 'Account deletion requested. Removal completes across services shortly.',
  adminUserAccessDeleteError: 'Failed to delete user.',
  adminUserActionAccountMissing: 'The user account could not be found.',
  adminUserActionRequiresAdmin: 'This action requires administrator access.',
  adminUserActionOwnAccount: 'You cannot perform this action on your own account.',
  adminUserActionLastAdmin: 'This action is blocked for the last remaining administrator.',
  adminUserActionEmailMismatch: 'The confirmation email does not match the account email.',
}
