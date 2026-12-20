import { TimerInterface } from '@standardrednotes/time'
import * as crypto from 'crypto'
import { inject, injectable } from 'inversify'

import TYPES from '../../Bootstrap/Types'
import { AuthenticationMethodResolverInterface } from '../Auth/AuthenticationMethodResolverInterface'
import { Session } from '../Session/Session'

import { AuthenticateUserDTO } from './AuthenticateUserDTO'
import { AuthenticateUserResponse } from './AuthenticateUserResponse'
import { UseCaseInterface } from './UseCaseInterface'
import { Logger } from 'winston'
import { safeRequestLogMetadata } from '../Logging/SafeLog'
import { RegistrationConfigResolverInterface } from '../Registration/RegistrationConfigResolverInterface'
import { emailConfirmationPolicyBlocksAccess } from '../Registration/RegistrationConfig'
import { User } from '../User/User'

@injectable()
export class AuthenticateUser implements UseCaseInterface {
  constructor(
    @inject(TYPES.Auth_AuthenticationMethodResolver)
    private authenticationMethodResolver: AuthenticationMethodResolverInterface,
    @inject(TYPES.Auth_Timer) private timer: TimerInterface,
    @inject(TYPES.Auth_ACCESS_TOKEN_AGE) private accessTokenAge: number,
    @inject(TYPES.Auth_Logger) private logger: Logger,
    @inject(TYPES.Auth_SESSION_FRESHNESS_BUFFER) private freshlyCreatedSessionSafetyBufferSeconds: number = 10,
    @inject(TYPES.Auth_RegistrationConfigResolver)
    private registrationConfigResolver?: RegistrationConfigResolverInterface,
  ) {}

  async execute(dto: AuthenticateUserDTO): Promise<AuthenticateUserResponse> {
    const authenticationMethod = await this.authenticationMethodResolver.resolve(dto)
    if (!authenticationMethod) {
      this.logger.debug('[authenticate-user] Authentication failed', {
        reason: 'authentication-method-not-found',
        ...safeRequestLogMetadata({
          method: dto.requestMetadata.method,
          url: dto.requestMetadata.url,
        }),
      })

      return {
        success: false,
        failureType: 'INVALID_AUTH',
      }
    }

    if (authenticationMethod.type === 'revoked') {
      this.logger.debug('[authenticate-user] Authentication failed', {
        reason: 'session-revoked',
        ...safeRequestLogMetadata({
          method: dto.requestMetadata.method,
          url: dto.requestMetadata.url,
        }),
      })

      return {
        success: false,
        failureType: 'REVOKED_SESSION',
      }
    }

    const user = authenticationMethod.user
    if (!user) {
      this.logger.debug('[authenticate-user] Authentication failed', {
        reason: 'user-not-found',
        ...safeRequestLogMetadata({
          method: dto.requestMetadata.method,
          url: dto.requestMetadata.url,
        }),
      })

      return {
        success: false,
        failureType: 'INVALID_AUTH',
      }
    }

    /**
     * Standard Red Notes: a HARD-banned user (permanent or a not-yet-expired
     * temporary ban) is treated as unauthorized on every request, so an
     * already-signed-in banned user immediately loses access on the next
     * authenticated call. A SHADOW-banned user is deliberately allowed through
     * here (isAccessBlocked is false for shadow) — they connect and are silently
     * degraded downstream instead. An expired temporary ban is also allowed.
     */
    if (user.isAccessBlocked()) {
      this.logger.debug(`[authenticate-user][${user.uuid}] Banned user attempted to authenticate.`)

      return {
        success: false,
        failureType: 'INVALID_AUTH',
      }
    }

    // Existing access/JWT tokens must not outlive a strict confirmation gate.
    // Return the same generic failure as bad credentials so this does not become
    // an account-confirmation oracle.
    if (await this.emailConfirmationBlocksAccess(user)) {
      this.logger.debug(`[authenticate-user][${user.uuid}] Unconfirmed user denied by confirmation policy.`)

      return {
        success: false,
        failureType: 'INVALID_AUTH',
      }
    }

    if (authenticationMethod.type == 'jwt' && user.supportsSessions()) {
      this.logger.debug(
        `[authenticate-user][${user.uuid}] User supports sessions but is trying to authenticate with a JWT.`,
      )

      return {
        success: false,
        failureType: 'INVALID_AUTH',
      }
    }

    switch (authenticationMethod.type) {
      case 'jwt': {
        const pwHash = (authenticationMethod.claims as Record<string, unknown>).pw_hash as string
        const encryptedPasswordDigest = crypto.createHash('sha256').update(user.encryptedPassword).digest('hex')

        if (!pwHash || !crypto.timingSafeEqual(Buffer.from(pwHash), Buffer.from(encryptedPasswordDigest))) {
          this.logger.debug(`[authenticate-user][${user.uuid}] Password hash does not match.`)

          return {
            success: false,
            failureType: 'INVALID_AUTH',
          }
        }
        break
      }
      case 'session_token': {
        const session = authenticationMethod.session
        if (!session) {
          this.logger.debug(`[authenticate-user][${user.uuid}] No session found for authentication method.`)

          return {
            success: false,
            failureType: 'INVALID_AUTH',
          }
        }

        const now = this.timer.getUTCDate()
        if (
          session.refreshExpiration < now ||
          (session.mcpExpiresAt != null && !(Number(session.mcpExpiresAt) > now.getTime()))
        ) {
          this.logger.debug(`[authenticate-user][${user.uuid}] Session refresh token has expired.`)

          return {
            success: false,
            failureType: 'INVALID_AUTH',
          }
        }

        if (this.sessionIsExpired(session)) {
          this.logger.debug(`[authenticate-user][${user.uuid}] Session access token has expired.`)

          return {
            success: false,
            failureType: 'EXPIRED_TOKEN',
          }
        }

        if (authenticationMethod.givenTokensWereInCooldown) {
          this.logger.warn('Request was authenticated with tokens that were in cooldown.', {
            reason: 'token-cooldown',
            ...safeRequestLogMetadata({
              userId: user.uuid,
              method: dto.requestMetadata.method,
              url: dto.requestMetadata.url,
            }),
          })

          return {
            success: false,
            failureType: 'COOLEDDOWN_TOKEN',
          }
        }

        break
      }
    }

    return {
      success: true,
      user,
      session: authenticationMethod.session,
    }
  }

  private sessionIsExpired(session: Session): boolean {
    const sessionIsExpired = session.accessExpiration < this.timer.getUTCDate()

    const currentConfigurationAccessTokenExpiration = this.timer.getUTCDateNSecondsAhead(
      this.accessTokenAge + this.freshlyCreatedSessionSafetyBufferSeconds,
    )

    const sessionIsLongerThanCurrentConfiguration = session.accessExpiration > currentConfigurationAccessTokenExpiration

    return sessionIsExpired || sessionIsLongerThanCurrentConfiguration
  }

  private async emailConfirmationBlocksAccess(user: User): Promise<boolean> {
    if (this.registrationConfigResolver === undefined || user.isEmailConfirmed()) {
      return false
    }

    try {
      const config = await this.registrationConfigResolver.resolve()

      return emailConfirmationPolicyBlocksAccess(config, false)
    } catch {
      // The production resolver already degrades to its environment baseline.
      // If an alternate resolver violates its never-throw contract, do not
      // silently reopen access for an account we already know is unconfirmed.
      return true
    }
  }
}
