/* eslint-disable @typescript-eslint/no-explicit-any */
import { ContentType, Dates, Result, Timestamps, UniqueEntityId, Uuid } from '@standardrednotes/domain-core'
import { Timer } from '@standardrednotes/time'
import { ConflictType } from '@standardnotes/responses'
import { DataSource } from 'typeorm'
import { Logger } from 'winston'

import { Item } from '../../../Item/Item'
import { ItemHash } from '../../../Item/ItemHash'
import { ItemTransferCalculator } from '../../../Item/ItemTransferCalculator'
import { ItemSaveValidator } from '../../../Item/SaveValidator/ItemSaveValidator'
import { ContentFilter } from '../../../Item/SaveRule/ContentFilter'
import { ContentTypeFilter } from '../../../Item/SaveRule/ContentTypeFilter'
import { OwnershipFilter } from '../../../Item/SaveRule/OwnershipFilter'
import { SharedVaultFilter } from '../../../Item/SaveRule/SharedVaultFilter'
import { TimeDifferenceFilter } from '../../../Item/SaveRule/TimeDifferenceFilter'
import { SharedVaultAssociation } from '../../../SharedVault/SharedVaultAssociation'
import { AuthorizeCollaborationAccess } from '../AuthorizeCollaborationAccess/AuthorizeCollaborationAccess'
import { DetermineSharedVaultOperationOnItem } from '../../SharedVaults/DetermineSharedVaultOperationOnItem/DetermineSharedVaultOperationOnItem'
import { SQLItem } from '../../../../Infra/TypeORM/SQLItem'
import { inSyncingTransaction } from '../../../../Infra/TypeORM/InSyncingTransaction'
import { TypeORMSharedVaultRepository } from '../../../../Infra/TypeORM/TypeORMSharedVaultRepository'
import { TypeORMSharedVaultUserRepository } from '../../../../Infra/TypeORM/TypeORMSharedVaultUserRepository'
import { TypeORMSharedVault } from '../../../../Infra/TypeORM/TypeORMSharedVault'
import { TypeORMSharedVaultUser } from '../../../../Infra/TypeORM/TypeORMSharedVaultUser'
import { SQLItemRepository } from '../../../../Infra/TypeORM/SQLItemRepository'
import { SQLItemPersistenceMapper } from '../../../../Mapping/Persistence/SQLItemPersistenceMapper'
import { ItemHttpMapper } from '../../../../Mapping/Http/ItemHttpMapper'
import { SharedVaultUserPersistenceMapper } from '../../../../Mapping/Persistence/SharedVaultUserPersistenceMapper'
import { GetItem } from '../GetItem/GetItem'
import { DEFAULT_SYNC_PAGE_BYTES, GetItems } from '../GetItems/GetItems'
import { SaveItems } from '../SaveItems/SaveItems'
import { SaveNewItem } from '../SaveNewItem/SaveNewItem'
import { UpdateExistingItem } from '../UpdateExistingItem/UpdateExistingItem'
import { SyncItems } from './SyncItems'
import { SyncItemsDTO } from './SyncItemsDTO'
import { SyncItemsResponse } from './SyncItemsResponse'
import { encodeSyncToken } from '../SyncToken'

/**
 * Standard Red Notes (t99) — the sync-horizon harness and its three defects.
 *
 * A REAL sync stack (real GetItems, real SaveItems, real SaveNewItem /
 * UpdateExistingItem, real SQLItemRepository) over a real SQLite database, so
 * the response token can be checked against what the rows actually say. The
 * 949-test unit suite is green over the token defect precisely because every
 * one of its repositories is a stub: nothing in it can observe a write that
 * lands between the retrieval snapshot and the end of the save loop.
 *
 * Every assertion here also reads the rows back raw, bypassing every mapper,
 * because the failure mode under investigation is "the row is present with
 * deleted = 0 and the server still tells the client it has it".
 */

const USER_A = '00000000-0000-0000-0000-00000000000a'
const USER_B = '00000000-0000-0000-0000-00000000000b'
const SESSION_A = '00000000-0000-0000-0000-0000000000a1'
const SESSION_PEER = '00000000-0000-0000-0000-0000000000a2'
const VAULT_V = '00000000-0000-0000-0000-0000000000f1'

type Harness = {
  dataSource: DataSource
  repository: SQLItemRepository
  syncItems: SyncItems
  timer: Timer
  /** Runs before each item of the save loop; index is 0-based. */
  onSaveLoopItem?: (index: number) => Promise<void>
  /** Runs inside SaveItems before it stamps its own request clock. */
  onBeforeSaveLoop?: () => Promise<void>
  /** Runs immediately after the retrieval's first read of rows returns. */
  onAfterFirstRowRead?: () => Promise<void>
  destroy: () => Promise<void>
}

const makeLogger = () => ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }) as unknown as Logger

