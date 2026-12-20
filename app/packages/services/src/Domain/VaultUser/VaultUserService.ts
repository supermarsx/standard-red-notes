import { VaultLockServiceInterface } from './../VaultLock/VaultLockServiceInterface'
import { LeaveVault } from './UseCase/LeaveSharedVault'
import { GetVault } from '../Vault/UseCase/GetVault'
import { InternalEventBusInterface } from './../Internal/InternalEventBusInterface'
import { RemoveVaultMember } from './UseCase/RemoveSharedVaultMember'
import { VaultServiceInterface } from '../Vault/VaultServiceInterface'
import { GetVaultUsers } from './UseCase/GetVaultUsers'
import { SharedVaultListingInterface, VaultListingInterface } from '@standardrednotes/models'
import { VaultUserServiceInterface } from './VaultUserServiceInterface'
import { ClientDisplayableError, SharedVaultUserServerHash, isClientDisplayableError } from '@standardrednotes/responses'
import { AbstractService } from './../Service/AbstractService'
import { VaultUserServiceEvent } from './VaultUserServiceEvent'
import { Result } from '@standardnotes/domain-core'
import { IsVaultOwner } from './UseCase/IsVaultOwner'
import { IsReadonlyVaultMember } from './UseCase/IsReadonlyVaultMember'
import { IsVaultAdmin } from './UseCase/IsVaultAdmin'
import { DesignateSurvivor } from './UseCase/DesignateSurvivor/DesignateSurvivor'
import { ChangeVaultMemberPermission } from './UseCase/ChangeVaultMemberPermission'
import { SharedVaultUserPermissionValue } from '@standardrednotes/api'

export class VaultUserService extends AbstractService<VaultUserServiceEvent> implements VaultUserServiceInterface {
  constructor(
    private vaults: VaultServiceInterface,
    private vaultLocks: VaultLockServiceInterface,
    private _getVaultUsers: GetVaultUsers,
    private _removeVaultMember: RemoveVaultMember,
    private _isVaultOwner: IsVaultOwner,
    private _isVaultAdmin: IsVaultAdmin,
    private _isReadonlyVaultMember: IsReadonlyVaultMember,
    private _getVault: GetVault,
    private _leaveVault: LeaveVault,
    private designateSurvivorUseCase: DesignateSurvivor,
    private _changeMemberPermission: ChangeVaultMemberPermission,
    eventBus: InternalEventBusInterface,
  ) {
    super(eventBus)
  }

  override deinit(): void {
    super.deinit()
    ;(this.vaults as unknown) = undefined
    ;(this._getVaultUsers as unknown) = undefined
    ;(this._removeVaultMember as unknown) = undefined
    ;(this._isVaultOwner as unknown) = undefined
    ;(this._getVault as unknown) = undefined
    ;(this._leaveVault as unknown) = undefined
  }

  async designateSurvivor(sharedVault: SharedVaultListingInterface, userUuid: string): Promise<Result<void>> {
    const result = await this.designateSurvivorUseCase.execute({
      sharedVaultMemberUuid: userUuid,
      sharedVaultUuid: sharedVault.sharing.sharedVaultUuid,
    })

    if (result.isFailed()) {
      return Result.fail(`Could not designate survivor: ${result.getError()}`)
    }

    return Result.ok()
  }

  async invalidateVaultUsersCache(sharedVaultUuid?: string) {
    if (sharedVaultUuid) {
      await this._getVaultUsers.execute({
        sharedVaultUuid: sharedVaultUuid,
        readFromCache: false,
      })
      void this.notifyEvent(VaultUserServiceEvent.InvalidatedUserCacheForVault, sharedVaultUuid)
      return
    }
    await Promise.all(
      this.vaults.getVaults().map(async (vault) => {
        if (!vault.isSharedVaultListing()) {
          return
        }
        await this._getVaultUsers.execute({
          sharedVaultUuid: vault.sharing.sharedVaultUuid,
          readFromCache: false,
        })
        void this.notifyEvent(VaultUserServiceEvent.InvalidatedUserCacheForVault, vault.sharing.sharedVaultUuid)
      }),
    )
    void this.notifyEvent(VaultUserServiceEvent.InvalidatedAllUserCache)
  }

