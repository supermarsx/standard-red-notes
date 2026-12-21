import 'reflect-metadata'
import { AuthentikDirectory } from '../../Infra/FS/AuthentikDirectory'
import { InactiveSessionError } from '../Session/SessionInactivityService'

import { Session } from '../Session/Session'
import { SessionServiceInterface } from '../Session/SessionServiceInterface'
import { RefreshSessionToken } from './RefreshSessionToken'
import { DomainEventPublisherInterface } from '@standardrednotes/domain-events'
import { TimerInterface } from '@standardrednotes/time'
import { Logger } from 'winston'
import { DomainEventFactoryInterface } from '../Event/DomainEventFactoryInterface'
import { GetSetting } from './GetSetting/GetSetting'
import { Result } from '@standardrednotes/domain-core'
import { LogSessionUserAgentOption } from '@standardrednotes/settings'
import { Setting } from '../Setting/Setting'
import { SessionService } from '../Session/SessionService'
import { SessionCreationResult } from '../Session/SessionCreationResult'
import { ApiVersion } from '../Api/ApiVersion'
import { CooldownSessionTokens } from './CooldownSessionTokens/CooldownSessionTokens'
import { GetSessionFromToken } from './GetSessionFromToken/GetSessionFromToken'
import { UserRepositoryInterface } from '../User/UserRepositoryInterface'
import { User } from '../User/User'
import { RegistrationConfigResolverInterface } from '../Registration/RegistrationConfigResolverInterface'
import { RegistrationConfig } from '../Registration/RegistrationConfig'

