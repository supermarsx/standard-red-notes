import { UserServiceInterface } from '../../User/UserServiceInterface'
import { Result, SharedVaultUserPermission, SyncUseCaseInterface } from '@standardnotes/domain-core'
import { SharedVaultListingInterface } from '@standardrednotes/models'
import { VaultUserCache } from '../VaultUserCache'

export class IsReadonlyVaultMember implements SyncUseCaseInterface<boolean> {
  constructor(
    private users: UserServiceInterface,
    private cache: VaultUserCache,
  ) {}

  execute(vault: SharedVaultListingInterface): Result<boolean> {
    const user = this.users.user
    if (!user || !vault.sharing?.ownerUserUuid) {
      return Result.ok(true)
    }

    if (vault.sharing.ownerUserUuid === user.uuid) {
      return Result.ok(false)
    }

    const vaultUsers = this.cache.get(vault.sharing.sharedVaultUuid)
    const userPermission = vaultUsers?.find((vaultUser) => vaultUser.user_uuid === user.uuid)?.permission

    return Result.ok(
      userPermission !== SharedVaultUserPermission.PERMISSIONS.Write &&
        userPermission !== SharedVaultUserPermission.PERMISSIONS.Admin,
    )
  }
}
