import { SubscriptionName } from '@standardrednotes/common'
import { Logger } from 'winston'
import { Email } from '@standardrednotes/domain-core'
import { TimerInterface } from '@standardrednotes/time'

import { RoleServiceInterface } from '../../Role/RoleServiceInterface'
import { InvitationStatus } from '../../SharedSubscription/InvitationStatus'
import { SharedSubscriptionInvitationRepositoryInterface } from '../../SharedSubscription/SharedSubscriptionInvitationRepositoryInterface'
import { UserSubscription } from '../../Subscription/UserSubscription'
import { UserSubscriptionRepositoryInterface } from '../../Subscription/UserSubscriptionRepositoryInterface'
import { UserSubscriptionType } from '../../Subscription/UserSubscriptionType'
import { User } from '../../User/User'
import { UserRepositoryInterface } from '../../User/UserRepositoryInterface'
import { UseCaseInterface } from '../UseCaseInterface'

import { AcceptSharedSubscriptionInvitationDTO } from './AcceptSharedSubscriptionInvitationDTO'
import { AcceptSharedSubscriptionInvitationResponse } from './AcceptSharedSubscriptionInvitationResponse'
import { ApplyDefaultSubscriptionSettings } from '../ApplyDefaultSubscriptionSettings/ApplyDefaultSubscriptionSettings'
import { AuthInviteMutationTransactionRunner } from '../../Invite/AuthInviteMutationTransactionRunner'
import { AuthInviteRealtimeOutboxProducer } from '../../Invite/AuthInviteRealtimeOutboxProducer'
import { AuthInviteAffectedUserResolver } from '../../Invite/AuthInviteAffectedUserResolver'

export class AcceptSharedSubscriptionInvitation implements UseCaseInterface {
  constructor(
    private sharedSubscriptionInvitationRepository: SharedSubscriptionInvitationRepositoryInterface,
    private userRepository: UserRepositoryInterface,
    private userSubscriptionRepository: UserSubscriptionRepositoryInterface,
    private roleService: RoleServiceInterface,
    private applyDefaultSubscriptionSettings: ApplyDefaultSubscriptionSettings,
    private timer: TimerInterface,
    private logger: Logger,
    private inviteMutationTransactionRunner?: AuthInviteMutationTransactionRunner,
    private inviteRealtimeOutboxProducer?: AuthInviteRealtimeOutboxProducer,
    private inviteAffectedUserResolver?: AuthInviteAffectedUserResolver,
  ) {}

  async execute(dto: AcceptSharedSubscriptionInvitationDTO): Promise<AcceptSharedSubscriptionInvitationResponse> {
    if (this.inviteMutationTransactionRunner) {
      return this.inviteMutationTransactionRunner.execute(
        () => this.executeMutation(dto),
        (result) => result.success,
      )
    }
    return this.executeMutation(dto)
  }

  private async executeMutation(
    dto: AcceptSharedSubscriptionInvitationDTO,
  ): Promise<AcceptSharedSubscriptionInvitationResponse> {
    const sharedSubscriptionInvitation = await this.sharedSubscriptionInvitationRepository.findOneByUuidAndStatus(
      dto.sharedSubscriptionInvitationUuid,
      InvitationStatus.Sent,
    )
    if (sharedSubscriptionInvitation === null) {
      return {
        success: false,
        message: 'Could not find the subscription invitation. It may have been already accepted or declined.',
      }
    }

    const inviteeEmailOrError = Email.create(sharedSubscriptionInvitation.inviteeIdentifier)
    if (inviteeEmailOrError.isFailed()) {
      return {
        success: false,
        message: inviteeEmailOrError.getError(),
      }
    }
    const inviteeEmail = inviteeEmailOrError.getValue()

    const invitee = await this.userRepository.findOneByUsernameOrEmail(inviteeEmail)
    if (invitee === null) {
      return {
        success: false,
        message:
          'Could not find the invitee in our user database. Please first register an account before accepting the invitation.',
      }
    }

    const inviterUserSubscriptions = await this.userSubscriptionRepository.findBySubscriptionIdAndType(
      sharedSubscriptionInvitation.subscriptionId,
      UserSubscriptionType.Regular,
    )
    const timestamp = this.timer.getTimestampInMicroseconds()
    const activeUserSubscriptions = inviterUserSubscriptions.filter((userSubscription: UserSubscription) => {
      return userSubscription.endsAt >= timestamp
    })
    if (activeUserSubscriptions.length === 0) {
      return {
        success: false,
        message: 'The person that invited you does not have a running subscription with Standard Red Notes anymore.',
      }
    }
    const inviterUserSubscription = activeUserSubscriptions[0]

    sharedSubscriptionInvitation.status = InvitationStatus.Accepted
    sharedSubscriptionInvitation.updatedAt = this.timer.getTimestampInMicroseconds()

    await this.sharedSubscriptionInvitationRepository.save(sharedSubscriptionInvitation)

    const inviteeSubscription = await this.createSharedSubscription(
      sharedSubscriptionInvitation.subscriptionId,
      inviterUserSubscription.planName,
      invitee,
      inviterUserSubscription.endsAt,
    )

    await this.addUserRole(invitee, inviterUserSubscription.planName as SubscriptionName)

    const result = await this.applyDefaultSubscriptionSettings.execute({
      subscriptionPlanName: inviterUserSubscription.planName,
      userSubscriptionUuid: inviteeSubscription.uuid,
      userUuid: invitee.uuid,
    })
    if (result.isFailed()) {
      this.logger.error(`Could not apply default subscription settings for user with uuid ${invitee.uuid}`)
    }

    const affectedUserUuids = await this.inviteAffectedUserResolver?.resolve(
      [invitee.uuid, inviterUserSubscription.userUuid],
      [sharedSubscriptionInvitation.inviterIdentifier, sharedSubscriptionInvitation.inviteeIdentifier],
    )
    await this.inviteRealtimeOutboxProducer?.recordSubscriptionInvite({
      action: 'accepted',
      inviteUuid: sharedSubscriptionInvitation.uuid,
      affectedUserUuids: affectedUserUuids ?? [invitee.uuid, inviterUserSubscription.userUuid],
    })

    return {
      success: true,
    }
  }

  private async addUserRole(user: User, subscriptionName: SubscriptionName): Promise<void> {
    await this.roleService.addUserRoleBasedOnSubscription(user, subscriptionName)
  }

  private async createSharedSubscription(
    subscriptionId: number,
    subscriptionName: string,
    user: User,
    subscriptionExpiresAt: number,
  ): Promise<UserSubscription> {
    const subscription = new UserSubscription()
    subscription.planName = subscriptionName
    subscription.userUuid = user.uuid
    const timestamp = this.timer.getTimestampInMicroseconds()
    subscription.createdAt = timestamp
    subscription.updatedAt = timestamp
    subscription.endsAt = subscriptionExpiresAt
    subscription.cancelled = false
    subscription.subscriptionId = subscriptionId
    subscription.subscriptionType = UserSubscriptionType.Shared

    return this.userSubscriptionRepository.save(subscription)
  }
}
