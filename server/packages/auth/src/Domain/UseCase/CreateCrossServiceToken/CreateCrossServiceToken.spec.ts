import 'reflect-metadata'
import { DataSource } from 'typeorm'
import { Logger } from 'winston'
import { SharedVaultMembershipReconciler } from '../../../Infra/SharedVaultMembershipReconciler'
import { TypeORMSharedVaultUser } from '../../../Infra/TypeORM/TypeORMSharedVaultUser'
import { authSharedVaultReplicaLock1791936000001 } from '../../../../migrations/sqlite/1791936000001-auth-shared-vault-replica-lock'

import { TokenEncoderInterface, CrossServiceTokenData } from '@standardrednotes/security'
import { ProjectorInterface } from '../../../Projection/ProjectorInterface'
import { Session } from '../../Session/Session'
import type { McpTokenRepositoryInterface } from '../../McpToken/McpTokenRepositoryInterface'
import { User } from '../../User/User'
import { Role } from '../../Role/Role'
import { UserRepositoryInterface } from '../../User/UserRepositoryInterface'

import { AuthSessionGenerationService, AuthGenerationChangedError } from '../../Session/AuthSessionGenerationService'
import { SessionInactivityService } from '../../Session/SessionInactivityService'
import { CreateCrossServiceToken } from './CreateCrossServiceToken'
import { Result, RoleName, SettingName, Timestamps, Uuid } from '@standardrednotes/domain-core'
import { GetSubscriptionSetting } from '../GetSubscriptionSetting/GetSubscriptionSetting'
import { GetRegularSubscriptionForUser } from '../GetRegularSubscriptionForUser/GetRegularSubscriptionForUser'
import { UserSubscription } from '../../Subscription/UserSubscription'
import { SubscriptionSetting } from '../../Setting/SubscriptionSetting'
import { EncryptionVersion } from '../../Encryption/EncryptionVersion'
import { GetActiveSessionsForUser } from '../GetActiveSessionsForUser'
import { Permission } from '../../Permission/Permission'
import { SettingRepositoryInterface } from '../../Setting/SettingRepositoryInterface'
import { Setting } from '../../Setting/Setting'
import { SettingCrypterInterface } from '../../Setting/SettingCrypterInterface'
import { GetSetting } from '../GetSetting/GetSetting'
import type { GroupRepositoryInterface } from '../../Group/GroupRepositoryInterface'
import type { ReadPolicies } from '../../AccessPolicies'

