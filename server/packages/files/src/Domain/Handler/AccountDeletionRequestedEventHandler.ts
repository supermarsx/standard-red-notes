import { safeErrorLogMetadata } from '@standardrednotes/domain-core'
import {
  AccountDeletionRequestedEvent,
  DomainEventHandlerInterface,
  DomainEventPublisherInterface,
} from '@standardrednotes/domain-events'
import { Logger } from 'winston'

import { DomainEventFactoryInterface } from '../Event/DomainEventFactoryInterface'
import { MarkFilesToBeRemoved } from '../UseCase/MarkFilesToBeRemoved/MarkFilesToBeRemoved'

export class AccountDeletionRequestedEventHandler implements DomainEventHandlerInterface {
  constructor(
    private markFilesToBeRemoved: MarkFilesToBeRemoved,
    private domainEventPublisher: DomainEventPublisherInterface,
    private domainEventFactory: DomainEventFactoryInterface,
    private logger: Logger,
  ) {}

  async handle(event: AccountDeletionRequestedEvent): Promise<void> {
    if (event.payload.regularSubscription === undefined) {
      return
    }

    const result = await this.markFilesToBeRemoved.execute({
      ownerUuid: event.payload.userUuid,
    })

    if (result.isFailed()) {
      this.logger.error(
        `Could not mark files for removal for user ${event.payload.userUuid}.`,
        safeErrorLogMetadata(result.getError()),
      )

      throw new Error('Could not mark files for removal for deleted account.')
    }

    const filesRemoved = result.getValue()

    this.logger.debug(`Marked ${filesRemoved.length} files for removal for user ${event.payload.userUuid}`)

    for (const fileRemoved of filesRemoved) {
      await this.domainEventPublisher.publish(
        this.domainEventFactory.createFileRemovedEvent({
          userUuid: fileRemoved.userOrSharedVaultUuid,
          filePath: fileRemoved.filePath,
          fileName: fileRemoved.fileName,
          fileByteSize: fileRemoved.fileByteSize,
        }),
      )
    }
  }
}
