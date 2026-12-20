import { ApiEndpointParam } from '@standardrednotes/responses'

export type UserUpdateRequestParams = {
  [ApiEndpointParam.ApiVersion]: string
  user_uuid: string
}