const buildHarness = async (options?: {
  vaultUuidsForUser?: string[]
  realMemberships?: boolean
}): Promise<Harness> => {
  const dataSource = new DataSource({
    type: 'better-sqlite3',
    database: ':memory:',
    entities: [SQLItem, TypeORMSharedVaultUser, TypeORMSharedVault],
    synchronize: true,
  })
  await dataSource.initialize()

  const timer = new Timer()
  const log = makeLogger()
  const repository = new SQLItemRepository(dataSource.getRepository(SQLItem), new SQLItemPersistenceMapper(), log)

  const sharedVaultUsers = (options?.vaultUuidsForUser ?? []).map((vaultUuid) => ({
    props: { sharedVaultUuid: Uuid.create(vaultUuid).getValue() },
  }))
  for (const membership of sharedVaultUsers) {
    await dataSource.getRepository(TypeORMSharedVaultUser).insert({
      userUuid: USER_A,
      sharedVaultUuid: membership.props.sharedVaultUuid.value,
      permission: 'write',
      createdAtTimestamp: 1,
      updatedAtTimestamp: 1,
    })
  }
  const sharedVaultUserRepository = options?.realMemberships
    ? new TypeORMSharedVaultUserRepository(
        dataSource.getRepository(TypeORMSharedVaultUser),
        new SharedVaultUserPersistenceMapper(),
      )
    : ({
        findByUserUuid: jest.fn().mockResolvedValue(sharedVaultUsers),
        findByUserUuidAndSharedVaultUuid: jest.fn().mockResolvedValue(null),
      } as any)

  // Wrap the retrieval's FIRST read of rows so a test can commit a peer write in
  // the sliver between that read and the horizon capture. If the horizon were
  // taken after the read instead of before it, that write would sit below the
  // horizon while being absent from the response — the original defect, smaller.
  const instrumentedRepository = Object.create(repository) as SQLItemRepository
  instrumentedRepository.findContentSizePage = async (query) => {
    const page = await repository.findContentSizePage(query)
    if (harness.onAfterFirstRowRead) {
      await harness.onAfterFirstRowRead()
    }

    return page
  }

  const getItems = new GetItems(
    instrumentedRepository,
    sharedVaultUserRepository,
    DEFAULT_SYNC_PAGE_BYTES,
    new ItemTransferCalculator(log),
    timer,
    150,
  )

  const harness: Harness = {
    dataSource,
    repository,
    timer,
    syncItems: undefined as unknown as SyncItems,
    destroy: async () => {
      await dataSource.destroy()
    },
  }

  const domainEventPublisher = { publish: jest.fn() } as any
  const domainEventFactory = {
    createItemsChangedOnServerEvent: jest
      .fn()
      .mockReturnValue({ type: 'ITEMS_CHANGED_ON_SERVER', createdAt: new Date(), meta: {}, payload: {} }),
    createItemRevisionCreationRequested: jest.fn().mockReturnValue({}),
    createItemDumpedEvent: jest.fn().mockReturnValue({}),
    createUserNotificationEvent: jest.fn().mockReturnValue({}),
    createWebSocketMessageRequestedEvent: jest.fn().mockReturnValue({}),
  } as any
  const metricsStore = { storeMetric: jest.fn() } as any

  const saveNewItem = new SaveNewItem(repository, timer, domainEventPublisher, domainEventFactory, metricsStore, log)
  const updateExistingItem = new UpdateExistingItem(
    repository,
    timer,
    domainEventPublisher,
    domainEventFactory,
    1,
    1,
    { execute: jest.fn().mockResolvedValue(Result.ok(null)) } as any,
    { execute: jest.fn().mockResolvedValue(Result.ok(undefined)) } as any,
    { execute: jest.fn().mockResolvedValue(Result.ok(undefined)) } as any,
    metricsStore,
    log,
  )

  // The save loop runs item-by-item; this wrapper lets a test land a peer
  // device's commit in the middle of it, which is exactly the window the
  // response token overshoots.
  let saveLoopIndex = 0
  const hook = {
    execute: async (dto: any) => {
      const index = saveLoopIndex++
      if (harness.onSaveLoopItem) {
        await harness.onSaveLoopItem(index)
      }

      return dto.existingItem !== undefined ? updateExistingItem.execute(dto) : saveNewItem.execute(dto)
    },
  }

  const saveItems = new SaveItems(
    new ItemSaveValidator([
      new OwnershipFilter(),
      ...(options?.realMemberships
        ? [new SharedVaultFilter(new DetermineSharedVaultOperationOnItem(), sharedVaultUserRepository)]
        : []),
      new TimeDifferenceFilter(timer),
      new ContentTypeFilter(),
      new ContentFilter(),
    ]),
    repository,
    timer,
    hook as unknown as SaveNewItem,
    hook as unknown as UpdateExistingItem,
    { execute: jest.fn().mockResolvedValue(Result.ok(undefined)) } as any,
    { execute: jest.fn().mockResolvedValue(Result.ok(undefined)) } as any,
    domainEventFactory,
    {
      execute: async () => {
        if (harness.onBeforeSaveLoop) {
          await harness.onBeforeSaveLoop()
        }

        return Result.ok(undefined)
      },
    } as any,
    { toProjection: jest.fn().mockReturnValue({}) } as any,
    false,
    50,
    200 * 1024,
    log,
  )

  harness.syncItems = new SyncItems(
    repository,
    getItems,
    saveItems,
    { execute: jest.fn().mockResolvedValue(Result.ok({ sharedVaults: [] })) } as any,
    { execute: jest.fn().mockResolvedValue(Result.ok([])) } as any,
    { execute: jest.fn().mockResolvedValue(Result.ok([])) } as any,
    { execute: jest.fn().mockResolvedValue(Result.ok([])) } as any,
    async () => ({ invites: true, messages: true, notifications: true }),
    log,
  )

  return harness
}

const seedItem = async (
  harness: Harness,
  uuid: string,
  userUuid: string,
  updatedAtTimestamp: number,
  overrides?: { sharedVaultUuid?: string; content?: string; updatedWithSession?: string | null },
): Promise<void> => {
  const item = Item.create(
    {
      duplicateOf: null,
      itemsKeyId: 'items-key',
      content: overrides?.content ?? 'seeded',
      contentType: ContentType.create(ContentType.TYPES.Note).getValue(),
      encItemKey: 'enc-key',
      authHash: null,
      userUuid: Uuid.create(userUuid).getValue(),
      deleted: false,
      updatedWithSession: overrides?.updatedWithSession ? Uuid.create(overrides.updatedWithSession).getValue() : null,
      sharedVaultAssociation: overrides?.sharedVaultUuid
        ? SharedVaultAssociation.create({
            lastEditedBy: Uuid.create(userUuid).getValue(),
            sharedVaultUuid: Uuid.create(overrides.sharedVaultUuid).getValue(),
          }).getValue()
        : undefined,
      dates: Dates.create(new Date(1), new Date(Math.floor(updatedAtTimestamp / 1000))).getValue(),
      timestamps: Timestamps.create(1_000, updatedAtTimestamp).getValue(),
    } as any,
    new UniqueEntityId(uuid),
  ).getValue()

  await harness.repository.insert(item)
}

/** A client-side save of `uuid` with fresh content, as the app would send it. */
const itemHashFor = (uuid: string, userUuid: string, content: string, updatedAtTimestamp: number): ItemHash =>
  ItemHash.create({
    uuid,
    content,
    updated_at_timestamp: updatedAtTimestamp,
    content_type: ContentType.TYPES.Note,
    enc_item_key: 'enc-key',
    items_key_id: 'items-key',
    user_uuid: userUuid,
    duplicate_of: null,
    key_system_identifier: null,
    shared_vault_uuid: null,
    deleted: false,
  } as any).getValue()

const syncDto = (overrides: Partial<SyncItemsDTO>): SyncItemsDTO => ({
  userUuid: USER_A,
  itemHashes: [],
  computeIntegrityHash: false,
  apiVersion: '20200115',
  snjsVersion: '2.200.0',
  readOnlyAccess: false,
  sessionUuid: SESSION_A,
  isFreeUser: false,
  hasContentLimit: true,
  liveSyncEnabled: false,
  ...overrides,
})

/** The microsecond position a v2 sync token encodes. */
const tokenMicros = (token: string): number => {
  const parts = Buffer.from(token, 'base64').toString('utf-8').split(':')

  return Math.round(Number(parts[1]) * 1_000_000)
}

const v3Cursor = (micros: number, uuid: string): string =>
  Buffer.from(`3:${micros}:${uuid}`, 'utf-8').toString('base64')

const v2Token = (micros: number): string => Buffer.from(`2:${micros / 1_000_000}`, 'utf-8').toString('base64')

/** Raw rows, straight out of the database, bypassing every mapper. */
const rawRows = async (harness: Harness, userUuid?: string): Promise<any[]> => {
  const where = userUuid ? ` WHERE user_uuid = '${userUuid}'` : ''

  return harness.dataSource.query(
    `SELECT uuid, user_uuid, deleted, updated_at_timestamp, updated_with_session, shared_vault_uuid FROM items${where} ORDER BY updated_at_timestamp ASC`,
  )
}

/**
 * Follow a sync token to exhaustion: keep paging on cursorToken until the
 * server stops handing one out, and return every uuid delivered along the way.
 * Pagination is NOT an escape hatch for this defect and this proves it.
 */
const pullToExhaustion = async (
  harness: Harness,
  syncToken: string,
  extra?: Partial<SyncItemsDTO>,
): Promise<{ uuids: string[]; sawCursor: boolean; lastResponse: SyncItemsResponse }> => {
  const uuids: string[] = []
  let cursorToken: string | undefined = undefined
  let sawCursor = false
  let lastResponse: SyncItemsResponse | undefined = undefined

  for (let page = 0; page < 50; page++) {
    const result = await harness.syncItems.execute(syncDto({ syncToken, cursorToken, ...extra }))
    if (result.isFailed()) {
      throw new Error(`pull failed: ${result.getError()}`)
    }
    lastResponse = result.getValue()
    uuids.push(...lastResponse.retrievedItems.map((item) => item.id.toString()))
    cursorToken = lastResponse.cursorToken
    if (cursorToken === undefined) {
      break
    }
    sawCursor = true
  }

  return { uuids, sawCursor, lastResponse: lastResponse as SyncItemsResponse }
}

