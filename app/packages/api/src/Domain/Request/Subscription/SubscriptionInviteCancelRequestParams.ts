import { ApiEndpointParam } from '@standardrednotes/responses'

export type SubscriptionInviteCancelRequestParams = {
  [ApiEndpointParam.ApiVersion]: string
  inviteUuid: string
  [additionalParam: string]: unknown
}
