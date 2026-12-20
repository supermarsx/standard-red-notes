import { DomainEventPublisherInterface } from '@standardrednotes/domain-events'
import { EmailLevel, RoleName } from '@standardrednotes/domain-core'
import { TimerInterface } from '@standardrednotes/time'
import { inject, injectable } from 'inversify'

import TYPES from '../../../Bootstrap/Types'
import { getBody, getSubject } from '../../Email/SharedSubscriptionInvitationCreated'
import { getRecipientEmailLocale } from '../../Email/GetEmailLocale'
import { DomainEventFactoryInterface } from '../../Event/DomainEventFactoryInterface'
import { InvitationStatus } from '../../SharedSubscription/InvitationStatus'
import { InviteeIdentifierType } from '../../SharedSubscription/InviteeIdentifierType'
import { InviterIdentifierType } from '../../SharedSubscription/InviterIdentifierType'
import { SharedSubscriptionInvitation } from '../../SharedSubscription/SharedSubscriptionInvitation'
import { SharedSubscriptionInvitationRepositoryInterface } from '../../SharedSubscription/SharedSubscriptionInvitationRepositoryInterface'
import { UserSubscriptionRepositoryInterface } from '../../Subscription/UserSubscriptionRepositoryInterface'
import { UserSubscriptionType } from '../../Subscription/UserSubscriptionType'
import { UseCaseInterface } from '../UseCaseInterface'

import { InviteToSharedSubscriptionDTO } from './InviteToSharedSubscriptionDTO'
import { InviteToSharedSubscriptionResult } from './InviteToSharedSubscriptionResult'
import { AuthInviteMutationTransactionRunner } from '../../Invite/AuthInviteMutationTransactionRunner'
import { AuthInviteRealtimeOutboxProducer } from '../../Invite/AuthInviteRealtimeOutboxProducer'
import { AuthInviteAffectedUserResolver } from '../../Invite/AuthInviteAffectedUserResolver'
import { UserRepositoryInterface } from '../../User/UserRepositoryInterface'
import { GetSetting } from '../GetSetting/GetSetting'

@injectable()
export class InviteToSharedSubscription implements UseCaseInterface {
  private readonly MAX_NUMBER_OF_INVITES = 5
  constructor(
    @inject(TYPES.Auth_UserSubscriptionRepository)
    private userSubscriptionRepository: UserSubscriptionRepositoryInterface,
    @inject(TYPES.Auth_Timer) private timer: TimerInterface,
    @inject(TYPES.Auth_SharedSubscriptionInvitationRepository)
    private sharedSubscriptionInvitationRepository: SharedSubscriptionInvitationRepositoryInterface,
    @inject(TYPES.Auth_DomainEventPublisher) private domainEventPublisher: DomainEventPublisherInterface,
    @inject(TYPES.Auth_DomainEventFactory) private domainEventFactory: DomainEventFactoryInterface,
    private inviteMutationTransactionRunner?: AuthInviteMutationTransactionRunner,
    private inviteRealtimeOutboxProducer?: AuthInviteRealtimeOutboxProducer,
    private inviteAffectedUserResolver?: AuthInviteAffectedUserResolver,
    private userRepository?: UserRepositoryInterface,
    private getSetting?: GetSetting,
  ) {}

  async execute(dto: InviteToSharedSubscriptionDTO): Promise<InviteToSharedSubscriptionResult> {
    if (this.inviteMutationTransactionRunner) {
      return this.inviteMutationTransactionRunner.execute(
        () => this.executeMutation(dto),
        (result) => result.success,
      )
    }
    return this.executeMutation(dto)
  }

