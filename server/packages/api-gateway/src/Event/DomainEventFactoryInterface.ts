import { ContentSizesFixRequestedEvent } from '@standardrednotes/domain-events'

export interface DomainEventFactoryInterface {
  createContentSizesFixRequestedEvent(dto: { userUuid: string }): ContentSizesFixRequestedEvent
}