describe('MCP vault isolation on the SQL sync path', () => {
  const key = '10000000-0000-4000-8000-000000000001'
  const otherKey = '10000000-0000-4000-8000-000000000002'
  const vault = { vaultUuid: '10000000-0000-4000-8000-000000000003', vaultSystemIdentifier: key }
  const ids = Array.from({ length: 7 }, (_, i) => `20000000-0000-4000-8000-00000000000${i}`)
  let harness: Harness
  const run = (input: Partial<SyncItemsDTO> = {}) => harness.syncItems.execute(syncDto({ mcpVault: vault, ...input }))
  const write = (uuid: string, changes: Partial<ItemHash['props']> = {}) =>
    ItemHash.create({
      ...itemHashFor(uuid, USER_A, 'changed', 1_000_000).props,
      key_system_identifier: key,
      ...changes,
    }).getValue()

  beforeEach(async () => {
    harness = await buildHarness({ vaultUuidsForUser: [VAULT_V], realMemberships: true })
    for (const [index, system] of [key, otherKey, null, key, key, key].entries()) {
      await seedItem(
        harness,
        ids[index],
        index === 4 ? USER_B : USER_A,
        1_000_000 + index,
        index === 3 ? { sharedVaultUuid: VAULT_V } : undefined,
      )
      await harness.dataSource.query('UPDATE items SET key_system_identifier = ? WHERE uuid = ?', [system, ids[index]])
    }
  })
  afterEach(async () => harness.destroy())

  it('scopes every page, including first sync, without leaking shared or foreign rows under the same key', async () => {
    const first = (await run({ limit: 1 })).getValue()
    expect(first.retrievedItems.map((item) => item.id.toString())).toEqual([ids[0]])
    expect(first.cursorToken).toBeDefined()
    expect(first).toMatchObject({ sharedVaults: [], sharedVaultInvites: [], notifications: [], messages: [] })
    const last = (await run({ limit: 1, cursorToken: first.cursorToken })).getValue()
    expect(last.retrievedItems.map((item) => item.id.toString())).toEqual([ids[5]])
    expect(last.cursorToken).toBeUndefined()
    expect((await run({ sharedVaultUuids: [VAULT_V] })).isFailed()).toBe(true)
  })

  it('rejects a cursor from another key system and keeps vault sync positions scoped', async () => {
    const first = (await run({ limit: 1 })).getValue()
    const mcpVault = { ...vault, vaultSystemIdentifier: otherKey }
    expect((await run({ mcpVault, cursorToken: first.cursorToken })).isFailed()).toBe(true)
    expect((await run({ mcpVault, syncToken: first.syncToken })).isFailed()).toBe(true)
    expect((await run({ syncToken: first.syncToken })).isFailed()).toBe(false)
  })

  it('saves private notes and refuses an explicitly read-only session', async () => {
    const itemHashes = [write(ids[0]), write(ids[6])]
    expect((await run({ readOnlyAccess: true, itemHashes })).isFailed()).toBe(true)
    const result = (await run({ itemHashes })).getValue()
    expect(result.conflicts).toEqual([])
    expect(result.savedItems.map((item) => item.id.toString())).toEqual([ids[0], ids[6]])
    expect(
      await harness.dataSource.query(
        'SELECT content, key_system_identifier, shared_vault_uuid FROM items WHERE uuid = ?',
        [ids[6]],
      ),
    ).toEqual([{ content: 'changed', key_system_identifier: key, shared_vault_uuid: null }])
  })

  it.each([1, 2, 3, 4])(
    'rejects a forged destination or delete for existing row %i before saving any of the batch',
    async (index) => {
      for (const deleted of [false, true]) {
        const result = await run({ itemHashes: [write(ids[6]), write(ids[index], { deleted })] })
        expect(result.isFailed()).toBe(true)
        expect(result.getError()).toBe('Vault access denied')
      }
      expect(
        await harness.dataSource.query('SELECT content, deleted FROM items WHERE uuid IN (?, ?)', [ids[6], ids[index]]),
      ).toEqual([{ content: 'seeded', deleted: 0 }])
    },
  )

  it('refuses to overwrite or delete a stored tag disguised as a note', async () => {
    await harness.dataSource.query('UPDATE items SET content_type = ? WHERE uuid = ?', ['Tag', ids[0]])
    for (const deleted of [false, true]) {
      expect((await run({ itemHashes: [write(ids[0], { deleted })] })).isFailed()).toBe(true)
    }
  })

  it.each([
    { shared_vault_uuid: VAULT_V },
    { key_system_identifier: null },
    { key_system_identifier: otherKey },
    { content_type: 'SN|ItemsKey' },
    { content_type: 'Tag' },
  ])('rejects out-of-scope creates and moves %#', async (changes) => {
    for (const uuid of [ids[0], ids[6]]) {
      expect((await run({ itemHashes: [write(uuid, changes)] })).isFailed()).toBe(true)
    }
  })

  it.each(['admin', 'write', 'read'])(
    'allows only shared reads for a current %s member and denies a removed creator',
    async (permission) => {
      const mcpVault = { ...vault, sharedVaultUuid: VAULT_V }
      await harness.dataSource.query('UPDATE shared_vault_users SET permission = ?', [permission])
      const allowed = await run({ mcpVault, readOnlyAccess: true })
      expect(allowed.getValue().retrievedItems.map((item) => item.id.toString())).toEqual([ids[3]])
      const itemHashes = [write(ids[3], { shared_vault_uuid: VAULT_V })]
      expect((await run({ mcpVault, itemHashes })).isFailed()).toBe(true)
      await harness.dataSource.query('DELETE FROM shared_vault_users')
      expect((await run({ mcpVault, readOnlyAccess: true })).isFailed()).toBe(true)
    },
  )
})

