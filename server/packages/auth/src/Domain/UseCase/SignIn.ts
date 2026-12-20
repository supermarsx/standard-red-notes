import * as bcrypt from 'bcryptjs'
import { DomainEventPublisherInterface } from '@standardrednotes/domain-events'

import { Logger } from 'winston'
import { AuthResponseFactoryResolverInterface } from '../Auth/AuthResponseFactoryResolverInterface'
import { DomainEventFactoryInterface } from '../Event/DomainEventFactoryInterface'
import { AuthGenerationChangedError } from '../Session/AuthSessionGenerationService'
import { AuthResponseCreationResult } from '../Auth/AuthResponseCreationResult'
import { SessionServiceInterface } from '../Session/SessionServiceInterface'
import { User } from '../User/User'
import { UserRepositoryInterface } from '../User/UserRepositoryInterface'
import { SignInDTO } from './SignInDTO'
import { SignInResponse } from './SignInResponse'
import { UseCaseInterface } from './UseCaseInterface'
import { PKCERepositoryInterface } from '../User/PKCERepositoryInterface'
import { CrypterInterface } from '../Encryption/CrypterInterface'
import { EmailLevel, Result, Username } from '@standardrednotes/domain-core'
import { getBody, getSubject } from '../Email/UserSignedIn'
import { ApiVersion } from '../Api/ApiVersion'
import { HttpStatusCode } from '@standardnotes/responses'
import { VerifyHumanInteraction } from './VerifyHumanInteraction/VerifyHumanInteraction'
import { LockRepositoryInterface } from '../User/LockRepositoryInterface'
import { AuditLogWriterInterface } from '../AuditLog/AuditLogWriterInterface'
import { AuditAction } from '../AuditLog/AuditAction'
import { WebhookDispatcherInterface } from '../Webhook/WebhookDispatcherInterface'
import { WebhookEvent } from '../Webhook/WebhookEvent'
import { RegistrationConfigResolverInterface } from '../Registration/RegistrationConfigResolverInterface'
import { emailConfirmationPolicyBlocksAccess } from '../Registration/RegistrationConfig'
import { safeErrorLogMetadata } from '../Logging/SafeLog'
import { getEmailLocale } from '../Email/GetEmailLocale'
import { GetSetting } from './GetSetting/GetSetting'

export class SignIn implements UseCaseInterface {
  constructor(
    private userRepository: UserRepositoryInterface,
    private authResponseFactoryResolver: AuthResponseFactoryResolverInterface,
    private domainEventPublisher: DomainEventPublisherInterface,
    private domainEventFactory: DomainEventFactoryInterface,
    private sessionService: SessionServiceInterface,
    private pkceRepository: PKCERepositoryInterface,
    private crypter: CrypterInterface,
    private logger: Logger,
    private maxNonCaptchaAttempts: number,
    private lockRepository: LockRepositoryInterface,
    private verifyHumanInteractionUseCase: VerifyHumanInteraction,
    // Standard Red Notes: "multiple accounts per email" flag. Default OFF
    // (trailing optional param so existing call sites/specs are unchanged).
    private workspacesPerEmailEnabled = false,
    // Standard Red Notes: optional integration hooks (trailing optional params so
    // existing call sites/specs are unchanged). When provided, SignIn records
    // login success/failure to the audit log and fires the `user.login` webhook.
    private auditLogWriter?: AuditLogWriterInterface,
    private webhookDispatcher?: WebhookDispatcherInterface,
    // Standard Red Notes: EMAIL CONFIRMATION gate. When the resolved policy has
    // emailConfirmationEnabled AND gating 'block_signin', an unconfirmed user is
    // refused sign-in until they confirm. Trailing optional param so existing
    // call sites / specs keep compiling; when absent the gate is never applied.
    private registrationConfigResolver?: RegistrationConfigResolverInterface,
    private getSetting?: GetSetting,
  ) {}

