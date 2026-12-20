import { AnyItemInterface } from '@standardrednotes/models'

export interface SyncBackoffServiceInterface {
  isItemInBackoff(item: AnyItemInterface): boolean
  backoffItem(item: AnyItemInterface): void
}