describe('account sync transfer budget', () => {
  const ids = Array.from({ length: 5 }, (_, i) => `00000000-0000-0000-0000-${String(i + 1).padStart(12, '0')}`)
  let harness: Harness
  beforeEach(async () => {
    harness = await buildHarness()
  })
  afterEach(async () => {
    await harness.destroy()
  })

  it('pages the actual JSON byte count at tied timestamps and delivers an indivisible oversized item alone', async () => {
    const contents = ['é'.repeat(70_000), '"'.repeat(70_000), 'x'.repeat(300_000), 'short', 'final']
    for (const [index, content] of contents.entries()) {
      await seedItem(harness, ids[index], USER_A, 1_000, { content })
    }
    // Both old rows with unknown sizes and stale, too-small size estimates exist on real accounts.
    await harness.dataSource.query('UPDATE items SET content_size = 1')
    await harness.dataSource.query('UPDATE items SET content_size = NULL WHERE uuid = ?', [ids[0]])
    const descriptors = await harness.repository.findContentSizePage({ userUuid: USER_A, uuids: [ids[0]], limit: 1 })
    expect(descriptors.descriptors[0].props.contentSize).toBe(
      Buffer.byteLength(contents[0]) + Buffer.byteLength('enc-key'),
    )
    const mapper = new ItemHttpMapper(harness.timer)
    let cursorToken: string | undefined
    for (const indexes of [[0], [1], [2], [3, 4]]) {
      const page = (await harness.syncItems.execute(syncDto({ syncToken: v2Token(0), cursorToken }))).getValue()
      expect(page.retrievedItems.map((item) => item.id.toString())).toEqual(indexes.map((i) => ids[i]))
      const bytes = Buffer.byteLength(JSON.stringify(page.retrievedItems.map((item) => mapper.toProjection(item))))
      if (indexes[0] === 2) {
        expect(bytes).toBeGreaterThan(DEFAULT_SYNC_PAGE_BYTES)
      } else {
        expect(bytes).toBeLessThanOrEqual(DEFAULT_SYNC_PAGE_BYTES)
      }
      const last = indexes[indexes.length - 1]
      cursorToken = page.cursorToken
      expect(cursorToken).toBe(last === ids.length - 1 ? undefined : v3Cursor(1_000, ids[last]))
    }
  })

  it('uses the descriptor order and original timestamp when a row grows and reorders before hydration', async () => {
    for (const [index, uuid] of ids.slice(0, 3).entries()) {
      await seedItem(harness, uuid, USER_A, 1_000 + index, { content: 'small' })
    }
    harness.onAfterFirstRowRead = async () => {
      harness.onAfterFirstRowRead = undefined
      await harness.dataSource.query('UPDATE items SET content = ?, updated_at_timestamp = ? WHERE uuid = ?', [
        'x'.repeat(DEFAULT_SYNC_PAGE_BYTES),
        2_000,
        ids[0],
      ])
    }
    const page = (await harness.syncItems.execute(syncDto({ syncToken: v2Token(0) }))).getValue()
    expect(page.retrievedItems.map((item) => item.id.toString())).toEqual([ids[0]])
    expect(page.cursorToken).toBe(v3Cursor(1_000, ids[0]))
    const next = (
      await harness.syncItems.execute(syncDto({ syncToken: page.syncToken, cursorToken: page.cursorToken }))
    ).getValue()
    expect(next.retrievedItems.map((item) => item.id.toString())).toEqual([ids[1], ids[2]])
    expect(next.cursorToken).toBe(v3Cursor(1_002, ids[2]))
    const last = (
      await harness.syncItems.execute(syncDto({ syncToken: next.syncToken, cursorToken: next.cursorToken }))
    ).getValue()
    expect(last.retrievedItems.map((item) => item.id.toString())).toEqual([ids[0]])
    expect(last.cursorToken).toBeUndefined()
  })

  it('returns every save and conflict even when their corresponding retrieval is on a later page', async () => {
    const content = 'x'.repeat(150_000)
    await seedItem(harness, ids[0], USER_A, 1_000, { content })
    await seedItem(harness, ids[1], USER_A, 2_000, { content })
    const page = (
      await harness.syncItems.execute(
        syncDto({
          syncToken: v2Token(0),
          itemHashes: [itemHashFor(ids[1], USER_A, 'outdated edit', 1_000), itemHashFor(ids[2], USER_A, 'new note', 0)],
        }),
      )
    ).getValue()
    expect(page.retrievedItems.map((item) => item.id.toString())).toEqual([ids[0]])
    expect(page.cursorToken).toBe(v3Cursor(1_000, ids[0]))
    expect(page.savedItems.map((item) => item.id.toString())).toEqual([ids[2]])
    expect(page.conflicts).toHaveLength(1)
    expect(page.conflicts[0].serverItem?.id.toString()).toBe(ids[1])
    expect(page.conflicts[0].serverItem?.props.content).toBe(content)
  })

  it('keeps the initial decryption-key supplement even when a filtered page is already full', async () => {
    await seedItem(harness, ids[0], USER_A, 1_000, { content: 'x'.repeat(DEFAULT_SYNC_PAGE_BYTES) })
    await seedItem(harness, ids[1], USER_A, 2_000, { content: 'items-key' })
    await harness.dataSource.query('UPDATE items SET content_type = ? WHERE uuid = ?', [
      ContentType.TYPES.ItemsKey,
      ids[1],
    ])
    const page = (await harness.syncItems.execute(syncDto({ contentType: ContentType.TYPES.Note }))).getValue()
    expect(page.retrievedItems.map((item) => item.id.toString())).toEqual([ids[1], ids[0]])
    expect(page.cursorToken).toBeUndefined()
  })
})

describe('t99 defect 1 — the response token comes from the SAVE half, the items from the GET half', () => {
  const TRIALS = 10

  /**
   * One trial: the client holds `syncToken`, saves `batchSize` of its own
   * items, and a PEER DEVICE commits one brand-new item in the middle of that
   * save loop. Returns whether the peer's item is ever delivered when the
   * response token is followed to exhaustion.
   */
  const runTrial = async (
    batchSize: number,
    trial: number,
  ): Promise<{ delivered: boolean; overshootMicros: number; peerUuid: string; rowsPresent: boolean }> => {
    const harness = await buildHarness()
    try {
      const ownUuids: string[] = []
      for (let i = 0; i < Math.max(batchSize, 1); i++) {
        const uuid = `00000000-0000-0000-0000-${(100 + i).toString().padStart(12, '0')}`
        ownUuids.push(uuid)
        await seedItem(harness, uuid, USER_A, 1_000_000 + i)
      }

      const first = await harness.syncItems.execute(syncDto({}))
      const baseToken = first.getValue().syncToken

      const peerUuid = `00000000-0000-0000-0000-${(900 + trial).toString().padStart(12, '0')}`
      let peerCommittedAt = 0
      const commitPeerWrite = async () => {
        if (peerCommittedAt !== 0) {
          return
        }
        peerCommittedAt = harness.timer.getTimestampInMicroseconds()
        await seedItem(harness, peerUuid, USER_A, peerCommittedAt, {
          content: 'written by the other device',
          updatedWithSession: SESSION_PEER,
        })
      }

      if (batchSize === 0) {
        harness.onBeforeSaveLoop = commitPeerWrite
      } else {
        const landAt = Math.floor(batchSize / 2)
        harness.onSaveLoopItem = async (index) => {
          if (index === landAt) {
            await commitPeerWrite()
          }
        }
      }

      const itemHashes = ownUuids
        .slice(0, batchSize)
        .map((uuid, index) => itemHashFor(uuid, USER_A, `rewritten-${trial}`, 1_000_000 + index))

      const saving = await harness.syncItems.execute(syncDto({ syncToken: baseToken, itemHashes }))
      expect(saving.isFailed()).toBe(false)
      const response = saving.getValue()
      expect(response.savedItems).toHaveLength(batchSize)

      const returnedToken = tokenMicros(response.syncToken)
      const overshootMicros = returnedToken - peerCommittedAt

      // The peer's item was not in this response (it was committed after the
      // retrieval snapshot), so the ONLY way the client can ever see it is the
      // next pull with the token this response handed back.
      expect(response.retrievedItems.map((item) => item.id.toString())).not.toContain(peerUuid)

      const next = await pullToExhaustion(harness, response.syncToken)
      expect(next.sawCursor).toBe(false)

      const rows = await rawRows(harness, USER_A)
      const peerRow = rows.find((row) => row.uuid === peerUuid)

      return {
        delivered: next.uuids.includes(peerUuid),
        overshootMicros,
        peerUuid,
        rowsPresent: peerRow !== undefined && peerRow.deleted === 0,
      }
    } finally {
      await harness.destroy()
    }
  }

  for (const batchSize of [0, 1, 3, 10, 25]) {
    it(`delivers a concurrent write with a client batch of ${batchSize} items`, async () => {
      let lost = 0
      let maxOvershoot = Number.NEGATIVE_INFINITY
      let minOvershoot = Number.POSITIVE_INFINITY

      for (let trial = 0; trial < TRIALS; trial++) {
        const outcome = await runTrial(batchSize, trial)
        // Nothing is ever deleted server-side; the row is present either way.
        expect(outcome.rowsPresent).toBe(true)
        if (!outcome.delivered) {
          lost++
        }
        maxOvershoot = Math.max(maxOvershoot, outcome.overshootMicros)
        minOvershoot = Math.min(minOvershoot, outcome.overshootMicros)
      }

      // eslint-disable-next-line no-console
      console.log(`[t99 d1] batch=${batchSize} lost=${lost}/${TRIALS} overshoot=${minOvershoot}..${maxOvershoot}us`)

      expect(lost).toBe(0)
    })
  }
})

