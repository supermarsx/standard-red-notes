import { NotificationPayload } from '@standardrednotes/domain-core'

export interface AddNotificationForUserDTO {
  version: string
  type: string
  userUuid: string
  payload: NotificationPayload
}
