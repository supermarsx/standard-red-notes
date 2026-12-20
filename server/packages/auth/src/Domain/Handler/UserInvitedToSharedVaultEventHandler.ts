import {
  DomainEventHandlerInterface,
  DomainEventPublisherInterface,
  UserInvitedToSharedVaultEvent,
} from '@standardrednotes/domain-events'
import { EmailLevel, Uuid } from '@standardrednotes/domain-core'

import { UserRepositoryInterface } from '../User/UserRepositoryInterface'
import { DomainEventFactoryInterface } from '../Event/DomainEventFactoryInterface'
import { getBody, getSubject } from '../Email/UserInvitedToSharedVault'
import { getEmailLocale } from '../Email/GetEmailLocale'
import { GetSetting } from '../UseCase/GetSetting/GetSetting'

export class UserInvitedToSharedVaultEventHandler implements DomainEventHandlerInterface {
  constructor(
    private userRepository: UserRepositoryInterface,
    private domainEventFactory: DomainEventFactoryInterface,
    private domainEventPublisher: DomainEventPublisherInterface,
    private getSetting: GetSetting,
  ) {}

  async handle(event: UserInvitedToSharedVaultEvent): Promise<void> {
    const userUuidOrError = Uuid.create(event.payload.invite.user_uuid)
    if (userUuidOrError.isFailed()) {
      return
    }
    const userUuid = userUuidOrError.getValue()

    const user = await this.userRepository.findOneByUuid(userUuid)
    if (!user) {
      return
    }

    const locale = await getEmailLocale(this.getSetting, user.uuid)
    await this.domainEventPublisher.publish(
      this.domainEventFactory.createEmailRequestedEvent({
        body: getBody(locale),
        level: EmailLevel.LEVELS.System,
        subject: getSubject(locale),
        messageIdentifier: 'USER_INVITED_TO_SHARED_VAULT',
        userEmail: user.email,
        userUuid: user.uuid,
      }),
    )
  }
}
