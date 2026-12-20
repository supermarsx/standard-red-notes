import { Uuid } from '@standardrednotes/domain-core'
import { SharedVault } from './SharedVault'

export interface SharedVaultRepositoryInterface {
  findByUuid(uuid: Uuid): Promise<SharedVault | null>
  findByUserUuid(userUuid: Uuid): Promise<SharedVault[]>
  countByUserUuid(userUuid: Uuid): Promise<number>
  findByUuids(uuids: Uuid[], memberUuid: Uuid, lastSyncTime?: number): Promise<SharedVault[]>
  save(sharedVault: SharedVault): Promise<void>
  remove(sharedVault: SharedVault): Promise<void>
}
