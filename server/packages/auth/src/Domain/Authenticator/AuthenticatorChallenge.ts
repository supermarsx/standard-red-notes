import { Entity, Result, UniqueEntityId } from '@standardrednotes/domain-core'

import { AuthenticatorChallengeProps } from './AuthenticatorChallengeProps'

export class AuthenticatorChallenge extends Entity<AuthenticatorChallengeProps> {
  private constructor(props: AuthenticatorChallengeProps, id?: UniqueEntityId) {
    super(props, id)
  }

  static create(props: AuthenticatorChallengeProps, id?: UniqueEntityId): Result<AuthenticatorChallenge> {
    return Result.ok<AuthenticatorChallenge>(new AuthenticatorChallenge(props, id))
  }
}
