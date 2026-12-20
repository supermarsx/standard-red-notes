import { SessionTokenData, TokenDecoderInterface } from '@standardrednotes/security'
import { SessionServiceInterface } from '../Session/SessionServiceInterface'
import { UserRepositoryInterface } from '../User/UserRepositoryInterface'
import { AuthenticationMethod } from './AuthenticationMethod'
import { AuthenticationMethodResolverInterface } from './AuthenticationMethodResolverInterface'
import { Logger } from 'winston'
import { Uuid } from '@standardrednotes/domain-core'
import { GetSessionFromToken } from '../UseCase/GetSessionFromToken/GetSessionFromToken'

export class AuthenticationMethodResolver implements AuthenticationMethodResolverInterface {
  constructor(
    private userRepository: UserRepositoryInterface,
    private sessionService: SessionServiceInterface,
    private sessionTokenDecoder: TokenDecoderInterface<SessionTokenData>,
    private fallbackSessionTokenDecoder: TokenDecoderInterface<SessionTokenData>,
    private getSessionFromToken: GetSessionFromToken,
    private logger: Logger,
  ) {}

  async resolve(dto: {
    authTokenFromHeaders: string
    authCookies?: Map<string, string[]>
    requestMetadata: {
      url: string
      method: string
      snjs?: string
      application?: string
      userAgent?: string
      secChUa?: string
    }
  }): Promise<AuthenticationMethod | undefined> {
    const token = dto.authTokenFromHeaders
    let decodedToken: SessionTokenData | undefined
    // Header and cookie session credentials begin with a version and a colon.
    // A compact JWT cannot contain a colon in its encoded header.
    if (!token.startsWith('1:') && !token.startsWith('2:')) {
      decodedToken = this.sessionTokenDecoder.decodeToken(token)
      if (decodedToken === undefined) {
        this.logger.debug('Could not decode token with primary decoder, trying fallback decoder.')

        decodedToken = this.fallbackSessionTokenDecoder.decodeToken(token)
      }
    }

    if (decodedToken) {
      this.logger.debug('Token decoded successfully. User found.')

      const userUuidOrError = Uuid.create(decodedToken.user_uuid as string)
      if (userUuidOrError.isFailed()) {
        return undefined
      }
      const userUuid = userUuidOrError.getValue()

      this.logger.debug('User utilizing JWT authentication method.', {
        userId: userUuid.value,
      })

      const user = await this.userRepository.findOneByUuid(userUuid)
      const generation = decodedToken.auth_generation ?? 0
      if (user && (!Number.isSafeInteger(generation) || generation !== (user.authGeneration ?? 0))) {
        return undefined
      }
      return { type: 'jwt', user, claims: decodedToken }
    }

    const resultOrError = await this.getSessionFromToken.execute(dto)
    if (!resultOrError.isFailed()) {
      const { session, givenTokensWereInCooldown } = resultOrError.getValue()

      this.logger.debug('Token decoded successfully. Session found.')

      const userUuidOrError = Uuid.create(session.userUuid)
      if (userUuidOrError.isFailed()) {
        return undefined
      }
      const userUuid = userUuidOrError.getValue()

      const user = await this.userRepository.findOneByUuid(userUuid)
      if (user && (session.authGeneration ?? 0) !== (user.authGeneration ?? 0)) {
        return undefined
      }
      return { type: 'session_token', user, session, givenTokensWereInCooldown }
    }

    const revokedSession = await this.sessionService.getRevokedSessionFromToken(dto.authTokenFromHeaders)
    if (revokedSession) {
      this.logger.debug('Token decoded successfully. Revoked session found.')

      return {
        type: 'revoked',
        revokedSession: await this.sessionService.markRevokedSessionAsReceived(revokedSession),
        user: null,
      }
    }

    this.logger.debug('Could not decode token.')

    return undefined
  }
}
