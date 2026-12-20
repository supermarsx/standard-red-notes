import { UserRequestType } from '@standardrednotes/common'

export type ProcessUserRequestDTO = {
  userUuid: string
  userEmail: string
  requestType: UserRequestType
}