describe('RefreshSessionToken', () => {
  let sessionService: SessionServiceInterface
  let session: Session
  let domainEventFactory: DomainEventFactoryInterface
  let domainEventPublisher: DomainEventPublisherInterface
  let timer: TimerInterface
  let getSetting: GetSetting
  let logger: Logger
  let sessionCreationResult: SessionCreationResult
  let cooldownSessionTokens: CooldownSessionTokens
  let getSessionFromToken: GetSessionFromToken
  let userRepository: UserRepositoryInterface

  const createUseCase = (mcpAllowed?: (uuid: string) => Promise<boolean>, directory?: AuthentikDirectory) =>
    new RefreshSessionToken(
      sessionService,
      domainEventFactory,
      domainEventPublisher,
      timer,
      getSetting,
      cooldownSessionTokens,
      getSessionFromToken,
      logger,
      directory ? userRepository : undefined,
      undefined,
      mcpAllowed,
      directory,
    )
  const createUseCaseWithConfirmation = (user: User | null, overrides: Partial<RegistrationConfig> = {}) => {
    userRepository.findOneByUuid = jest.fn().mockResolvedValue(user)

    return new RefreshSessionToken(
      sessionService,
      domainEventFactory,
      domainEventPublisher,
      timer,
      getSetting,
      cooldownSessionTokens,
      getSessionFromToken,
      logger,
      userRepository,
      {
        resolve: jest.fn().mockResolvedValue({
          emailConfirmationEnabled: true,
          emailConfirmationGating: 'block_signin',
          ...overrides,
        } as RegistrationConfig),
      } as RegistrationConfigResolverInterface,
    )
  }

  beforeEach(() => {
    session = {} as jest.Mocked<Session>
    session.uuid = '1-2-3'
    session.refreshExpiration = new Date(123)
    session.version = SessionService.HEADER_BASED_SESSION_VERSION
    session.hashedAccessToken = '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce'
    session.hashedRefreshToken = '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce'

    sessionCreationResult = {} as jest.Mocked<SessionCreationResult>

    getSetting = {} as jest.Mocked<GetSetting>
    getSetting.execute = jest.fn().mockReturnValue(Result.fail('not found'))

    sessionService = {} as jest.Mocked<SessionServiceInterface>
    sessionService.refreshTokens = jest.fn().mockReturnValue(sessionCreationResult)

    getSessionFromToken = {} as jest.Mocked<GetSessionFromToken>
    getSessionFromToken.execute = jest.fn().mockReturnValue(Result.ok({ session, isEphemeral: false }))

    cooldownSessionTokens = {} as jest.Mocked<CooldownSessionTokens>
    cooldownSessionTokens.execute = jest.fn()

    domainEventFactory = {} as jest.Mocked<DomainEventFactoryInterface>
    domainEventFactory.createSessionRefreshedEvent = jest.fn().mockReturnValue({})

    domainEventPublisher = {} as jest.Mocked<DomainEventPublisherInterface>
    domainEventPublisher.publish = jest.fn()

    timer = {} as jest.Mocked<TimerInterface>
    timer.getUTCDate = jest.fn().mockReturnValue(new Date(100))

    logger = {} as jest.Mocked<Logger>
    logger.error = jest.fn()
    logger.debug = jest.fn()
    logger.warn = jest.fn()

    userRepository = {} as jest.Mocked<UserRepositoryInterface>
  })

  it('withholds rotation of an existing MCP session after policy denial', async () => {
    session.mcpScopeTagUuids = '[]'
    const result = await createUseCase(async () => false).execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/v1/sessions/refresh', method: 'POST' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })
    expect(result).toMatchObject({ success: false, errorTag: 'invalid-refresh-token' })
    expect(sessionService.refreshTokens).not.toHaveBeenCalled()
  })

  it.each([99, 100, 101])('checks session time %i against the directory cutoff before rotation', async (time) => {
    const directory = new AuthentikDirectory('true')
    jest
      .spyOn(directory, 'member')
      .mockResolvedValue({ id: 'id', binding: 'binding', active: true, validAfter: 100, groups: [] })
    session.userUuid = '11111111-1111-4111-8111-111111111111'
    session.createdAt = new Date(time)
    userRepository.findOneByUuid = jest.fn().mockResolvedValue({ uuid: session.userUuid, email: 'user@example.org' })
    const result = await createUseCase(undefined, directory).execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/v1/sessions/refresh', method: 'POST' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })
    expect(result.success).toBe(time > 100)
    expect(sessionService.refreshTokens).toHaveBeenCalledTimes(time > 100 ? 1 : 0)
  })

  it('should refresh session token', async () => {
    const result = await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/foobar', method: 'GET', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })

    expect(sessionService.refreshTokens).toHaveBeenCalledWith({
      session,
      isEphemeral: false,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
    })

    expect(result).toEqual({
      success: true,
      result: sessionCreationResult,
    })

    expect(domainEventPublisher.publish).toHaveBeenCalled()
  })
  it('does not return rotated credentials or emit a refresh event when inactivity revocation crosses the refresh boundary', async () => {
    sessionService.refreshTokens = jest.fn().mockRejectedValue(new InactiveSessionError())
    const result = await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/sessions/refresh', method: 'POST' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })
    expect(result).toMatchObject({ success: false, errorTag: 'invalid-refresh-token' })
    expect(domainEventPublisher.publish).not.toHaveBeenCalled()
    expect(cooldownSessionTokens.execute).not.toHaveBeenCalled()
  })

  it('rejects refresh without rotating tokens until strict email confirmation is completed', async () => {
    session.userUuid = '00000000-0000-4000-8000-000000000001'
    const user = new User()
    user.uuid = session.userUuid
    user.emailConfirmed = false
    const useCase = createUseCaseWithConfirmation(user)
    const dto = {
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/v1/sessions/refresh', method: 'POST' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    }

    await expect(useCase.execute(dto)).resolves.toEqual({
      success: false,
      errorTag: 'invalid-refresh-token',
      errorMessage: 'The refresh token is not valid.',
    })
    expect(sessionService.refreshTokens).not.toHaveBeenCalled()
    expect(cooldownSessionTokens.execute).not.toHaveBeenCalled()

    user.emailConfirmed = true
    await expect(useCase.execute(dto)).resolves.toEqual({
      success: true,
      result: sessionCreationResult,
      userUuid: session.userUuid,
    })
    expect(sessionService.refreshTokens).toHaveBeenCalledTimes(1)
  })

  it('fails closed for an unconfirmed user when confirmation policy resolution fails', async () => {
    session.userUuid = '00000000-0000-4000-8000-000000000001'
    const user = new User()
    user.uuid = session.userUuid
    user.emailConfirmed = false
    userRepository.findOneByUuid = jest.fn().mockResolvedValue(user)
    const registrationConfigResolver = {
      resolve: jest.fn().mockRejectedValue(new Error('configuration unavailable')),
    } as RegistrationConfigResolverInterface
    const useCase = new RefreshSessionToken(
      sessionService,
      domainEventFactory,
      domainEventPublisher,
      timer,
      getSetting,
      cooldownSessionTokens,
      getSessionFromToken,
      logger,
      userRepository,
      registrationConfigResolver,
    )
    const dto = {
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/v1/sessions/refresh', method: 'POST' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    }

    await expect(useCase.execute(dto)).resolves.toEqual({
      success: false,
      errorTag: 'invalid-refresh-token',
      errorMessage: 'The refresh token is not valid.',
    })
    expect(sessionService.refreshTokens).not.toHaveBeenCalled()

    user.emailConfirmed = true
    await expect(useCase.execute(dto)).resolves.toEqual({
      success: true,
      result: sessionCreationResult,
      userUuid: session.userUuid,
    })
    expect(sessionService.refreshTokens).toHaveBeenCalledTimes(1)
  })

  it.each([
    { emailConfirmationEnabled: false, emailConfirmationGating: 'block_signin' as const },
    { emailConfirmationEnabled: true, emailConfirmationGating: 'warn' as const },
  ])('keeps refresh permissive for warn/off confirmation policy', async (policy) => {
    session.userUuid = '00000000-0000-4000-8000-000000000001'
    const user = new User()
    user.uuid = session.userUuid
    user.emailConfirmed = false

    await expect(
      createUseCaseWithConfirmation(user, policy).execute({
        authTokenFromHeaders: '123',
        refreshTokenFromHeaders: '1:2:3',
        requestMetadata: { url: '/v1/sessions/refresh', method: 'POST' },
        apiVersion: ApiVersion.VERSIONS.v20200115,
      }),
    ).resolves.toEqual({
      success: true,
      result: sessionCreationResult,
      userUuid: session.userUuid,
    })
    expect(userRepository.findOneByUuid).not.toHaveBeenCalled()
  })

  it('should match a cooled-down refresh token against the cooldown hash rather than the session hash', async () => {
    // sha256('3') -- the refresh token carried by '1:2:3' under the header scheme.
    const hashOfPresentedToken = '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce'
    // The session has already rotated to a different token, so only the cooldown
    // hash can still match; a refresh that succeeds proves the cooldown hash won.
    session.hashedRefreshToken = 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff'

    getSessionFromToken.execute = jest.fn().mockReturnValue(
      Result.ok({
        session,
        isEphemeral: false,
        givenTokensWereInCooldown: true,
        cooldownHashedRefreshToken: hashOfPresentedToken,
      }),
    )

    const result = await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/foobar', method: 'GET', snjs: '2.0.0', application: 'web', secChUa: 'Chromium;v=124' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })

    expect(result).toEqual({ success: true, result: sessionCreationResult })
    expect(logger.warn).toHaveBeenCalledWith('Given tokens were in cooldown', {
      codeTag: 'RefreshSessionToken',
      userId: session.userUuid,
      sessionUuid: '1-2-3',
      snjs: '2.0.0',
      application: 'web',
      url: '/foobar',
      method: 'GET',
      userAgent: undefined,
      secChUa: undefined,
    })
  })

  it('should report the client hint in the cooldown warning when the session carries a user agent', async () => {
    session.userAgent = 'Mozilla/5.0'
    session.hashedRefreshToken = 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff'

    getSessionFromToken.execute = jest.fn().mockReturnValue(
      Result.ok({
        session,
        isEphemeral: false,
        givenTokensWereInCooldown: true,
        cooldownHashedRefreshToken: '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce',
      }),
    )

    await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/foobar', method: 'GET', secChUa: 'Chromium;v=124' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })

    expect(logger.warn).toHaveBeenCalledWith(
      'Given tokens were in cooldown',
      expect.objectContaining({ userAgent: 'Mozilla/5.0', secChUa: 'Chromium;v=124' }),
    )
  })

  it('should refresh cookie token', async () => {
    session.version = SessionService.COOKIE_BASED_SESSION_VERSION
    getSessionFromToken.execute = jest.fn().mockReturnValue(Result.ok({ session, isEphemeral: false }))

    const result = await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '2:2:3',
      authCookies: new Map([['refresh_token_1-2-3', ['3']]]),
      requestMetadata: { url: '/foobar', method: 'GET', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })

    expect(result).toEqual({
      success: true,
      result: sessionCreationResult,
    })

    expect(sessionService.refreshTokens).toHaveBeenCalledWith({
      session,
      isEphemeral: false,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
    })

    expect(domainEventPublisher.publish).toHaveBeenCalled()
  })

  it('should refresh session token and update user agent if enabled', async () => {
    getSetting.execute = jest.fn().mockReturnValue(
      Result.ok({
        setting: {} as jest.Mocked<Setting>,
        decryptedValue: LogSessionUserAgentOption.Enabled,
      }),
    )

    const result = await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/foobar', method: 'GET', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })

    expect(sessionService.refreshTokens).toHaveBeenCalledWith({
      session,
      isEphemeral: false,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
    })

    expect(result).toEqual({
      success: true,
      result: sessionCreationResult,
    })

    expect(domainEventPublisher.publish).toHaveBeenCalled()
  })

  it('should refresh a session token even if publishing domain event fails', async () => {
    domainEventPublisher.publish = jest.fn().mockRejectedValue(new Error('test'))

    const result = await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/foobar', method: 'GET', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })

    expect(sessionService.refreshTokens).toHaveBeenCalledWith({
      session,
      isEphemeral: false,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
    })

    expect(result).toEqual({
      success: true,
      result: sessionCreationResult,
    })
  })

  it('should not refresh a session token if session is not found', async () => {
    getSessionFromToken.execute = jest.fn().mockReturnValue(Result.fail('No session found.'))

    const result = await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '234',
      requestMetadata: { url: '/foobar', method: 'GET', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })

    expect(result).toEqual({
      success: false,
      errorTag: 'invalid-parameters',
      errorMessage: 'The provided parameters are not valid.',
    })
  })

  it('should not refresh a session token if refresh token is not valid', async () => {
    const result = await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '2345',
      requestMetadata: { url: '/foobar', method: 'GET', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })

    expect(result).toEqual({
      success: false,
      errorTag: 'invalid-refresh-token',
      errorMessage: 'The refresh token is not valid.',
    })
  })

  it('should not refresh a session if the session is cookies based and the refresh token is missing from cookies', async () => {
    session.version = SessionService.COOKIE_BASED_SESSION_VERSION
    getSessionFromToken.execute = jest.fn().mockReturnValue(Result.ok({ session, isEphemeral: false }))

    const result = await createUseCase().execute({
      authTokenFromHeaders: '1:2',
      refreshTokenFromHeaders: '2:3',
      authCookies: new Map([['access_token_2-3-4', ['1:2']]]),
      requestMetadata: { url: '/foobar', method: 'GET', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })

    expect(result).toEqual({
      success: false,
      errorTag: 'invalid-refresh-token',
      errorMessage: 'The refresh token is not valid.',
    })
  })

  it('should not refresh a session token at the MCP deadline', async () => {
    session.mcpExpiresAt = 100

    const result = await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/foobar', method: 'GET', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })

    expect(result).toEqual({
      success: false,
      errorTag: 'expired-refresh-token',
      errorMessage: 'The refresh token has expired.',
    })
  })

  it('should not refresh a session token if refresh token is expired', async () => {
    timer.getUTCDate = jest.fn().mockReturnValue(new Date(200))

    const result = await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '1:2:3',
      requestMetadata: { url: '/foobar', method: 'GET', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      apiVersion: ApiVersion.VERSIONS.v20200115,
    })

    expect(result).toEqual({
      success: false,
      errorTag: 'expired-refresh-token',
      errorMessage: 'The refresh token has expired.',
    })
  })

  it('should not refresh a session token if the api version is invalid', async () => {
    const result = await createUseCase().execute({
      authTokenFromHeaders: '123',
      refreshTokenFromHeaders: '234',
      requestMetadata: { url: '/foobar', method: 'GET', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      apiVersion: '',
    })

    expect(result).toEqual({
      success: false,
      errorTag: 'invalid-parameters',
      errorMessage: 'The provided parameters are not valid.',
    })
  })
})
