import { AuthGenerationChangedError } from '../Session/AuthSessionGenerationService'
import { InactiveSessionError } from '../Session/SessionInactivityService'
import { SessionCreationResult } from '../Session/SessionCreationResult'
import { checkMcpAccess, type McpAllowed } from '../AccessPolicies'
import { scimAllows, AuthentikDirectory } from '../../Infra/FS/AuthentikDirectory'
import * as crypto from 'crypto'
import { DomainEventPublisherInterface } from '@standardrednotes/domain-events'
import { TimerInterface } from '@standardrednotes/time'
import { SettingName, Uuid } from '@standardrednotes/domain-core'
import { LogSessionUserAgentOption } from '@standardrednotes/settings'
import { Logger } from 'winston'

import { SessionServiceInterface } from '../Session/SessionServiceInterface'
import { DomainEventFactoryInterface } from '../Event/DomainEventFactoryInterface'

import { RefreshSessionTokenResponse } from './RefreshSessionTokenResponse'
import { RefreshSessionTokenDTO } from './RefreshSessionTokenDTO'
import { GetSetting } from './GetSetting/GetSetting'
import { SessionService } from '../Session/SessionService'
import { ApiVersion } from '../Api/ApiVersion'
import { CooldownSessionTokens } from './CooldownSessionTokens/CooldownSessionTokens'
import { GetSessionFromToken } from './GetSessionFromToken/GetSessionFromToken'
import { safeErrorLogMetadata } from '../Logging/SafeLog'
import { UserRepositoryInterface } from '../User/UserRepositoryInterface'
import { RegistrationConfigResolverInterface } from '../Registration/RegistrationConfigResolverInterface'
import { emailConfirmationPolicyBlocksAccess } from '../Registration/RegistrationConfig'

export class RefreshSessionToken {
  constructor(
    private sessionService: SessionServiceInterface,
    private domainEventFactory: DomainEventFactoryInterface,
    private domainEventPublisher: DomainEventPublisherInterface,
    private timer: TimerInterface,
    private getSetting: GetSetting,
    private cooldownSessionTokens: CooldownSessionTokens,
    private getSessionFromToken: GetSessionFromToken,
    private logger: Logger,
    private userRepository?: UserRepositoryInterface,
    private registrationConfigResolver?: RegistrationConfigResolverInterface,
    private mcpAllowed?: McpAllowed,
    private directory = new AuthentikDirectory(),
  ) {}

  async execute(dto: RefreshSessionTokenDTO): Promise<RefreshSessionTokenResponse> {
    const apiVersionOrError = ApiVersion.create(dto.apiVersion)
    if (apiVersionOrError.isFailed()) {
      this.logger.debug(`Invalid API version: ${dto.apiVersion}`, {
        codeTag: 'RefreshSessionToken',
      })

      return {
        success: false,
        errorTag: 'invalid-parameters',
        errorMessage: 'The provided parameters are not valid.',
      }
    }
    const apiVersion = apiVersionOrError.getValue()

    const resultOrError = await this.getSessionFromToken.execute({
      authCookies: dto.authCookies,
      authTokenFromHeaders: dto.authTokenFromHeaders,
      requestMetadata: dto.requestMetadata,
    })
    if (resultOrError.isFailed()) {
      this.logger.debug('No session found for auth token from headers and cookies', {
        codeTag: 'RefreshSessionToken',
      })

      return {
        success: false,
        errorTag: 'invalid-parameters',
        errorMessage: 'The provided parameters are not valid.',
      }
    }
    const { session, isEphemeral, givenTokensWereInCooldown, cooldownHashedRefreshToken } = resultOrError.getValue()

    let hashedRefreshToken = session.hashedRefreshToken
    if (givenTokensWereInCooldown) {
      this.logger.warn('Given tokens were in cooldown', {
        codeTag: 'RefreshSessionToken',
        userId: session?.userUuid,
        sessionUuid: session?.uuid,
        snjs: dto.requestMetadata.snjs,
        application: dto.requestMetadata.application,
        url: dto.requestMetadata.url,
        method: dto.requestMetadata.method,
        userAgent: session.userAgent,
        secChUa: session.userAgent ? dto.requestMetadata.secChUa : undefined,
      })

      hashedRefreshToken = cooldownHashedRefreshToken as string
    }

    const refreshTokens =
      session.version === SessionService.COOKIE_BASED_SESSION_VERSION
        ? dto.authCookies?.get(`refresh_token_${session.uuid}`)
        : [dto.refreshTokenFromHeaders]
    if (!refreshTokens || refreshTokens.length === 0) {
      this.logger.debug('No refresh token found for session', {
        codeTag: 'RefreshSessionToken',
      })

      return {
        success: false,
        errorTag: 'invalid-refresh-token',
        errorMessage: 'The refresh token is not valid.',
      }
    }

    const anyRefreshTokenMatchingHashedSessionToken = refreshTokens.some((refreshToken) =>
      this.isRefreshTokenMatchingHashedSessionToken(session.version, hashedRefreshToken, refreshToken),
    )

    if (!anyRefreshTokenMatchingHashedSessionToken) {
      this.logger.debug('Refresh token does not match session', {
        codeTag: 'RefreshSessionToken',
      })

      return {
        success: false,
        errorTag: 'invalid-refresh-token',
        errorMessage: 'The refresh token is not valid.',
      }
    }

    const now = this.timer.getUTCDate()
    if (
      session.refreshExpiration < now ||
      (session.mcpExpiresAt != null && !(Number(session.mcpExpiresAt) > now.getTime()))
    ) {
      this.logger.debug('Refresh token has expired', {
        codeTag: 'RefreshSessionToken',
      })

      return {
        success: false,
        errorTag: 'expired-refresh-token',
        errorMessage: 'The refresh token has expired.',
      }
    }

    // Check only after both presented tokens and expiry are valid. The response
    // deliberately matches an invalid refresh token, disclosing no confirmation
    // state and rotating/persisting nothing while the account is blocked.
    if (
      ((session.mcpScopeTagUuids != null || session.mcpExpiresAt != null) &&
        !(await checkMcpAccess(this.mcpAllowed, session.userUuid))) ||
      (await this.emailConfirmationBlocksRefresh(session.userUuid)) ||
      !(await this.directoryAllowsRefresh(session.userUuid, session.createdAt))
    ) {
      this.logger.debug('Refresh token rejected by account access policy', {
        codeTag: 'RefreshSessionToken',
      })

      return {
        success: false,
        errorTag: 'invalid-refresh-token',
        errorMessage: 'The refresh token is not valid.',
      }
    }

    if (await this.isLoggingUserAgentEnabledOnSessions(session.userUuid)) {
      session.userAgent = dto.requestMetadata.userAgent as string
    }

    const hashedAccessTokenBeforeCooldown = session.hashedAccessToken
    const hashedRefreshTokenBeforeCooldown = session.hashedRefreshToken

    let sessionCreationResult: SessionCreationResult
    try {
      sessionCreationResult = await this.sessionService.refreshTokens({
        session,
        isEphemeral,
        apiVersion,
        snjs: dto.requestMetadata.snjs,
        application: dto.requestMetadata.application,
      })
    } catch (error) {
      if (error instanceof AuthGenerationChangedError || error instanceof InactiveSessionError) {
        return { success: false, errorTag: 'invalid-refresh-token', errorMessage: 'The refresh token is not valid.' }
      }
      throw error
    }

    await this.cooldownSessionTokens.execute({
      sessionUuid: session.uuid,
      hashedAccessToken: hashedAccessTokenBeforeCooldown,
      hashedRefreshToken: hashedRefreshTokenBeforeCooldown,
    })

    try {
      await this.domainEventPublisher.publish(
        this.domainEventFactory.createSessionRefreshedEvent({ userUuid: session.userUuid }),
      )
    } catch (error) {
      this.logger.error('Failed to publish the session-refreshed event.', safeErrorLogMetadata(error))
    }

    return {
      success: true,
      result: sessionCreationResult,
      userUuid: session.userUuid,
    }
  }

