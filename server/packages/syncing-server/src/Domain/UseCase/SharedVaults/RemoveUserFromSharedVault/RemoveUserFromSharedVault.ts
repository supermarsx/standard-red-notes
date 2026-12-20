import {
  NotificationPayload,
  NotificationPayloadIdentifierType,
  NotificationType,
  Result,
  UseCaseInterface,
  Uuid,
} from '@standardrednotes/domain-core'
import { DomainEventPublisherInterface } from '@standardrednotes/domain-events'
import { TimerInterface } from '@standardrednotes/time'

import { RemoveUserFromSharedVaultDTO } from './RemoveUserFromSharedVaultDTO'
import { SharedVaultRepositoryInterface } from '../../../SharedVault/SharedVaultRepositoryInterface'
import { SharedVaultUserRepositoryInterface } from '../../../SharedVault/User/SharedVaultUserRepositoryInterface'
import { DomainEventFactoryInterface } from '../../../Event/DomainEventFactoryInterface'
import { AddNotificationsForUsers } from '../../Messaging/AddNotificationsForUsers/AddNotificationsForUsers'
import { AddNotificationForUser } from '../../Messaging/AddNotificationForUser/AddNotificationForUser'
import { InviteRealtimeDomainEventProducer } from '../../../Invite/InviteRealtimeDomainEventProducer'
import { InviteMutationTransactionRunner } from '../../../Invite/InviteMutationTransactionRunner'

/**
 * KNOWN GAP — like the grant side, withdrawing shared-vault access is not
 * written to the security audit log, because `syncing-server` has no audit
 * writer bound at all. See the full note on `AddUserToSharedVault`.
 */
export class RemoveUserFromSharedVault implements UseCaseInterface<void> {
  constructor(
    private sharedVaultUsersRepository: SharedVaultUserRepositoryInterface,
    private sharedVaultRepository: SharedVaultRepositoryInterface,
    private addNotificationsForUsers: AddNotificationsForUsers,
    private addNotificationForUser: AddNotificationForUser,
    private domainEventFactory: DomainEventFactoryInterface,
    private domainEventPublisher: DomainEventPublisherInterface,
    private inviteMutationTransactionRunner?: InviteMutationTransactionRunner,
    private inviteRealtimeDomainEventProducer?: InviteRealtimeDomainEventProducer,
    // Source of the membership revision on removal (see `removalRevision`).
    // Optional only so existing callers keep compiling; production wires the
    // syncing-server Timer.
    private timer?: TimerInterface,
  ) {}

  async execute(dto: RemoveUserFromSharedVaultDTO): Promise<Result<void>> {
    if (this.inviteMutationTransactionRunner) {
      return this.inviteMutationTransactionRunner.execute(() => this.executeMutation(dto))
    }
    return this.executeMutation(dto)
  }

