import { KeyParamsData, SessionBody } from '@standardrednotes/responses'

export interface SignInWithRecoveryCodesResponseBody {
  session: SessionBody
  key_params: KeyParamsData
  user: {
    uuid: string
    email: string
    protocolVersion: string
  }
}
