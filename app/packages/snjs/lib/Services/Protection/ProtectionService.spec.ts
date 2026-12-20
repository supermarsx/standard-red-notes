import { ChallengeService } from '../Challenge'
import { DiskStorageService } from '../Storage/DiskStorageService'
import { ProtectionService } from './ProtectionService'
import {
  InternalEventBus,
  InternalEventBusInterface,
  ChallengeReason,
  EncryptionService,
  ItemManagerInterface,
  MutatorClientInterface,
} from '@standardrednotes/services'
import { UuidGenerator } from '@standardrednotes/utils'
import {
  ContentReferenceType,
  DecryptedPayload,
  FileContent,
  FileItem,
  FillItemContent,
  FolderContent,
  FolderContentType,
  NoteContent,
  PayloadTimestampDefaults,
  SNFolder,
  SNNote,
} from '@standardrednotes/models'
import { ContentType } from '@standardnotes/domain-core'

const setupRandomUuid = () => {
  UuidGenerator.SetGenerator(() => String(Math.random()))
}

describe('protectionService', () => {
  let mutator: MutatorClientInterface
  let encryptionService: EncryptionService
  let challengeService: ChallengeService
  let storageService: DiskStorageService
  let internalEventBus: InternalEventBusInterface
  let protectionService: ProtectionService

  const createService = (items?: ItemManagerInterface) => {
    return new ProtectionService(encryptionService, mutator, challengeService, storageService, internalEventBus, items)
  }

  const createFile = (name: string, isProtected?: boolean) => {
    return new FileItem(
      new DecryptedPayload({
        uuid: String(Math.random()),
        content_type: ContentType.TYPES.File,
        content: FillItemContent<FileContent>({
          name: name,
          protected: isProtected,
        }),
        ...PayloadTimestampDefaults(),
      }),
    )
  }

  beforeEach(() => {
    setupRandomUuid()

    internalEventBus = {} as jest.Mocked<InternalEventBus>

    challengeService = {} as jest.Mocked<ChallengeService>
    challengeService.promptForChallengeResponse = jest.fn()

    storageService = {} as jest.Mocked<DiskStorageService>
    storageService.getValue = jest.fn()

    encryptionService = {} as jest.Mocked<EncryptionService>
    encryptionService.hasAccount = jest.fn().mockReturnValue(true)
    encryptionService.hasPasscode = jest.fn().mockReturnValue(false)

    mutator = {} as jest.Mocked<MutatorClientInterface>
  })

  it('inherits a non-vault folder PIN through nested folders and requires a device passcode', async () => {
    const note = new SNNote(
      new DecryptedPayload({
        uuid: 'note',
        content_type: ContentType.TYPES.Note,
        content: FillItemContent<NoteContent>({ title: 'Meeting', text: 'private notes' }),
        ...PayloadTimestampDefaults(),
      }),
    )
    const makeFolder = (uuid: string, content: Partial<FolderContent>) =>
      new SNFolder(
        new DecryptedPayload({
          uuid,
          content_type: FolderContentType,
          content: FillItemContent<FolderContent>(content),
          ...PayloadTimestampDefaults(),
        }),
      )
    const root = makeFolder('private', { title: 'Private', passcodeProtected: true })
    const child = makeFolder('meetings', {
      title: 'Meetings',
      references: [
        { uuid: root.uuid, content_type: FolderContentType, reference_type: ContentReferenceType.FolderToParentFolder },
      ],
    })
    const items = {
      findItem: jest.fn((uuid) => [note, root, child].find((item) => item.uuid === uuid)),
      itemsReferencingItem: jest.fn(() => [child]),
    } as unknown as ItemManagerInterface
    protectionService = createService(items)

    expect(protectionService.requiresPasscode(note)).toBe(true)
    expect(await protectionService.authorizeItemAccess(note)).toBe(false)
    expect(challengeService.promptForChallengeResponse).not.toHaveBeenCalled()
    expect(
      await protectionService.authorizeProtectedActionForItems([note], ChallengeReason.AccessProtectedNote),
    ).toEqual([])
    expect(await protectionService.setItemPasscodeProtection(note, true)).toBe(false)

    jest.mocked(encryptionService.hasPasscode).mockReturnValue(true)
    expect(await protectionService.authorizeItemAccess(note)).toBe(false)
    expect(challengeService.promptForChallengeResponse).toHaveBeenCalledTimes(1)
    jest.mocked(storageService.getValue).mockReturnValue(Date.now() + 30000)
    expect(await protectionService.authorizeItemAccess(note)).toBe(true)
  })

  describe('files', () => {
    it('unprotected file should not require auth', async () => {
      protectionService = createService()

      const unprotectedFile = createFile('protected.txt', false)

      await protectionService.authorizeProtectedActionForItems([unprotectedFile], ChallengeReason.AccessProtectedFile)

      expect(challengeService.promptForChallengeResponse).not.toHaveBeenCalled()
    })

    it('protected file should require auth', async () => {
      protectionService = createService()

      const protectedFile = createFile('protected.txt', true)

      await protectionService.authorizeProtectedActionForItems([protectedFile], ChallengeReason.AccessProtectedFile)

      expect(challengeService.promptForChallengeResponse).toHaveBeenCalled()
    })

    it('array of files having one protected should require auth', async () => {
      protectionService = createService()

      const protectedFile = createFile('protected.txt', true)
      const unprotectedFile = createFile('unprotected.txt', false)

      await protectionService.authorizeProtectedActionForItems(
        [protectedFile, unprotectedFile],
        ChallengeReason.AccessProtectedFile,
      )

      expect(challengeService.promptForChallengeResponse).toHaveBeenCalled()
    })

    it('array of files having none protected should not require auth', async () => {
      protectionService = createService()

      const protectedFile = createFile('protected.txt', false)
      const unprotectedFile = createFile('unprotected.txt', false)

      await protectionService.authorizeProtectedActionForItems(
        [protectedFile, unprotectedFile],
        ChallengeReason.AccessProtectedFile,
      )

      expect(challengeService.promptForChallengeResponse).not.toHaveBeenCalled()
    })
  })

  it('keeps an unlock active when storage refreshes a legacy serialized expiry', () => {
    protectionService = createService()
    jest.mocked(encryptionService.hasPasscode).mockReturnValue(true)
    const expiry = new Date(Date.now() + 30000)
    jest.mocked(storageService.getValue).mockReturnValue(expiry.toISOString())

    expect(protectionService.getSessionExpiryDate().getTime()).toBe(expiry.getTime())
    expect(protectionService.canAccessPasscodeProtectedItems()).toBe(true)
  })
})
