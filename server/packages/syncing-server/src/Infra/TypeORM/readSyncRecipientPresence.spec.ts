import { DataSource, Repository } from 'typeorm'
import { Uuid } from '@standardrednotes/domain-core'
import { GetMessagesSentToUser } from '../../Domain/UseCase/Messaging/GetMessagesSentToUser/GetMessagesSentToUser'
import { MessagePersistenceMapper } from '../../Mapping/Persistence/MessagePersistenceMapper'
import { TypeORMMessage } from './TypeORMMessage'
import { TypeORMMessageRepository } from './TypeORMMessageRepository'
import { TypeORMNotification } from './TypeORMNotification'
import { TypeORMNotificationRepository } from './TypeORMNotificationRepository'
import { TypeORMSharedVaultInvite } from './TypeORMSharedVaultInvite'
import { TypeORMSharedVaultInviteRepository } from './TypeORMSharedVaultInviteRepository'
import { createSyncRecipientPresenceReader } from './readSyncRecipientPresence'

const userUuid = '00000000-0000-0000-0000-000000000001'
const otherUuid = '00000000-0000-0000-0000-000000000002'

describe('sync recipient presence', () => {
  let source: DataSource

  beforeEach(async () => {
    source = await new DataSource({
      type: 'better-sqlite3',
      database: ':memory:',
      entities: [TypeORMNotification, TypeORMMessage, TypeORMSharedVaultInvite],
      synchronize: true,
    }).initialize()
  })
  afterEach(async () => {
    await source.destroy()
    jest.restoreAllMocks()
  })

  it('uses three covering indexes in one statement, with only the requesting recipient bound', async () => {
    const repository = source.getRepository(TypeORMNotification)
    const query = jest.spyOn(repository, 'query')
    expect(await createSyncRecipientPresenceReader(repository)(userUuid)).toEqual({
      invites: false,
      messages: false,
      notifications: false,
    })
    expect(query).toHaveBeenCalledTimes(1)
    const [[statement, parameters]] = query.mock.calls
    expect(parameters).toEqual([userUuid, userUuid, userUuid])
    const plan = await source.query(`EXPLAIN QUERY PLAN ${statement}`, parameters)
    expect(plan.map((row: { detail: string }) => row.detail)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('COVERING INDEX user_uuid_on_shared_vault_invites'),
        expect.stringContaining('COVERING INDEX recipient_uuid_on_messages'),
        expect.stringContaining('COVERING INDEX index_notifications_on_user_uuid'),
      ]),
    )
  })

  it('preserves recipients and lets the ordinary reader filter historical records at the sync boundary', async () => {
    const repository = source.getRepository(TypeORMMessage)
    const read = createSyncRecipientPresenceReader(source.getRepository(TypeORMNotification))
    const message = {
      senderUuid: otherUuid,
      recipientUuid: userUuid,
      encryptedMessage: 'old',
      createdAtTimestamp: 1,
      updatedAtTimestamp: 5,
      replaceabilityIdentifier: null,
    }
    await repository.insert(message)
    expect(await read(userUuid)).toEqual({ invites: false, messages: true, notifications: false })
    expect(await read(otherUuid)).toEqual({ invites: false, messages: false, notifications: false })
    const reader = new GetMessagesSentToUser(new TypeORMMessageRepository(repository, new MessagePersistenceMapper()))
    const dto = { recipientUuid: userUuid, lastSyncTime: 5 }
    expect((await reader.execute(dto)).getValue()).toEqual([])
    await repository.insert({ ...message, uuid: otherUuid, encryptedMessage: 'new', updatedAtTimestamp: 6 })
    expect((await reader.execute(dto)).getValue().map((record) => record.props.encryptedMessage)).toEqual(['new'])
  })

  it('sees command-local writes through the existing transaction and discards them on rollback', async () => {
    const readCommitted = createSyncRecipientPresenceReader(source.getRepository(TypeORMNotification))
    await expect(
      source.transaction(async (manager) => {
        await manager.getRepository(TypeORMNotification).insert({
          userUuid,
          type: 'test',
          payload: '{}',
          createdAtTimestamp: 1,
          updatedAtTimestamp: 1,
        })
        await manager.getRepository(TypeORMSharedVaultInvite).insert({
          userUuid,
          sharedVaultUuid: otherUuid,
          senderUuid: otherUuid,
          permission: 'write',
          encryptedMessage: 'encrypted',
          createdAtTimestamp: 1,
          updatedAtTimestamp: 1,
        })
        const read = createSyncRecipientPresenceReader(manager.getRepository(TypeORMNotification))
        expect(await read(userUuid)).toEqual({ invites: true, messages: false, notifications: true })
        expect(await read(otherUuid)).toEqual({ invites: false, messages: false, notifications: false })
        throw new Error('rollback')
      }),
    ).rejects.toThrow('rollback')
    expect(await readCommitted(userUuid)).toEqual({ invites: false, messages: false, notifications: false })
  })

  it('routes through the master on a replicated source and releases its connection on errors', async () => {
    const runner = {
      query: jest.fn().mockResolvedValueOnce([{ invites: '0', messages: '1', notifications: '0' }]),
      release: jest.fn(),
    }
    const createQueryRunner = jest.fn().mockReturnValue(runner)
    const repository = {
      manager: { dataSource: { driver: { isReplicated: true }, createQueryRunner } },
    } as unknown as Repository<TypeORMNotification>
    const read = createSyncRecipientPresenceReader(repository)
    expect(await read(userUuid)).toEqual({ invites: false, messages: true, notifications: false })
    runner.query.mockRejectedValueOnce(new Error('primary unavailable'))
    await expect(read(userUuid)).rejects.toThrow('primary unavailable')
    expect(createQueryRunner.mock.calls).toEqual([['master'], ['master']])
    expect(runner.release).toHaveBeenCalledTimes(2)
  })

  it('delivers every recipient field on initial and incremental sync while the replica is empty', async () => {
    const primary = {
      query: jest.fn().mockResolvedValue([{ invites: 1, messages: 1, notifications: 1 }]),
      release: jest.fn(),
    }
    const createQueryRunner = jest.fn().mockReturnValue(primary)
    const repository = {
      manager: { dataSource: { driver: { isReplicated: true }, createQueryRunner } },
      createQueryBuilder: (alias: string, runner: unknown) => ({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: async () => (runner === primary ? [{ alias }] : []),
      }),
    }
    const notifications = repository as unknown as Repository<TypeORMNotification>
    const read = createSyncRecipientPresenceReader(notifications)
    expect(await read(userUuid)).toEqual({ invites: true, messages: true, notifications: true })
    const mapper = { toProjection: jest.fn(), toDomain: jest.fn().mockImplementation((record) => record.alias) }
    const inviteReader = new TypeORMSharedVaultInviteRepository(
      repository as unknown as Repository<TypeORMSharedVaultInvite>,
      mapper,
    )
    const messageReader = new TypeORMMessageRepository(repository as unknown as Repository<TypeORMMessage>, mapper)
    const notificationReader = new TypeORMNotificationRepository(notifications, mapper)
    const uuid = Uuid.create(userUuid).getValue()
    expect(await inviteReader.findByUserUuid(uuid)).toEqual(['shared_vault_invite'])
    expect(await messageReader.findByRecipientUuid(uuid)).toEqual(['message'])
    expect(await notificationReader.findByUserUuid(uuid)).toEqual(['notification'])
    expect(await inviteReader.findByUserUuidUpdatedAfter(uuid, 5)).toEqual(['shared_vault_invite'])
    expect(await messageReader.findByRecipientUuidUpdatedAfter(uuid, 5)).toEqual(['message'])
    expect(await notificationReader.findByUserUuidUpdatedAfter(uuid, 5)).toEqual(['notification'])
    expect(primary.release).toHaveBeenCalledTimes(7)
  })
})
