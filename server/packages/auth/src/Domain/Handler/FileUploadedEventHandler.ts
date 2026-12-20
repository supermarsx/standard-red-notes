import { DomainEventHandlerInterface, FileUploadedEvent } from '@standardrednotes/domain-events'
import { Logger } from 'winston'

import { UpdateStorageQuotaUsedForUser } from '../UseCase/UpdateStorageQuotaUsedForUser/UpdateStorageQuotaUsedForUser'

export class FileUploadedEventHandler implements DomainEventHandlerInterface {
  constructor(
    private updateStorageQuotaUsedForUserUseCase: UpdateStorageQuotaUsedForUser,
    private logger: Logger,
  ) {}

  async handle(event: FileUploadedEvent): Promise<void> {
    const result = await this.updateStorageQuotaUsedForUserUseCase.execute({
      userUuid: event.payload.userUuid,
      bytesUsed: event.payload.fileByteSize,
      ownFiles: true,
    })

    if (result.isFailed()) {
      this.logger.error('Failed to update storage quota after a file was uploaded.')
    }
  }
}