  public async getSharedVaultUsersFromServer(
    sharedVault: SharedVaultListingInterface,
  ): Promise<SharedVaultUserServerHash[] | undefined> {
    const result = await this._getVaultUsers.execute({
      sharedVaultUuid: sharedVault.sharing.sharedVaultUuid,
      readFromCache: false,
    })
    if (result.isFailed()) {
      return undefined
    }

    return result.getValue()
  }

  public isCurrentUserSharedVaultOwner(sharedVault: SharedVaultListingInterface): boolean {
    return this._isVaultOwner.execute(sharedVault).getValue()
  }

  public isCurrentUserSharedVaultAdmin(sharedVault: SharedVaultListingInterface): boolean {
    return this._isVaultAdmin.execute(sharedVault).getValue()
  }

  public isCurrentUserReadonlyVaultMember(vault: VaultListingInterface): boolean {
    if (!vault.isSharedVaultListing()) {
      return false
    }
    return this._isReadonlyVaultMember.execute(vault).getValue()
  }

  async removeUserFromSharedVault(sharedVault: SharedVaultListingInterface, userUuid: string): Promise<Result<void>> {
    if (!this.isCurrentUserSharedVaultOwner(sharedVault)) {
      throw new Error('Only vault admins can remove users')
    }

    if (this.vaultLocks.isVaultLocked(sharedVault)) {
      throw new Error('Cannot remove user from locked vault')
    }

    const result = await this._removeVaultMember.execute({
      sharedVaultUuid: sharedVault.sharing.sharedVaultUuid,
      userUuid,
    })

    if (result.isFailed()) {
      return result
    }

    void this.notifyEvent(VaultUserServiceEvent.UsersChanged)

    await this.vaults.rotateVaultRootKey(sharedVault)

    return result
  }

  /**
   * Changes an existing member's permission in place.
   *
   * Deliberately NOT a key rotation, unlike `removeUserFromSharedVault`: the member keeps
   * their membership and therefore keeps legitimate possession of the vault key the whole
   * time, so there is nothing to rotate away from them. A demotion write -> read is an
   * authorization change, which this product enforces SERVER-side on
   * `shared_vault_users.permission` -- the client cannot take back the key material a
   * member already holds, and pretending otherwise by rotating would cost every other
   * member a re-key for no gain.
   *
   * It refreshes the local member cache before returning, so the actor's own UI reflects
   * the new permission without waiting for a realtime invalidation; the SUBJECT's client
   * learns through the `role-changed` membership invalidation the server emits.
   */
  async changeMemberPermission(
    sharedVault: SharedVaultListingInterface,
    userUuid: string,
    permission: SharedVaultUserPermissionValue,
  ): Promise<Result<void>> {
    if (!this.isCurrentUserSharedVaultAdmin(sharedVault)) {
      return Result.fail('Only vault admins can change member permissions')
    }

    const result = await this._changeMemberPermission.execute({
      sharedVaultUuid: sharedVault.sharing.sharedVaultUuid,
      userUuid,
      permission,
    })

    if (result.isFailed()) {
      return result
    }

    await this.invalidateVaultUsersCache(sharedVault.sharing.sharedVaultUuid)

    void this.notifyEvent(VaultUserServiceEvent.UsersChanged)

    return result
  }

  public isVaultUserOwner(user: SharedVaultUserServerHash): boolean {
    const result = this._getVault.execute<SharedVaultListingInterface>({ sharedVaultUuid: user.shared_vault_uuid })
    if (result.isFailed()) {
      return false
    }

    const vault = result.getValue()
    return vault != undefined && vault.sharing.ownerUserUuid === user.user_uuid
  }

  async leaveSharedVault(sharedVault: SharedVaultListingInterface): Promise<ClientDisplayableError | void> {
    const result = await this._leaveVault.execute({
      sharedVault: sharedVault,
    })

    if (isClientDisplayableError(result)) {
      return result
    }

    void this.notifyEvent(VaultUserServiceEvent.UsersChanged)
  }

  getFormattedMemberPermission(permission: string): string {
    switch (permission) {
      case 'admin':
        return 'Admin'
      case 'write':
        return 'Read / Write'
      case 'read':
        return 'Read-only'
      default:
        return 'Unknown'
    }
  }
}
