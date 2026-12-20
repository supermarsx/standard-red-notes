import { HttpResponse } from '@standardrednotes/responses'
import {
  AccountRecoveryLookupResponseBody,
  GenerateRecoveryCodesResponseBody,
  RecoveryKeyParamsResponseBody,
  SignInWithRecoveryCodesResponseBody,
} from '../../Response'

export interface AuthApiServiceInterface {
  accountRecoveryLookup(dto: { userUuid: string }): Promise<HttpResponse<AccountRecoveryLookupResponseBody>>
  generateRecoveryCodes(dto: { serverPassword: string }): Promise<HttpResponse<GenerateRecoveryCodesResponseBody>>
  recoveryKeyParams(dto: {
    username: string
    codeChallenge: string
    recoveryCodes: string
  }): Promise<HttpResponse<RecoveryKeyParamsResponseBody>>
  signInWithRecoveryCodes(dto: {
    username: string
    password: string
    codeVerifier: string
    recoveryCodes: string
    hvmToken?: string
  }): Promise<HttpResponse<SignInWithRecoveryCodesResponseBody>>
}
