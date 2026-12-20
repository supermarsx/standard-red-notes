import { DomainEventInterface } from '@standardrednotes/domain-events'

export interface SendEventToClientDTO {
  userUuid: string
  event: DomainEventInterface
  originatingSessionUuid?: string
}
