import { safeErrorLogMetadata } from '@standardrednotes/domain-core'
import { DomainEventHandlerInterface, ItemRemovedFromSharedVaultEvent } from '@standardrednotes/domain-events'
import { RemoveRevisionsFromSharedVault } from '../UseCase/RemoveRevisionsFromSharedVault/RemoveRevisionsFromSharedVault'
import { Logger } from 'winston'

export class ItemRemovedFromSharedVaultEventHandler implements DomainEventHandlerInterface {
  constructor(
    private removeRevisionsFromSharedVault: RemoveRevisionsFromSharedVault,
    private logger: Logger,
  ) {}

  async handle(event: ItemRemovedFromSharedVaultEvent): Promise<void> {
    if (!event.payload.itemUuid) {
      this.logger.error('ItemRemovedFromSharedVaultEvent is missing itemUuid')

      return
    }

    const result = await this.removeRevisionsFromSharedVault.execute({
      sharedVaultUuid: event.payload.sharedVaultUuid,
      itemUuid: event.payload.itemUuid,
    })

    if (result.isFailed()) {
      this.logger.error('Failed to remove revisions from shared vault.', safeErrorLogMetadata(result.getError()))
    }
  }
}
