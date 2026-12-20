import 'reflect-metadata'
import { UAParser } from 'ua-parser-js'
import * as winston from 'winston'
import { TimerInterface } from '@standardrednotes/time'

import { ApiVersion } from '../Api/ApiVersion'
import { Session } from './Session'
import { SessionRepositoryInterface } from './SessionRepositoryInterface'
import { SessionService } from './SessionService'
import { User } from '../User/User'
import { EphemeralSessionRepositoryInterface } from './EphemeralSessionRepositoryInterface'
import { EphemeralSession } from './EphemeralSession'
import { RevokedSessionRepositoryInterface } from './RevokedSessionRepositoryInterface'
import { RevokedSession } from './RevokedSession'
import { LogSessionUserAgentOption } from '@standardrednotes/settings'
import { Setting } from '../Setting/Setting'
import { CryptoNode } from '@standardrednotes/sncrypto-node'
import { UserSubscriptionRepositoryInterface } from '../Subscription/UserSubscriptionRepositoryInterface'
import { TraceSession } from '../UseCase/TraceSession/TraceSession'
import { UserSubscription } from '../Subscription/UserSubscription'
import { Result } from '@standardrednotes/domain-core'
import { GetSetting } from '../UseCase/GetSetting/GetSetting'
import { SessionInactivityService, InactiveSessionError } from './SessionInactivityService'

