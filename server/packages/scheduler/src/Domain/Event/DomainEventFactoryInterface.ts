import {
  DiscountApplyRequestedEvent,
  DiscountWithdrawRequestedEvent,
  EmailRequestedEvent,
  EmailRequestedEventPayload,
  ExitDiscountWithdrawRequestedEvent,
  PredicateVerificationRequestedEvent,
} from '@standardrednotes/domain-events'

import { Job } from '../Job/Job'
import { Predicate } from '../Predicate/Predicate'

export interface DomainEventFactoryInterface {
  createPredicateVerificationRequestedEvent(job: Job, predicate: Predicate): PredicateVerificationRequestedEvent
  createEmailRequestedEvent(dto: EmailRequestedEventPayload): EmailRequestedEvent
  createDiscountApplyRequestedEvent(dto: { userEmail: string; discountCode: string }): DiscountApplyRequestedEvent
  createDiscountWithdrawRequestedEvent(dto: { userEmail: string; discountCode: string }): DiscountWithdrawRequestedEvent
  createExitDiscountWithdrawRequestedEvent(dto: {
    userEmail: string
    discountCode: string
  }): ExitDiscountWithdrawRequestedEvent
}
