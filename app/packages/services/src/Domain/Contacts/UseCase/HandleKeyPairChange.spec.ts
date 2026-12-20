import { HandleKeyPairChange } from './HandleKeyPairChange'
import { Result } from '@standardnotes/domain-core'
import { PkcKeyPair } from '@standardrednotes/sncrypto-common'
import { LoggerInterface } from '@standardrednotes/utils'

describe('HandleKeyPairChange', () => {
  let useCase: HandleKeyPairChange
  let mockSelfContactManager: any
  let mockInvitesServer: any
  let mockMessageServer: any
  let mockReuploadAllInvites: any
  let mockResendAllMessages: any
  let mockGetAllContacts: any
  let mockCreateOrEditContact: any
  let mockSendOwnContactChangedMessage: any
  let logger: LoggerInterface

  const dto = {
    newKeys: {
      encryption: <PkcKeyPair>{
        publicKey: 'new-encryption-public-key',
        privateKey: 'new-encryption-private-key',
      },
      signing: <PkcKeyPair>{
        publicKey: 'new-signing-public-key',
        privateKey: 'new-signing-private-key',
      },
    },
    previousKeys: {
      encryption: <PkcKeyPair>{
        publicKey: 'previous-encryption-public-key',
        privateKey: 'previous-encryption-private-key',
      },
      signing: <PkcKeyPair>{
        publicKey: 'previous-signing-public-key',
        privateKey: 'previous-signing-private-key',
      },
    },
  }

  beforeEach(() => {
    mockSelfContactManager = {
      getOrCreateSelfContact: jest.fn().mockResolvedValue({ contactUuid: 'own-user-uuid' }),
    }

    mockInvitesServer = {
      deleteAllInboundInvites: jest.fn().mockReturnValue({}),
    }

    mockMessageServer = {
      deleteAllInboundMessages: jest.fn().mockReturnValue({}),
    }

    mockReuploadAllInvites = {
      execute: jest.fn().mockReturnValue(Result.ok()),
    }

    mockResendAllMessages = {
      execute: jest.fn().mockReturnValue(Result.ok()),
    }

    mockGetAllContacts = {
      execute: jest.fn().mockReturnValue(Result.ok()),
    }

    mockSendOwnContactChangedMessage = {
      execute: jest.fn().mockReturnValue(Result.ok()),
    }

    mockCreateOrEditContact = {
      execute: jest.fn().mockReturnValue(Result.ok()),
    }

    logger = {} as jest.Mocked<LoggerInterface>
    logger.error = jest.fn()

    useCase = new HandleKeyPairChange(
      mockSelfContactManager,
      mockInvitesServer,
      mockMessageServer,
      mockReuploadAllInvites,
      mockResendAllMessages,
      mockGetAllContacts,
      mockSendOwnContactChangedMessage,
      mockCreateOrEditContact,
      logger,
    )
  })

  it('should handle key pair change correctly', async () => {
    mockGetAllContacts.execute.mockReturnValue(Result.ok([]))

    const result = await useCase.execute(dto)

    expect(mockReuploadAllInvites.execute).toHaveBeenCalledWith({ keys: dto.newKeys, previousKeys: dto.previousKeys })
    expect(mockResendAllMessages.execute).toHaveBeenCalledWith({ keys: dto.newKeys, previousKeys: dto.previousKeys })
    expect(mockSendOwnContactChangedMessage.execute).not.toHaveBeenCalled()
    expect(mockMessageServer.deleteAllInboundMessages).toHaveBeenCalled()
    expect(mockInvitesServer.deleteAllInboundInvites).toHaveBeenCalled()

    expect(result.isFailed()).toBe(false)
  })

  // The rotation used to be skipped entirely behind `InternalFeature.Vaults`, which only DevMode
  // sets — so in a shipped build the account's own contact kept advertising the PREVIOUS public
  // keys, which is exactly what an invite delegates to the invitee.
  it('rewrites the self contact with the new public key set', async () => {
    mockGetAllContacts.execute.mockReturnValue(Result.ok([]))

    await useCase.execute(dto)

    expect(mockSelfContactManager.getOrCreateSelfContact).toHaveBeenCalled()
    expect(mockCreateOrEditContact.execute).toHaveBeenCalledWith({
      contactUuid: 'own-user-uuid',
      publicKey: dto.newKeys.encryption.publicKey,
      signingPublicKey: dto.newKeys.signing.publicKey,
    })
  })

  it('does not write a contact when no self contact can be resolved', async () => {
    mockSelfContactManager.getOrCreateSelfContact.mockResolvedValue(undefined)
    mockGetAllContacts.execute.mockReturnValue(Result.ok([]))

    const result = await useCase.execute(dto)

    expect(mockCreateOrEditContact.execute).not.toHaveBeenCalled()
    expect(result.isFailed()).toBe(false)
  })

  it('should handle sending contact change event to all contacts', async () => {
    const contact = { isMe: false }
    mockGetAllContacts.execute.mockReturnValue(Result.ok([contact]))

    await useCase.execute(dto)

    expect(mockSendOwnContactChangedMessage.execute).toHaveBeenCalledWith({
      senderOldKeyPair: dto.previousKeys.encryption,
      senderOldSigningKeyPair: dto.previousKeys.signing,
      senderNewKeyPair: dto.newKeys.encryption,
      senderNewSigningKeyPair: dto.newKeys.signing,
      contact,
    })
  })

  it('should not send contact change event if previous keys are missing', async () => {
    const contact = { isMe: false }
    mockGetAllContacts.execute.mockReturnValue(Result.ok([contact]))

    await useCase.execute({ newKeys: dto.newKeys })

    expect(mockSendOwnContactChangedMessage.execute).not.toHaveBeenCalled()
  })

  it('should not send contact change event if getAllContacts fails', async () => {
    mockGetAllContacts.execute.mockReturnValue(Result.fail('Some error'))

    await useCase.execute(dto)

    expect(mockSendOwnContactChangedMessage.execute).not.toHaveBeenCalled()
  })

  it('should not send contact change event for self contact', async () => {
    const contact = { isMe: true }
    mockGetAllContacts.execute.mockReturnValue(Result.ok([contact]))

    await useCase.execute(dto)

    expect(mockSendOwnContactChangedMessage.execute).not.toHaveBeenCalled()
  })

  it('should reupload invites and resend messages before sending contact change message', async () => {
    const contact = { isMe: false }
    mockGetAllContacts.execute.mockReturnValue(Result.ok([contact]))

    await useCase.execute(dto)

    const callOrder = [
      mockReuploadAllInvites.execute,
      mockResendAllMessages.execute,
      mockSendOwnContactChangedMessage.execute,
    ].map((fn) => fn.mock.invocationCallOrder[0])

    for (let i = 0; i < callOrder.length - 1; i++) {
      expect(callOrder[i]).toBeLessThan(callOrder[i + 1])
    }
  })
})