  private async directoryAllowsRefresh(userUuid: string, createdAt: Date): Promise<boolean> {
    if (!this.directory.enforced) {
      return true
    }
    try {
      const user = await this.userRepository?.findOneByUuid(Uuid.create(userUuid).getValue())
      return !!user && user.uuid === userUuid && scimAllows(await this.directory.member(user.email), createdAt)
    } catch {
      return false
    }
  }

  private async isLoggingUserAgentEnabledOnSessions(userUuid: string): Promise<boolean> {
    const loggingSettingOrError = await this.getSetting.execute({
      settingName: SettingName.NAMES.LogSessionUserAgent,
      decrypted: true,
      userUuid: userUuid,
      allowSensitiveRetrieval: true,
    })
    if (loggingSettingOrError.isFailed()) {
      return true
    }
    const loggingSetting = loggingSettingOrError.getValue()

    return loggingSetting.decryptedValue === LogSessionUserAgentOption.Enabled
  }

  private async emailConfirmationBlocksRefresh(userUuid: string): Promise<boolean> {
    if (this.registrationConfigResolver === undefined || this.userRepository === undefined) {
      return false
    }

    let config
    try {
      config = await this.registrationConfigResolver.resolve()
    } catch {
      // Resolve the confirmation state before failing closed so a policy
      // dependency failure does not become a global outage for confirmed users.
      return this.userIsMissingOrUnconfirmed(userUuid)
    }

    // Avoid an extra user read in the normal off/warn modes.
    if (!emailConfirmationPolicyBlocksAccess(config, false)) {
      return false
    }

    return this.userIsMissingOrUnconfirmed(userUuid)
  }

  private async userIsMissingOrUnconfirmed(userUuid: string): Promise<boolean> {
    const userUuidOrError = Uuid.create(userUuid)
    if (userUuidOrError.isFailed()) {
      return true
    }

    const user = await this.userRepository?.findOneByUuid(userUuidOrError.getValue())

    return user === null || user === undefined || !user.isEmailConfirmed()
  }

  private isRefreshTokenMatchingHashedSessionToken(
    sessionVersion: number | null,
    sessionHashedRefreshToken: string,
    token: string,
  ): boolean {
    let refreshToken = null
    switch (sessionVersion) {
      case SessionService.COOKIE_BASED_SESSION_VERSION:
        refreshToken = token
        break
      case SessionService.HEADER_BASED_SESSION_VERSION: {
        const tokenParts = token.split(':')
        refreshToken = tokenParts[2]
        break
      }
    }

    if (!refreshToken) {
      return false
    }

    const hashedRefreshToken = crypto.createHash('sha256').update(refreshToken).digest('hex')

    return crypto.timingSafeEqual(Buffer.from(hashedRefreshToken), Buffer.from(sessionHashedRefreshToken))
  }
}
