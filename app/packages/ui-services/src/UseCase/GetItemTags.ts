import { ContentType, Result, SyncUseCaseInterface } from '@standardnotes/domain-core'
import { DecryptedItemInterface, SNTag } from '@standardrednotes/models'
import { ItemManagerInterface } from '@standardrednotes/services'

export class GetItemTags implements SyncUseCaseInterface<SNTag[]> {
  constructor(private items: ItemManagerInterface) {}

  execute(item: DecryptedItemInterface): Result<SNTag[]> {
    return Result.ok(
      this.items.itemsReferencingItem<SNTag>(item).filter((ref) => {
        return ref.content_type === ContentType.TYPES.Tag
      }),
    )
  }
}
