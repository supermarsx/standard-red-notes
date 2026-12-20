import { Base64String } from '@standardrednotes/sncrypto-common'
import { KeyParamsOrigination, UserRequestType } from '@standardnotes/common'
import { DeinitSource } from '../Application/DeinitSource'
import { UserRegistrationResponseBody } from '@standardrednotes/api'
import { HttpResponse, SignInResponse, User } from '@standardrednotes/responses'
import { AbstractService } from '../Service/AbstractService'
import { AccountEventData } from './AccountEventData'
import { AccountEvent } from './AccountEvent'
import { CredentialsChangeFunctionResponse } from './CredentialsChangeFunctionResponse'
import { RootKeyInterface } from '@standardrednotes/models'

export interface UserServiceInterface extends AbstractService<AccountEvent, AccountEventData> {
  get user(): User | undefined
  get sureUser(): User
  getUserUuid(): string
  isSignedIn(): boolean

  addPasscode(passcode: string): Promise<boolean>
  removePasscode(): Promise<boolean>
  changePasscode(newPasscode: string, origination?: KeyParamsOrigination): Promise<boolean>

  register(
    email: string,
    password: string,
    hvmToken: string,
    ephemeral: boolean,
    mergeLocal: boolean,
    // Standard Red Notes: optional workspace name (WORKSPACES_PER_EMAIL_ENABLED).
    workspaceIdentifier?: string,
    // Standard Red Notes: optional invite-URL token (INVITE-URL signup control).
    inviteToken?: string,
    emailLocale?: string,
  ): Promise<UserRegistrationResponseBody>
  signIn(
    email: string,
    password: string,
    strict: boolean,
    ephemeral: boolean,
    mergeLocal: boolean,
    awaitSync: boolean,
    hvmToken?: string,
    // Standard Red Notes: optional workspace name (WORKSPACES_PER_EMAIL_ENABLED).
    workspaceIdentifier?: string,
  ): Promise<HttpResponse<SignInResponse>>
  signInWithRecoveryRootKey(
    identifier: string,
    rootKey: RootKeyInterface,
    workspaceIdentifier: string,
    mergeLocal: boolean,
    awaitSync?: boolean,
  ): Promise<HttpResponse<SignInResponse>>
  deleteAccount(options?: { showSuccess?: boolean }): Promise<{
    error: boolean
    canceled?: true
    message?: string
  }>
  changeCredentials(parameters: {
    currentPassword: string
    origination: KeyParamsOrigination
    validateNewPasswordStrength: boolean
    newEmail?: string
    newPassword?: string
    passcode?: string
    showError?: boolean
  }): Promise<CredentialsChangeFunctionResponse>
  changeCredentialsUsingProvenRootKey(parameters: {
    currentRootKey: RootKeyInterface
    newPassword: string
    passcode?: string
  }): Promise<CredentialsChangeFunctionResponse>

  signOut(force?: boolean, source?: DeinitSource): Promise<void>
  submitUserRequest(requestType: UserRequestType): Promise<boolean>
  populateSessionFromDemoShareToken(token: Base64String): Promise<void>
  updateAccountWithFirstTimeKeyPair(): Promise<{
    success?: true
    canceled?: true
    error?: { message: string }
  }>
  performProtocolUpgrade(): Promise<{
    success?: true
    canceled?: true
    error?: { message: string }
  }>
}