describe('CreateCrossServiceToken', () => {
  let userProjector: ProjectorInterface<User>
  let sessionProjector: ProjectorInterface<Session>
  let roleProjector: ProjectorInterface<Role>
  let tokenEncoder: TokenEncoderInterface<CrossServiceTokenData>
  let userRepository: UserRepositoryInterface
  let getRegularSubscription: GetRegularSubscriptionForUser
  let getSubscriptionSetting: GetSubscriptionSetting
  let readMemberships: (userUuid: string) => Promise<Array<{ sharedVaultUuid: string; permission: string }>>
  let getActiveSessionsForUser: GetActiveSessionsForUser
  let settingRepository: SettingRepositoryInterface
  let getSetting: GetSetting
  let decrypt: jest.Mock<Promise<string | null>, [Setting, string]>
  const jwtTTL = 60

  let session: Session
  let user: User
  let role: Role
  let permission: Permission

  const createUseCase = (
    applicationVersionThresholdForTokenVersion2?: string,
    applicationVersionThresholdForTokenVersion3?: string,
    memberships: typeof readMemberships = readMemberships,
    generation?: AuthSessionGenerationService,
    inactivity?: SessionInactivityService,
    tokens?: McpTokenRepositoryInterface,
    groups?: GroupRepositoryInterface,
    readPolicies?: ReadPolicies,
    directory?: AuthentikDirectory,
  ) =>
    new CreateCrossServiceToken(
      userProjector,
      sessionProjector,
      roleProjector,
      tokenEncoder,
      userRepository,
      jwtTTL,
      getRegularSubscription,
      getSubscriptionSetting,
      memberships,
      getActiveSessionsForUser,
      applicationVersionThresholdForTokenVersion2,
      applicationVersionThresholdForTokenVersion3,
      getSetting,
      groups,
      generation,
      inactivity,
      tokens,
      [],
      readPolicies,
      directory,
    )
  describe('relay authority', () => {
    const relayTokenUuid = '11111111-1111-4111-8111-111111111111'
    const vault = {
      vaultUuid: '22222222-2222-4222-8222-222222222222',
      vaultSystemIdentifier: '33333333-3333-4333-8333-333333333333',
      sharedVaultUuid: '44444444-4444-4444-8444-444444444444',
    }
    const grant = (changes = {}) => ({
      id: { toString: () => relayTokenUuid },
      props: {
        userUuid: user.uuid,
        scope: 'write',
        wrappedKeys: JSON.stringify({ ...vault, relay: true }),
        ...changes,
      },
    })
    const repository = { findById: jest.fn(), findByUserUuid: jest.fn() }
    const memberships = jest.fn()
    const execute = () =>
      createUseCase(
        undefined,
        undefined,
        memberships,
        undefined,
        undefined,
        repository as unknown as McpTokenRepositoryInterface,
      ).execute({ user, session, relayRequest: true })
    beforeEach(() => {
      user.isAccessBlocked = () => false
      memberships.mockResolvedValue([{ sharedVaultUuid: vault.sharedVaultUuid, permission: 'write' }])
      repository.findById.mockResolvedValue(grant())
      session.readonlyAccess = true
      session.mcpScopeTagUuids = JSON.stringify({ resource: { ...vault, relayTokenUuid } })
    })
    it('signs only reads with a live relay identity and rechecks membership on every mint', async () => {
      expect((await execute()).isFailed()).toBe(false)
      expect((tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0].mcp_scope).toMatchObject({
        ...vault,
        relayTokenUuid,
        access: 'read',
      })
      memberships.mockResolvedValue([{ sharedVaultUuid: vault.sharedVaultUuid, permission: 'read' }])
      expect((await execute()).isFailed()).toBe(true)
      expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledTimes(1)
    })
    it('denies revoked, changed, foreign or expired grants and writable relay sessions', async () => {
      for (const token of [
        null,
        grant({ userUuid: 'another' }),
        grant({ expiresAt: new Date(0) }),
        grant({ wrappedKeys: JSON.stringify({ folderScoped: true, relay: true }) }),
      ]) {
        repository.findById.mockResolvedValueOnce(token)
        expect((await execute()).isFailed()).toBe(true)
      }
      session.readonlyAccess = false
      expect((await execute()).isFailed()).toBe(true)
      expect(tokenEncoder.encodeExpirableToken).not.toHaveBeenCalled()
    })
    it('only authorizes the worker for current owned grants and excludes other MCP sessions', async () => {
      session.readonlyAccess = false
      session.mcpScopeTagUuids = null
      repository.findByUserUuid.mockResolvedValue([
        grant(),
        grant({ userUuid: 'another' }),
        grant({ scope: 'read' }),
        grant({ expiresAt: new Date(0) }),
        grant({ wrappedKeys: '{}' }),
      ])
      expect((await execute()).isFailed()).toBe(false)
      expect((tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0].mcp_relay_tokens).toEqual([
        relayTokenUuid,
      ])
      memberships.mockResolvedValue([])
      expect((await execute()).isFailed()).toBe(false)
      expect((tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[1][0].mcp_relay_tokens).toEqual([])
      session.mcpScopeTagUuids = '[]'
      expect((await execute()).isFailed()).toBe(true)
    })
  })
  it('signs the persisted private vault restriction without account memberships and denies shared writers', async () => {
    const resource = {
      vaultUuid: '11111111-1111-4111-8111-111111111111',
      vaultSystemIdentifier: '22222222-2222-4222-8222-222222222222',
    }
    session.readonlyAccess = false
    session.mcpScopeTagUuids = JSON.stringify({ resource, tagUuids: ['tag'] })
    await createUseCase().execute({ user, session })
    expect((tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0]).toMatchObject({
      mcp_scope: { ...resource, access: 'write', tagUuids: ['tag'] },
      belongs_to_shared_vaults: [],
    })
    session.mcpScopeTagUuids = JSON.stringify({
      resource: { ...resource, sharedVaultUuid: '00000000-0000-0000-0000-000000000000' },
    })
    expect((await createUseCase().execute({ user, session })).isFailed()).toBe(true)
    expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledTimes(1)
  })

  it('preserves the legacy sync restriction and never signs a legacy writer', async () => {
    const resource = { legacyVaultRead: true, vaultUuid: '11111111-1111-4111-8111-111111111111' }
    session.mcpScopeTagUuids = JSON.stringify({ resource })
    session.readonlyAccess = true
    await createUseCase().execute({ user, session })
    expect((tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0].mcp_scope).toMatchObject({
      ...resource,
      access: 'read',
    })
    session.readonlyAccess = false
    expect((await createUseCase().execute({ user, session })).isFailed()).toBe(true)
    expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledTimes(1)
  })

  it('rejects expired MCP sessions without tag restrictions', async () => {
    session.mcpExpiresAt = Date.now()
    expect((await createUseCase().execute({ user, session })).isFailed()).toBe(true)
    expect(tokenEncoder.encodeExpirableToken).not.toHaveBeenCalled()
  })

  it('caps the JWT lifetime at the persisted MCP deadline', async () => {
    session.mcpExpiresAt = String(Date.now() + 10_000)
    await createUseCase().execute({ user, session })
    const ttl = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][1]
    expect(ttl).toBeGreaterThan(0)
    expect(ttl).toBeLessThanOrEqual(10)
  })

  it('observes authenticated use before the final epoch lock and performs no async policy work after signing', async () => {
    const order: string[] = []
    const check = jest.fn(async () => {
      order.push('observation')
      return true
    })
    const run = jest.fn(async (_user: string, _epoch: number, encode: () => Promise<string>) => {
      order.push('epoch-lock')
      return encode()
    })
    tokenEncoder.encodeExpirableToken = jest.fn(() => {
      order.push('encode')
      return 'token'
    })
    const result = await createUseCase(
      undefined,
      undefined,
      undefined,
      { run } as unknown as AuthSessionGenerationService,
      { check } as unknown as SessionInactivityService,
    ).execute({ user, session })
    expect(result.isFailed()).toBe(false)
    expect(order).toEqual(['observation', 'epoch-lock', 'encode'])
    expect(check).toHaveBeenCalledWith(session, true)
  })
  it('never signs a grant when the inactivity fence rejects its session', async () => {
    const check = jest.fn().mockResolvedValue(false)
    const run = jest.fn()
    for (const generation of [undefined, { run } as unknown as AuthSessionGenerationService]) {
      const result = await createUseCase(undefined, undefined, undefined, generation, {
        check,
      } as unknown as SessionInactivityService).execute({ user, session })
      expect(result.isFailed()).toBe(true)
    }
    expect(run).not.toHaveBeenCalled()
    expect(tokenEncoder.encodeExpirableToken).not.toHaveBeenCalled()
  })

  it('rejects a named stale ephemeral session instead of issuing a websocket grant under a new epoch', async () => {
    user.authGeneration = 1
    session.authGeneration = 0
    session.uuid = '00000000-0000-0000-0000-000000000002'
    getActiveSessionsForUser.execute = jest.fn().mockResolvedValue({ sessions: [session] })
    const run = jest.fn(async (_user: string, _epoch: number, encode: () => Promise<string>) => encode())
    const result = await createUseCase(undefined, undefined, undefined, {
      run,
    } as unknown as AuthSessionGenerationService).execute({ user, sessionUuid: session.uuid })
    expect(result.isFailed()).toBe(true)
    expect(run).not.toHaveBeenCalled()
    expect(tokenEncoder.encodeExpirableToken).not.toHaveBeenCalled()
  })
  it('signs a current-generation token inside the local fence and propagates unexpected fence errors', async () => {
    user.authGeneration = 2
    const run = jest.fn(async (_user: string, _epoch: number, encode: () => Promise<string>) => encode())
    expect(
      (
        await createUseCase(undefined, undefined, undefined, {
          run,
        } as unknown as AuthSessionGenerationService).execute({ user })
      ).isFailed(),
    ).toBe(false)
    expect(run).toHaveBeenCalledWith(user.uuid, 2, expect.any(Function))
    expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledWith(
      expect.objectContaining({ auth_generation: 2 }),
      jwtTTL,
    )
    run.mockRejectedValueOnce(new Error('storage unavailable'))
    await expect(
      createUseCase(undefined, undefined, undefined, { run } as unknown as AuthSessionGenerationService).execute({
        user,
      }),
    ).rejects.toThrow('storage unavailable')
  })
  it('fences final local token signing when reset lands during authority refresh, without holding SQL over network work', async () => {
    user.authGeneration = 0
    let entered!: () => void, release!: () => void
    const refreshing = new Promise<void>((done) => {
        entered = done
      }),
      hold = new Promise<void>((done) => {
        release = done
      })
    let currentEpoch = 0
    const run = jest.fn(async (_user: string, expected: number, encode: () => Promise<string>) => {
      if (expected !== currentEpoch) {
        throw new AuthGenerationChangedError()
      }
      return encode()
    })
    const pending = createUseCase(
      undefined,
      undefined,
      async () => {
        entered()
        await hold
        return []
      },
      { run } as unknown as AuthSessionGenerationService,
    ).execute({ user })
    await refreshing
    expect(run).not.toHaveBeenCalled()
    currentEpoch = 1
    release()
    expect((await pending).isFailed()).toBe(true)
    expect(tokenEncoder.encodeExpirableToken).not.toHaveBeenCalled()
  })

  it('refuses to mint stale membership grants when the authority cannot be reached', async () => {
    const refresh = jest.fn().mockRejectedValue(new Error('unavailable'))
    const result = await createUseCase(undefined, undefined, refresh).execute({ user })
    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toBe('Could not verify shared-vault memberships')
    expect(refresh).toHaveBeenCalledWith(user.uuid)
    expect(tokenEncoder.encodeExpirableToken).not.toHaveBeenCalled()
  })

  it('mints twenty concurrent tokens using fresh membership reads without replica writes', async () => {
    const database = new DataSource({
      type: 'better-sqlite3',
      database: ':memory:',
      entities: [TypeORMSharedVaultUser],
      synchronize: true,
    })
    await database.initialize()
    try {
      const runner = database.createQueryRunner()
      await new authSharedVaultReplicaLock1791936000001().up(runner)
      await runner.release()
      const reconciler = new SharedVaultMembershipReconciler(database.getRepository(TypeORMSharedVaultUser), {
        error: jest.fn(),
      } as unknown as Logger)
      const reader = jest.fn().mockResolvedValue([])
      reconciler.setReader(reader)
      const useCase = createUseCase(undefined, undefined, (userUuid) => reconciler.readForToken(userUuid))
      const results = await Promise.all(Array.from({ length: 20 }, () => useCase.execute({ user })))
      expect(results.every((result) => !result.isFailed())).toBe(true)
      expect(reader).toHaveBeenCalledTimes(20)
      expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledTimes(20)
    } finally {
      await database.destroy()
    }
  })

  beforeEach(() => {
    permission = {
      name: 'server:content-limit',
    } as jest.Mocked<Permission>

    session = {} as jest.Mocked<Session>

    getActiveSessionsForUser = {} as jest.Mocked<GetActiveSessionsForUser>

    settingRepository = {} as jest.Mocked<SettingRepositoryInterface>
    settingRepository.findLastByNameAndUserUuid = jest.fn().mockResolvedValue(null)
    settingRepository.findLatestByNamesAndUserUuid = jest.fn(async (names, userUuid) => {
      const rows: Setting[] = []
      for (const name of names) {
        const found = await settingRepository.findLastByNameAndUserUuid(name, userUuid)
        if (found) {
          rows.push({ props: { ...found.props, name } } as Setting)
        }
      }
      return rows
    })
    decrypt = jest.fn(async (row: Setting, _userUuid: string) => row.props.value)
    getSetting = new GetSetting(
      settingRepository,
      { decryptSettingValue: decrypt } as unknown as SettingCrypterInterface,
      {} as never,
    )
    getActiveSessionsForUser.execute = jest.fn().mockReturnValue({ sessions: [session] })

    role = {
      name: 'test',
    } as jest.Mocked<Role>
    role.permissions = Promise.resolve([])

    user = {
      uuid: '00000000-0000-0000-0000-000000000000',
      email: 'test@test.te',
      isShadowBanned: () => false,
    } as unknown as jest.Mocked<User>
    user.roles = Promise.resolve([role])

    userProjector = {} as jest.Mocked<ProjectorInterface<User>>
    userProjector.projectSimple = jest
      .fn()
      .mockReturnValue({ uuid: '00000000-0000-0000-0000-000000000000', email: 'test@test.te' })

    roleProjector = {} as jest.Mocked<ProjectorInterface<Role>>
    roleProjector.projectSimple = jest.fn().mockReturnValue({ name: 'role1', uuid: '1-3-4' })

    sessionProjector = {} as jest.Mocked<ProjectorInterface<Session>>
    /**
     * `projectCustom` belongs to `CustomProjectorInterface`, not the `ProjectorInterface<Session>`
     * this use case is constructed with, and `CreateCrossServiceToken` only ever calls
     * `projectSimple`. A stub for a method the collaborator cannot expose is dead weight, and the
     * kind of dead weight that makes a spec look like it covers more than it does.
     */
    sessionProjector.projectSimple = jest.fn().mockReturnValue({ test: 'test' })

    tokenEncoder = {} as jest.Mocked<TokenEncoderInterface<CrossServiceTokenData>>
    tokenEncoder.encodeExpirableToken = jest.fn().mockReturnValue('foobar')

    userRepository = {} as jest.Mocked<UserRepositoryInterface>
    userRepository.findOneByUuid = jest.fn().mockReturnValue(user)

    getSubscriptionSetting = {} as jest.Mocked<GetSubscriptionSetting>
    getSubscriptionSetting.execute = jest.fn().mockReturnValue(
      Result.ok({
        setting: SubscriptionSetting.create({
          sensitive: false,
          name: SettingName.NAMES.FileUploadBytesLimit,
          value: '100',
          timestamps: Timestamps.create(123456789, 123456789).getValue(),
          serverEncryptionVersion: EncryptionVersion.Unencrypted,
          userSubscriptionUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        }).getValue(),
      }),
    )

    getRegularSubscription = {} as jest.Mocked<GetRegularSubscriptionForUser>
    getRegularSubscription.execute = jest.fn().mockReturnValue(Result.fail('not found'))

    readMemberships = jest.fn().mockResolvedValue([
      {
        permission: 'read',
        sharedVaultUuid: '00000000-0000-0000-0000-000000000000',
      },
    ])
  })

  it('requires a current matching session, applies directory restrictions and rechecks before signing', async () => {
    const directory = new AuthentikDirectory('true')
    const group = '22222222-2222-4222-8222-222222222222'
    const member = { id: 'id', binding: 'binding', active: true, validAfter: 100, groups: [group] }
    const lookup = jest.spyOn(directory, 'member').mockResolvedValue(member)
    const useCase = createUseCase(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { findByUserUuid: jest.fn().mockResolvedValue([]) } as unknown as GroupRepositoryInterface,
      async () => [
        {
          id: group,
          name: 'AI',
          enabled: true,
          everyone: false,
          groups: [group],
          roles: [],
          users: [],
          domains: [],
          deny: ['ai'],
          limits: {},
        },
      ],
      directory,
    )
    expect((await useCase.execute({ user })).isFailed()).toBe(true)
    session.uuid = '11111111-1111-4111-8111-111111111111'
    session.userUuid = user.uuid
    session.createdAt = new Date(100)
    expect((await useCase.execute({ user, session })).isFailed()).toBe(true)
    session.createdAt = new Date(101)
    lookup.mockResolvedValueOnce({ ...member, active: false })
    expect((await useCase.execute({ user, session })).isFailed()).toBe(true)
    lookup.mockResolvedValueOnce(member).mockResolvedValueOnce(null)
    expect((await useCase.execute({ user, session })).isFailed()).toBe(true)
    expect(tokenEncoder.encodeExpirableToken).not.toHaveBeenCalled()
    expect((await useCase.execute({ userUuid: user.uuid, sessionUuid: session.uuid })).isFailed()).toBe(false)
    expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledWith(
      expect.objectContaining({ ai_enabled: false }),
      jwtTTL,
    )
  })

  it('should create a cross service token for user', async () => {
    await createUseCase().execute({
      user,
      session,
    })

    expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledWith(
      {
        roles: [
          {
            name: 'role1',
            uuid: '1-3-4',
          },
          {
            name: 'PRO_USER',
            uuid: 'singletier-PRO_USER',
          },
        ],
        shared_vault_owner_context: undefined,
        belongs_to_shared_vaults: [
          {
            shared_vault_uuid: '00000000-0000-0000-0000-000000000000',
            permission: 'read',
          },
        ],
        session: {
          test: 'test',
        },
        user: {
          email: 'test@test.te',
          uuid: '00000000-0000-0000-0000-000000000000',
        },
        hasContentLimit: false,
        collaboration_enabled: true,
        live_sync_enabled: true,
        ai_enabled: true,
        ai_request_limit: undefined,
        version: 1,
      },
      60,
    )
  })

  it('projects configured feature gates, independent request/token limits, and MCP tag scope into the token', async () => {
    const settingValues: Record<string, string> = {
      [SettingName.NAMES.CollaborationEnabled]: 'false',
      [SettingName.NAMES.LiveSyncEnabled]: 'false',
      [SettingName.NAMES.AiEnabled]: 'false',
      [SettingName.NAMES.AiRequestLimit]: '25',
      [SettingName.NAMES.AiFiveHourTokenLimit]: '2500',
      [SettingName.NAMES.AiWeeklyTokenLimit]: '12500',
      [SettingName.NAMES.WorkflowsEnabled]: 'true',
    }
    settingRepository.findLastByNameAndUserUuid = jest.fn().mockImplementation((settingName: string) => {
      const value = settingValues[settingName]
      return Promise.resolve(value === undefined ? null : { props: { value } })
    })
    session.readonlyAccess = true
    session.mcpScopeTagUuids = JSON.stringify(['tag-b', 'tag-a'])

    await createUseCase().execute({ user, session })

    const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
    expect(payload).toEqual(
      expect.objectContaining({
        collaboration_enabled: false,
        live_sync_enabled: false,
        ai_enabled: false,
        ai_request_limit: 25,
        ai_five_hour_token_limit: 2500,
        ai_weekly_token_limit: 12500,
        workflows_enabled: true,
        mcp_scope: { access: 'read', tagUuids: ['tag-b', 'tag-a'] },
      }),
    )
  })

  it('projects the canonical decrypted value from a legacy encrypted AI row', async () => {
    settingRepository.findLatestByNamesAndUserUuid = jest
      .fn()
      .mockResolvedValue([{ props: { name: SettingName.NAMES.AiEnabled, value: 'legacy-encrypted' } }])
    decrypt.mockResolvedValue('false')

    await createUseCase().execute({ user, session })

    const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
    expect(payload.ai_enabled).toBe(false)
    expect(decrypt).toHaveBeenCalledWith(
      expect.objectContaining({ props: { name: SettingName.NAMES.AiEnabled, value: 'legacy-encrypted' } }),
      user.uuid,
    )
    expect(settingRepository.findLatestByNamesAndUserUuid).toHaveBeenCalledTimes(1)
  })

  it('fails the AI gate closed when a stored value cannot be decrypted', async () => {
    settingRepository.findLatestByNamesAndUserUuid = jest
      .fn()
      .mockResolvedValue([{ props: { name: SettingName.NAMES.AiEnabled } }])
    decrypt.mockRejectedValue(new Error('corrupt ciphertext'))

    await createUseCase().execute({ user, session })

    const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
    expect(payload.ai_enabled).toBe(false)
  })
  it('fails optional workflow grants closed and omits unreadable quota overrides when their authority fails', async () => {
    settingRepository.findLatestByNamesAndUserUuid = jest
      .fn()
      .mockRejectedValue(new Error('setting authority unavailable'))
    await createUseCase().execute({ user, session })
    const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
    expect(payload.workflows_enabled).toBeUndefined()
    expect(payload.ai_enabled).toBe(false)
    expect(payload.collaboration_enabled).toBe(false)
    expect(payload.live_sync_enabled).toBe(false)
    expect(payload.ai_request_limit).toBeUndefined()
  })

  it.each(['not-a-number', '25junk', '0', '9007199254740992'])('omits invalid AI request limit %s', async (value) => {
    settingRepository.findLastByNameAndUserUuid = jest.fn().mockImplementation((settingName: string) => {
      if (settingName === SettingName.NAMES.AiRequestLimit) {
        return Promise.resolve({ props: { value } })
      }
      return Promise.resolve(null)
    })
    session.readonlyAccess = false
    session.mcpScopeTagUuids = null

    await createUseCase().execute({ user, session })

    const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
    expect(payload.ai_request_limit).toBeUndefined()
    expect(payload.mcp_scope).toBeUndefined()
  })

  it.each(['{invalid-json', '{}', '{"resource":{"vaultUuid":"bad"}}'])(
    'rejects damaged session scope %s',
    async (value) => {
      session.mcpScopeTagUuids = value
      expect((await createUseCase().execute({ user, session })).isFailed()).toBe(true)
      expect(tokenEncoder.encodeExpirableToken).not.toHaveBeenCalled()
    },
  )

  it('omits invalid or zero per-user token limit overrides so the gateway inherits its global windows', async () => {
    const settingValues: Record<string, string> = {
      [SettingName.NAMES.AiFiveHourTokenLimit]: '0',
      [SettingName.NAMES.AiWeeklyTokenLimit]: 'not-a-number',
    }
    settingRepository.findLastByNameAndUserUuid = jest.fn().mockImplementation((settingName: string) => {
      const value = settingValues[settingName]
      return Promise.resolve(value === undefined ? null : { props: { value } })
    })

    await createUseCase().execute({ user, session })

    const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
    expect(payload.ai_five_hour_token_limit).toBeUndefined()
    expect(payload.ai_weekly_token_limit).toBeUndefined()
  })

  it('does not derive the admin role from a normalized ADMIN_EMAILS match', async () => {
    const previousAdminEmails = process.env.ADMIN_EMAILS
    process.env.ADMIN_EMAILS = 'other@example.com, TEST@TEST.TE '

    try {
      await createUseCase().execute({ user, session })

      const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(payload.roles.some((projectedRole) => projectedRole.name === RoleName.NAMES.AdminUser)).toBe(false)
    } finally {
      if (previousAdminEmails === undefined) {
        delete process.env.ADMIN_EMAILS
      } else {
        process.env.ADMIN_EMAILS = previousAdminEmails
      }
    }
  })

  it('includes a persisted admin role in the issued token regardless of ADMIN_EMAILS', async () => {
    const previousAdminEmails = process.env.ADMIN_EMAILS
    process.env.ADMIN_EMAILS = 'other@example.com'
    const adminRole = { name: RoleName.NAMES.AdminUser } as Role
    user.roles = Promise.resolve([adminRole])
    roleProjector.projectSimple = jest.fn().mockReturnValue({
      uuid: 'persisted-admin-role-uuid',
      name: RoleName.NAMES.AdminUser,
    })

    try {
      await createUseCase().execute({ user, session })

      const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(payload.roles.filter((projectedRole) => projectedRole.name === RoleName.NAMES.AdminUser)).toEqual([
        { uuid: 'persisted-admin-role-uuid', name: RoleName.NAMES.AdminUser },
      ])
    } finally {
      if (previousAdminEmails === undefined) {
        delete process.env.ADMIN_EMAILS
      } else {
        process.env.ADMIN_EMAILS = previousAdminEmails
      }
    }
  })

  it('should create a cross service token for user with content limitation', async () => {
    role.name = RoleName.NAMES.CoreUser
    role.permissions = Promise.resolve([permission])

    user.roles = Promise.resolve([role])

    userRepository.findOneByUuid = jest.fn().mockReturnValue(user)

    await createUseCase().execute({
      user,
      session,
    })

    expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledWith(
      {
        roles: [
          {
            name: 'role1',
            uuid: '1-3-4',
          },
          {
            name: 'PRO_USER',
            uuid: 'singletier-PRO_USER',
          },
        ],
        shared_vault_owner_context: undefined,
        belongs_to_shared_vaults: [
          {
            shared_vault_uuid: '00000000-0000-0000-0000-000000000000',
            permission: 'read',
          },
        ],
        session: {
          test: 'test',
        },
        user: {
          email: 'test@test.te',
          uuid: '00000000-0000-0000-0000-000000000000',
        },
        hasContentLimit: false,
        collaboration_enabled: true,
        live_sync_enabled: true,
        ai_enabled: true,
        ai_request_limit: undefined,
        version: 1,
      },
      60,
    )
  })

  it('should create a cross service token for user without a session', async () => {
    await createUseCase().execute({
      user,
    })

    expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledWith(
      {
        roles: [
          {
            name: 'role1',
            uuid: '1-3-4',
          },
          {
            name: 'PRO_USER',
            uuid: 'singletier-PRO_USER',
          },
        ],
        shared_vault_owner_context: undefined,
        belongs_to_shared_vaults: [
          {
            shared_vault_uuid: '00000000-0000-0000-0000-000000000000',
            permission: 'read',
          },
        ],
        user: {
          email: 'test@test.te',
          uuid: '00000000-0000-0000-0000-000000000000',
        },
        hasContentLimit: false,
        collaboration_enabled: true,
        live_sync_enabled: true,
        ai_enabled: true,
        ai_request_limit: undefined,
        version: 1,
      },
      60,
    )
  })

  it('should create a cross service token for user by user uuid', async () => {
    await createUseCase().execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
    })

    expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledWith(
      {
        roles: [
          {
            name: 'role1',
            uuid: '1-3-4',
          },
          {
            name: 'PRO_USER',
            uuid: 'singletier-PRO_USER',
          },
        ],
        shared_vault_owner_context: undefined,
        belongs_to_shared_vaults: [
          {
            shared_vault_uuid: '00000000-0000-0000-0000-000000000000',
            permission: 'read',
          },
        ],
        user: {
          email: 'test@test.te',
          uuid: '00000000-0000-0000-0000-000000000000',
        },
        hasContentLimit: false,
        collaboration_enabled: true,
        live_sync_enabled: true,
        ai_enabled: true,
        ai_request_limit: undefined,
        version: 1,
      },
      60,
    )
  })

  it('should create a cross service token for a user and a specific session', async () => {
    await createUseCase().execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      sessionUuid: '00000000-0000-0000-0000-000000000000',
    })

    expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledWith(
      {
        roles: [
          {
            name: 'role1',
            uuid: '1-3-4',
          },
          {
            name: 'PRO_USER',
            uuid: 'singletier-PRO_USER',
          },
        ],
        shared_vault_owner_context: undefined,
        belongs_to_shared_vaults: [
          {
            shared_vault_uuid: '00000000-0000-0000-0000-000000000000',
            permission: 'read',
          },
        ],
        session: {
          test: 'test',
        },
        user: {
          email: 'test@test.te',
          uuid: '00000000-0000-0000-0000-000000000000',
        },
        hasContentLimit: false,
        collaboration_enabled: true,
        live_sync_enabled: true,
        ai_enabled: true,
        ai_request_limit: undefined,
        version: 1,
      },
      60,
    )
  })

  // Standard Red Notes: this used to assert the OPPOSITE -- that a named
  // session which does not resolve still mints a token, just without a
  // `session` claim. That shape is the defect: the claim is the head of the
  // chain `locals.session?.uuid` -> `SyncItemsDTO.sessionUuid` ->
  // `items.updated_with_session`, so a save made on such a connection carried
  // no attribution, and every consumer reads read-only access as
  // `session?.readonly_access ?? false`, so an absent claim silently upgraded a
  // revoked or read-only session to read-write. The branch is reached from one
  // caller, `AuthServer.validateWebsocket`, whose connection token always names
  // a live session, so there is no legitimate caller to keep minting for.
  it('should refuse to create a cross service token when a named session is not active', async () => {
    getActiveSessionsForUser.execute = jest.fn().mockReturnValue({ sessions: [] })

    const result = await createUseCase().execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      sessionUuid: '00000000-0000-0000-0000-000000000000',
    })

    expect(result.isFailed()).toBe(true)
    expect(result.getError()).toEqual('Could not find an active session for the supplied session uuid')
    expect(tokenEncoder.encodeExpirableToken).not.toHaveBeenCalled()
  })

  it('should not name the session or the user in the refusal, which reaches a client', async () => {
    getActiveSessionsForUser.execute = jest.fn().mockReturnValue({ sessions: [] })

    const result = await createUseCase().execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      sessionUuid: 'f1e2d3c4-b5a6-4789-8abc-def012345678',
    })

    expect(result.getError()).not.toContain('f1e2d3c4-b5a6-4789-8abc-def012345678')
    expect(result.getError()).not.toContain('00000000-0000-0000-0000-000000000000')
  })

  it('should carry the resolved session as the token session claim when the named session IS active', async () => {
    const activeSession = {} as jest.Mocked<Session>
    getActiveSessionsForUser.execute = jest.fn().mockReturnValue({ sessions: [activeSession] })
    sessionProjector.projectSimple = jest.fn().mockReturnValue({ uuid: '2-3-4', readonly_access: true })

    const result = await createUseCase().execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
      sessionUuid: '2-3-4',
    })

    expect(result.isFailed()).toBe(false)
    expect(getActiveSessionsForUser.execute).toHaveBeenCalledWith({
      userUuid: '00000000-0000-0000-0000-000000000000',
      sessionUuid: '2-3-4',
    })
    expect(sessionProjector.projectSimple).toHaveBeenCalledWith(activeSession)
    // The claim the whole chain hangs off: attribution AND read-only access.
    expect((tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0].session).toEqual({
      uuid: '2-3-4',
      readonly_access: true,
    })
  })

  describe('access policy enforcement', () => {
    const group = '11111111-1111-4111-8111-111111111111'
    const policy = {
      id: group,
      name: 'Group policy',
      everyone: false,
      enabled: true,
      users: [],
      groups: [group],
      roles: [],
      domains: [],
      deny: ['liveSync', 'workflows', 'davBridge', 'ocr'],
      limits: { aiRequests: 10, aiFiveHourTokens: 200, aiWeeklyTokens: 600 },
    }
    const findByUserUuid = jest.fn()
    const read = jest.fn()
    const create = () =>
      createUseCase(
        undefined,
        undefined,
        readMemberships,
        undefined,
        undefined,
        undefined,
        { findByUserUuid } as unknown as GroupRepositoryInterface,
        read,
      )
    const claims = () => (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls.at(-1)[0]
    beforeEach(() => {
      findByUserUuid.mockReset().mockResolvedValue([{ id: group, props: { roleNames: ['Editors'] } }])
      read.mockReset().mockResolvedValue([policy])
      const values = new Map([
        [SettingName.NAMES.AiRequestLimit, '5'],
        [SettingName.NAMES.AiFiveHourTokenLimit, '400'],
        [SettingName.NAMES.AiEnabled, 'false'],
        [SettingName.NAMES.WorkflowsEnabled, 'true'],
        [SettingName.NAMES.CaldavEnabled, 'true'],
        [SettingName.NAMES.OcrServerAllowed, 'true'],
        [SettingName.NAMES.DavBridgeAllowed, 'true'],
      ])
      jest.spyOn(getSetting, 'readTokenFeatureSettings').mockResolvedValue(values)
    })

    it('uses one group lookup and emits minimum matching policy caps separately from user quotas', async () => {
      read.mockResolvedValue([
        policy,
        {
          ...policy,
          id: user.uuid,
          groups: [],
          roles: ['Editors'],
          deny: ['collaboration'],
          limits: { aiWeeklyTokens: 500 },
        },
      ])
      expect((await create().execute({ user })).isFailed()).toBe(false)
      expect(findByUserUuid).toHaveBeenCalledTimes(1)
      expect(claims()).toMatchObject({
        ai_enabled: false,
        ai_request_limit: 5,
        ai_five_hour_token_limit: 400,
        ai_policy_limits: { aiRequests: 10, aiFiveHourTokens: 200, aiWeeklyTokens: 500 },
        collaboration_enabled: false,
        live_sync_enabled: false,
        caldav_enabled: true,
        dav_bridge_allowed: false,
      })
      for (const key of ['workflows_enabled', 'ocr_server_allowed', 'ai_weekly_token_limit']) {
        expect(claims()).not.toHaveProperty(key)
      }
    })

    it('keeps ordinary authentication but denies controlled capabilities on unreadable policies or group failure', async () => {
      jest.spyOn(getSetting, 'readTokenFeatureSettings').mockResolvedValue(new Map())
      read.mockResolvedValueOnce(null)
      findByUserUuid.mockRejectedValue(new Error('offline'))
      const mint = create()
      for (let i = 0; i < 2; i++) {
        expect((await mint.execute({ user })).isFailed()).toBe(false)
        expect(claims()).toMatchObject({ ai_enabled: false, collaboration_enabled: false, live_sync_enabled: false })
        expect(claims()).not.toHaveProperty('caldav_enabled')
        expect(claims().dav_bridge_allowed).toBe(false)
      }
      read.mockResolvedValue([])
      await mint.execute({ user })
      expect(claims()).toMatchObject({ ai_enabled: true, collaboration_enabled: true, live_sync_enabled: true })
      expect(claims()).not.toHaveProperty('workflows_enabled')
      expect(claims()).not.toHaveProperty('dav_bridge_allowed')
      expect(claims()).not.toHaveProperty('ai_policy_limits')
    })

    it('keeps absent user limits absent so server defaults still apply and omits caps for deny-only policies', async () => {
      jest.spyOn(getSetting, 'readTokenFeatureSettings').mockResolvedValue(new Map())
      const mint = create()
      await mint.execute({ user })
      expect(claims().ai_policy_limits).toEqual(policy.limits)
      expect(claims().ai_request_limit).toBeUndefined()
      expect(claims()).not.toHaveProperty('ai_five_hour_token_limit')
      expect(claims()).not.toHaveProperty('ai_weekly_token_limit')
      read.mockResolvedValue([{ ...policy, deny: ['ai'], limits: {} }])
      await mint.execute({ user })
      expect(claims().ai_enabled).toBe(false)
      expect(claims()).not.toHaveProperty('ai_policy_limits')
    })

    it('rejects MCP sessions and relay workers without removing scope or denying ordinary logins', async () => {
      read.mockResolvedValue([{ ...policy, groups: [], domains: ['test.te'], deny: ['mcp'] }])
      const mint = create()
      expect((await mint.execute({ user, session })).isFailed()).toBe(false)
      expect((await mint.execute({ user, session, relayRequest: true })).isFailed()).toBe(true)
      session.mcpScopeTagUuids = '[]'
      expect((await mint.execute({ user, session })).isFailed()).toBe(true)
      expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledTimes(1)
    })
  })

  describe('RBAC group-conferred roles', () => {
    it('should union roles conferred by the user groups into the token roles', async () => {
      const groupRepository = {
        findByUserUuid: jest.fn().mockResolvedValue([
          { id: '11111111-1111-4111-8111-111111111111', props: { roleNames: ['ADMIN_USER'] } },
          // A duplicate of a direct role must not be added twice.
          { id: '22222222-2222-4222-8222-222222222222', props: { roleNames: ['role1'] } },
        ]),
      }

      const useCase = new CreateCrossServiceToken(
        userProjector,
        sessionProjector,
        roleProjector,
        tokenEncoder,
        userRepository,
        jwtTTL,
        getRegularSubscription,
        getSubscriptionSetting,
        readMemberships,
        getActiveSessionsForUser,
        undefined,
        undefined,
        getSetting,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        groupRepository as any,
      )

      await useCase.execute({
        user,
        session,
      })

      const encoded = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(encoded.roles).toEqual([
        { name: 'role1', uuid: '1-3-4' },
        { name: 'PRO_USER', uuid: 'singletier-PRO_USER' },
        { name: 'ADMIN_USER', uuid: 'group-ADMIN_USER' },
      ])
    })

    it('should mint a token with direct roles only if the group lookup fails', async () => {
      const groupRepository = {
        findByUserUuid: jest.fn().mockRejectedValue(new Error('boom')),
      }

      const useCase = new CreateCrossServiceToken(
        userProjector,
        sessionProjector,
        roleProjector,
        tokenEncoder,
        userRepository,
        jwtTTL,
        getRegularSubscription,
        getSubscriptionSetting,
        readMemberships,
        getActiveSessionsForUser,
        undefined,
        undefined,
        getSetting,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        groupRepository as any,
      )

      const result = await useCase.execute({
        user,
        session,
      })

      expect(result.isFailed()).toBeFalsy()
      const encoded = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(encoded.roles).toEqual([
        { name: 'role1', uuid: '1-3-4' },
        { name: 'PRO_USER', uuid: 'singletier-PRO_USER' },
      ])
    })
  })

  it('should throw an error if user does not exist', async () => {
    userRepository.findOneByUuid = jest.fn().mockReturnValue(null)

    const result = await createUseCase().execute({
      userUuid: '00000000-0000-0000-0000-000000000000',
    })

    expect(result.isFailed()).toBeTruthy()
  })

  it('should throw an error if user uuid is invalid', async () => {
    const result = await createUseCase().execute({
      userUuid: 'invalid',
    })

    expect(result.isFailed()).toBeTruthy()
  })

  describe('shared vault context', () => {
    it('should add shared vault context if shared vault owner uuid is provided', async () => {
      const regularSubscription = {} as jest.Mocked<UserSubscription>
      getRegularSubscription.execute = jest.fn().mockReturnValue(Result.ok(regularSubscription))

      await createUseCase().execute({
        user,
        session,
        sharedVaultOwnerContext: '00000000-0000-0000-0000-000000000000',
      })

      expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalledWith(
        {
          roles: [
            {
              name: 'role1',
              uuid: '1-3-4',
            },
            {
              name: 'PRO_USER',
              uuid: 'singletier-PRO_USER',
            },
          ],
          belongs_to_shared_vaults: [
            {
              shared_vault_uuid: '00000000-0000-0000-0000-000000000000',
              permission: 'read',
            },
          ],
          session: {
            test: 'test',
          },
          shared_vault_owner_context: {
            upload_bytes_limit: 100,
          },
          user: {
            email: 'test@test.te',
            uuid: '00000000-0000-0000-0000-000000000000',
          },
          hasContentLimit: false,
          collaboration_enabled: true,
          live_sync_enabled: true,
          ai_enabled: true,
          ai_request_limit: undefined,
          version: 1,
        },
        60,
      )
    })

    it('should return an error if it fails to retrieve shared vault owner subscription', async () => {
      const result = await createUseCase().execute({
        user,
        session,
        sharedVaultOwnerContext: '00000000-0000-0000-0000-000000000000',
      })

      expect(result.isFailed()).toBeTruthy()
    })

    it('should return an error if it fails to retrieve shared vault owner setting', async () => {
      const regularSubscription = {} as jest.Mocked<UserSubscription>
      getRegularSubscription.execute = jest.fn().mockReturnValue(Result.ok(regularSubscription))

      getSubscriptionSetting.execute = jest.fn().mockReturnValue(Result.fail('error'))

      const result = await createUseCase().execute({
        user,
        session,
        sharedVaultOwnerContext: '00000000-0000-0000-0000-000000000000',
      })

      expect(result.isFailed()).toBeTruthy()
    })
  })

  describe('CalDAV gating (caldav_enabled)', () => {
    it('does NOT embed caldav_enabled when the setting is unset (fail-closed)', async () => {
      await createUseCase().execute({ user, session })

      const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(payload.caldav_enabled).toBeUndefined()
    })

    it('does NOT embed caldav_enabled when the setting is literally "false"', async () => {
      settingRepository.findLastByNameAndUserUuid = jest.fn().mockImplementation((settingName: string) => {
        if (settingName === SettingName.NAMES.CaldavEnabled) {
          return Promise.resolve({ props: { value: 'false' } })
        }
        return Promise.resolve(null)
      })

      await createUseCase().execute({ user, session })

      const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(payload.caldav_enabled).toBeUndefined()
    })

    it('embeds caldav_enabled === true ONLY when the setting is literally "true"', async () => {
      settingRepository.findLastByNameAndUserUuid = jest.fn().mockImplementation((settingName: string) => {
        if (settingName === SettingName.NAMES.CaldavEnabled) {
          return Promise.resolve({ props: { value: 'true' } })
        }
        return Promise.resolve(null)
      })

      await createUseCase().execute({ user, session })

      const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(payload.caldav_enabled).toBe(true)
    })
  })

  describe('DAV bridge gating (dav_bridge_allowed)', () => {
    const payloadFor = async (stored: string | undefined): Promise<CrossServiceTokenData> => {
      settingRepository.findLastByNameAndUserUuid = jest.fn().mockImplementation((settingName: string) => {
        if (settingName === SettingName.NAMES.DavBridgeAllowed && stored !== undefined) {
          return Promise.resolve({ props: { value: stored } })
        }
        return Promise.resolve(null)
      })

      await createUseCase().execute({ user, session })

      return (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
    }

    it('embeds dav_bridge_allowed === true when the setting is literally "true"', async () => {
      expect((await payloadFor('true')).dav_bridge_allowed).toBe(true)
    })

    it.each([[undefined], ['false'], ['TRUE'], ['1'], ['yes'], ['']])(
      'does NOT embed dav_bridge_allowed when the stored value is %p (fail-closed)',
      async (stored) => {
        const payload = await payloadFor(stored)

        expect(payload.dav_bridge_allowed).toBeUndefined()
        expect('dav_bridge_allowed' in payload).toBe(false)
      },
    )

    it('does not let another opt-in flag stand in for it', async () => {
      settingRepository.findLastByNameAndUserUuid = jest.fn().mockImplementation((settingName: string) => {
        if (settingName === SettingName.NAMES.CaldavEnabled || settingName === SettingName.NAMES.WorkflowsEnabled) {
          return Promise.resolve({ props: { value: 'true' } })
        }
        return Promise.resolve(null)
      })

      await createUseCase().execute({ user, session })

      const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(payload.caldav_enabled).toBe(true)
      expect(payload.workflows_enabled).toBe(true)
      expect(payload.dav_bridge_allowed).toBeUndefined()
    })
  })

  describe('server-side OCR gating (ocr_server_allowed)', () => {
    it('does NOT embed ocr_server_allowed when the setting is unset (fail-closed)', async () => {
      // Default mock: findLastByNameAndUserUuid resolves to null for every setting.
      await createUseCase().execute({ user, session })

      const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(payload.ocr_server_allowed).toBeUndefined()
    })

    it('does NOT embed ocr_server_allowed when the setting is literally "false"', async () => {
      settingRepository.findLastByNameAndUserUuid = jest.fn().mockImplementation((settingName: string) => {
        if (settingName === SettingName.NAMES.OcrServerAllowed) {
          return Promise.resolve({ props: { value: 'false' } })
        }
        return Promise.resolve(null)
      })

      await createUseCase().execute({ user, session })

      const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(payload.ocr_server_allowed).toBeUndefined()
    })

    it('embeds ocr_server_allowed === true ONLY when the setting is literally "true"', async () => {
      settingRepository.findLastByNameAndUserUuid = jest.fn().mockImplementation((settingName: string) => {
        if (settingName === SettingName.NAMES.OcrServerAllowed) {
          return Promise.resolve({ props: { value: 'true' } })
        }
        return Promise.resolve(null)
      })

      await createUseCase().execute({ user, session })

      const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(payload.ocr_server_allowed).toBe(true)
    })
  })

  describe('shadow-ban projection (shadow_banned)', () => {
    it('does NOT embed shadow_banned for a user who is not shadow-banned', async () => {
      user.isShadowBanned = () => false

      await createUseCase().execute({ user, session })

      const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(payload.shadow_banned).toBeUndefined()
    })

    it('embeds shadow_banned === true when the user is actively shadow-banned', async () => {
      user.isShadowBanned = () => true

      await createUseCase().execute({ user, session })

      const payload = (tokenEncoder.encodeExpirableToken as jest.Mock).mock.calls[0][0] as CrossServiceTokenData
      expect(payload.shadow_banned).toBe(true)
    })
  })

  describe('version determination', () => {
    describe('when no threshold is configured', () => {
      it('should set version to 1 when no application version is provided', async () => {
        const useCase = createUseCase(undefined)
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(1)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should set version to 1 when application version is provided but no threshold is configured', async () => {
        const useCase = createUseCase(undefined)
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(1)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'web-4.0.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })
    })

    describe('when threshold is configured', () => {
      it('should set version to 1 when application version is equal to threshold', async () => {
        const useCase = createUseCase('2.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(1)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'web-2.0.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should set version to 1 when application version is lower than threshold', async () => {
        const useCase = createUseCase('2.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(1)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'web-1.0.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should set version to 2 when application version is higher than threshold', async () => {
        const useCase = createUseCase('2.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(2)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'web-3.0.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should work with different client prefixes', async () => {
        const useCase = createUseCase('1.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(2)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'mobile-2.0.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })
    })

    describe('edge cases', () => {
      it('should set version to 1 when application version format is invalid', async () => {
        const useCase = createUseCase('2.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(1)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'invalid-version',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should handle version without client prefix', async () => {
        const useCase = createUseCase('2.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(2)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: '3.0.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should handle prerelease versions correctly', async () => {
        const useCase = createUseCase('2.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(2)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'web-3.0.0-beta.1',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })
    })

    describe('when both thresholds are configured', () => {
      it('issues a v3 token to a current web client with the secure stock defaults', async () => {
        const useCase = createUseCase('0.0.0', '0.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(3)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'web-3.0.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should set version to 1 when application version is below both thresholds', async () => {
        const useCase = createUseCase('2.0.0', '3.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(1)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'web-1.0.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should set version to 2 when application version is above version 2 threshold but below version 3 threshold', async () => {
        const useCase = createUseCase('2.0.0', '3.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(2)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'web-2.1.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should set version to 3 when application version is above both thresholds', async () => {
        const useCase = createUseCase('2.0.0', '3.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(3)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'web-4.0.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should return highest applicable version when application version exceeds multiple thresholds', async () => {
        const useCase = createUseCase('1.0.0', '2.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(3)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'mobile-3.0.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should handle equal thresholds by selecting highest version', async () => {
        const useCase = createUseCase('2.0.0', '2.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(3)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'web-2.1.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('should work when only version 3 threshold is set', async () => {
        const useCase = createUseCase(undefined, '2.0.0')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(3)
          return 'mocked-token'
        })

        await useCase.execute({
          user,
          applicationVersion: 'web-3.0.0',
        })

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })

      it('does not throw or upgrade a token for malformed thresholds passed by an embedding caller', async () => {
        const useCase = createUseCase('not-semver', 'also-invalid')
        tokenEncoder.encodeExpirableToken = jest.fn().mockImplementation((data: CrossServiceTokenData) => {
          expect(data.version).toBe(1)
          return 'mocked-token'
        })

        await expect(
          useCase.execute({
            user,
            applicationVersion: 'web-3.0.0',
          }),
        ).resolves.toBeDefined()

        expect(tokenEncoder.encodeExpirableToken).toHaveBeenCalled()
      })
    })
  })
})
import { AuthentikDirectory } from '../../../Infra/FS/AuthentikDirectory'
