import 'reflect-metadata'

import { ApiVersion } from '../../../Api/ApiVersion'
import { Item } from '../../../Item/Item'
import { ItemHash } from '../../../Item/ItemHash'

import { SyncItems } from './SyncItems'
import { ContentType, Dates, Result, Timestamps, UniqueEntityId, Uuid } from '@standardrednotes/domain-core'
import { GetItems } from '../GetItems/GetItems'
import { SaveItems } from '../SaveItems/SaveItems'
import { ItemRepositoryInterface } from '../../../Item/ItemRepositoryInterface'
import { GetSharedVaults } from '../../SharedVaults/GetSharedVaults/GetSharedVaults'
import { GetMessagesSentToUser } from '../../Messaging/GetMessagesSentToUser/GetMessagesSentToUser'
import { GetUserNotifications } from '../../Messaging/GetUserNotifications/GetUserNotifications'
import { GetSharedVaultInvitesSentToUser } from '../../SharedVaults/GetSharedVaultInvitesSentToUser/GetSharedVaultInvitesSentToUser'
import { Logger } from 'winston'
import { decodeSyncTokenExtension, decodeSyncTokenPosition, encodeSyncToken } from '../SyncToken'

describe('SyncItems', () => {
  let getItemsUseCase: GetItems
  let saveItemsUseCase: SaveItems
  let itemRepository: ItemRepositoryInterface
  let item1: Item
  let item2: Item
  let item3: Item
  let itemHash: ItemHash
  let getSharedVaultsUseCase: GetSharedVaults
  let getSharedVaultInvitesSentToUserUseCase: GetSharedVaultInvitesSentToUser
  let getMessagesSentToUser: GetMessagesSentToUser
  let getUserNotifications: GetUserNotifications
  let readRecipientPresence: jest.Mock
  let logger: Logger

  const createUseCase = () =>
    new SyncItems(
      itemRepository,
      getItemsUseCase,
      saveItemsUseCase,
      getSharedVaultsUseCase,
      getSharedVaultInvitesSentToUserUseCase,
      getMessagesSentToUser,
      getUserNotifications,
      readRecipientPresence,
      logger,
    )

  beforeEach(() => {
    readRecipientPresence = jest.fn().mockResolvedValue({ invites: true, messages: true, notifications: true })
    logger = {} as jest.Mocked<Logger>
    logger.info = jest.fn()
    logger.debug = jest.fn()
    logger.error = jest.fn()

    item1 = Item.create(
      {
        userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        updatedWithSession: null,
        content: 'foobar',
        contentType: ContentType.create(ContentType.TYPES.Note).getValue(),
        encItemKey: null,
        authHash: null,
        itemsKeyId: null,
        duplicateOf: null,
        deleted: false,
        dates: Dates.create(new Date(1616164633241311), new Date(1616164633241311)).getValue(),
        timestamps: Timestamps.create(1616164633241311, 1616164633241311).getValue(),
      },
      new UniqueEntityId('00000000-0000-0000-0000-000000000001'),
    ).getValue()
    item2 = Item.create(
      {
        userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        updatedWithSession: null,
        content: 'foobar',
        contentType: ContentType.create(ContentType.TYPES.Note).getValue(),
        encItemKey: null,
        authHash: null,
        itemsKeyId: null,
        duplicateOf: null,
        deleted: false,
        dates: Dates.create(new Date(1616164633241311), new Date(1616164633241311)).getValue(),
        timestamps: Timestamps.create(1616164633241311, 1616164633241311).getValue(),
      },
      new UniqueEntityId('00000000-0000-0000-0000-000000000002'),
    ).getValue()
    item3 = Item.create(
      {
        userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        updatedWithSession: null,
        content: 'foobar',
        contentType: ContentType.create(ContentType.TYPES.Note).getValue(),
        encItemKey: null,
        authHash: null,
        itemsKeyId: null,
        duplicateOf: null,
        deleted: false,
        dates: Dates.create(new Date(1616164633241311), new Date(1616164633241311)).getValue(),
        timestamps: Timestamps.create(1616164633241311, 1616164633241311).getValue(),
      },
      new UniqueEntityId('00000000-0000-0000-0000-000000000003'),
    ).getValue()

    itemHash = ItemHash.create({
      uuid: '2-3-4',
      user_uuid: '1-2-3',
      key_system_identifier: null,
      shared_vault_uuid: null,
      content: 'asdqwe',
      content_type: ContentType.TYPES.Note,
      duplicate_of: null,
      enc_item_key: 'qweqwe',
      items_key_id: 'asdasd',
      created_at: '2021-02-19T11:35:45.655Z',
      updated_at: '2021-03-25T09:37:37.944Z',
    }).getValue()

    getItemsUseCase = {} as jest.Mocked<GetItems>
    getItemsUseCase.execute = jest.fn().mockReturnValue(
      Result.ok({
        items: [item1],
        cursorToken: 'asdzxc',
      }),
    )

    saveItemsUseCase = {} as jest.Mocked<SaveItems>
    saveItemsUseCase.execute = jest.fn().mockReturnValue(
      Result.ok({
        savedItems: [item2],
        conflicts: [],
        syncToken: 'qwerty',
      }),
    )

    itemRepository = {} as jest.Mocked<ItemRepositoryInterface>
    itemRepository.findAll = jest.fn().mockReturnValue([item3, item1])

    getSharedVaultsUseCase = {} as jest.Mocked<GetSharedVaults>
    getSharedVaultsUseCase.execute = jest.fn().mockReturnValue(Result.ok({ sharedVaults: [], designatedSurivors: [] }))

    getSharedVaultInvitesSentToUserUseCase = {} as jest.Mocked<GetSharedVaultInvitesSentToUser>
    getSharedVaultInvitesSentToUserUseCase.execute = jest.fn().mockReturnValue(Result.ok([]))

    getMessagesSentToUser = {} as jest.Mocked<GetMessagesSentToUser>
    getMessagesSentToUser.execute = jest.fn().mockReturnValue(Result.ok([]))

    getUserNotifications = {} as jest.Mocked<GetUserNotifications>
    getUserNotifications.execute = jest.fn().mockReturnValue(Result.ok([]))
  })

  it('should sync items', async () => {
    const result = await createUseCase().execute({
      userUuid: '1-2-3',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      syncToken: 'foo',
      cursorToken: 'bar',
      limit: 10,
      readOnlyAccess: false,
      contentType: 'Note',
      apiVersion: ApiVersion.v20200115,
      sessionUuid: null,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      hasContentLimit: false,
      liveSyncEnabled: true,
    })
    expect(result.getValue()).toEqual({
      conflicts: [],
      cursorToken: 'asdzxc',
      retrievedItems: [item1],
      savedItems: [item2],
      syncToken: 'qwerty',
      sharedVaults: [],
      sharedVaultInvites: [],
      notifications: [],
      messages: [],
    })

    expect(getItemsUseCase.execute).toHaveBeenCalledWith({
      contentType: 'Note',
      cursorToken: 'bar',
      limit: 10,
      syncToken: 'foo',
      userUuid: '1-2-3',
      shadowBanned: false,
    })
    expect(saveItemsUseCase.execute).toHaveBeenCalledWith({
      itemHashes: [itemHash],
      userUuid: '1-2-3',
      apiVersion: '20200115',
      snjsVersion: '1.2.3',
      isFreeUser: false,
      readOnlyAccess: false,
      sessionUuid: null,
      hasContentLimit: false,
      liveSyncEnabled: true,
    })
  })

  describe('incremental recipient data', () => {
    const pull = (syncToken?: string, itemHashes: ItemHash[] = []) =>
      createUseCase().execute({
        userUuid: '00000000-0000-0000-0000-000000000001',
        itemHashes,
        computeIntegrityHash: false,
        syncToken,
        readOnlyAccess: false,
        sessionUuid: null,
        apiVersion: ApiVersion.v20200115,
        snjsVersion: '1.2.3',
        isFreeUser: false,
        hasContentLimit: false,
        liveSyncEnabled: true,
      })

    beforeEach(() => {
      getItemsUseCase.execute = jest.fn().mockResolvedValue(Result.ok({ items: [], lastSyncTime: 42 }))
    })

    it('skips all page ID reads on a conflict-free incremental pull', async () => {
      const id = jest.fn(() => 'unused')
      const items = Array.from({ length: 512 }, () => ({ id: { toString: id } }))
      getItemsUseCase.execute = jest.fn().mockResolvedValue(Result.ok({ items, lastSyncTime: 42 }))

      expect((await pull('token')).getValue().retrievedItems).toHaveLength(512)
      expect(id).not.toHaveBeenCalled()
    })

    it('prepends missing priorities in reverse query order without changing the source page', async () => {
      const items = [item1]
      getItemsUseCase.execute = jest.fn().mockResolvedValue(Result.ok({ items }))
      itemRepository.findAll = jest.fn().mockResolvedValue([item2, item1, item3])

      expect((await pull()).getValue().retrievedItems).toEqual([item3, item2, item1])
      expect(items).toEqual([item1])
    })

    it('returns empty arrays from one request-scoped read and observes new data on the next pull', async () => {
      readRecipientPresence.mockResolvedValueOnce({ invites: false, messages: false, notifications: false })
      const empty = (await pull('token')).getValue()
      expect(empty).toMatchObject({ sharedVaultInvites: [], messages: [], notifications: [] })
      expect(getSharedVaultsUseCase.execute).toHaveBeenCalledTimes(1)
      expect(getSharedVaultInvitesSentToUserUseCase.execute).not.toHaveBeenCalled()
      expect(getMessagesSentToUser.execute).not.toHaveBeenCalled()
      expect(getUserNotifications.execute).not.toHaveBeenCalled()

      readRecipientPresence.mockResolvedValueOnce({ invites: false, messages: true, notifications: false })
      const messages = [{ id: 'new' }]
      getMessagesSentToUser.execute = jest.fn().mockResolvedValue(Result.ok(messages))
      expect((await pull('token')).getValue().messages).toEqual(messages)
      expect(getMessagesSentToUser.execute).toHaveBeenCalledWith({
        recipientUuid: '00000000-0000-0000-0000-000000000001',
        lastSyncTime: 42,
      })
      expect(readRecipientPresence).toHaveBeenCalledTimes(2)
      expect(getSharedVaultInvitesSentToUserUseCase.execute).not.toHaveBeenCalled()
      expect(getUserNotifications.execute).not.toHaveBeenCalled()
    })

    it('uses the full readers for initial pulls and submitted writes', async () => {
      await pull()
      await pull('token', [itemHash])
      expect(readRecipientPresence).not.toHaveBeenCalled()
      expect(getSharedVaultInvitesSentToUserUseCase.execute).toHaveBeenCalledTimes(2)
      expect(getMessagesSentToUser.execute).toHaveBeenCalledTimes(2)
      expect(getUserNotifications.execute).toHaveBeenCalledTimes(2)
    })

    it('propagates database and domain failures', async () => {
      readRecipientPresence.mockRejectedValueOnce(new Error('database unavailable'))
      await expect(pull('token')).rejects.toThrow('database unavailable')
      getUserNotifications.execute = jest.fn().mockResolvedValue(Result.fail('invalid notification'))
      expect((await pull('token')).getError()).toEqual('invalid notification')
    })
  })

  it('propagates shadow-ban to GetItems and forces live-sync off for the save', async () => {
    await createUseCase().execute({
      userUuid: '1-2-3',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      syncToken: 'foo',
      cursorToken: 'bar',
      limit: 10,
      readOnlyAccess: false,
      contentType: 'Note',
      apiVersion: ApiVersion.v20200115,
      sessionUuid: null,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      hasContentLimit: false,
      // The user has live-sync enabled, but a shadow ban must still silence it.
      liveSyncEnabled: true,
      shadowBanned: true,
    })

    expect(getItemsUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({ shadowBanned: true }))
    // Real-time push is silently disabled for a shadow-banned user.
    expect(saveItemsUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({ liveSyncEnabled: false }))
  })

  it('should log error if sync items throws an error', async () => {
    getItemsUseCase.execute = jest.fn().mockImplementation(() => {
      throw new Error('error')
    })

    let caughtError = null
    try {
      await createUseCase().execute({
        userUuid: '1-2-3',
        itemHashes: [itemHash],
        computeIntegrityHash: false,
        syncToken: 'foo',
        cursorToken: 'bar',
        limit: 10,
        readOnlyAccess: false,
        contentType: 'Note',
        apiVersion: ApiVersion.v20200115,
        sessionUuid: null,
        snjsVersion: '1.2.3',
        isFreeUser: false,
        hasContentLimit: false,
        liveSyncEnabled: true,
      })
    } catch (error) {
      caughtError = error
    }

    expect(caughtError).not.toBeNull()
  })

  it('should sync items and return items keys on top for first sync that is not a shared vault exclusive sync', async () => {
    const result = await createUseCase().execute({
      userUuid: '1-2-3',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      limit: 10,
      readOnlyAccess: false,
      sessionUuid: '2-3-4',
      contentType: 'Note',
      apiVersion: ApiVersion.v20200115,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      hasContentLimit: false,
      liveSyncEnabled: true,
    })
    expect(result.getValue()).toEqual({
      conflicts: [],
      cursorToken: 'asdzxc',
      retrievedItems: [item3, item1],
      savedItems: [item2],
      syncToken: 'qwerty',
      sharedVaults: [],
      sharedVaultInvites: [],
      notifications: [],
      messages: [],
    })
  })

  it('should sync items and not return items keys on top for first sync that is a shared vault exclusive sync', async () => {
    const result = await createUseCase().execute({
      userUuid: '1-2-3',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      limit: 10,
      readOnlyAccess: false,
      sessionUuid: '2-3-4',
      contentType: 'Note',
      apiVersion: ApiVersion.v20200115,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      sharedVaultUuids: ['00000000-0000-0000-0000-000000000000'],
      hasContentLimit: false,
      liveSyncEnabled: true,
    })
    expect(result.getValue()).toEqual({
      conflicts: [],
      cursorToken: 'asdzxc',
      retrievedItems: [item1],
      savedItems: [item2],
      syncToken: 'qwerty',
      sharedVaults: [],
      sharedVaultInvites: [],
      notifications: [],
      messages: [],
    })
  })

  it('should sync items and return filtered out sync conflicts for consecutive sync operations', async () => {
    getItemsUseCase.execute = jest.fn().mockReturnValue(
      Result.ok({
        items: [item1, item2],
        cursorToken: 'asdzxc',
      }),
    )

    saveItemsUseCase.execute = jest.fn().mockReturnValue(
      Result.ok({
        savedItems: [],
        conflicts: [
          {
            serverItem: item2,
            type: 'sync_conflict',
          },
          {
            serverItem: undefined,
            type: 'sync_conflict',
          },
        ],
        syncToken: 'qwerty',
      }),
    )

    const result = await createUseCase().execute({
      userUuid: '1-2-3',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      syncToken: 'foo',
      readOnlyAccess: false,
      sessionUuid: '2-3-4',
      cursorToken: 'bar',
      limit: 10,
      contentType: 'Note',
      apiVersion: ApiVersion.v20200115,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      hasContentLimit: false,
      liveSyncEnabled: true,
    })

    expect(result.getValue()).toEqual({
      conflicts: [
        {
          serverItem: item2,
          type: 'sync_conflict',
        },
        {
          serverItem: undefined,
          type: 'sync_conflict',
        },
      ],
      cursorToken: 'asdzxc',
      retrievedItems: [item1],
      savedItems: [],
      syncToken: 'qwerty',
      sharedVaults: [],
      sharedVaultInvites: [],
      notifications: [],
      messages: [],
    })
  })

  it('should return error if get items fails', async () => {
    getItemsUseCase.execute = jest.fn().mockReturnValue(Result.fail('error'))

    const result = await createUseCase().execute({
      userUuid: '1-2-3',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      syncToken: 'foo',
      readOnlyAccess: false,
      sessionUuid: '2-3-4',
      cursorToken: 'bar',
      limit: 10,
      contentType: 'Note',
      apiVersion: ApiVersion.v20200115,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      hasContentLimit: false,
      liveSyncEnabled: true,
    })

    expect(result.isFailed()).toBeTruthy()
  })

  it('should return error if save items fails', async () => {
    saveItemsUseCase.execute = jest.fn().mockReturnValue(Result.fail('error'))

    const result = await createUseCase().execute({
      userUuid: '1-2-3',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      syncToken: 'foo',
      readOnlyAccess: false,
      sessionUuid: '2-3-4',
      cursorToken: 'bar',
      limit: 10,
      contentType: 'Note',
      apiVersion: ApiVersion.v20200115,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      hasContentLimit: false,
      liveSyncEnabled: true,
    })

    expect(result.isFailed()).toBeTruthy()
  })

  it('should return error if get shared vaults fails', async () => {
    getSharedVaultsUseCase.execute = jest.fn().mockReturnValue(Result.fail('error'))

    const result = await createUseCase().execute({
      userUuid: '1-2-3',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      syncToken: 'foo',
      readOnlyAccess: false,
      sessionUuid: '2-3-4',
      cursorToken: 'bar',
      limit: 10,
      contentType: 'Note',
      apiVersion: ApiVersion.v20200115,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      hasContentLimit: false,
      liveSyncEnabled: true,
    })

    expect(result.isFailed()).toBeTruthy()
  })

  it('should return error if get shared vault invites fails', async () => {
    getSharedVaultInvitesSentToUserUseCase.execute = jest.fn().mockReturnValue(Result.fail('error'))

    const result = await createUseCase().execute({
      userUuid: '1-2-3',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      syncToken: 'foo',
      readOnlyAccess: false,
      sessionUuid: '2-3-4',
      cursorToken: 'bar',
      limit: 10,
      contentType: 'Note',
      apiVersion: ApiVersion.v20200115,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      hasContentLimit: false,
      liveSyncEnabled: true,
    })

    expect(result.isFailed()).toBeTruthy()
  })

  it('should return error if get messages fails', async () => {
    getMessagesSentToUser.execute = jest.fn().mockReturnValue(Result.fail('error'))

    const result = await createUseCase().execute({
      userUuid: '1-2-3',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      syncToken: 'foo',
      readOnlyAccess: false,
      sessionUuid: '2-3-4',
      cursorToken: 'bar',
      limit: 10,
      contentType: 'Note',
      apiVersion: ApiVersion.v20200115,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      hasContentLimit: false,
      liveSyncEnabled: true,
    })

    expect(result.isFailed()).toBeTruthy()
  })

  it('should return error if get user notifications fails', async () => {
    getUserNotifications.execute = jest.fn().mockReturnValue(Result.fail('error'))

    const result = await createUseCase().execute({
      userUuid: '1-2-3',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      syncToken: 'foo',
      readOnlyAccess: false,
      sessionUuid: '2-3-4',
      cursorToken: 'bar',
      limit: 10,
      contentType: 'Note',
      apiVersion: ApiVersion.v20200115,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      hasContentLimit: false,
      liveSyncEnabled: true,
    })

    expect(result.isFailed()).toBeTruthy()
  })

  /**
   * Standard Red Notes (t99): the response token must never claim a position
   * the response did not show. See SyncItems.responseSyncToken.
   */
  describe('the response sync token', () => {
    const SESSION = '00000000-0000-0000-0000-0000000000a1'
    const HORIZON = 1_616_164_630_000_000
    const SAVE_POSITION = 1_616_164_633_241_312

    const dto = (overrides: Record<string, unknown> = {}) => ({
      userUuid: '00000000-0000-0000-0000-000000000000',
      itemHashes: [itemHash],
      computeIntegrityHash: false,
      readOnlyAccess: false,
      sessionUuid: SESSION,
      apiVersion: ApiVersion.v20200115,
      snjsVersion: '1.2.3',
      isFreeUser: false,
      hasContentLimit: false,
      liveSyncEnabled: true,
      ...overrides,
    })

    const givenGetItemsHorizon = (horizon: number, scopeDigest?: string) => {
      getItemsUseCase.execute = jest.fn().mockReturnValue(
        Result.ok({
          items: [item1],
          cursorToken: undefined,
          lastSyncTime: null,
          retrievalHorizonMicroseconds: horizon,
          scopeDigest,
        }),
      )
    }

    const givenSaveItemsPosition = (position: number, savedItems: Item[]) => {
      saveItemsUseCase.execute = jest.fn().mockReturnValue(
        Result.ok({
          savedItems,
          conflicts: [],
          syncToken: encodeSyncToken({ positionMicroseconds: position }),
        }),
      )
    }

    const extensionOf = (token: string) =>
      decodeSyncTokenExtension(Buffer.from(token, 'base64').toString('utf-8').split(':').slice(2))

    it('clamps the position down to the retrieval horizon, never the end of the save loop', async () => {
      givenGetItemsHorizon(HORIZON)
      givenSaveItemsPosition(SAVE_POSITION, [item2])

      const result = await createUseCase().execute(dto())

      expect(decodeSyncTokenPosition(result.getValue().syncToken)).toEqual(HORIZON)
    })

    it('carries the saving session and a ceiling so the next sync skips only these own writes', async () => {
      givenGetItemsHorizon(HORIZON)
      givenSaveItemsPosition(SAVE_POSITION, [item2])

      const result = await createUseCase().execute(dto())

      expect(extensionOf(result.getValue().syncToken)).toEqual({
        ownWriteSessionUuid: SESSION,
        ownWriteCeilingMicroseconds: SAVE_POSITION,
        scopeDigest: undefined,
      })
    })

    it('skips nothing when the request carried no session, because the column cannot identify the writer', async () => {
      givenGetItemsHorizon(HORIZON)
      givenSaveItemsPosition(SAVE_POSITION, [item2])

      const result = await createUseCase().execute(dto({ sessionUuid: null }))

      expect(decodeSyncTokenPosition(result.getValue().syncToken)).toEqual(HORIZON)
      expect(extensionOf(result.getValue().syncToken)).toEqual({ scopeDigest: undefined })
    })

    it('skips nothing when this request saved nothing', async () => {
      givenGetItemsHorizon(HORIZON)
      givenSaveItemsPosition(SAVE_POSITION, [])

      const result = await createUseCase().execute(dto({ itemHashes: [] }))

      expect(decodeSyncTokenPosition(result.getValue().syncToken)).toEqual(HORIZON)
      expect(extensionOf(result.getValue().syncToken)).toEqual({ scopeDigest: undefined })
    })

    it('leaves the position alone when the save half is already at or below the horizon', async () => {
      givenGetItemsHorizon(SAVE_POSITION + 5_000)
      givenSaveItemsPosition(SAVE_POSITION, [item2])

      const result = await createUseCase().execute(dto())

      expect(decodeSyncTokenPosition(result.getValue().syncToken)).toEqual(SAVE_POSITION)
      expect(extensionOf(result.getValue().syncToken)).toEqual({ scopeDigest: undefined })
    })

    it('marks a vault-exclusive position with its scope so it cannot be replayed as a global one', async () => {
      givenGetItemsHorizon(HORIZON, '0123456789abcdef')
      givenSaveItemsPosition(SAVE_POSITION, [item2])

      const result = await createUseCase().execute(dto({ sharedVaultUuids: ['11111111-1111-1111-1111-111111111111'] }))

      expect(extensionOf(result.getValue().syncToken).scopeDigest).toEqual('0123456789abcdef')
    })

    it('hands back a token it cannot read rather than inventing a position for it', async () => {
      givenGetItemsHorizon(HORIZON)
      saveItemsUseCase.execute = jest
        .fn()
        .mockReturnValue(Result.ok({ savedItems: [item2], conflicts: [], syncToken: 'not-a-v2-token' }))

      const result = await createUseCase().execute(dto())

      expect(result.getValue().syncToken).toEqual('not-a-v2-token')
    })
  })
})
