import { ApplicationServiceInterface } from './../Service/ApplicationServiceInterface'
import { SharedVaultListingInterface, VaultListingInterface } from '@standardrednotes/models'
import { ClientDisplayableError, SharedVaultUserServerHash } from '@standardrednotes/responses'
import { VaultUserServiceEvent } from './VaultUserServiceEvent'
import { Result } from '@standardnotes/domain-core'
import { SharedVaultUserPermissionValue } from '@standardrednotes/api'

export interface VaultUserServiceInterface extends ApplicationServiceInterface<VaultUserServiceEvent, unknown> {
  getSharedVaultUsersFromServer(
    sharedVault: SharedVaultListingInterface,
  ): Promise<SharedVaultUserServerHash[] | undefined>
  isCurrentUserSharedVaultOwner(sharedVault: SharedVaultListingInterface): boolean
  isCurrentUserSharedVaultAdmin(sharedVault: SharedVaultListingInterface): boolean
  isCurrentUserReadonlyVaultMember(vault: VaultListingInterface): boolean
  removeUserFromSharedVault(sharedVault: SharedVaultListingInterface, userUuid: string): Promise<Result<void>>
  changeMemberPermission(
    sharedVault: SharedVaultListingInterface,
    userUuid: string,
    permission: SharedVaultUserPermissionValue,
  ): Promise<Result<void>>
  designateSurvivor(sharedVault: SharedVaultListingInterface, userUuid: string): Promise<Result<void>>
  leaveSharedVault(sharedVault: SharedVaultListingInterface): Promise<ClientDisplayableError | void>
  isVaultUserOwner(user: SharedVaultUserServerHash): boolean
  getFormattedMemberPermission(permission: string): string
  invalidateVaultUsersCache(sharedVaultUuid?: string): Promise<void>
}
