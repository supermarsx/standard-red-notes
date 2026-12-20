import { HttpResponse, SignInResponse } from '@standardrednotes/responses'
import { AnyKeyParamsContent } from '@standardnotes/common'
import { RootKeyInterface } from '@standardrednotes/models'

export type SessionManagerResponse = {
  response: HttpResponse<SignInResponse>
  rootKey?: RootKeyInterface
  keyParams?: AnyKeyParamsContent
}
