import { Either } from '@standardrednotes/common'
import { Session } from '../../Session/Session'
import { User } from '../../User/User'

export type CreateCrossServiceTokenDTO = {
  applicationVersion?: string
  relayRequest?: boolean
} & Either<
  {
    user: User
    session?: Session
    sharedVaultOwnerContext?: string
  },
  {
    userUuid: string
    sessionUuid?: string
  }
>