  private async executeMutation(dto: InviteToSharedSubscriptionDTO): Promise<InviteToSharedSubscriptionResult> {
    if (!dto.inviterRoles.includes(RoleName.NAMES.FullUser)) {
      return {
        success: false,
        refusal: 'not-entitled',
      }
    }

    // Two different refusals, deliberately not collapsed. `null` is the whole
    // story on a self-hosted deployment: with the default entitlement mode
    // (`included`) no `user_subscriptions` row is ever written, so this branch
    // refuses every invite on both shipped topologies while the account holds
    // PRO_USER and a synthesised PRO_PLAN. Reporting that as the same "no"
    // as "you are already on someone else's plan" is what made the feature
    // look merely broken instead of inapplicable.
    const inviterUserSubscription = await this.userSubscriptionRepository.findOneByUserUuid(dto.inviterUuid)
    if (inviterUserSubscription === null) {
      return {
        success: false,
        refusal: 'no-shareable-subscription',
      }
    }
    if (inviterUserSubscription.subscriptionType === UserSubscriptionType.Shared) {
      return {
        success: false,
        refusal: 'subscription-already-shared',
      }
    }

    const numberOfUsedInvites = await this.sharedSubscriptionInvitationRepository.countByInviterEmailAndStatus(
      dto.inviterEmail,
      [InvitationStatus.Sent, InvitationStatus.Accepted],
    )
    if (numberOfUsedInvites >= this.MAX_NUMBER_OF_INVITES) {
      return {
        success: false,
        refusal: 'invite-limit-reached',
      }
    }

    const existingInvitation = await this.sharedSubscriptionInvitationRepository.findOneByInviteeAndInviterEmail(
      dto.inviteeIdentifier,
      dto.inviterEmail,
    )
    if (existingInvitation !== null && existingInvitation.status !== InvitationStatus.Canceled) {
      return {
        success: false,
        refusal: 'already-invited',
      }
    }

    const sharedSubscriptionInvition = new SharedSubscriptionInvitation()
    sharedSubscriptionInvition.inviterIdentifier = dto.inviterEmail
    sharedSubscriptionInvition.inviterIdentifierType = InviterIdentifierType.Email
    sharedSubscriptionInvition.inviteeIdentifier = dto.inviteeIdentifier
    sharedSubscriptionInvition.inviteeIdentifierType = this.isInviteeIdentifierPotentiallyAPrivateUsernameAccount(
      dto.inviteeIdentifier,
    )
      ? InviteeIdentifierType.Hash
      : InviteeIdentifierType.Email
    sharedSubscriptionInvition.status = InvitationStatus.Sent
    sharedSubscriptionInvition.subscriptionId = inviterUserSubscription.subscriptionId as number
    sharedSubscriptionInvition.createdAt = this.timer.getTimestampInMicroseconds()
    sharedSubscriptionInvition.updatedAt = this.timer.getTimestampInMicroseconds()

    const savedInvitation = await this.sharedSubscriptionInvitationRepository.save(sharedSubscriptionInvition)

    await this.domainEventPublisher.publish(
      this.domainEventFactory.createSharedSubscriptionInvitationCreatedEvent({
        inviterEmail: dto.inviterEmail,
        inviterSubscriptionId: inviterUserSubscription.subscriptionId as number,
        inviteeIdentifier: dto.inviteeIdentifier,
        inviteeIdentifierType: savedInvitation.inviteeIdentifierType,
        sharedSubscriptionInvitationUuid: savedInvitation.uuid,
      }),
    )

    const locale =
      this.userRepository && this.getSetting
        ? await getRecipientEmailLocale(this.userRepository, this.getSetting, dto.inviteeIdentifier)
        : undefined
    await this.domainEventPublisher.publish(
      this.domainEventFactory.createEmailRequestedEvent({
        userEmail: dto.inviteeIdentifier,
        level: EmailLevel.LEVELS.System,
        body: getBody(dto.inviterEmail, savedInvitation.uuid, locale),
        messageIdentifier: 'SHARED_SUBSCRIPTION_INVITATION',
        subject: getSubject(locale),
      }),
    )

    const affectedUserUuids = await this.inviteAffectedUserResolver?.resolve([dto.inviterUuid], [dto.inviteeIdentifier])
    await this.inviteRealtimeOutboxProducer?.recordSubscriptionInvite({
      action: existingInvitation === null ? 'created' : 'updated',
      inviteUuid: savedInvitation.uuid,
      affectedUserUuids: affectedUserUuids ?? [dto.inviterUuid],
    })

    return {
      success: true,
      sharedSubscriptionInvitationUuid: savedInvitation.uuid,
    }
  }

  private isInviteeIdentifierPotentiallyAPrivateUsernameAccount(identifier: string): boolean {
    return identifier.length === 64 && !identifier.includes('@')
  }
}
