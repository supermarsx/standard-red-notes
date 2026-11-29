import { SettingName } from '@standardnotes/domain-core'
import { DataSource } from 'typeorm'

import { SettingPersistenceMapper } from '../../Mapping/Persistence/SettingPersistenceMapper'
import { TypeORMSetting } from './TypeORMSetting'
import { TypeORMSettingRepository } from './TypeORMSettingRepository'

it('fetches the latest requested settings for one user with a single statement', async () => {
  const db = new DataSource({
    type: 'better-sqlite3',
    database: ':memory:',
    entities: [TypeORMSetting],
    synchronize: true,
  })
  await db.initialize()
  try {
    const userUuid = '00000000-0000-4000-8000-000000000001'
    const otherUuid = '00000000-0000-4000-8000-000000000002'
    const orm = db.getRepository(TypeORMSetting)
    await orm.insert([
      { name: 'AI_ENABLED', value: 'true', userUuid, createdAt: 10, updatedAt: 10 },
      { name: 'AI_ENABLED', value: 'false', userUuid, createdAt: 15, updatedAt: 16 },
      { name: 'AI_ENABLED', value: 'true', userUuid: otherUuid, createdAt: 20, updatedAt: 20 },
      { name: 'LIVE_SYNC_ENABLED', value: 'false', userUuid, createdAt: 30, updatedAt: 30 },
      { name: 'UNRELATED', value: 'private', userUuid, createdAt: 40, updatedAt: 40 },
    ])
    const repo = new TypeORMSettingRepository(orm, new SettingPersistenceMapper())
    const acquire = jest.spyOn(db, 'createQueryRunner')
    const query = jest.spyOn(db.logger, 'logQuery')
    const rows = await repo.findLatestByNamesAndUserUuid(['AI_ENABLED', 'LIVE_SYNC_ENABLED', 'ABSENT'], userUuid)
    expect(query).toHaveBeenCalledTimes(1)
    expect(acquire).toHaveBeenCalledWith('master')
    expect(Object.fromEntries(rows.map(({ props }) => [props.name, props.value]))).toEqual({
      AI_ENABLED: 'false',
      LIVE_SYNC_ENABLED: 'false',
    })
    expect(await repo.findLatestByNamesAndUserUuid([], userUuid)).toEqual([])
    expect(query).toHaveBeenCalledTimes(1)
  } finally {
    await db.destroy()
  }
})

describe('TypeORMSettingRepository email backup reconciliation scans', () => {
  const createQueryBuilder = () => {
    const builder = {
      where: jest.fn(),
      orderBy: jest.fn(),
      take: jest.fn(),
      skip: jest.fn(),
      getCount: jest.fn().mockResolvedValue(2),
      getMany: jest.fn().mockResolvedValue([{ uuid: 'one' }, { uuid: 'two' }]),
    }
    for (const method of ['where', 'orderBy', 'take', 'skip'] as const) {
      builder[method].mockReturnValue(builder)
    }

    return builder
  }

  it('counts all delivery-state rows regardless of encrypted value', async () => {
    const builder = createQueryBuilder()
    const repository = new TypeORMSettingRepository(
      { createQueryBuilder: jest.fn().mockReturnValue(builder) } as never,
      {} as never,
    )

    await expect(
      repository.countAllByName(SettingName.create(SettingName.NAMES.EmailBackupDeliveryState).getValue()),
    ).resolves.toBe(2)
    expect(builder.where).toHaveBeenCalledWith('name = :name', { name: 'EMAIL_BACKUP_DELIVERY_STATE' })
  })

  it('pages all delivery-state rows deterministically and maps them to domain settings', async () => {
    const builder = createQueryBuilder()
    const mapper = { toDomain: jest.fn((value) => ({ mapped: value.uuid })) }
    const repository = new TypeORMSettingRepository(
      { createQueryBuilder: jest.fn().mockReturnValue(builder) } as never,
      mapper as never,
    )

    await expect(
      repository.findAllByName({
        name: SettingName.create(SettingName.NAMES.EmailBackupDeliveryState).getValue(),
        offset: 100,
        limit: 50,
      }),
    ).resolves.toEqual([{ mapped: 'one' }, { mapped: 'two' }])
    expect(builder.orderBy).toHaveBeenCalledWith('created_at', 'ASC')
    expect(builder.take).toHaveBeenCalledWith(50)
    expect(builder.skip).toHaveBeenCalledWith(100)
  })
})
