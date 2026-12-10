import i18n from '@/Internationalization/i18n'

const accessErrors: Readonly<Record<string, string>> = {
  'Cannot remove user from locked vault': 'vaultModalRemoveLocked',
  'Cannot change permission in locked vault': 'vaultModalPermissionLocked',
  'Only vault admins can remove users': 'vaultModalRemoveOwnerOnly',
  'Only owner can remove other users from shared vault': 'vaultModalRemoveOwnerOnly',
  'Owner cannot be removed from shared vault': 'vaultModalRemoveOwner',
  'Only vault admins can change member permissions': 'vaultModalPermissionAdminOnly',
  'Only the owner or an admin can change a shared vault member permission': 'vaultModalPermissionAdminOnly',
  'Only the owner can grant admin permission in a shared vault': 'vaultModalPermissionGrantAdmin',
  'Cannot change your own permission in a shared vault': 'vaultModalPermissionSelf',
  'Cannot change the permission of the shared vault owner': 'vaultModalPermissionOwner',
  'User is not a member of the shared vault': 'vaultModalMemberMissing',
  'Shared vault not found': 'vaultModalVaultMissing',
}

export function vaultAccessErrorCopy(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : String(error)
  return Object.hasOwn(accessErrors, message) ? i18n.t(`sharing:${accessErrors[message]}`) : fallback
}
