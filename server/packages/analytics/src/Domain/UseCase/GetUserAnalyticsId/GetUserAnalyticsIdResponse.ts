import { Username, Uuid } from '@standardrednotes/domain-core'

export type GetUserAnalyticsIdResponse = {
  analyticsId: number
  username: Username
  userUuid: Uuid
}
