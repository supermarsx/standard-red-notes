import { ApiEndpointParam } from '@standardrednotes/responses'

export type SubscriptionInviteDeclineRequestParams = {
  [ApiEndpointParam.ApiVersion]: string
  inviteUuid: string
  [additionalParam: string]: unknown
}
