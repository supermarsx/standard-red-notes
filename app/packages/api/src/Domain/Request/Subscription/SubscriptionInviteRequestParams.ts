import { ApiEndpointParam } from '@standardrednotes/responses'

export type SubscriptionInviteRequestParams = {
  [ApiEndpointParam.ApiVersion]: string
  identifier: string
  [additionalParam: string]: unknown
}