describe('SessionService', () => {
  let sessionRepository: SessionRepositoryInterface
  let ephemeralSessionRepository: EphemeralSessionRepositoryInterface
  let revokedSessionRepository: RevokedSessionRepositoryInterface
  let existingSession: Session
  let existingEphemeralSession: EphemeralSession
  let revokedSession: RevokedSession
  let getSetting: GetSetting
  let deviceDetector: InstanceType<typeof UAParser>
  let timer: TimerInterface
  let logger: winston.Logger
  let cryptoNode: CryptoNode
  let traceSession: TraceSession
  let userSubscriptionRepository: UserSubscriptionRepositoryInterface
  const readonlyUsers = ['demo@standardnotes.com']

  const createService = (forceLegacySessions = false, inactivity?: SessionInactivityService) =>
    new SessionService(
      sessionRepository,
      ephemeralSessionRepository,
      revokedSessionRepository,
      deviceDetector,
      timer,
      logger,
      123,
      234,
      cryptoNode,
      traceSession,
      userSubscriptionRepository,
      readonlyUsers,
      getSetting,
      forceLegacySessions,
      undefined,
      inactivity,
    )
  it('caps both rotated tokens at the original MCP deadline', async () => {
    const deadline = Date.now() + 10_000
    existingSession.mcpExpiresAt = String(deadline)
    await createService().refreshTokens({
      session: existingSession,
      isEphemeral: false,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
    })
    expect(existingSession.accessExpiration.getTime()).toBe(deadline)
    expect(existingSession.refreshExpiration.getTime()).toBe(deadline)
  })

  it('refuses inactive refresh before token work and records usage only after an existing session update succeeds', async () => {
    const check = jest.fn().mockResolvedValue(false)
    const dto = { session: existingSession, isEphemeral: false, apiVersion: ApiVersion.create('20200115').getValue() }
    await expect(
      createService(false, { check } as unknown as SessionInactivityService).refreshTokens(dto),
    ).rejects.toBeInstanceOf(InactiveSessionError)
    expect(sessionRepository.update).not.toHaveBeenCalled()
    check.mockResolvedValue(true)
    await createService(false, { check } as unknown as SessionInactivityService).refreshTokens(dto)
    expect(check).toHaveBeenLastCalledWith(existingSession, true)
    expect(sessionRepository.update).toHaveBeenCalled()
    check.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    await expect(
      createService(false, { check } as unknown as SessionInactivityService).refreshTokens(dto),
    ).rejects.toBeInstanceOf(InactiveSessionError)
  })

  beforeEach(() => {
    existingSession = {} as jest.Mocked<Session>
    existingSession.uuid = '2e1e43'
    existingSession.userUuid = '1-2-3'
    existingSession.userAgent = 'Chrome'
    existingSession.apiVersion = ApiVersion.VERSIONS.v20200115
    existingSession.hashedAccessToken = '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce'
    existingSession.hashedRefreshToken = '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce'
    existingSession.readonlyAccess = false
    existingSession.version = SessionService.HEADER_BASED_SESSION_VERSION

    revokedSession = {} as jest.Mocked<RevokedSession>
    revokedSession.uuid = '2e1e43'

    sessionRepository = {} as jest.Mocked<SessionRepositoryInterface>
    sessionRepository.findOneByUuid = jest.fn().mockReturnValue(null)
    sessionRepository.findOneByPrivateIdentifier = jest.fn().mockReturnValue(null)
    sessionRepository.deleteOneByUuid = jest.fn()
    sessionRepository.insert = jest.fn()
    sessionRepository.update = jest.fn()

    getSetting = {} as jest.Mocked<GetSetting>
    getSetting.execute = jest.fn().mockReturnValue(Result.fail('not found'))

    ephemeralSessionRepository = {} as jest.Mocked<EphemeralSessionRepositoryInterface>
    ephemeralSessionRepository.insert = jest.fn()
    ephemeralSessionRepository.update = jest.fn()
    ephemeralSessionRepository.findOneByUuid = jest.fn()
    ephemeralSessionRepository.findOneByPrivateIdentifier = jest.fn()
    ephemeralSessionRepository.deleteOne = jest.fn()

    revokedSessionRepository = {} as jest.Mocked<RevokedSessionRepositoryInterface>
    revokedSessionRepository.insert = jest.fn()
    revokedSessionRepository.update = jest.fn()

    existingEphemeralSession = {} as jest.Mocked<EphemeralSession>
    existingEphemeralSession.uuid = '2-3-4'
    existingEphemeralSession.userUuid = '1-2-3'
    existingEphemeralSession.userAgent = 'Mozilla Firefox'
    existingEphemeralSession.hashedAccessToken = '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce'
    existingEphemeralSession.hashedRefreshToken = '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce'
    existingEphemeralSession.readonlyAccess = false

    timer = {} as jest.Mocked<TimerInterface>
    timer.convertStringDateToMilliseconds = jest.fn().mockReturnValue(123)
    timer.getUTCDate = jest.fn().mockReturnValue(new Date(1))

    deviceDetector = {} as jest.Mocked<InstanceType<typeof UAParser>>
    deviceDetector.setUA = jest.fn().mockReturnThis()
    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 11_2_1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/88.0.4324.182 Safari/537.36',
      browser: {
        name: 'Chrome',
        version: '69.0',
      },
      os: {
        name: 'Mac',
        version: '10.13',
      },
    })

    logger = {} as jest.Mocked<winston.Logger>
    logger.warn = jest.fn()
    logger.error = jest.fn()
    logger.debug = jest.fn()

    cryptoNode = {} as jest.Mocked<CryptoNode>
    cryptoNode.generateRandomKey = jest.fn().mockReturnValue('foo bar')
    cryptoNode.base64URLEncode = jest.fn().mockReturnValue('foobar')

    traceSession = {} as jest.Mocked<TraceSession>
    traceSession.execute = jest.fn()

    userSubscriptionRepository = {} as jest.Mocked<UserSubscriptionRepositoryInterface>
    userSubscriptionRepository.findOneByUserUuid = jest.fn().mockReturnValue({
      planName: 'PRO_PLAN',
    } as jest.Mocked<UserSubscription>)
  })

  it('should mark a revoked session as received', async () => {
    await createService().markRevokedSessionAsReceived(revokedSession)

    expect(revokedSessionRepository.update).toHaveBeenCalledWith({
      uuid: '2e1e43',
      received: true,
      receivedAt: new Date(1),
    })
  })

  it('should refresh access and refresh tokens for a session', async () => {
    expect(
      await createService().refreshTokens({
        session: existingSession,
        isEphemeral: false,
        apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      }),
    ).toEqual({
      sessionHttpRepresentation: {
        access_expiration: 123,
        access_token: expect.any(String),
        refresh_token: expect.any(String),
        refresh_expiration: 123,
        readonly_access: false,
      },
      sessionCookieRepresentation: {
        accessToken: 'foobar',
        refreshToken: 'foobar',
      },
      session: existingSession,
    })

    expect(sessionRepository.update).toHaveBeenCalled()
    expect(ephemeralSessionRepository.update).not.toHaveBeenCalled()
  })

  it('should refresh access and refresh tokens for a session and turn it into a cookie based session', async () => {
    expect(
      await createService().refreshTokens({
        session: existingSession,
        isEphemeral: false,
        apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20240226).getValue(),
      }),
    ).toEqual({
      sessionHttpRepresentation: {
        access_expiration: 123,
        access_token: expect.any(String),
        refresh_token: expect.any(String),
        refresh_expiration: 123,
        readonly_access: false,
      },
      sessionCookieRepresentation: {
        accessToken: 'foobar',
        refreshToken: 'foobar',
      },
      session: existingSession,
    })

    expect(sessionRepository.update).toHaveBeenCalledWith({
      apiVersion: ApiVersion.VERSIONS.v20240226,
      hashedAccessToken: expect.any(String),
      hashedRefreshToken: expect.any(String),
      refreshExpiration: expect.any(Date),
      privateIdentifier: expect.any(String),
      readonlyAccess: false,
      userAgent: 'Chrome',
      userUuid: '1-2-3',
      uuid: expect.any(String),
      version: 2,
      accessExpiration: expect.any(Date),
      snjs: null,
      application: null,
    })
    expect(ephemeralSessionRepository.update).not.toHaveBeenCalled()
  })

  it('should refresh access and refresh tokens for an ephemeral session', async () => {
    expect(
      await createService().refreshTokens({
        session: existingEphemeralSession,
        isEphemeral: true,
        apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      }),
    ).toEqual({
      sessionHttpRepresentation: {
        access_expiration: 123,
        access_token: expect.any(String),
        refresh_token: expect.any(String),
        refresh_expiration: 123,
        readonly_access: false,
      },
      sessionCookieRepresentation: {
        accessToken: 'foobar',
        refreshToken: 'foobar',
      },
      session: existingEphemeralSession,
    })

    expect(sessionRepository.update).not.toHaveBeenCalled()
    expect(ephemeralSessionRepository.update).toHaveBeenCalled()
  })

  it('persists resource restrictions at session creation and never gives a folder grant write access', async () => {
    const resource = { vaultUuid: '11111111-1111-4111-8111-111111111111', vaultSystemIdentifier: '22222222-2222-4222-8222-222222222222', folderScoped: true as const }
    await createService().createNewSessionForUser({
      user: { uuid: '123' } as User,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'MCP',
      readonlyAccess: false,
      mcp: { expiresAt: null, tagUuids: null, resource },
    })
    expect(sessionRepository.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        mcpScopeTagUuids: JSON.stringify({ resource, tagUuids: null }),
        readonlyAccess: true,
      }),
    )
  })

  it('marks unscoped MCP sessions and forces relay sessions to read only', async () => {
    const dto = {
      user: { uuid: '123' } as User,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'MCP',
      readonlyAccess: false,
    }
    const resource = {
      vaultUuid: '11111111-1111-4111-8111-111111111111',
      vaultSystemIdentifier: '22222222-2222-4222-8222-222222222222',
      sharedVaultUuid: '33333333-3333-4333-8333-333333333333',
      relayTokenUuid: '44444444-4444-4444-8444-444444444444',
    }
    const mcp = { expiresAt: null, tagUuids: null }
    await createService().createNewSessionForUser({ ...dto, mcp })
    expect(sessionRepository.insert).toHaveBeenCalledWith(expect.objectContaining({ mcpScopeTagUuids: '[]' }))
    await createService().createNewSessionForUser({ ...dto, mcp: { ...mcp, resource } })
    expect(sessionRepository.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        mcpScopeTagUuids: JSON.stringify({ resource, tagUuids: null }),
        readonlyAccess: true,
      }),
    )
  })

  it('inserts the MCP deadline and scope with the first session tokens', async () => {
    const expiresAt = Date.now() + 10_000
    await createService().createNewSessionForUser({
      user: { uuid: '123' } as User,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'MCP',
      readonlyAccess: true,
      mcp: { expiresAt, tagUuids: ['tag'] },
    })
    expect(sessionRepository.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        mcpExpiresAt: expiresAt,
        mcpScopeTagUuids: '["tag"]',
        accessExpiration: new Date(expiresAt),
        refreshExpiration: new Date(expiresAt),
      }),
    )
  })

  it('should create new session for a user', async () => {
    const user = {} as jest.Mocked<User>
    user.uuid = '123'

    const result = await createService().createNewSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(sessionRepository.insert).toHaveBeenCalledWith(expect.any(Session))
    expect(sessionRepository.insert).toHaveBeenCalledWith({
      authGeneration: 0,
      accessExpiration: expect.any(Date),
      apiVersion: ApiVersion.VERSIONS.v20200115,
      createdAt: expect.any(Date),
      ipAddress: null,
      hashedAccessToken: expect.any(String),
      hashedRefreshToken: expect.any(String),
      refreshExpiration: expect.any(Date),
      privateIdentifier: expect.any(String),
      updatedAt: expect.any(Date),
      userAgent: 'Google Chrome',
      userUuid: '123',
      uuid: expect.any(String),
      readonlyAccess: false,
      version: 1,
      snjs: null,
      application: null,
    })

    expect(result.sessionHttpRepresentation).toEqual({
      access_expiration: 123,
      access_token: expect.any(String),
      refresh_expiration: 123,
      refresh_token: expect.any(String),
      readonly_access: false,
    })
  })

  it('should create new cookie based session for a user', async () => {
    const user = {} as jest.Mocked<User>
    user.uuid = '123'

    const result = await createService().createNewSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20240226).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(sessionRepository.insert).toHaveBeenCalledWith(expect.any(Session))
    expect(sessionRepository.insert).toHaveBeenCalledWith({
      authGeneration: 0,
      accessExpiration: expect.any(Date),
      apiVersion: ApiVersion.VERSIONS.v20240226,
      createdAt: expect.any(Date),
      ipAddress: null,
      hashedAccessToken: expect.any(String),
      hashedRefreshToken: expect.any(String),
      refreshExpiration: expect.any(Date),
      privateIdentifier: expect.any(String),
      updatedAt: expect.any(Date),
      userAgent: 'Google Chrome',
      userUuid: '123',
      uuid: expect.any(String),
      readonlyAccess: false,
      version: 2,
      snjs: null,
      application: null,
    })

    expect(result.sessionHttpRepresentation).toEqual({
      access_expiration: 123,
      access_token: expect.any(String),
      refresh_expiration: 123,
      refresh_token: expect.any(String),
      readonly_access: false,
    })
  })

  it('should create new legacy session for a user if cookie mode is disabled', async () => {
    const user = {} as jest.Mocked<User>
    user.uuid = '123'

    const result = await createService(true).createNewSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20240226).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(sessionRepository.insert).toHaveBeenCalledWith(expect.any(Session))
    expect(sessionRepository.insert).toHaveBeenCalledWith({
      authGeneration: 0,
      accessExpiration: expect.any(Date),
      apiVersion: ApiVersion.VERSIONS.v20240226,
      createdAt: expect.any(Date),
      ipAddress: null,
      hashedAccessToken: expect.any(String),
      hashedRefreshToken: expect.any(String),
      refreshExpiration: expect.any(Date),
      privateIdentifier: expect.any(String),
      updatedAt: expect.any(Date),
      userAgent: 'Google Chrome',
      userUuid: '123',
      uuid: expect.any(String),
      readonlyAccess: false,
      version: 1,
      snjs: null,
      application: null,
    })

    expect(result.sessionHttpRepresentation).toEqual({
      access_expiration: 123,
      access_token: expect.any(String),
      refresh_expiration: 123,
      refresh_token: expect.any(String),
      readonly_access: false,
    })
  })

  it('should create new session for a user', async () => {
    const user = {} as jest.Mocked<User>
    user.uuid = '123'

    const result = await createService().createNewSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(sessionRepository.insert).toHaveBeenCalledWith(expect.any(Session))
    expect(sessionRepository.insert).toHaveBeenCalledWith({
      authGeneration: 0,
      accessExpiration: expect.any(Date),
      apiVersion: ApiVersion.VERSIONS.v20200115,
      createdAt: expect.any(Date),
      ipAddress: null,
      hashedAccessToken: expect.any(String),
      hashedRefreshToken: expect.any(String),
      privateIdentifier: expect.any(String),
      refreshExpiration: expect.any(Date),
      updatedAt: expect.any(Date),
      userAgent: 'Google Chrome',
      userUuid: '123',
      uuid: expect.any(String),
      readonlyAccess: false,
      version: 1,
      snjs: null,
      application: null,
    })

    expect(result.sessionHttpRepresentation).toEqual({
      access_expiration: 123,
      access_token: expect.any(String),
      refresh_expiration: 123,
      refresh_token: expect.any(String),
      readonly_access: false,
    })
  })

  it('should create new readonly session for a user that is readonly restricted', async () => {
    const user = {} as jest.Mocked<User>
    user.email = 'demo@standardnotes.com'
    user.uuid = '123'

    const result = await createService().createNewSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(sessionRepository.insert).toHaveBeenCalledWith(expect.any(Session))
    expect(sessionRepository.insert).toHaveBeenCalledWith({
      authGeneration: 0,
      accessExpiration: expect.any(Date),
      apiVersion: ApiVersion.VERSIONS.v20200115,
      createdAt: expect.any(Date),
      ipAddress: null,
      hashedAccessToken: expect.any(String),
      hashedRefreshToken: expect.any(String),
      refreshExpiration: expect.any(Date),
      privateIdentifier: expect.any(String),
      updatedAt: expect.any(Date),
      userAgent: 'Google Chrome',
      userUuid: '123',
      uuid: expect.any(String),
      readonlyAccess: true,
      version: 1,
      snjs: null,
      application: null,
    })

    expect(result.sessionHttpRepresentation).toEqual({
      access_expiration: 123,
      access_token: expect.any(String),
      refresh_expiration: 123,
      refresh_token: expect.any(String),
      readonly_access: true,
    })
  })

  it('should create new session for a user with disabled user agent logging', async () => {
    const user = {} as jest.Mocked<User>
    user.uuid = '123'

    getSetting.execute = jest.fn().mockReturnValue(
      Result.ok({
        setting: {} as jest.Mocked<Setting>,
        decryptedValue: LogSessionUserAgentOption.Disabled,
      }),
    )

    const result = await createService().createNewSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(sessionRepository.insert).toHaveBeenCalledWith(expect.any(Session))
    expect(sessionRepository.insert).toHaveBeenCalledWith({
      authGeneration: 0,
      accessExpiration: expect.any(Date),
      apiVersion: ApiVersion.VERSIONS.v20200115,
      createdAt: expect.any(Date),
      ipAddress: null,
      hashedAccessToken: expect.any(String),
      hashedRefreshToken: expect.any(String),
      refreshExpiration: expect.any(Date),
      privateIdentifier: expect.any(String),
      updatedAt: expect.any(Date),
      userUuid: '123',
      uuid: expect.any(String),
      readonlyAccess: false,
      version: 1,
      snjs: null,
      application: null,
    })

    expect(result.sessionHttpRepresentation).toEqual({
      access_expiration: 123,
      access_token: expect.any(String),
      refresh_expiration: 123,
      refresh_token: expect.any(String),
      readonly_access: false,
    })
  })

  it('should trace a session', async () => {
    const user = {} as jest.Mocked<User>
    user.uuid = '123'
    user.email = 'test@test.te'

    await createService().createNewSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(traceSession.execute).toHaveBeenCalledWith({
      userUuid: '123',
      username: 'test@test.te',
      subscriptionPlanName: 'PRO_PLAN',
    })
  })

  it('should trace a session without a subscription', async () => {
    userSubscriptionRepository.findOneByUserUuid = jest.fn().mockReturnValue(null)
    const user = {} as jest.Mocked<User>
    user.uuid = '123'
    user.email = 'test@test.te'

    await createService().createNewSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(traceSession.execute).toHaveBeenCalledWith({
      userUuid: '123',
      username: 'test@test.te',
      subscriptionPlanName: null,
    })
  })

  it('should create a session if tracing session throws an error', async () => {
    traceSession.execute = jest.fn().mockRejectedValue(new Error('foo bar'))
    userSubscriptionRepository.findOneByUserUuid = jest.fn().mockReturnValue(null)
    const user = {} as jest.Mocked<User>
    user.uuid = '123'
    user.email = 'test@test.te'

    const result = await createService().createNewSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(traceSession.execute).toHaveBeenCalledWith({
      userUuid: '123',
      username: 'test@test.te',
      subscriptionPlanName: null,
    })
    expect(result.sessionHttpRepresentation).toEqual({
      access_expiration: 123,
      access_token: expect.any(String),
      refresh_expiration: 123,
      refresh_token: expect.any(String),
      readonly_access: false,
    })
  })

  it('should create a session if tracing session throws an error', async () => {
    traceSession.execute = jest.fn().mockRejectedValue(new Error('foo bar'))
    userSubscriptionRepository.findOneByUserUuid = jest.fn().mockReturnValue(null)
    const user = {} as jest.Mocked<User>
    user.uuid = '123'
    user.email = 'test@test.te'

    const result = await createService().createNewSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(traceSession.execute).toHaveBeenCalledWith({
      userUuid: '123',
      username: 'test@test.te',
      subscriptionPlanName: null,
    })
    expect(result.sessionHttpRepresentation).toEqual({
      access_expiration: 123,
      access_token: expect.any(String),
      refresh_expiration: 123,
      refresh_token: expect.any(String),
      readonly_access: false,
    })
  })

  it('should create a session if tracing session fails', async () => {
    traceSession.execute = jest.fn().mockReturnValue(Result.fail('Oops'))
    userSubscriptionRepository.findOneByUserUuid = jest.fn().mockReturnValue(null)
    const user = {} as jest.Mocked<User>
    user.uuid = '123'
    user.email = 'test@test.te'

    const result = await createService().createNewSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(traceSession.execute).toHaveBeenCalledWith({
      userUuid: '123',
      username: 'test@test.te',
      subscriptionPlanName: null,
    })
    expect(result.sessionHttpRepresentation).toEqual({
      access_expiration: 123,
      access_token: expect.any(String),
      refresh_expiration: 123,
      refresh_token: expect.any(String),
      readonly_access: false,
    })
  })

  it('should create new ephemeral session for a user', async () => {
    const user = {} as jest.Mocked<User>
    user.uuid = '123'

    const result = await createService().createNewEphemeralSessionForUser({
      user,
      apiVersion: ApiVersion.create(ApiVersion.VERSIONS.v20200115).getValue(),
      userAgent: 'Google Chrome',
      readonlyAccess: false,
    })

    expect(ephemeralSessionRepository.insert).toHaveBeenCalledWith(expect.any(EphemeralSession))
    expect(ephemeralSessionRepository.insert).toHaveBeenCalledWith({
      authGeneration: 0,
      accessExpiration: expect.any(Date),
      apiVersion: ApiVersion.VERSIONS.v20200115,
      createdAt: expect.any(Date),
      ipAddress: null,
      hashedAccessToken: expect.any(String),
      hashedRefreshToken: expect.any(String),
      refreshExpiration: expect.any(Date),
      privateIdentifier: expect.any(String),
      updatedAt: expect.any(Date),
      userAgent: 'Google Chrome',
      userUuid: '123',
      uuid: expect.any(String),
      readonlyAccess: false,
      version: 1,
      snjs: null,
      application: null,
    })

    expect(result.sessionHttpRepresentation).toEqual({
      access_expiration: 123,
      access_token: expect.any(String),
      refresh_expiration: 123,
      refresh_token: expect.any(String),
      readonly_access: false,
    })
  })

  it('should return device info based on user agent', () => {
    expect(createService().getDeviceInfo(existingSession)).toEqual({
      description: 'Chrome 69.0 on Mac 10.13',
      client: 'Chrome 69.0',
      os: 'Mac 10.13',
    })
  })

  it('should return device info based on undefined user agent', () => {
    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: '',
      browser: { name: undefined, version: undefined },
      os: { name: undefined, version: undefined },
    })
    expect(createService().getDeviceInfo(existingSession).description).toEqual('Unknown Client on Unknown OS')
  })

  it('should return a shorter info based on lack of client in user agent', () => {
    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: 'dummy-data',
      browser: { name: '', version: '' },
      os: { name: 'iOS', version: '10.3' },
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual('iOS 10.3')
  })

  it('should return a shorter info based on lack of os in user agent', () => {
    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: 'dummy-data',
      browser: { name: 'Chrome', version: '69.0' },
      os: { name: '', version: '' },
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual('Chrome 69.0')
  })

  it('should return unknown client and os if user agent is cleaned out', () => {
    existingSession.userAgent = null

    expect(createService().getDeviceInfo(existingSession)).toStrictEqual({
      description: 'Unknown Client on Unknown OS',
      client: undefined,
      os: undefined,
    })
  })

  it('should return a shorter info based on partial os in user agent', () => {
    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: 'dummy-data',
      browser: { name: 'Chrome', version: '69.0' },
      os: { name: 'Windows', version: '' },
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual('Chrome 69.0 on Windows')

    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: 'dummy-data',
      browser: { name: 'Chrome', version: '69.0' },
      os: { name: '', version: '7' },
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual('Chrome 69.0 on 7')
  })

  it('should return a shorter info based on partial client in user agent', () => {
    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: 'dummy-data',
      browser: { name: '', version: '69.0' },
      os: { name: 'Windows', version: '7' },
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual('69.0 on Windows 7')

    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: 'dummy-data',
      browser: { name: 'Chrome', version: '' },
      os: { name: 'Windows', version: '7' },
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual('Chrome on Windows 7')
  })

  it('should return a shorter info based on iOS agent', () => {
    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: 'StandardNotes/41 CFNetwork/1220.1 Darwin/20.3.0',
      browser: { name: undefined, version: undefined, major: undefined },
      engine: { name: undefined, version: undefined },
      os: { name: 'iOS', version: undefined },
      device: { vendor: undefined, model: undefined, type: undefined },
      cpu: { architecture: undefined },
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual('iOS')
  })

  it('should return a shorter info based on partial client and partial os in user agent', () => {
    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: 'dummy-data',
      browser: { name: '', version: '69.0' },
      os: { name: 'Windows', version: '' },
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual('69.0 on Windows')

    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: 'dummy-data',
      browser: { name: 'Chrome', version: '' },
      os: { name: '', version: '7' },
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual('Chrome on 7')
  })

  it('should return only Android os for okHttp client', () => {
    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: 'okhttp/3.12.12',
      browser: { name: undefined, version: undefined, major: undefined },
      engine: { name: undefined, version: undefined },
      os: { name: undefined, version: undefined },
      device: { vendor: undefined, model: undefined, type: undefined },
      cpu: { architecture: undefined },
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual('Android')
  })

  it.each([
    ['StandardNotes', 'Standard Notes'],
    ['StandardRedNotes', 'Standard Red Notes'],
  ])('should detect the %s desktop app in user agent', (token, product) => {
    deviceDetector.getResult = jest.fn().mockReturnValue({
      ua: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_16_0) AppleWebKit/537.36 (KHTML, like Gecko) ${token}/3.5.18 Chrome/83.0.4103.122 Electron/9.2.1 Safari/537.36`,
      browser: { name: 'Chrome', version: '83.0.4103.122', major: '83' },
      engine: { name: 'Blink', version: '83.0.4103.122' },
      os: { name: 'Mac OS', version: '10.16.0' },
      device: { vendor: undefined, model: undefined, type: undefined },
      cpu: { architecture: undefined },
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual(
      `${product} Desktop 3.5.18 on Mac OS 10.16.0`,
    )
  })

  it('should return unknown device info as fallback', () => {
    deviceDetector.getResult = jest.fn().mockImplementation(() => {
      throw new Error('something bad happened')
    })

    expect(createService().getDeviceInfo(existingSession).description).toEqual('Unknown Client on Unknown OS')
  })

  it('should revoked a session', async () => {
    await createService().createRevokedSession(existingSession)

    expect(revokedSessionRepository.insert).toHaveBeenCalledWith({
      uuid: '2e1e43',
      userUuid: '1-2-3',
      userAgent: 'Chrome',
      apiVersion: '20200115',
      createdAt: expect.any(Date),
    })
  })

  it('should retrieve an archvied session from a session token', async () => {
    revokedSessionRepository.findOneByUuid = jest.fn().mockReturnValue(revokedSession)

    const result = await createService().getRevokedSessionFromToken('1:2:3')

    expect(result).toEqual(revokedSession)
  })

  it('should not retrieve an archvied session if session id is missing from token', async () => {
    revokedSessionRepository.findOneByUuid = jest.fn().mockReturnValue(null)

    const result = await createService().getRevokedSessionFromToken('1::3')

    expect(result).toBeNull()
  })

  it('should retrieve a revoked cookie session from a session token', async () => {
    revokedSessionRepository.findOneByPrivateIdentifier = jest.fn().mockReturnValue(revokedSession)

    const result = await createService().getRevokedSessionFromToken('2:3')

    expect(result).toEqual(revokedSession)
  })

  it('should not retrieve a revoked session if session id is missing from token', async () => {
    revokedSessionRepository.findOneByPrivateIdentifier = jest.fn().mockReturnValue(null)

    const result = await createService().getRevokedSessionFromToken('2')

    expect(result).toBeNull()
  })

  it('should not retrieve a revoked session if session token has unrecognizable version', async () => {
    const result = await createService().getRevokedSessionFromToken('3:2')

    expect(result).toBeNull()
  })
})