describe('t99 defect 2 — a well-formed cursor for an impossible position', () => {
  it('rejects a cursor issued for another account instead of answering an empty success', async () => {
    const harness = await buildHarness()
    try {
      await seedItem(harness, '00000000-0000-0000-0000-000000000001', USER_A, 1_000_000)
      await seedItem(harness, '00000000-0000-0000-0000-000000000002', USER_A, 1_000_001)
      await seedItem(harness, '00000000-0000-0000-0000-0000000000b1', USER_B, 9_000_000)

      // Account B's real position, replayed verbatim on account A.
      const foreignCursor = v3Cursor(9_000_000, '00000000-0000-0000-0000-0000000000b1')

      const result = await harness.syncItems.execute(syncDto({ cursorToken: foreignCursor }))

      const rows = await rawRows(harness)
      expect(rows.filter((row) => row.user_uuid === USER_A)).toHaveLength(2)
      expect(rows.every((row) => row.deleted === 0)).toBe(true)

      expect(result.isFailed()).toBe(true)
      expect(result.getError()).toMatch(/cursor/i)
    } finally {
      await harness.destroy()
    }
  })

  it('rejects a position beyond the server clock instead of answering an empty success', async () => {
    const harness = await buildHarness()
    try {
      await seedItem(harness, '00000000-0000-0000-0000-000000000001', USER_A, 1_000_000)
      const oneYearAhead = harness.timer.getTimestampInMicroseconds() + 365 * 24 * 3600 * 1_000_000

      const cursorResult = await harness.syncItems.execute(
        syncDto({ cursorToken: v3Cursor(oneYearAhead, '00000000-0000-0000-0000-000000000001') }),
      )
      expect(cursorResult.isFailed()).toBe(true)

      const tokenResult = await harness.syncItems.execute(syncDto({ syncToken: v2Token(oneYearAhead) }))
      expect(tokenResult.isFailed()).toBe(true)

      const rows = await rawRows(harness, USER_A)
      expect(rows).toHaveLength(1)
      expect(rows[0].deleted).toBe(0)
    } finally {
      await harness.destroy()
    }
  })

  it('still honours a cursor that names a row this account can see', async () => {
    const harness = await buildHarness({ vaultUuidsForUser: [VAULT_V] })
    try {
      await seedItem(harness, '00000000-0000-0000-0000-000000000001', USER_A, 1_000_000)
      await seedItem(harness, '00000000-0000-0000-0000-000000000002', USER_A, 2_000_000)
      // A vault row owned by SOMEONE ELSE but visible to A through the vault:
      // a page can legitimately end on it, so its cursor must be honoured.
      await seedItem(harness, '00000000-0000-0000-0000-000000000003', USER_B, 1_500_000, {
        sharedVaultUuid: VAULT_V,
      })

      const own = await harness.syncItems.execute(
        syncDto({ cursorToken: v3Cursor(1_000_000, '00000000-0000-0000-0000-000000000001') }),
      )
      expect(own.isFailed()).toBe(false)
      expect(own.getValue().retrievedItems.map((item) => item.id.toString())).toEqual([
        '00000000-0000-0000-0000-000000000003',
        '00000000-0000-0000-0000-000000000002',
      ])

      const viaVault = await harness.syncItems.execute(
        syncDto({ cursorToken: v3Cursor(1_500_000, '00000000-0000-0000-0000-000000000003') }),
      )
      expect(viaVault.isFailed()).toBe(false)
      expect(viaVault.getValue().retrievedItems.map((item) => item.id.toString())).toEqual([
        '00000000-0000-0000-0000-000000000002',
      ])
    } finally {
      await harness.destroy()
    }
  })

  it('still rejects a malformed token with a failure, not an empty success', async () => {
    const harness = await buildHarness()
    try {
      await seedItem(harness, '00000000-0000-0000-0000-000000000001', USER_A, 1_000_000)

      for (const token of ['not-base64-at-all', Buffer.from('9:1', 'utf-8').toString('base64')]) {
        const result = await harness.syncItems.execute(syncDto({ syncToken: token }))
        expect(result.isFailed()).toBe(true)
      }
    } finally {
      await harness.destroy()
    }
  })
})

describe('t99 defect 3 — a vault-exclusive sync must not hand back a global token', () => {
  it('does not let a vault-scoped position be replayed as a global one', async () => {
    const harness = await buildHarness({ vaultUuidsForUser: [VAULT_V] })
    try {
      for (let i = 0; i < 8; i++) {
        await seedItem(
          harness,
          `00000000-0000-0000-0000-${(200 + i).toString().padStart(12, '0')}`,
          USER_A,
          1_000_000 + i,
        )
      }
      await seedItem(harness, '00000000-0000-0000-0000-000000000300', USER_A, 1_500_000, {
        sharedVaultUuid: VAULT_V,
      })

      const vaultOnly = await harness.syncItems.execute(syncDto({ sharedVaultUuids: [VAULT_V] }))
      expect(vaultOnly.isFailed()).toBe(false)
      const vaultResponse = vaultOnly.getValue()
      expect(vaultResponse.retrievedItems.map((item) => item.id.toString())).toEqual([
        '00000000-0000-0000-0000-000000000300',
      ])

      const rows = await rawRows(harness, USER_A)
      expect(rows).toHaveLength(9)
      expect(rows.every((row) => row.deleted === 0)).toBe(true)

      // Presenting the vault-exclusive sync's token on a NORMAL sync must not
      // report "you are fully caught up" for an account that owns 9 items.
      const replayed = await harness.syncItems.execute(syncDto({ syncToken: vaultResponse.syncToken }))
      if (replayed.isFailed()) {
        expect(replayed.getError()).toMatch(/scope/i)
      } else {
        expect(replayed.getValue().retrievedItems).toHaveLength(9)
      }
    } finally {
      await harness.destroy()
    }
  })

  it('keeps a vault-exclusive token usable for the same vault scope', async () => {
    const harness = await buildHarness({ vaultUuidsForUser: [VAULT_V] })
    try {
      await seedItem(harness, '00000000-0000-0000-0000-000000000300', USER_A, 1_500_000, {
        sharedVaultUuid: VAULT_V,
      })

      const first = await harness.syncItems.execute(syncDto({ sharedVaultUuids: [VAULT_V] }))
      const token = first.getValue().syncToken

      await seedItem(harness, '00000000-0000-0000-0000-000000000301', USER_A, Date.now() * 1000 + 5_000_000, {
        sharedVaultUuid: VAULT_V,
      })

      const second = await harness.syncItems.execute(syncDto({ syncToken: token, sharedVaultUuids: [VAULT_V] }))
      expect(second.isFailed()).toBe(false)
      expect(second.getValue().retrievedItems.map((item) => item.id.toString())).toEqual([
        '00000000-0000-0000-0000-000000000301',
      ])
    } finally {
      await harness.destroy()
    }
  })

  it('accepts a global token on a vault-exclusive sync, which can only over-deliver', async () => {
    const harness = await buildHarness({ vaultUuidsForUser: [VAULT_V] })
    try {
      await seedItem(harness, '00000000-0000-0000-0000-000000000200', USER_A, 1_000_000)
      await seedItem(harness, '00000000-0000-0000-0000-000000000300', USER_A, 1_500_000, {
        sharedVaultUuid: VAULT_V,
      })

      const global = await harness.syncItems.execute(syncDto({}))
      const globalToken = global.getValue().syncToken

      const vaultScoped = await harness.syncItems.execute(
        syncDto({ syncToken: globalToken, sharedVaultUuids: [VAULT_V] }),
      )
      expect(vaultScoped.isFailed()).toBe(false)
      expect(vaultScoped.getValue().retrievedItems).toHaveLength(0)
    } finally {
      await harness.destroy()
    }
  })
})

