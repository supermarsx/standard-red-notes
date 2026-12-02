import { SQLItemRepository } from './SQLItemRepository'

describe('SQLItemRepository timestamp pagination', () => {
  const createRepository = () => {
    const queryBuilder = {
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
    }
    const ormRepository = {
      manager: { dataSource: { driver: { isReplicated: false }, options: { type: 'mysql' } } },
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    }
    const repository = new SQLItemRepository(ormRepository as never, {} as never, { error: jest.fn() } as never)

    return { repository, queryBuilder }
  }

  it('reads one extra raw row for continuation without fetching its payload or counting the full scope', async () => {
    const { repository, queryBuilder } = createRepository()
    const uuid = '11111111-1111-1111-1111-111111111111'
    const nextUuid = '22222222-2222-2222-2222-222222222222'
    queryBuilder.getRawMany
      .mockResolvedValueOnce([
        { uuid: 'invalid', contentSize: 1 },
        { uuid, contentSize: null },
        { uuid: nextUuid, contentSize: 7 },
      ])
      .mockResolvedValueOnce([{ uuid, contentSize: 4_000 }])

    const page = await repository.findContentSizePage({ userUuid: uuid, limit: 2 })

    expect(queryBuilder.take).toHaveBeenCalledWith(3)
    expect(queryBuilder.getRawMany).toHaveBeenCalledTimes(2)
    expect(queryBuilder.andWhere).toHaveBeenCalledWith('item.uuid IN (:...uuids)', { uuids: [uuid] })
    expect(page.hasMore).toBe(true)
    expect(page.descriptors.map((item) => item.props.uuid.value)).toEqual([uuid])
    expect(page.descriptors[0].props.contentSize).toBe(4_000)
  })

  it('finishes on an exactly full final page', async () => {
    const { repository, queryBuilder } = createRepository()
    const uuid = '11111111-1111-1111-1111-111111111111'
    queryBuilder.getRawMany.mockResolvedValue([{ uuid, contentSize: 1 }])

    const page = await repository.findContentSizePage({ userUuid: uuid, limit: 1 })

    expect(page.hasMore).toBe(false)
    expect(page.descriptors).toHaveLength(1)
    expect(queryBuilder.getRawMany).toHaveBeenCalledTimes(1)
  })

  it('orders equal timestamps by UUID and applies an exclusive composite keyset boundary', async () => {
    const { repository, queryBuilder } = createRepository()

    await repository.findContentSizeForComputingTransferLimit({
      userUuid: '00000000-0000-0000-0000-000000000000',
      lastSyncTime: 123,
      lastSyncUuid: '11111111-1111-1111-1111-111111111111',
      syncTimeComparison: '>',
      sortBy: 'updated_at_timestamp',
      sortOrder: 'ASC',
      limit: 150,
    })

    expect(queryBuilder.orderBy).toHaveBeenCalledWith('item.updated_at_timestamp', 'ASC')
    expect(queryBuilder.addOrderBy).toHaveBeenCalledWith('item.uuid', 'ASC')
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      '(item.updated_at_timestamp > :lastSyncTime OR ' +
        '(item.updated_at_timestamp = :lastSyncTime AND item.uuid > :lastSyncUuid))',
      {
        lastSyncTime: 123,
        lastSyncUuid: '11111111-1111-1111-1111-111111111111',
      },
    )
  })

  it('keeps the inclusive timestamp-only filter for a legacy cursor', async () => {
    const { repository, queryBuilder } = createRepository()

    await repository.findContentSizeForComputingTransferLimit({
      lastSyncTime: 123,
      syncTimeComparison: '>=',
      sortBy: 'updated_at_timestamp',
      sortOrder: 'ASC',
      limit: 150,
    })

    expect(queryBuilder.andWhere).toHaveBeenCalledWith('item.updated_at_timestamp >= :lastSyncTime', {
      lastSyncTime: 123,
    })
  })
})
