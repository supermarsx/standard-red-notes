import { NotificationPayload } from '@standardrednotes/domain-core'

export interface AddNotificationsForUsersDTO {
  exceptUserUuid?: string
  sharedVaultUuid: string
  version: string
  type: string
  payload: NotificationPayload
}
