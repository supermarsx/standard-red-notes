import { DomainEventInterface } from '@standardrednotes/domain-events'

export interface SendEventToClientsDTO {
  sharedVaultUuid: string
  event: DomainEventInterface
  originatingUserUuid: string
}
