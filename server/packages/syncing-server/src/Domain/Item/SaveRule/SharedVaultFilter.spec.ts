import {
  ContentType,
  Dates,
  Result,
  SharedVaultUserPermission,
  Timestamps,
  UniqueEntityId,
  Uuid,
  SharedVaultUser,
} from '@standardrednotes/domain-core'
import { ConflictType } from '@standardnotes/responses'
import { SharedVaultUserRepositoryInterface } from '../../SharedVault/User/SharedVaultUserRepositoryInterface'
import { DetermineSharedVaultOperationOnItem } from '../../UseCase/SharedVaults/DetermineSharedVaultOperationOnItem/DetermineSharedVaultOperationOnItem'
import { SharedVaultFilter } from './SharedVaultFilter'
import { ItemHash } from '../ItemHash'
import { Item } from '../Item'
import { SharedVaultOperationOnItem } from '../../SharedVault/SharedVaultOperationOnItem'
import { SharedVaultAssociation } from '../../SharedVault/SharedVaultAssociation'
import { KeySystemAssociation } from '../../KeySystem/KeySystemAssociation'

describe('SharedVaultFilter', () => {
  let determineSharedVaultOperationOnItem: DetermineSharedVaultOperationOnItem
  let sharedVaultUserRepository: SharedVaultUserRepositoryInterface
  let sharedVaultUser: SharedVaultUser
  let itemHash: ItemHash
  let existingItem: Item

  const createFilter = () => new SharedVaultFilter(determineSharedVaultOperationOnItem, sharedVaultUserRepository)

  beforeEach(() => {
    existingItem = Item.create(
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
        sharedVaultAssociation: SharedVaultAssociation.create({
          lastEditedBy: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
          sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        }).getValue(),
      },
      new UniqueEntityId('00000000-0000-0000-0000-000000000000'),
    ).getValue()

    itemHash = ItemHash.create({
      uuid: '2-3-4',
      content_type: ContentType.TYPES.Note,
      user_uuid: '00000000-0000-0000-0000-000000000000',
      content: 'foobar',
      created_at: '2020-01-01T00:00:00.000Z',
      updated_at: '2020-01-01T00:00:00.000Z',
      created_at_timestamp: 123,
      updated_at_timestamp: 123,
      key_system_identifier: 'key-system-identifier',
      shared_vault_uuid: '00000000-0000-0000-0000-000000000000',
    }).getValue()

    sharedVaultUser = SharedVaultUser.create({
      permission: SharedVaultUserPermission.create(SharedVaultUserPermission.PERMISSIONS.Write).getValue(),
      sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
      userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
      timestamps: Timestamps.create(123, 123).getValue(),
      isDesignatedSurvivor: false,
    }).getValue()

    determineSharedVaultOperationOnItem = {} as jest.Mocked<DetermineSharedVaultOperationOnItem>
    determineSharedVaultOperationOnItem.execute = jest.fn()

    sharedVaultUserRepository = {} as jest.Mocked<SharedVaultUserRepositoryInterface>
    sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest
      .fn()
      .mockResolvedValueOnce(sharedVaultUser)
      .mockResolvedValueOnce(null)
  })

  it.each([
    { shared_vault_uuid: '00000000-0000-0000-0000-000000000000', key_system_identifier: 'key-system' },
    { shared_vault_uuid: null, key_system_identifier: 'key-system' },
    { shared_vault_uuid: '00000000-0000-0000-0000-000000000000', key_system_identifier: null },
  ])('refuses a private comment association before checking vault membership: %j', async (association) => {
    itemHash = ItemHash.create({ ...itemHash.props, content_type: 'SN|PrivateComment', ...association }).getValue()
    const result = await createFilter().check({
      apiVersion: '001',
      itemHash,
      userUuid: '00000000-0000-0000-0000-000000000000',
      snjsVersion: '2.200.0',
    })
    expect(result.passed).toBe(false)
    expect(result.conflict?.type).toBe(ConflictType.SharedVaultInvalidState)
    expect(determineSharedVaultOperationOnItem.execute).not.toHaveBeenCalled()
  })

  it.each(['SN|PrivateComment', ContentType.TYPES.Note])(
    'refuses an existing private comment key association even when the incoming type is %s',
    async (contentType) => {
      existingItem = Item.create({
        ...existingItem.props,
        contentType: ContentType.create('SN|PrivateComment').getValue(),
        sharedVaultAssociation: undefined,
        keySystemAssociation: KeySystemAssociation.create('key-system').getValue(),
      }).getValue()
      itemHash = ItemHash.create({
        ...itemHash.props,
        content_type: contentType,
        shared_vault_uuid: null,
        key_system_identifier: null,
      }).getValue()
      const result = await createFilter().check({
        apiVersion: '001',
        itemHash,
        existingItem,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })
      expect(result.passed).toBe(false)
      expect(result.conflict?.type).toBe(ConflictType.SharedVaultInvalidState)
      expect(determineSharedVaultOperationOnItem.execute).not.toHaveBeenCalled()
    },
  )

  it('admits personal private comment operations without entering shared-vault authorization', async () => {
    itemHash = ItemHash.create({
      ...itemHash.props,
      content_type: 'SN|PrivateComment',
      shared_vault_uuid: null,
      key_system_identifier: null,
    }).getValue()
    const result = await createFilter().check({
      apiVersion: '001',
      itemHash,
      userUuid: '00000000-0000-0000-0000-000000000000',
      snjsVersion: '2.200.0',
    })
    expect(result.passed).toBe(true)
    expect(determineSharedVaultOperationOnItem.execute).not.toHaveBeenCalled()
  })

  it('should return as passed if the item hash does not represent a shared vault item and existing item is not a shared vault item', async () => {
    itemHash = ItemHash.create({
      ...itemHash.props,
      shared_vault_uuid: null,
    }).getValue()
    existingItem = Item.create({
      ...existingItem.props,
      sharedVaultAssociation: undefined,
    }).getValue()

    const filter = createFilter()
    const result = await filter.check({
      apiVersion: '001',
      existingItem: existingItem,
      itemHash: itemHash,
      userUuid: '00000000-0000-0000-0000-000000000000',
      snjsVersion: '2.200.0',
    })

    expect(result.passed).toBe(true)
  })

  it('should return as not passed if the operation could not be determined', async () => {
    determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(Result.fail('error'))

    const filter = createFilter()
    const result = await filter.check({
      apiVersion: '001',
      existingItem: existingItem,
      itemHash: itemHash,
      userUuid: '00000000-0000-0000-0000-000000000000',
      snjsVersion: '2.200.0',
    })

    expect(result.passed).toBe(false)
  })

  it('should return as not passed if the item is a shared vault item without a dedicated key system association', async () => {
    determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
      Result.ok(
        SharedVaultOperationOnItem.create({
          userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
          sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
          type: SharedVaultOperationOnItem.TYPES.AddToSharedVault,
          incomingItemHash: itemHash,
        }).getValue(),
      ),
    )

    itemHash = ItemHash.create({
      uuid: '2-3-4',
      content_type: ContentType.TYPES.Note,
      user_uuid: '00000000-0000-0000-0000-000000000000',
      content: 'foobar',
      created_at: '2020-01-01T00:00:00.000Z',
      updated_at: '2020-01-01T00:00:00.000Z',
      created_at_timestamp: 123,
      updated_at_timestamp: 123,
      key_system_identifier: null,
      shared_vault_uuid: '00000000-0000-0000-0000-000000000000',
    }).getValue()

    const filter = createFilter()
    const result = await filter.check({
      apiVersion: '001',
      existingItem: existingItem,
      itemHash: itemHash,
      userUuid: '00000000-0000-0000-0000-000000000000',
      snjsVersion: '2.200.0',
    })

    expect(result.passed).toBe(false)
  })

  describe('when the shared vault operation on item is: move to other shared vault', () => {
    beforeEach(() => {
      // `existingItem` is part of every move operation DetermineSharedVaultOperationOnItem can
      // produce (a move is by definition a relocation of an item that already exists), so the
      // fixture carries it. Omitting it made the ownership comparison trivially unsatisfiable and
      // would have let the "legitimate owner still passes" case below prove nothing.
      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            targetSharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000001').getValue(),
            type: SharedVaultOperationOnItem.TYPES.MoveToOtherSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )

      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest
        .fn()
        .mockResolvedValueOnce(sharedVaultUser)
        .mockResolvedValueOnce(sharedVaultUser)
    })

    it('should return as not passed if the user is not a member of the shared vault', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(null)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as not passed if the user is not a member of the target shared vault', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest
        .fn()
        .mockResolvedValue(sharedVaultUser)
        .mockResolvedValue(null)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as passed if the user is a member of both shared vaults', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(true)
    })

    it('should return as not passed if the user is not a member of the target shared vault', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest
        .fn()
        .mockReturnValueOnce(sharedVaultUser)
        .mockReturnValueOnce(null)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as not passed if the item is deleted', async () => {
      existingItem = Item.create(
        {
          userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
          updatedWithSession: null,
          content: 'foobar',
          contentType: ContentType.create(ContentType.TYPES.Note).getValue(),
          encItemKey: null,
          authHash: null,
          itemsKeyId: null,
          duplicateOf: null,
          deleted: true,
          dates: Dates.create(new Date(1616164633241311), new Date(1616164633241311)).getValue(),
          timestamps: Timestamps.create(1616164633241311, 1616164633241311).getValue(),
          sharedVaultAssociation: SharedVaultAssociation.create({
            lastEditedBy: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
          }).getValue(),
        },
        new UniqueEntityId('00000000-0000-0000-0000-000000000000'),
      ).getValue()
      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            targetSharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000001').getValue(),
            type: SharedVaultOperationOnItem.TYPES.MoveToOtherSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as not passed if the item is being deleted', async () => {
      itemHash = ItemHash.create({
        uuid: '2-3-4',
        content_type: ContentType.TYPES.Note,
        user_uuid: '00000000-0000-0000-0000-000000000000',
        content: 'foobar',
        created_at: '2020-01-01T00:00:00.000Z',
        updated_at: '2020-01-01T00:00:00.000Z',
        created_at_timestamp: 123,
        updated_at_timestamp: 123,
        key_system_identifier: null,
        shared_vault_uuid: '00000000-0000-0000-0000-000000000000',
        deleted: true,
      }).getValue()

      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            targetSharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000001').getValue(),
            type: SharedVaultOperationOnItem.TYPES.MoveToOtherSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as not passed if the user has insufficient permissions to write key system items key', async () => {
      sharedVaultUser = SharedVaultUser.create({
        permission: SharedVaultUserPermission.create(SharedVaultUserPermission.PERMISSIONS.Read).getValue(),
        sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        timestamps: Timestamps.create(123, 123).getValue(),
        isDesignatedSurvivor: false,
      }).getValue()

      itemHash = ItemHash.create({
        ...itemHash.props,
        content_type: ContentType.TYPES.KeySystemItemsKey,
      }).getValue()

      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            targetSharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000001').getValue(),
            type: SharedVaultOperationOnItem.TYPES.MoveToOtherSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )

      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as not passed if the user is not the owner of the item', async () => {
      const itemOwner = Uuid.create('00000000-0000-0000-0000-000000000001').getValue()
      const otherWriteMember = Uuid.create('00000000-0000-0000-0000-000000000002').getValue()

      existingItem = Item.create({
        ...existingItem.props,
        userUuid: itemOwner,
      }).getValue()

      const operation = SharedVaultOperationOnItem.create({
        userUuid: otherWriteMember,
        sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        targetSharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000001').getValue(),
        type: SharedVaultOperationOnItem.TYPES.MoveToOtherSharedVault,
        incomingItemHash: itemHash,
        existingItem,
      }).getValue()

      // Preconditions: a move really was determined, it really carries the existing item, and the
      // acting user really is someone other than that item's owner. Without these the refusal below
      // could come from a missing item or a missing operation rather than from the ownership check.
      expect(operation.props.type).toEqual(SharedVaultOperationOnItem.TYPES.MoveToOtherSharedVault)
      expect(operation.props.targetSharedVaultUuid).not.toBeUndefined()
      expect(operation.props.existingItem?.props.userUuid.value).toEqual(itemOwner.value)
      expect(operation.props.userUuid.value).not.toEqual(itemOwner.value)

      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(Result.ok(operation))

      // Write permission in BOTH vaults, so the only thing that can refuse this is ownership.
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)
      expect(sharedVaultUser.props.permission.value).toEqual(SharedVaultUserPermission.PERMISSIONS.Write)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: otherWriteMember.value,
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
      expect(result.conflict?.type).toEqual(ConflictType.SharedVaultInsufficientPermissionsError)
    })

    it('should return as passed when the owner of the item moves it and holds write permission in both vaults', async () => {
      const itemOwner = Uuid.create('00000000-0000-0000-0000-000000000000').getValue()

      const operation = SharedVaultOperationOnItem.create({
        userUuid: itemOwner,
        sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        targetSharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000001').getValue(),
        type: SharedVaultOperationOnItem.TYPES.MoveToOtherSharedVault,
        incomingItemHash: itemHash,
        existingItem,
      }).getValue()

      // Precondition: this really is the same move operation as the refusal above, differing only in
      // who is acting, so a pass here cannot come from the move never having been attempted.
      expect(operation.props.type).toEqual(SharedVaultOperationOnItem.TYPES.MoveToOtherSharedVault)
      expect(operation.props.existingItem?.props.userUuid.value).toEqual(itemOwner.value)
      expect(operation.props.userUuid.value).toEqual(itemOwner.value)

      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(Result.ok(operation))

      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: itemOwner.value,
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(true)
      expect(result.conflict).toBeUndefined()
    })
  })

  describe('when the shared vault operation on item is: add to shared vault', () => {
    beforeEach(() => {
      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            type: SharedVaultOperationOnItem.TYPES.AddToSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )
    })

    it('should return as not passed if the user is not a member of the shared vault', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(null)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as passed if the user is a member of the shared vault', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(true)
    })

    it('should return as not passed if the item is deleted', async () => {
      existingItem = Item.create(
        {
          userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
          updatedWithSession: null,
          content: 'foobar',
          contentType: ContentType.create(ContentType.TYPES.Note).getValue(),
          encItemKey: null,
          authHash: null,
          itemsKeyId: null,
          duplicateOf: null,
          deleted: true,
          dates: Dates.create(new Date(1616164633241311), new Date(1616164633241311)).getValue(),
          timestamps: Timestamps.create(1616164633241311, 1616164633241311).getValue(),
          sharedVaultAssociation: SharedVaultAssociation.create({
            lastEditedBy: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
          }).getValue(),
        },
        new UniqueEntityId('00000000-0000-0000-0000-000000000000'),
      ).getValue()
      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            type: SharedVaultOperationOnItem.TYPES.AddToSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as not passed if the user is not the owner of the item', async () => {
      existingItem = Item.create({
        ...existingItem.props,
        userUuid: Uuid.create('00000000-0000-0000-0000-000000000001').getValue(),
      }).getValue()

      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000002').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            type: SharedVaultOperationOnItem.TYPES.AddToSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000001',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as not passed if the user has insufficient permissions to write key system items key', async () => {
      sharedVaultUser = SharedVaultUser.create({
        permission: SharedVaultUserPermission.create(SharedVaultUserPermission.PERMISSIONS.Read).getValue(),
        sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        timestamps: Timestamps.create(123, 123).getValue(),
        isDesignatedSurvivor: false,
      }).getValue()

      itemHash = ItemHash.create({
        ...itemHash.props,
        content_type: ContentType.TYPES.KeySystemItemsKey,
      }).getValue()

      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            type: SharedVaultOperationOnItem.TYPES.AddToSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )

      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })
  })

  describe('when the shared vault operation on item is: remove from shared vault', () => {
    beforeEach(() => {
      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            type: SharedVaultOperationOnItem.TYPES.RemoveFromSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )
    })

    it('should return as not passed if the user is not a member of the shared vault', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(null)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as passed if the user is a member of the shared vault', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(true)
    })

    it('should return as not passed if the item is deleted', async () => {
      existingItem = Item.create(
        {
          userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
          updatedWithSession: null,
          content: 'foobar',
          contentType: ContentType.create(ContentType.TYPES.Note).getValue(),
          encItemKey: null,
          authHash: null,
          itemsKeyId: null,
          duplicateOf: null,
          deleted: true,
          dates: Dates.create(new Date(1616164633241311), new Date(1616164633241311)).getValue(),
          timestamps: Timestamps.create(1616164633241311, 1616164633241311).getValue(),
          sharedVaultAssociation: SharedVaultAssociation.create({
            lastEditedBy: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
          }).getValue(),
        },
        new UniqueEntityId('00000000-0000-0000-0000-000000000000'),
      ).getValue()
      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            type: SharedVaultOperationOnItem.TYPES.RemoveFromSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as not passed if the user is not the owner of the item', async () => {
      existingItem = Item.create({
        ...existingItem.props,
        userUuid: Uuid.create('00000000-0000-0000-0000-000000000001').getValue(),
      }).getValue()

      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000002').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            type: SharedVaultOperationOnItem.TYPES.RemoveFromSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000001',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as not passed if the user has insufficient permissions to write key system items key', async () => {
      sharedVaultUser = SharedVaultUser.create({
        permission: SharedVaultUserPermission.create(SharedVaultUserPermission.PERMISSIONS.Read).getValue(),
        sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        timestamps: Timestamps.create(123, 123).getValue(),
        isDesignatedSurvivor: false,
      }).getValue()

      itemHash = ItemHash.create({
        ...itemHash.props,
        content_type: ContentType.TYPES.KeySystemItemsKey,
      }).getValue()

      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            type: SharedVaultOperationOnItem.TYPES.RemoveFromSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )

      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })
  })

  describe('when the shared vault operation on item is: save to shared vault', () => {
    beforeEach(() => {
      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            type: SharedVaultOperationOnItem.TYPES.SaveToSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )
    })

    it('should return as not passed if the user is not a member of the shared vault', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(null)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as passed if the user is a member of the shared vault', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(true)
    })

    it('should return as not passed if the user has insufficient permissions', async () => {
      sharedVaultUser = SharedVaultUser.create({
        permission: SharedVaultUserPermission.create(SharedVaultUserPermission.PERMISSIONS.Read).getValue(),
        sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        timestamps: Timestamps.create(123, 123).getValue(),
        isDesignatedSurvivor: false,
      }).getValue()

      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })
  })

  describe('when the shared vault operation on item is: create to shared vault', () => {
    beforeEach(() => {
      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            type: SharedVaultOperationOnItem.TYPES.CreateToSharedVault,
            incomingItemHash: itemHash,
            existingItem,
          }).getValue(),
        ),
      )
    })

    it('should return as not passed if the user is not a member of the shared vault', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(null)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })

    it('should return as passed if the user is a member of the shared vault', async () => {
      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(true)
    })

    it('should return as not passed if the user has insufficient permissions to write key system items key', async () => {
      sharedVaultUser = SharedVaultUser.create({
        permission: SharedVaultUserPermission.create(SharedVaultUserPermission.PERMISSIONS.Read).getValue(),
        sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
        timestamps: Timestamps.create(123, 123).getValue(),
        isDesignatedSurvivor: false,
      }).getValue()

      itemHash = ItemHash.create({
        ...itemHash.props,
        content_type: ContentType.TYPES.KeySystemItemsKey,
      }).getValue()

      determineSharedVaultOperationOnItem.execute = jest.fn().mockReturnValue(
        Result.ok(
          SharedVaultOperationOnItem.create({
            userUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            sharedVaultUuid: Uuid.create('00000000-0000-0000-0000-000000000000').getValue(),
            type: SharedVaultOperationOnItem.TYPES.CreateToSharedVault,
            incomingItemHash: itemHash,
          }).getValue(),
        ),
      )

      sharedVaultUserRepository.findByUserUuidAndSharedVaultUuid = jest.fn().mockResolvedValue(sharedVaultUser)

      const filter = createFilter()
      const result = await filter.check({
        apiVersion: '001',
        existingItem: existingItem,
        itemHash: itemHash,
        userUuid: '00000000-0000-0000-0000-000000000000',
        snjsVersion: '2.200.0',
      })

      expect(result.passed).toBe(false)
    })
  })
})