  private async executeMutation(dto: RemoveUserFromSharedVaultDTO): Promise<Result<void>> {
    const sharedVaultUuidOrError = Uuid.create(dto.sharedVaultUuid)
    if (sharedVaultUuidOrError.isFailed()) {
      return Result.fail(sharedVaultUuidOrError.getError())
    }
    const sharedVaultUuid = sharedVaultUuidOrError.getValue()

    const originatorUuidOrError = Uuid.create(dto.originatorUuid)
    if (originatorUuidOrError.isFailed()) {
      return Result.fail(originatorUuidOrError.getError())
    }
    const originatorUuid = originatorUuidOrError.getValue()

    const userUuidOrError = Uuid.create(dto.userUuid)
    if (userUuidOrError.isFailed()) {
      return Result.fail(userUuidOrError.getError())
    }
    const userUuid = userUuidOrError.getValue()

    const sharedVault = await this.sharedVaultRepository.findByUuid(sharedVaultUuid)
    if (!sharedVault) {
      return Result.fail('Shared vault not found')
    }

    const originatorIsOwner = sharedVault.props.userUuid.equals(originatorUuid)
    const removingSomeoneElseWhenNotOwner = !originatorIsOwner && !userUuid.equals(originatorUuid)
    if (removingSomeoneElseWhenNotOwner) {
      return Result.fail('Only owner can remove other users from shared vault')
    }

    const removingOwner = sharedVault.props.userUuid.equals(userUuid)
    if (removingOwner && !dto.forceRemoveOwner) {
      return Result.fail('Owner cannot be removed from shared vault')
    }

    const sharedVaultUser = await this.sharedVaultUsersRepository.findByUserUuidAndSharedVaultUuid({
      userUuid,
      sharedVaultUuid,
    })
    if (!sharedVaultUser) {
      return Result.fail('User is not a member of the shared vault')
    }

    const membersBeforeRemoval = this.inviteRealtimeDomainEventProducer
      ? await this.sharedVaultUsersRepository.findBySharedVaultUuid(sharedVaultUuid)
      : [sharedVaultUser]

    // Captured before the row is removed so the revision reflects the moment
    // of THIS mutation, not the row's last (older) update.
    const revision = this.removalRevision(sharedVaultUser.props.timestamps.updatedAt)

    await this.sharedVaultUsersRepository.remove(sharedVaultUser)

    const notificationPayloadOrError = NotificationPayload.create({
      primaryIdentifier: sharedVault.uuid,
      primaryIndentifierType: NotificationPayloadIdentifierType.create(
        NotificationPayloadIdentifierType.TYPES.SharedVaultUuid,
      ).getValue(),
      type: NotificationType.create(NotificationType.TYPES.UserRemovedFromSharedVault).getValue(),
      version: '1.0',
    })
    if (notificationPayloadOrError.isFailed()) {
      return Result.fail(notificationPayloadOrError.getError())
    }
    const notificationPayload = notificationPayloadOrError.getValue()

    const result = await this.addNotificationsForUsers.execute({
      sharedVaultUuid: sharedVault.id.toString(),
      exceptUserUuid: userUuid.value,
      type: NotificationType.TYPES.UserRemovedFromSharedVault,
      payload: notificationPayload,
      version: '1.0',
    })
    if (result.isFailed()) {
      return Result.fail(result.getError())
    }

    const selfNotificationPayloadOrError = NotificationPayload.create({
      primaryIdentifier: sharedVault.uuid,
      primaryIndentifierType: NotificationPayloadIdentifierType.create(
        NotificationPayloadIdentifierType.TYPES.SharedVaultUuid,
      ).getValue(),
      type: NotificationType.create(NotificationType.TYPES.SelfRemovedFromSharedVault).getValue(),
      version: '1.0',
    })
    if (selfNotificationPayloadOrError.isFailed()) {
      return Result.fail(selfNotificationPayloadOrError.getError())
    }
    const selfNotificationPayload = selfNotificationPayloadOrError.getValue()

    const selfResult = await this.addNotificationForUser.execute({
      userUuid: userUuid.value,
      type: NotificationType.TYPES.SelfRemovedFromSharedVault,
      payload: selfNotificationPayload,
      version: '1.0',
    })
    if (selfResult.isFailed()) {
      return Result.fail(selfResult.getError())
    }

    await this.domainEventPublisher.publish(
      this.domainEventFactory.createUserRemovedFromSharedVaultEvent({
        sharedVaultUuid: dto.sharedVaultUuid,
        userUuid: dto.userUuid,
      }),
    )

    await this.inviteRealtimeDomainEventProducer?.recordSharedVaultMembership({
      action: userUuid.equals(originatorUuid) ? 'left' : 'revoked',
      sharedVaultUuid: sharedVaultUuid.value,
      memberUserUuid: userUuid.value,
      membershipUuid: sharedVaultUser.id.toString(),
      revision,
      affectedUserUuids: [...membersBeforeRemoval.map((member) => member.props.userUuid.value), userUuid.value],
    })

    return Result.ok()
  }

  /**
   * Membership revision contract (t92 C12): producers emit the microsecond
   * timestamp of the mutation as a decimal string, and the client fences per
   * membership with a strictly-greater comparison. A removal does not bump the
   * row (it deletes it), so the revision is the removal time from the Timer,
   * clamped to be strictly greater than the row's `updatedAt` so the event
   * ordering holds even if the clock is behind the row's last write.
   */
  private removalRevision(rowUpdatedAtMicroseconds: number): string {
    const removalTimestamp = this.timer?.getTimestampInMicroseconds() ?? Date.now() * 1_000

    return String(Math.max(removalTimestamp, rowUpdatedAtMicroseconds + 1))
  }
}
