import { Result, UseCaseInterface, Uuid } from '@standardrednotes/domain-core'

import { CheckForContentLimitDTO } from './CheckForContentLimitDTO'
import { ItemRepositoryInterface } from '../../../Item/ItemRepositoryInterface'
import { ItemHash } from '../../../Item/ItemHash'

export class CheckForContentLimit implements UseCaseInterface<void> {
  constructor(
    private itemRepository: ItemRepositoryInterface,
    private freeUserContentLimitInBytes: number,
  ) {}

  async execute(dto: CheckForContentLimitDTO): Promise<Result<void>> {
    const userUuidOrError = Uuid.create(dto.userUuid)
    if (userUuidOrError.isFailed()) {
      return Result.fail(userUuidOrError.getError())
    }
    const userUuid = userUuidOrError.getValue()

    if (dto.itemsBeingModified.length === 0) {
      return Result.ok()
    }

    // Check the account-wide sum only when a sync contains writes.
    const totalContentSize = await this.itemRepository.sumContentSizeForComputingTransferLimit({
      userUuid: userUuid.value,
      deleted: false,
    })

    const isContentLimitExceeded = totalContentSize > this.freeUserContentLimitInBytes

    // The decision is `limitExceeded && modificationsIncreaseSize`. If the limit is
    // not exceeded the result is always ok, so we can skip the per-item lookup below.
    if (!isContentLimitExceeded) {
      return Result.ok()
    }

    const isUserModificationsIncreasingContentSize = await this.userModificationsAreIncreasingContentSize(
      userUuid,
      dto.itemsBeingModified,
    )

    if (isUserModificationsIncreasingContentSize) {
      return Result.fail('You have exceeded your content limit. Please upgrade your account.')
    }

    return Result.ok()
  }

  private async userModificationsAreIncreasingContentSize(userUuid: Uuid, itemHashes: ItemHash[]): Promise<boolean> {
    // Only the items actually being modified need their pre-modification size, so
    // fetch descriptors for just those uuids rather than the whole account.
    const contentSizeDescriptors = await this.itemRepository.findContentSizeForComputingTransferLimit({
      userUuid: userUuid.value,
      deleted: false,
      uuids: itemHashes.map((itemHash) => itemHash.props.uuid),
    })

    const originalSizes = new Map<string, number>()
    for (const descriptor of contentSizeDescriptors) {
      const uuid = descriptor.props.uuid.value
      if (!originalSizes.has(uuid)) {
        originalSizes.set(uuid, descriptor.props.contentSize ?? 0)
      }
    }

    for (const itemHash of itemHashes) {
      const originalSize = originalSizes.get(itemHash.props.uuid)
      if (originalSize !== undefined && itemHash.calculateContentSize() > originalSize) {
        return true
      }
    }

    return false
  }
}