describe('t99 defect 1 — the own-write skip, and the ceiling that keeps it safe', () => {
  const saveOneItem = async (harness: Harness, uuid: string, baseToken: string, sessionUuid: string | null) => {
    const row = (await rawRows(harness, USER_A)).find((candidate) => candidate.uuid === uuid)

    return harness.syncItems.execute(
      syncDto({
        syncToken: baseToken,
        sessionUuid,
        itemHashes: [itemHashFor(uuid, USER_A, 'edited', row.updated_at_timestamp)],
      }),
    )
  }

  it('does not re-deliver the writes of this request when the column identifies the writer', async () => {
    const harness = await buildHarness()
    try {
      const uuid = '00000000-0000-0000-0000-000000000101'
      await seedItem(harness, uuid, USER_A, 1_000_000)

      const first = await harness.syncItems.execute(syncDto({}))
      const saving = await saveOneItem(harness, uuid, first.getValue().syncToken, SESSION_A)
      expect(saving.getValue().savedItems).toHaveLength(1)

      const rows = await rawRows(harness, USER_A)
      expect(rows[0].updated_with_session).toEqual(SESSION_A)
      expect(rows[0].deleted).toBe(0)

      const next = await pullToExhaustion(harness, saving.getValue().syncToken)
      expect(next.uuids).toEqual([])
    } finally {
      await harness.destroy()
    }
  })

  it('re-delivers its own writes when the column is NULL, rather than withholding them', async () => {
    // The session is not propagated into the sync context on every topology, so
    // `updated_with_session` is NULL there. "We cannot tell who wrote this" must
    // resolve to handing it back again, never to skipping it.
    const harness = await buildHarness()
    try {
      const uuid = '00000000-0000-0000-0000-000000000101'
      await seedItem(harness, uuid, USER_A, 1_000_000)

      const first = await harness.syncItems.execute(syncDto({ sessionUuid: null }))
      const saving = await saveOneItem(harness, uuid, first.getValue().syncToken, null)
      expect(saving.getValue().savedItems).toHaveLength(1)

      const rows = await rawRows(harness, USER_A)
      expect(rows[0].updated_with_session).toBeNull()
      expect(rows[0].deleted).toBe(0)

      const next = await pullToExhaustion(harness, saving.getValue().syncToken)
      expect(next.uuids).toEqual([uuid])
    } finally {
      await harness.destroy()
    }
  })

  it('still delivers a LATER write from the same session, which another tab on the device makes', async () => {
    // Two tabs of one browser share a session uuid. An open-ended "never deliver
    // my own session's writes" would silently withhold the peer tab's save and
    // trade this defect for a fresh one; the ceiling is what prevents that.
    const harness = await buildHarness()
    try {
      const own = '00000000-0000-0000-0000-000000000101'
      const peerTab = '00000000-0000-0000-0000-000000000102'
      await seedItem(harness, own, USER_A, 1_000_000)

      const first = await harness.syncItems.execute(syncDto({}))
      const saving = await saveOneItem(harness, own, first.getValue().syncToken, SESSION_A)
      const tokenCarryingTheSkip = saving.getValue().syncToken

      // The other tab, on the same session, saves AFTER that token was issued.
      await seedItem(harness, peerTab, USER_A, harness.timer.getTimestampInMicroseconds(), {
        content: 'the other tab',
        updatedWithSession: SESSION_A,
      })

      const next = await pullToExhaustion(harness, tokenCarryingTheSkip)
      expect(next.uuids).toEqual([peerTab])

      const rows = await rawRows(harness, USER_A)
      expect(rows.map((row) => row.updated_with_session)).toEqual([SESSION_A, SESSION_A])
      expect(rows.every((row) => row.deleted === 0)).toBe(true)
    } finally {
      await harness.destroy()
    }
  })

  it('keeps the skip off the page boundary as well as off the page', async () => {
    // Both the page and its lookahead must apply the own-write skip.
    const harness = await buildHarness()
    try {
      const uuids: string[] = []
      for (let i = 0; i < 6; i++) {
        const uuid = `00000000-0000-0000-0000-${(400 + i).toString().padStart(12, '0')}`
        uuids.push(uuid)
        await seedItem(harness, uuid, USER_A, 1_000_000 + i)
      }

      const first = await harness.syncItems.execute(syncDto({}))
      const rows = await rawRows(harness, USER_A)
      const saving = await harness.syncItems.execute(
        syncDto({
          syncToken: first.getValue().syncToken,
          itemHashes: uuids.map((uuid) =>
            itemHashFor(uuid, USER_A, 'edited', rows.find((row) => row.uuid === uuid).updated_at_timestamp),
          ),
        }),
      )
      expect(saving.getValue().savedItems).toHaveLength(6)

      // A peer device commits one row after the save loop finished.
      const peer = '00000000-0000-0000-0000-000000000499'
      await seedItem(harness, peer, USER_A, harness.timer.getTimestampInMicroseconds(), {
        updatedWithSession: SESSION_PEER,
      })

      const next = await pullToExhaustion(harness, saving.getValue().syncToken, { limit: 2 })
      expect(next.uuids).toEqual([peer])
    } finally {
      await harness.destroy()
    }
  })
})

describe('t99 defect 1 — unsynchronised concurrency, the shape the operator actually hits', () => {
  it('delivers a peer write raced against the save loop at every batch size', async () => {
    for (const batchSize of [1, 3, 10, 25]) {
      const harness = await buildHarness()
      try {
        const uuids: string[] = []
        for (let i = 0; i < batchSize; i++) {
          const uuid = `00000000-0000-0000-0000-${(600 + i).toString().padStart(12, '0')}`
          uuids.push(uuid)
          await seedItem(harness, uuid, USER_A, 1_000_000 + i)
        }

        const first = await harness.syncItems.execute(syncDto({}))
        const peer = '00000000-0000-0000-0000-000000000699'

        // No hook: the peer write is simply started at the same moment and
        // interleaves wherever the event loop puts it.
        const peerWrite = (async () => {
          await seedItem(harness, peer, USER_A, harness.timer.getTimestampInMicroseconds(), {
            updatedWithSession: SESSION_PEER,
          })
        })()

        const saving = await harness.syncItems.execute(
          syncDto({
            syncToken: first.getValue().syncToken,
            itemHashes: uuids.map((uuid, index) => itemHashFor(uuid, USER_A, 'raced', 1_000_000 + index)),
          }),
        )
        await peerWrite

        const delivered = saving.getValue().retrievedItems.map((item) => item.id.toString())
        if (!delivered.includes(peer)) {
          const next = await pullToExhaustion(harness, saving.getValue().syncToken)
          expect(next.uuids).toContain(peer)
        }

        const rows = await rawRows(harness, USER_A)
        expect(rows.find((row) => row.uuid === peer).deleted).toBe(0)
      } finally {
        await harness.destroy()
      }
    }
  })
})

