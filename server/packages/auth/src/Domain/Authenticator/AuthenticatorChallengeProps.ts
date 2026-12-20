import { Uuid } from '@standardrednotes/domain-core'

export interface AuthenticatorChallengeProps {
  userUuid: Uuid
  challenge: string
  createdAt: Date
}
