import { FileRemovedEvent } from '@standardrednotes/domain-events'
import { Result } from '@standardrednotes/domain-core'
import { Logger } from 'winston'

import { UpdateStorageQuotaUsedForUser } from '../UseCase/UpdateStorageQuotaUsedForUser/UpdateStorageQuotaUsedForUser'

import { FileRemovedEventHandler } from './FileRemovedEventHandler'

describe('FileRemovedEventHandler', () => {
  let updateStorageQuotaUsedForUser: UpdateStorageQuotaUsedForUser
  let logger: Logger

  const userUuid = '00000000-0000-0000-0000-000000000000'

  const event = {
    payload: { userUuid, fileByteSize: 123 },
  } as jest.Mocked<FileRemovedEvent>

  const createHandler = () => new FileRemovedEventHandler(updateStorageQuotaUsedForUser, logger)

  beforeEach(() => {
    updateStorageQuotaUsedForUser = {} as jest.Mocked<UpdateStorageQuotaUsedForUser>
    updateStorageQuotaUsedForUser.execute = jest.fn().mockResolvedValue(Result.ok('updated'))

    logger = {} as jest.Mocked<Logger>
    logger.error = jest.fn()
  })

  it('should subtract the removed file size from the storage quota used', async () => {
    await createHandler().handle(event)

    // `ownFiles` is what keeps a removal against no stored figure from being
    // written down as a measured zero.
    expect(updateStorageQuotaUsedForUser.execute).toHaveBeenCalledWith({ userUuid, bytesUsed: -123, ownFiles: true })
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('should log an error if the quota update fails', async () => {
    updateStorageQuotaUsedForUser.execute = jest.fn().mockResolvedValue(Result.fail('quota oops'))

    await createHandler().handle(event)

    expect(logger.error).toHaveBeenCalledWith('Failed to update storage quota after a file was removed.')
  })
})