  async execute(dto: SignInDTO): Promise<SignInResponse> {
    if (!dto.codeVerifier) {
      return {
        success: false,
        errorMessage: 'Please update your client application.',
        errorCode: HttpStatusCode.Gone,
      }
    }

    const apiVersionOrError = ApiVersion.create(dto.apiVersion)
    if (apiVersionOrError.isFailed()) {
      return {
        success: false,
        errorMessage: apiVersionOrError.getError(),
      }
    }
    const apiVersion = apiVersionOrError.getValue()

    /** Skip validation which was newly added in 2025, to allow existing users to continue to sign in */
    const usernameOrError = Username.create(dto.email, { skipValidation: true })
    if (usernameOrError.isFailed()) {
      return {
        success: false,
        errorMessage: usernameOrError.getError(),
      }
    }
    const username = usernameOrError.getValue()

    // Standard Red Notes: with the feature ON, resolve the specific workspace by
    // the composite (email, workspaceIdentifier); an absent/empty value targets
    // the 'default' workspace. A non-matching pair yields no user and falls
    // through to the standard "Invalid email or password" path below, so no
    // additional information about which workspaces exist is leaked. With the
    // flag OFF, the historical email-only lookup is preserved exactly.
    const user = this.workspacesPerEmailEnabled
      ? await this.userRepository.findOneByEmailAndWorkspaceIdentifier(
          username,
          this.normalizeWorkspaceIdentifier(dto.workspaceIdentifier),
        )
      : await this.userRepository.findOneByUsernameOrEmail(username)
    const userIdentifier = user?.uuid ?? dto.email

    if (!user || !(await this.validateCodeVerifier(dto.codeVerifier, user))) {
      return { success: false, errorMessage: 'Invalid email or password' }
    }

    const humanVerificationBeforeCheckingUsernameAndPasswordResult = await this.checkHumanVerificationIfNeeded(
      userIdentifier,
      dto.hvmToken,
    )
    if (humanVerificationBeforeCheckingUsernameAndPasswordResult.isFailed()) {
      return {
        success: false,
        errorMessage: humanVerificationBeforeCheckingUsernameAndPasswordResult.getError(),
      }
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.encryptedPassword)
    if (!passwordMatches) {
      this.logger.debug('Password does not match')

      await this.recordLoginFailure(user.uuid, dto.email, dto.ipAddress, 'invalid_password')

      return {
        success: false,
        errorMessage: 'Invalid email or password',
      }
    }

    /**
     * Standard Red Notes: a HARD-banned user (permanent or a not-yet-expired
     * temporary ban) cannot sign in even with valid credentials. Checked after
     * the password verifies so the ban status is never disclosed to an attacker
     * who does not know the password. A SHADOW-banned user (isAccessBlocked is
     * false for shadow) signs in normally — they are silently degraded once
     * connected, never told they are banned. An expired temporary ban likewise
     * no longer blocks sign-in.
     */
    if (user.isAccessBlocked()) {
      // Standard Red Notes: pending-approval, suspension and ban all hard-block
      // access via isAccessBlocked; record the distinct reason so the audit log
      // tells them apart. A pending-approval account gets a friendly "awaiting
      // approval" message (it is a normal, not punitive, state); suspension/ban
      // stay generic (status is not disclosed beyond "suspended, contact an
      // administrator"). Pending-approval is checked first so a not-yet-approved
      // account is never mislabeled as suspended.
      const isPendingApproval = user.isPendingApproval()
      const blockReason = isPendingApproval ? 'pending_approval' : user.isSuspended() ? 'suspended' : 'banned'
      this.logger.debug(`[sign-in][${user.uuid}] Access-blocked (${blockReason}) user attempted to sign in.`)

      await this.recordLoginFailure(user.uuid, dto.email, dto.ipAddress, blockReason)

      return {
        success: false,
        errorMessage: isPendingApproval
          ? 'Your account is awaiting administrator approval.'
          : 'This account has been suspended. Please contact an administrator.',
        errorCode: HttpStatusCode.Forbidden,
      }
    }

    /**
     * Standard Red Notes: EMAIL CONFIRMATION gate. Only enforced when the feature
     * is enabled AND the gating mode is 'block_signin'. Checked after the password
     * (and ban) checks so the unconfirmed state is never disclosed to someone who
     * does not know the password. 'warn' mode allows sign-in (the account is only
     * flagged), and a confirmed / legacy-backfilled user is never blocked.
     */
    const emailConfirmationBlock = await this.emailConfirmationBlocksSignIn(user)
    if (emailConfirmationBlock) {
      this.logger.debug(`[sign-in][${user.uuid}] Unconfirmed user blocked pending email confirmation.`)

      await this.recordLoginFailure(user.uuid, dto.email, dto.ipAddress, 'email_unconfirmed')

      return {
        success: false,
        errorMessage:
          'Please confirm your email address before signing in. Check your inbox for the confirmation link.',
        errorCode: HttpStatusCode.Forbidden,
      }
    }

    const authResponseFactory = this.authResponseFactoryResolver.resolveAuthResponseFactoryVersion(apiVersion)

    let result: AuthResponseCreationResult
    try {
      result = await authResponseFactory.createResponse({
        user,
        apiVersion,
        userAgent: dto.userAgent,
        ephemeralSession: dto.ephemeralSession,
        readonlyAccess: false,
        snjs: dto.snjs,
        application: dto.application,
        ipAddress: dto.ipAddress,
      })
    } catch (error) {
      if (error instanceof AuthGenerationChangedError) {
        return { success: false, errorMessage: error.message, errorCode: HttpStatusCode.BadRequest }
      }
      throw error
    }
    await this.sendSignInEmailNotification(user, dto.userAgent)

    await this.recordLoginSuccess(user.uuid, dto.ipAddress)

    return {
      success: true,
      result,
    }
  }