describe('t99 defect 1 — the ceiling is exclusive at its own boundary', () => {
  // The ceiling is `max(own writes) + 1us`, which is the position the save half
  // would have claimed. A row sitting exactly there is a DIFFERENT write a
  // microsecond later, not one of ours, so it must still be handed over. An
  // inclusive comparison would swallow it and nothing above would notice.
  it('hands over a same-session row at the exact ceiling microsecond', async () => {
    const harness = await buildHarness()
    try {
      const atCeiling = '00000000-0000-0000-0000-000000000701'
      const belowCeiling = '00000000-0000-0000-0000-000000000702'
      await seedItem(harness, belowCeiling, USER_A, 5_000_000, { updatedWithSession: SESSION_A })
      await seedItem(harness, atCeiling, USER_A, 5_000_001, { updatedWithSession: SESSION_A })

      // A token whose skip ceiling is exactly the later row's timestamp: the
      // earlier row is ours and is skipped, the row ON the ceiling is not.
      const token = encodeSyncToken({
        positionMicroseconds: 4_000_000,
        ownWriteSessionUuid: SESSION_A,
        ownWriteCeilingMicroseconds: 5_000_000,
      })

      const pulled = await pullToExhaustion(harness, token)
      expect(pulled.uuids).toEqual([atCeiling])

      const rows = await rawRows(harness, USER_A)
      expect(rows.map((row) => row.uuid)).toEqual([belowCeiling, atCeiling])
      expect(rows.every((row) => row.deleted === 0)).toBe(true)
    } finally {
      await harness.destroy()
    }
  })
})

describe('t99 defect 1 — the two gaps a surviving mutation found', () => {
  it('delivers a row committed between the first read of rows and the horizon capture', async () => {
    // The horizon has to be taken BEFORE the retrieval reads any rows. Taken
    // after, a row committed in between is absent from the response and still
    // below the position the response claims: the same silent skip, narrower.
    const harness = await buildHarness()
    try {
      await seedItem(harness, '00000000-0000-0000-0000-000000000801', USER_A, 1_000_000)

      const first = await harness.syncItems.execute(syncDto({}))

      const peer = '00000000-0000-0000-0000-000000000899'
      harness.onAfterFirstRowRead = async () => {
        harness.onAfterFirstRowRead = undefined
        await seedItem(harness, peer, USER_A, harness.timer.getTimestampInMicroseconds(), {
          updatedWithSession: SESSION_PEER,
        })
      }

      const second = await harness.syncItems.execute(syncDto({ syncToken: first.getValue().syncToken }))
      expect(second.isFailed()).toBe(false)
      expect(second.getValue().retrievedItems.map((item) => item.id.toString())).not.toContain(peer)

      const next = await pullToExhaustion(harness, second.getValue().syncToken)
      expect(next.uuids).toContain(peer)

      const rows = await rawRows(harness, USER_A)
      expect(rows.find((row) => row.uuid === peer).deleted).toBe(0)
    } finally {
      await harness.destroy()
    }
  })

  it('delivers a row with NO recorded writer even when the token asks to skip a session', async () => {
    // A deployment that did not propagate the session wrote rows with a NULL
    // `updated_with_session`, and a later request on a topology that does
    // propagate it presents a token carrying the skip. Those NULL rows are not
    // identifiable as anyone's own writes, so they must be handed over.
    const harness = await buildHarness()
    try {
      const nullWriter = '00000000-0000-0000-0000-000000000901'
      const ownWrite = '00000000-0000-0000-0000-000000000902'
      await seedItem(harness, nullWriter, USER_A, 5_000_000, { updatedWithSession: null })
      await seedItem(harness, ownWrite, USER_A, 5_000_001, { updatedWithSession: SESSION_A })

      const rows = await rawRows(harness, USER_A)
      expect(rows.map((row) => row.updated_with_session)).toEqual([null, SESSION_A])

      const token = encodeSyncToken({
        positionMicroseconds: 4_000_000,
        ownWriteSessionUuid: SESSION_A,
        ownWriteCeilingMicroseconds: 6_000_000,
      })

      const pulled = await pullToExhaustion(harness, token)
      expect(pulled.uuids).toEqual([nullWriter])
    } finally {
      await harness.destroy()
    }
  })
})

