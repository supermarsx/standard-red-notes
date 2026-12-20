import { SharedVaultListingInterface } from '@standardrednotes/models'
import { SharedVaultUserPermission } from '@standardnotes/domain-core'
import { SharedVaultUserServerHash } from '@standardrednotes/responses'
import { UserServiceInterface } from '../../User/UserServiceInterface'
import { VaultUserCache } from '../VaultUserCache'
import { IsReadonlyVaultMember } from './IsReadonlyVaultMember'

const vault = { sharing: { ownerUserUuid: 'owner', sharedVaultUuid: 'vault' } } as SharedVaultListingInterface
const permissions = SharedVaultUserPermission.PERMISSIONS

it('requires confirmed write membership for a non-owner, including while permissions load or membership has been removed', () => {
  const cache = new VaultUserCache()
  const check = (uuid?: string) =>
    new IsReadonlyVaultMember({ user: uuid ? { uuid } : undefined } as UserServiceInterface, cache)
      .execute(vault)
      .getValue()
  expect(check()).toBe(true)
  expect(check('owner')).toBe(false)
  expect(check('member')).toBe(true)
  for (const [permission, readonly] of [
    [permissions.Read, true],
    [permissions.Write, false],
    [permissions.Admin, false],
  ] as const) {
    cache.set('vault', [{ user_uuid: 'member', permission } as SharedVaultUserServerHash])
    expect(check('member')).toBe(readonly)
  }
  cache.set('vault', [])
  expect(check('member')).toBe(true)
})