  // Standard Red Notes: best-effort audit + webhook on a successful sign-in. Both
  // hooks are optional and never throw, so they cannot affect the sign-in result.
  private async recordLoginSuccess(userUuid: string, ipAddress?: string | null): Promise<void> {
    if (this.auditLogWriter !== undefined) {
      await this.auditLogWriter.write({
        actorUuid: userUuid,
        action: AuditAction.LoginSuccess,
        targetType: 'user',
        targetUuid: userUuid,
        ip: ipAddress ?? null,
      })
    }

    if (this.webhookDispatcher !== undefined) {
      try {
        await this.webhookDispatcher.dispatch(WebhookEvent.UserLogin, {
          userUuid,
          metadata: { result: 'success' },
        })
      } catch (error) {
        this.logger.error('Could not dispatch the user.login webhook.', safeErrorLogMetadata(error))
      }
    }
  }

  private async recordLoginFailure(
    userUuid: string | null,
    email: string,
    ipAddress: string | null | undefined,
    reason: string,
  ): Promise<void> {
    if (this.auditLogWriter !== undefined) {
      await this.auditLogWriter.write({
        actorUuid: userUuid,
        action: AuditAction.LoginFailure,
        targetType: 'user',
        targetUuid: userUuid,
        ip: ipAddress ?? null,
        // email is the login identifier the user typed; not a secret.
        metadata: { email, reason },
      })
    }
  }

  /**
   * Standard Red Notes: whether the email-confirmation gate must block this
   * sign-in. Never throws — a resolver failure degrades to NOT blocking so an
   * unreadable overlay can never lock users out. Returns false unless the feature
   * is enabled, the mode is 'block_signin', and the user is unconfirmed.
   */
  private async emailConfirmationBlocksSignIn(user: User): Promise<boolean> {
    if (this.registrationConfigResolver === undefined) {
      return false
    }

    try {
      const config = await this.registrationConfigResolver.resolve()

      return emailConfirmationPolicyBlocksAccess(config, user.isEmailConfirmed())
    } catch {
      return false
    }
  }

  private async validateCodeVerifier(codeVerifier: string, user: User): Promise<boolean> {
    const codeChallenge = this.crypter.base64URLEncode(this.crypter.sha256Hash(codeVerifier))

    const matchingCodeChallengeWasPresentAndRemoved = await this.pkceRepository.removeCodeChallenge(
      codeChallenge,
      user,
      'login',
    )

    return matchingCodeChallengeWasPresentAndRemoved
  }

  /**
   * Standard Red Notes: collapses an absent/empty workspace name to the
   * reserved 'default' workspace (matches the DB column default and the Register
   * / GetUserKeyParams use cases).
   */
  private normalizeWorkspaceIdentifier(requested?: string): string {
    const trimmed = (requested ?? '').trim()

    return trimmed.length === 0 ? 'default' : trimmed
  }

  private async sendSignInEmailNotification(user: User, userAgent: string): Promise<void> {
    try {
      const locale = this.getSetting && (await getEmailLocale(this.getSetting, user.uuid))
      await this.domainEventPublisher.publish(
        this.domainEventFactory.createEmailRequestedEvent({
          userEmail: user.email,
          level: EmailLevel.LEVELS.SignIn,
          body: getBody(
            user.email,
            this.sessionService.getOperatingSystemInfoFromUserAgent(userAgent),
            this.sessionService.getBrowserInfoFromUserAgent(userAgent),
            new Date(),
            locale,
          ),
          messageIdentifier: 'SIGN_IN',
          subject: getSubject(user.email, locale),
          userUuid: user.uuid,
        }),
      )
    } catch (error) {
      this.logger.error('Could not publish the sign-in event.', safeErrorLogMetadata(error))
    }
  }

  private async checkHumanVerificationIfNeeded(userIdentifier: string, hvmToken?: string): Promise<Result<void>> {
    const numberOfFailedAttempts = await this.lockRepository.getLockCounter(userIdentifier, 'non-captcha')
    const numberOfFailedAttemptsInCaptchaMode = await this.lockRepository.getLockCounter(userIdentifier, 'captcha')

    const isEligibleForNonCaptchaMode =
      numberOfFailedAttemptsInCaptchaMode === 0 && numberOfFailedAttempts < this.maxNonCaptchaAttempts

    if (isEligibleForNonCaptchaMode) {
      return Result.ok()
    }

    return this.verifyHumanInteractionUseCase.execute(hvmToken)
  }
}