describe('sync descriptor and payload consistency', () => {
  const first = '00000000-0000-0000-0000-000000000901'
  const next = '00000000-0000-0000-0000-000000000902'

  it('uses a covering index for an incremental personal descriptor page with current visibility', async () => {
    const harness = await buildHarness()
    try {
      const queries = jest.spyOn(harness.dataSource.logger, 'logQuery')
      await harness.repository.findContentSizePage({
        userUuid: USER_A,
        includeSharedVaultUuids: [],
        requireCurrentVisibility: true,
        lastSyncTime: 1,
        syncTimeComparison: '>',
        sortBy: 'updated_at_timestamp',
        sortOrder: 'ASC',
        limit: 150,
      })
      const [sql, parameters] = queries.mock.calls.find(([statement]) => statement.startsWith('SELECT'))!
      const plan = await harness.dataSource.query(`EXPLAIN QUERY PLAN ${sql}`, parameters)
      expect(plan.map((row: { detail: string }) => row.detail)).toEqual([
        expect.stringContaining('USING COVERING INDEX items_user_sync_page'),
      ])
    } finally {
      await harness.destroy()
    }
  })

  it('waits for an uncommitted SQLite vault grant to roll back before returning a payload', async () => {
    const fixture = await buildHarness()
    let finish!: () => void
    const finishGrant = new Promise<void>((resolve) => {
      finish = resolve
    })
    let granted!: () => void
    const tentativeGrant = new Promise<void>((resolve) => {
      granted = resolve
    })
    try {
      await seedItem(fixture, first, USER_B, 1000, { sharedVaultUuid: VAULT_V })
      const transaction = inSyncingTransaction(fixture.dataSource, async (manager) => {
        await manager.getRepository(TypeORMSharedVaultUser).insert({
          userUuid: USER_A,
          sharedVaultUuid: VAULT_V,
          permission: 'write',
          createdAtTimestamp: 1,
          updatedAtTimestamp: 1,
        })
        granted()
        await finishGrant
        throw new Error('rollback tentative grant')
      })
      const rollback = expect(transaction).rejects.toThrow('rollback tentative grant')
      await tentativeGrant
      const reading = fixture.repository.findAll({
        uuids: [first],
        userUuid: USER_A,
        includeSharedVaultUuids: [VAULT_V],
        requireCurrentVisibility: true,
      })
      // Give an uncoordinated query time to observe this connection's own write.
      await new Promise<void>((resolve) => setImmediate(resolve))
      finish()
      await rollback
      expect(await reading).toEqual([])
    } finally {
      finish()
      await fixture.destroy()
    }
  })

  it('routes authorization and cursor reads to the primary even when the replica retains a revoked membership', async () => {
    const primary = await buildHarness({ vaultUuidsForUser: [VAULT_V] })
    const replica = await buildHarness({ vaultUuidsForUser: [VAULT_V] })
    try {
      const source = primary.dataSource
      for (const fixture of [primary, replica]) {
        await seedItem(fixture, first, USER_B, 1000, { sharedVaultUuid: VAULT_V })
        await fixture.dataSource.getRepository(TypeORMSharedVault).insert({
          uuid: VAULT_V,
          userUuid: USER_B,
          fileUploadBytesUsed: 0,
          createdAtTimestamp: 1,
          updatedAtTimestamp: 1,
        })
      }
      await source.query('DELETE FROM shared_vault_users WHERE user_uuid = ?', [USER_A])
      const createRunner = source.createQueryRunner.bind(source)
      source.driver.isReplicated = true
      const routes = jest
        .spyOn(source, 'createQueryRunner')
        .mockImplementation((mode) => (mode === 'master' ? createRunner(mode) : replica.dataSource.createQueryRunner()))
      const visibility = { userUuid: USER_A, includeSharedVaultUuids: [VAULT_V], requireCurrentVisibility: true }
      const user = Uuid.create(USER_A).getValue()
      const vault = Uuid.create(VAULT_V).getValue()
      const members = new TypeORMSharedVaultUserRepository(
        source.getRepository(TypeORMSharedVaultUser),
        new SharedVaultUserPersistenceMapper(),
      )
      const vaults = new TypeORMSharedVaultRepository(source.getRepository(TypeORMSharedVault), {} as never)
      expect(await members.findByUserUuid(user)).toEqual([])
      expect(await vaults.findByUuids([vault], user)).toEqual([])
      expect((await primary.repository.findContentSizePage({ ...visibility, limit: 1 })).descriptors).toEqual([])
      expect(await primary.repository.findAll({ ...visibility, uuids: [first] })).toEqual([])
      expect((await primary.syncItems.execute(syncDto({ cursorToken: v3Cursor(1000, first) }))).isFailed()).toBe(true)
      expect(routes.mock.calls).toEqual(Array(5).fill(['master']))
      routes.mockClear()

      // The lagging replica still describes a personal note owned by this
      // caller. The primary has moved it into the vault and revoked membership.
      await replica.dataSource.query('UPDATE items SET shared_vault_uuid = NULL, user_uuid = ? WHERE uuid = ?', [
        USER_A,
        first,
      ])
      const acl = new AuthorizeCollaborationAccess(primary.repository, members)
      expect((await acl.execute({ userUuid: USER_A, itemUuid: first, readOnlyAccess: false })).getValue()).toEqual({
        authorized: false,
      })
      expect(await members.findBySharedVaultUuid(vault)).toEqual([])
      const existingItem = await primary.repository.findByUuid(Uuid.create(first).getValue(), {
        requireCurrentVisibility: true,
      })
      const legacyWrite = await new SharedVaultFilter(new DetermineSharedVaultOperationOnItem(), members).check({
        apiVersion: '20200115',
        snjsVersion: '2.200.0',
        userUuid: USER_A,
        existingItem,
        itemHash: itemHashFor(first, USER_A, 'edited', 2000),
      })
      expect(legacyWrite).toMatchObject({ passed: false, conflict: { type: ConflictType.SharedVaultNotMemberError } })
      expect(routes.mock.calls).toEqual(Array(5).fill(['master']))
      routes.mockClear()

      const runner = createRunner('master')
      const release = jest.spyOn(runner, 'release')
      try {
        const tx = new SQLItemRepository(
          runner.manager.getRepository(SQLItem),
          new SQLItemPersistenceMapper(),
          makeLogger(),
        )
        await tx.findContentSizePage({ ...visibility, limit: 1 })
        const txMembers = new TypeORMSharedVaultUserRepository(
          runner.manager.getRepository(TypeORMSharedVaultUser),
          new SharedVaultUserPersistenceMapper(),
        )
        // This command can see its own membership write, while the replica still
        // contains the original, pre-revocation membership.
        await runner.startTransaction()
        await runner.manager.getRepository(TypeORMSharedVaultUser).insert({
          userUuid: USER_A,
          sharedVaultUuid: VAULT_V,
          permission: 'admin',
          createdAtTimestamp: 2,
          updatedAtTimestamp: 2,
        })
        const included = await new AuthorizeCollaborationAccess(tx, txMembers).execute({
          userUuid: USER_A,
          itemUuid: first,
          readOnlyAccess: false,
        })
        expect(included.getValue()).toMatchObject({ authorized: true })
        await runner.rollbackTransaction()
        expect(routes).not.toHaveBeenCalled()
        expect(release).not.toHaveBeenCalled()
      } finally {
        await runner.release()
      }
    } finally {
      await primary.destroy()
      await replica.destroy()
    }
  })

  it('keeps the original cursor boundary when a selected row is updated during hydration', async () => {
    const harness = await buildHarness()
    try {
      await seedItem(harness, first, USER_A, 1000)
      await seedItem(harness, next, USER_A, 2000)
      harness.onAfterFirstRowRead = async () => {
        harness.onAfterFirstRowRead = undefined
        await harness.dataSource.query('UPDATE items SET updated_at_timestamp = 3000 WHERE uuid = ?', [first])
      }
      const page = (await harness.syncItems.execute(syncDto({ syncToken: v2Token(0), limit: 1 }))).getValue()
      expect(page.cursorToken).toBe(v3Cursor(1000, first))
      const result = (await harness.syncItems.execute(syncDto({ cursorToken: page.cursorToken, limit: 1 }))).getValue()
      expect(result.retrievedItems.map((item) => item.id.toString())).toEqual([next])
    } finally {
      await harness.destroy()
    }
  })

  it('withholds later edits from a removed vault item creator and continues syncing their personal notes', async () => {
    const harness = await buildHarness({ vaultUuidsForUser: [VAULT_V] })
    try {
      await seedItem(harness, first, USER_A, 1000, { sharedVaultUuid: VAULT_V })
      await seedItem(harness, next, USER_A, 2000)
      const creator = { userUuid: USER_A, requireCurrentVisibility: true }
      const exclusive = { ...creator, exclusiveSharedVaultUuids: [VAULT_V] }
      const directRead = new GetItem(harness.repository)
      expect((await directRead.execute({ userUuid: USER_A, itemUuid: first })).isFailed()).toBe(false)
      expect((await harness.repository.findAll(exclusive)).map((item) => item.id.toString())).toEqual([first])

      harness.onAfterFirstRowRead = async () => {
        harness.onAfterFirstRowRead = undefined
        await harness.dataSource.query('DELETE FROM shared_vault_users WHERE user_uuid = ?', [USER_A])
        await harness.dataSource.query('UPDATE items SET content = ?, updated_at_timestamp = ? WHERE uuid = ?', [
          'peer edit after removal',
          3000,
          first,
        ])
      }
      const page = (await harness.syncItems.execute(syncDto({ syncToken: v2Token(0), limit: 1 }))).getValue()
      expect(page.retrievedItems.map((item) => item.id.toString())).toEqual([next])
      expect(page.cursorToken).toBeUndefined()

      const emptyMemberships = { ...creator, includeSharedVaultUuids: [], limit: 2 }
      const descriptors = (await harness.repository.findContentSizePage(emptyMemberships)).descriptors
      expect(descriptors.map((item) => item.props.uuid.value)).toEqual([next])
      expect(await harness.repository.findAll(exclusive)).toEqual([])
      expect((await harness.repository.findAll(creator)).map((item) => item.id.toString())).toEqual([next])
      expect((await directRead.execute({ userUuid: USER_A, itemUuid: first })).isFailed()).toBe(true)
      expect((await directRead.execute({ userUuid: USER_A, itemUuid: next })).getValue().id.toString()).toBe(next)
      expect((await harness.syncItems.execute(syncDto({ cursorToken: v3Cursor(1000, first) }))).isFailed()).toBe(true)
    } finally {
      await harness.destroy()
    }
  })

  it.each(['move', 'revoke', 'remove'])(
    'reads the next visible row if a %s removes the selected vault row during hydration',
    async (operation) => {
      const harness = await buildHarness({ vaultUuidsForUser: [VAULT_V] })
      try {
        await seedItem(harness, first, USER_B, 1000, { sharedVaultUuid: VAULT_V })
        await seedItem(harness, next, USER_A, 2000)
        harness.onAfterFirstRowRead = async () => {
          harness.onAfterFirstRowRead = undefined
          if (operation === 'move') {
            await harness.dataSource.query('UPDATE items SET shared_vault_uuid = NULL WHERE uuid = ?', [first])
          } else if (operation === 'revoke') {
            await harness.dataSource.query('DELETE FROM shared_vault_users WHERE user_uuid = ?', [USER_A])
          } else {
            await harness.dataSource.query('DELETE FROM items WHERE uuid = ?', [first])
          }
        }
        const page = (await harness.syncItems.execute(syncDto({ syncToken: v2Token(0), limit: 1 }))).getValue()
        expect(page.retrievedItems.map((item) => item.id.toString())).toEqual([next])
        expect(page.cursorToken).toBeUndefined()
      } finally {
        await harness.destroy()
      }
    },
  )
})
