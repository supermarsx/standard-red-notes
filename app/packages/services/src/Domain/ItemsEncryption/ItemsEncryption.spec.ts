import { ItemsEncryptionService } from './ItemsEncryption'
import { ItemManagerInterface } from '../Item/ItemManagerInterface'
import { PayloadManagerInterface } from '../Payloads/PayloadManagerInterface'
import { StorageServiceInterface } from '../Storage/StorageServiceInterface'
import {
  DecryptedParameters,
  EncryptionOperatorsInterface,
  KeySystemItemsKey,
  StandardException,
} from '@standardrednotes/encryption'
import { KeySystemKeyManagerInterface } from '../KeySystem/KeySystemKeyManagerInterface'
import { FindDefaultItemsKey } from './../Encryption/UseCase/ItemsKey/FindDefaultItemsKey'
import { InternalEventBusInterface } from '../Internal/InternalEventBusInterface'
import { EncryptedOutputParameters } from '@standardrednotes/encryption'
import { PkcKeyPair } from '@standardrednotes/sncrypto-common'
import {
  DecryptedPayloadInterface,
  EncryptedPayloadInterface,
  ItemsKeyInterface,
  KeySystemItemsKeyInterface,
} from '@standardrednotes/models'

describe('ItemsEncryptionService', () => {
  let itemsEncryptionService: ItemsEncryptionService
  let mockItems: jest.Mocked<ItemManagerInterface>
  let mockPayloads: jest.Mocked<PayloadManagerInterface>
  let mockStorage: jest.Mocked<StorageServiceInterface>
  let mockOperators: jest.Mocked<EncryptionOperatorsInterface>
  let mockKeys: jest.Mocked<KeySystemKeyManagerInterface>
  let mockFindDefaultItemsKey: jest.Mocked<FindDefaultItemsKey>
  let mockInternalEventBus: jest.Mocked<InternalEventBusInterface>

  beforeEach(() => {
    mockItems = {
      addObserver: jest.fn(),
    } as unknown as jest.Mocked<ItemManagerInterface>
    mockPayloads = {} as jest.Mocked<PayloadManagerInterface>
    mockStorage = {} as jest.Mocked<StorageServiceInterface>
    mockOperators = {} as jest.Mocked<EncryptionOperatorsInterface>
    mockKeys = {} as jest.Mocked<KeySystemKeyManagerInterface>
    mockFindDefaultItemsKey = {} as jest.Mocked<FindDefaultItemsKey>
    mockInternalEventBus = {} as jest.Mocked<InternalEventBusInterface>

    itemsEncryptionService = new ItemsEncryptionService(
      mockItems,
      mockPayloads,
      mockStorage,
      mockOperators,
      mockKeys,
      mockFindDefaultItemsKey,
      mockInternalEventBus,
    )
  })

  describe('decryptPayloadWithKeyLookup', () => {
    it('returns decrypted parameters when a key is found', async () => {
      const mockPayload = {
        uuid: 'payload-uuid',
      } as EncryptedPayloadInterface

      const mockKey = {
        uuid: 'key-uuid',
      } as KeySystemItemsKey

      const mockDecryptedParameters = {
        uuid: 'decrypted-uuid',
        content: {},
      } as DecryptedParameters

      itemsEncryptionService.keyToUseForDecryptionOfPayload = jest.fn().mockReturnValue(mockKey)

      itemsEncryptionService.decryptPayload = jest.fn().mockResolvedValue(mockDecryptedParameters)

      const result = await itemsEncryptionService.decryptPayloadWithKeyLookup(mockPayload)

      expect(itemsEncryptionService.keyToUseForDecryptionOfPayload).toHaveBeenCalledWith(mockPayload)
      expect(itemsEncryptionService.decryptPayload).toHaveBeenCalledWith(mockPayload, mockKey)
      expect(result).toEqual(mockDecryptedParameters)
    })

    it('returns error parameters when no key is found', async () => {
      const mockPayload = {
        uuid: 'payload-uuid',
      } as EncryptedPayloadInterface

      itemsEncryptionService.keyToUseForDecryptionOfPayload = jest.fn().mockReturnValue(undefined)

      const result = await itemsEncryptionService.decryptPayloadWithKeyLookup(mockPayload)

      expect(itemsEncryptionService.keyToUseForDecryptionOfPayload).toHaveBeenCalledWith(mockPayload)
      expect(result).toEqual({
        uuid: mockPayload.uuid,
        errorDecrypting: true,
        waitingForKey: true,
      })
    })
  })

  describe('keyToUseForDecryptionOfPayload', () => {
    it('returns itemsKey when payload has items_key_id', () => {
      const mockPayload: EncryptedPayloadInterface = {
        items_key_id: 'test-key-id',
      } as EncryptedPayloadInterface

      const mockItemsKey: ItemsKeyInterface = {} as ItemsKeyInterface
      itemsEncryptionService.itemsKeyForEncryptedPayload = jest.fn().mockReturnValue(mockItemsKey)

      const result = itemsEncryptionService.keyToUseForDecryptionOfPayload(mockPayload)

      expect(itemsEncryptionService.itemsKeyForEncryptedPayload).toHaveBeenCalledWith(mockPayload)
      expect(result).toBe(mockItemsKey)
    })

    it('returns defaultKey when payload does not have items_key_id', () => {
      const mockPayload: EncryptedPayloadInterface = {} as EncryptedPayloadInterface
      const mockDefaultKey: KeySystemItemsKeyInterface = {} as KeySystemItemsKeyInterface

      itemsEncryptionService.defaultItemsKeyForItemVersion = jest.fn().mockReturnValue(mockDefaultKey)

      const result = itemsEncryptionService.keyToUseForDecryptionOfPayload(mockPayload)

      expect(itemsEncryptionService.defaultItemsKeyForItemVersion).toHaveBeenCalledWith(mockPayload.version)
      expect(result).toBe(mockDefaultKey)
    })
  })

  describe('bulk account key lookup', () => {
    it('does not repeatedly retrieve vault keys for notes encrypted with an account key', () => {
      const key = { uuid: 'account-key' } as ItemsKeyInterface
      mockItems.getDisplayableItemsKeys = jest.fn().mockReturnValue([key])
      mockItems.getItems = jest.fn().mockReturnValue([])
      for (let i = 0; i < 1000; i++) {
        expect(
          itemsEncryptionService.itemsKeyForEncryptedPayload({
            items_key_id: key.uuid,
          } as EncryptedPayloadInterface),
        ).toBe(key)
      }
      expect(mockItems.getItems).not.toHaveBeenCalled()
    })

    it('preserves regular-key and duplicate-alias precedence over a vault key', () => {
      const alias = { uuid: 'old-account-key', duplicateOf: 'shared-id' } as ItemsKeyInterface
      const exact = { uuid: 'shared-id' } as ItemsKeyInterface
      const vault = { uuid: 'shared-id' } as KeySystemItemsKeyInterface
      mockItems.getDisplayableItemsKeys = jest.fn().mockReturnValue([alias, exact])
      mockItems.getItems = jest.fn().mockReturnValue([vault])
      expect(
        itemsEncryptionService.itemsKeyForEncryptedPayload({ items_key_id: 'shared-id' } as EncryptedPayloadInterface),
      ).toBe(alias)
    })

    it('still resolves vault aliases and leaves unknown keys waiting for recovery', async () => {
      const key = { uuid: 'vault-key', duplicateOf: 'old-vault-key' } as KeySystemItemsKeyInterface
      mockItems.getDisplayableItemsKeys = jest.fn().mockReturnValue([])
      mockItems.getItems = jest.fn().mockReturnValue([key])
      expect(
        itemsEncryptionService.itemsKeyForEncryptedPayload({
          items_key_id: 'old-vault-key',
        } as EncryptedPayloadInterface),
      ).toBe(key)
      expect(
        await itemsEncryptionService.decryptPayloadWithKeyLookup({
          uuid: 'unknown',
          items_key_id: 'missing-key',
        } as EncryptedPayloadInterface),
      ).toEqual({ uuid: 'unknown', errorDecrypting: true, waitingForKey: true })
    })

    it('reads the current key collection again after a key change', () => {
      const before = { uuid: 'key' } as ItemsKeyInterface
      const after = { uuid: 'key' } as ItemsKeyInterface
      mockItems.getDisplayableItemsKeys = jest.fn().mockReturnValueOnce([before]).mockReturnValueOnce([after])
      mockItems.getItems = jest.fn().mockReturnValue([])
      const payload = { items_key_id: 'key' } as EncryptedPayloadInterface
      expect(itemsEncryptionService.itemsKeyForEncryptedPayload(payload)).toBe(before)
      expect(itemsEncryptionService.itemsKeyForEncryptedPayload(payload)).toBe(after)
    })
  })

  describe('encryptPayloadWithKeyLookup', () => {
    it('throws an error when keyToUseForItemEncryption returns an instance of StandardException', async () => {
      const mockPayload: DecryptedPayloadInterface = {} as DecryptedPayloadInterface
      const mockError: StandardException = new StandardException('test-error')

      itemsEncryptionService.keyToUseForItemEncryption = jest.fn().mockReturnValue(mockError)

      await expect(() => itemsEncryptionService.encryptPayloadWithKeyLookup(mockPayload)).rejects.toThrow('test-error')
    })

    it('encrypts the payload using the provided key', async () => {
      const mockPayload: DecryptedPayloadInterface = {} as DecryptedPayloadInterface
      const mockKey: ItemsKeyInterface = {} as ItemsKeyInterface
      const encryptedOutputParameters: EncryptedOutputParameters = {
        content: 'encrypted-content',
      } as EncryptedOutputParameters

      itemsEncryptionService.keyToUseForItemEncryption = jest.fn().mockReturnValue(mockKey)
      itemsEncryptionService.encryptPayload = jest.fn().mockResolvedValue(encryptedOutputParameters)

      const result = await itemsEncryptionService.encryptPayloadWithKeyLookup(mockPayload)

      expect(itemsEncryptionService.encryptPayload).toHaveBeenCalledWith(mockPayload, mockKey, undefined)
      expect(result).toBe(encryptedOutputParameters)
    })
  })

  describe('encryptPayload', () => {
    it('throws an error when the payload has no content', async () => {
      const mockPayload: DecryptedPayloadInterface = { content: null } as unknown as DecryptedPayloadInterface
      const mockKey: ItemsKeyInterface = {} as ItemsKeyInterface

      await expect(() => itemsEncryptionService.encryptPayload(mockPayload, mockKey)).rejects.toThrow(
        'Attempting to encrypt payload with no content.',
      )
    })

    it('throws an error when the payload has no UUID', async () => {
      const mockPayload: DecryptedPayloadInterface = { uuid: null, content: {} } as unknown as DecryptedPayloadInterface
      const mockKey: ItemsKeyInterface = {} as ItemsKeyInterface

      await expect(() => itemsEncryptionService.encryptPayload(mockPayload, mockKey)).rejects.toThrow(
        'Attempting to encrypt payload with no UuidGenerator.',
      )
    })

    it('returns encrypted output parameters', async () => {
      const mockPayload: DecryptedPayloadInterface = {
        uuid: 'test-uuid',
        content: 'test-content',
      } as unknown as DecryptedPayloadInterface
      const mockKey: ItemsKeyInterface = {} as ItemsKeyInterface
      const encryptedOutputParameters: EncryptedOutputParameters = {
        content: 'encrypted-content',
      } as EncryptedOutputParameters

      jest.spyOn(itemsEncryptionService, 'encryptPayload').mockResolvedValue(encryptedOutputParameters)

      const result = await itemsEncryptionService.encryptPayload(mockPayload, mockKey)

      expect(result).toBe(encryptedOutputParameters)
    })
  })

  it('repersistAllItems', async () => {
    Object.defineProperty(mockItems, 'items', {
      get: jest.fn().mockReturnValue([{ payload: { uuid: '123' } }]),
    })

    mockStorage.savePayloads = jest.fn().mockResolvedValue(undefined)

    await itemsEncryptionService.repersistAllItems()

    expect(mockStorage.savePayloads).toHaveBeenCalledWith([{ uuid: '123' }])
  })

  it('repersistAllItems must never persist content-stripped (lite) payloads', async () => {
    /**
     * Under lazyDecryptEnabled, in-memory note payloads are body-stripped ("lite"). Persisting
     * one here would overwrite the real on-disk ciphertext with a body-less version = data loss.
     * The lite item must be excluded; the full item must still be persisted.
     */
    const fullPayload = { uuid: 'full', content: { text: 'real body' } }
    const litePayload = { uuid: 'lite', content: { __lazyLite: true } }

    Object.defineProperty(mockItems, 'items', {
      get: jest.fn().mockReturnValue([{ payload: fullPayload }, { payload: litePayload }]),
    })

    mockStorage.savePayloads = jest.fn().mockResolvedValue(undefined)
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)

    await itemsEncryptionService.repersistAllItems()

    expect(mockStorage.savePayloads).toHaveBeenCalledWith([fullPayload])
    expect(mockStorage.savePayloads).not.toHaveBeenCalledWith(expect.arrayContaining([litePayload]))
    expect(consoleErrorSpy).toHaveBeenCalled()

    consoleErrorSpy.mockRestore()
  })

  it('encryptPayloadWithKeyLookup', async () => {
    const mockPayload: DecryptedPayloadInterface = {
      key_system_identifier: 'test-identifier',
    } as DecryptedPayloadInterface

    const mockKeyPair: PkcKeyPair = { publicKey: 'publicKey', privateKey: 'privateKey' }
    const mockKey = { uuid: 'key-id', keyVersion: '004' } as KeySystemItemsKey

    mockKeys.getPrimaryKeySystemItemsKey = jest.fn().mockReturnValue(mockKey)
    itemsEncryptionService.encryptPayload = jest
      .fn()
      .mockResolvedValue({ content: '004:...' } as EncryptedOutputParameters)

    const result = await itemsEncryptionService.encryptPayloadWithKeyLookup(mockPayload, mockKeyPair)

    expect(mockKeys.getPrimaryKeySystemItemsKey).toHaveBeenCalledWith(mockPayload.key_system_identifier)
    expect(itemsEncryptionService.encryptPayload).toHaveBeenCalledWith(mockPayload, mockKey, mockKeyPair)
    expect(result).toEqual({ content: '004:...' })
  })
})
