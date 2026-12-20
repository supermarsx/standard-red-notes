import { Result, UseCaseInterface } from '@standardrednotes/domain-core'

import { GetItemDTO } from './GetItemDTO'
import { Item } from '../../../Item/Item'
import { ItemRepositoryInterface } from '../../../Item/ItemRepositoryInterface'

export class GetItem implements UseCaseInterface<Item> {
  constructor(private itemRepository: ItemRepositoryInterface) {}

  async execute(dto: GetItemDTO): Promise<Result<Item>> {
    const [item] = await this.itemRepository.findAll({
      userUuid: dto.userUuid,
      uuids: [dto.itemUuid],
      requireCurrentVisibility: true,
    })
    if (!item) {
      return Result.fail(`Could not find item with uuid ${dto.itemUuid}`)
    }

    return Result.ok(item)
  }
}
