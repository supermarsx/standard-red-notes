import { type RootKeyParamsInterface } from '@standardrednotes/models'
import { UserRequestType } from '@standardnotes/common'

import { ErrorMessage } from '../../Error/ErrorMessage'
import { ApiCallError } from '../../Error/ApiCallError'
import { UserServerInterface } from '../../Server/User/UserServerInterface'
import { ApiVersion } from '../../Api/ApiVersion'
import { HttpResponse, ApiEndpointParam } from '@standardrednotes/responses'

import { UserDeletionResponseBody } from '../../Response/User/UserDeletionResponseBody'
import { UserRegistrationResponseBody } from '../../Response/User/UserRegistrationResponseBody'
import { UserRequestResponseBody } from '../../Response/UserRequest/UserRequestResponseBody'
import { UserRequestServerInterface } from '../../Server/UserRequest/UserRequestServerInterface'

import { UserApiOperations } from './UserApiOperations'
import { UserApiServiceInterface } from './UserApiServiceInterface'
import { UserUpdateResponse } from '../../Response/User/UserUpdateResponse'

export class UserApiService implements UserApiServiceInterface {
  private operationsInProgress: Map<UserApiOperations, boolean>

  constructor(
    private userServer: UserServerInterface,
    private userRequestServer: UserRequestServerInterface,
    private apiVersion: ApiVersion,
  ) {
    this.operationsInProgress = new Map()
  }

  async deleteAccount(dto: {
    userUuid: string
    serverPassword: string
  }): Promise<HttpResponse<UserDeletionResponseBody>> {
    this.lockOperation(UserApiOperations.DeletingAccount)

    try {
      const response = await this.userServer.deleteAccount(
        {
          userUuid: dto.userUuid,
        },
        { headers: [{ key: 'x-server-password', value: dto.serverPassword }] },
      )

      return response
    } catch {
      throw new ApiCallError(ErrorMessage.GenericFail)
    } finally {
      this.unlockOperation(UserApiOperations.DeletingAccount)
    }
  }

  async submitUserRequest(dto: {
    userUuid: string
    requestType: UserRequestType
  }): Promise<HttpResponse<UserRequestResponseBody>> {
    this.lockOperation(UserApiOperations.SubmittingRequest)

    try {
      const response = await this.userRequestServer.submitUserRequest({
        userUuid: dto.userUuid,
        requestType: dto.requestType,
      })

      this.unlockOperation(UserApiOperations.SubmittingRequest)

      return response
    } catch {
      throw new ApiCallError(ErrorMessage.GenericFail)
    }
  }

  async register(registerDTO: {
    email: string
    serverPassword: string
    hvmToken?: string
    keyParams: RootKeyParamsInterface
    ephemeral: boolean
    // Standard Red Notes: optional workspace name (WORKSPACES_PER_EMAIL_ENABLED).
    workspaceIdentifier?: string
    // Standard Red Notes: optional Proof-of-Work fields, only present when the
    // server previously answered with a `proof-of-work-required` challenge and
    // the client is resubmitting with the echoed seed and solved nonce.
    powSeed?: string
    powNonce?: string
    // Standard Red Notes: optional invite-URL token (INVITE-URL signup control).
    // Sent as invite_token; only included in the body when supplied.
    inviteToken?: string
    emailLocale?: string
  }): Promise<HttpResponse<UserRegistrationResponseBody>> {
    this.lockOperation(UserApiOperations.Registering)

    try {
      const response = await this.userServer.register({
        [ApiEndpointParam.ApiVersion]: this.apiVersion,
        password: registerDTO.serverPassword,
        email: registerDTO.email,
        hvm_token: registerDTO.hvmToken,
        ephemeral: registerDTO.ephemeral,
        // Standard Red Notes: only include the field when a non-empty workspace
        // was provided, so the request body is byte-for-byte identical to today
        // when the feature is unused.
        ...(registerDTO.workspaceIdentifier ? { workspace_identifier: registerDTO.workspaceIdentifier } : {}),
        // Standard Red Notes: only include the PoW fields when solving a
        // challenge, so the request body is byte-for-byte identical to today
        // when the feature is unused.
        ...(registerDTO.powSeed ? { pow_seed: registerDTO.powSeed } : {}),
        ...(registerDTO.powNonce ? { pow_nonce: registerDTO.powNonce } : {}),
        // Standard Red Notes: only include the invite token when supplied, so the
        // request body is byte-for-byte identical to today when the feature is
        // unused (mirror workspace_identifier / pow_*).
        ...(registerDTO.inviteToken ? { invite_token: registerDTO.inviteToken } : {}),
        ...registerDTO.keyParams.getPortableValue(),
        ...(registerDTO.emailLocale ? { email_locale: registerDTO.emailLocale } : {}),
      })

      this.unlockOperation(UserApiOperations.Registering)

      return response
    } catch {
      throw new ApiCallError(ErrorMessage.GenericRegistrationFail)
    }
  }

  async updateUser(updateDTO: { userUuid: string }): Promise<HttpResponse<UserUpdateResponse>> {
    this.lockOperation(UserApiOperations.UpdatingUser)

    try {
      const response = await this.userServer.update({
        [ApiEndpointParam.ApiVersion]: this.apiVersion,
        user_uuid: updateDTO.userUuid,
      })

      this.unlockOperation(UserApiOperations.UpdatingUser)

      return response
    } catch {
      throw new ApiCallError(ErrorMessage.GenericFail)
    }
  }

  private lockOperation(operation: UserApiOperations): void {
    if (this.operationsInProgress.get(operation)) {
      throw new ApiCallError(ErrorMessage.GenericInProgress)
    }

    this.operationsInProgress.set(operation, true)
  }

  private unlockOperation(operation: UserApiOperations): void {
    this.operationsInProgress.set(operation, false)
  }
}
