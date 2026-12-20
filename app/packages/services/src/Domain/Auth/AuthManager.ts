import { AuthApiServiceInterface } from '@standardrednotes/api'
import { AnyKeyParamsContent } from '@standardnotes/common'
import { isErrorResponse, getCaptchaHeader } from '@standardrednotes/responses'

import { InternalEventBusInterface } from '../Internal/InternalEventBusInterface'
import { AbstractService } from '../Service/AbstractService'
import { AuthClientInterface } from './AuthClientInterface'

export class AuthManager extends AbstractService implements AuthClientInterface {
  constructor(
    private authApiService: AuthApiServiceInterface,
    protected override internalEventBus: InternalEventBusInterface,
  ) {
    super(internalEventBus)
  }

  async accountRecoveryLookup(dto: { userUuid: string }): Promise<
    | {
        escrow: string
        identifier: string
        workspaceIdentifier: string
      }
    | false
  > {
    try {
      const result = await this.authApiService.accountRecoveryLookup(dto)
      if (isErrorResponse(result)) {
        return false
      }

      return {
        escrow: result.data.escrow,
        identifier: result.data.identifier,
        workspaceIdentifier: result.data.workspace_identifier,
      }
    } catch {
      return false
    }
  }

  async generateRecoveryCodes(dto: { serverPassword: string }): Promise<string | false> {
    try {
      const result = await this.authApiService.generateRecoveryCodes(dto)

      if (isErrorResponse(result)) {
        return false
      }

      return result.data.recoveryCodes
    } catch {
      return false
    }
  }

  async recoveryKeyParams(dto: {
    username: string
    codeChallenge: string
    recoveryCodes: string
  }): Promise<AnyKeyParamsContent | false> {
    try {
      const result = await this.authApiService.recoveryKeyParams(dto)
      if (isErrorResponse(result)) {
        return false
      }

      return result.data.keyParams as AnyKeyParamsContent
    } catch {
      return false
    }
  }

  async signInWithRecoveryCodes(
    dto: Parameters<AuthClientInterface['signInWithRecoveryCodes']>[0],
  ): ReturnType<AuthClientInterface['signInWithRecoveryCodes']> {
    try {
      const result = await this.authApiService.signInWithRecoveryCodes(dto)

      const captchaURL = getCaptchaHeader(result)

      if (captchaURL) {
        return {
          success: false,
          captchaURL,
        }
      }

      if (isErrorResponse(result)) {
        return {
          success: false,
          captchaURL: '',
        }
      }

      return {
        success: true,
        keyParams: result.data.key_params as AnyKeyParamsContent,
        session: result.data.session,
        user: result.data.user,
      }
    } catch {
      return {
        success: false,
        captchaURL: '',
      }
    }
  }
}
