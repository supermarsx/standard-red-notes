import 'reflect-metadata'

import {
  DomainEventPublisherInterface,
  SharedSubscriptionInvitationCreatedEvent,
  EmailRequestedEvent,
} from '@standardrednotes/domain-events'
import { TimerInterface } from '@standardrednotes/time'
import { DomainEventFactoryInterface } from '../../Event/DomainEventFactoryInterface'
import { SharedSubscriptionInvitationRepositoryInterface } from '../../SharedSubscription/SharedSubscriptionInvitationRepositoryInterface'

import { InviteToSharedSubscription } from './InviteToSharedSubscription'
import { UserSubscriptionRepositoryInterface } from '../../Subscription/UserSubscriptionRepositoryInterface'
import { UserSubscription } from '../../Subscription/UserSubscription'
import { Result, RoleName, SettingName } from '@standardrednotes/domain-core'
import { UserSubscriptionType } from '../../Subscription/UserSubscriptionType'
import { SharedSubscriptionInvitation } from '../../SharedSubscription/SharedSubscriptionInvitation'
import { InvitationStatus } from '../../SharedSubscription/InvitationStatus'

import { AuthInviteMutationTransactionRunner } from '../../Invite/AuthInviteMutationTransactionRunner'
import { AuthInviteRealtimeOutboxProducer } from '../../Invite/AuthInviteRealtimeOutboxProducer'
import { AuthInviteAffectedUserResolver } from '../../Invite/AuthInviteAffectedUserResolver'
import { UserRepositoryInterface } from '../../User/UserRepositoryInterface'
import { GetSetting } from '../GetSetting/GetSetting'

describe('InviteToSharedSubscription', () => {
  let userSubscriptionRepository: UserSubscriptionRepositoryInterface
  let timer: TimerInterface
  let sharedSubscriptionInvitationRepository: SharedSubscriptionInvitationRepositoryInterface
  let domainEventPublisher: DomainEventPublisherInterface
  let domainEventFactory: DomainEventFactoryInterface
  let userRepository: jest.Mocked<UserRepositoryInterface>
  let getSetting: jest.Mocked<GetSetting>

  const createUseCase = (
    runner?: AuthInviteMutationTransactionRunner,
    producer?: AuthInviteRealtimeOutboxProducer,
    resolver?: AuthInviteAffectedUserResolver,
  ) =>
    new InviteToSharedSubscription(
      userSubscriptionRepository,
      timer,
      sharedSubscriptionInvitationRepository,
      domainEventPublisher,
      domainEventFactory,
      runner,
      producer,
      resolver,
      userRepository,
      getSetting,
    )

  // In production the container always supplies these three, so this is the path
  // the use case actually runs on; the bare-constructor cases below are the fallback.
  const wiredInvite = () => {
    const commits: boolean[] = []
    const runner = {
      execute: jest.fn(async (operation: () => Promise<{ success: boolean }>, succeeded) => {
        const result = await operation()
        commits.push(succeeded(result))
        return result
      }),
    }
    const producer = { recordSubscriptionInvite: jest.fn().mockResolvedValue('inserted') }
    const resolver = { resolve: jest.fn().mockResolvedValue(['affected-uuid']) }
    return {
      commits,
      runnerSpy: runner.execute,
      producer,
      resolver,
      useCase: () =>
        createUseCase(
          runner as unknown as AuthInviteMutationTransactionRunner,
          producer as unknown as AuthInviteRealtimeOutboxProducer,
          resolver as unknown as AuthInviteAffectedUserResolver,
        ),
    }
  }

  beforeEach(() => {
    userSubscriptionRepository = {} as jest.Mocked<UserSubscriptionRepositoryInterface>
    userSubscriptionRepository.findOneByUserUuid = jest.fn().mockReturnValue({
      subscriptionId: 2,
      subscriptionType: UserSubscriptionType.Regular,
    } as jest.Mocked<UserSubscription>)

    timer = {} as jest.Mocked<TimerInterface>
    timer.getTimestampInMicroseconds = jest.fn().mockReturnValue(1)

    sharedSubscriptionInvitationRepository = {} as jest.Mocked<SharedSubscriptionInvitationRepositoryInterface>
    sharedSubscriptionInvitationRepository.save = jest.fn().mockImplementation((same) => ({ ...same, uuid: '1-2-3' }))
    sharedSubscriptionInvitationRepository.countByInviterEmailAndStatus = jest.fn().mockReturnValue(2)
    sharedSubscriptionInvitationRepository.findOneByInviteeAndInviterEmail = jest.fn().mockReturnValue(null)

    domainEventPublisher = {} as jest.Mocked<DomainEventPublisherInterface>
    domainEventPublisher.publish = jest.fn()

    domainEventFactory = {} as jest.Mocked<DomainEventFactoryInterface>
    domainEventFactory.createSharedSubscriptionInvitationCreatedEvent = jest
      .fn()
      .mockReturnValue({} as jest.Mocked<SharedSubscriptionInvitationCreatedEvent>)
    domainEventFactory.createEmailRequestedEvent = jest.fn().mockReturnValue({} as jest.Mocked<EmailRequestedEvent>)
    userRepository = {
      findAllByUsernameOrEmail: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<UserRepositoryInterface>
    getSetting = { execute: jest.fn() } as unknown as jest.Mocked<GetSetting>
  })

  it('should not create an inivitation for sharing the subscription if inviter has no subscription', async () => {
    userSubscriptionRepository.findOneByUserUuid = jest.fn().mockReturnValue(null)

    // THE refusal a default self-hosted deployment gives every account: the
    // entitlement mode writes no `user_subscriptions` row, so there is no
    // subscription to share even though the account holds PRO_USER. It must be
    // distinguishable from the other four, which is why the result is asserted
    // here and not only the absence of a save.
    expect(
      await createUseCase().execute({
        inviteeIdentifier: 'invitee@test.te',
        inviterUuid: '1-2-3',
        inviterEmail: 'inviter@test.te',
        inviterRoles: [RoleName.NAMES.FullUser],
      }),
    ).toEqual({
      success: false,
      refusal: 'no-shareable-subscription',
    })

    expect(sharedSubscriptionInvitationRepository.save).not.toHaveBeenCalled()

    expect(domainEventFactory.createSharedSubscriptionInvitationCreatedEvent).not.toHaveBeenCalled()
    expect(domainEventPublisher.publish).not.toHaveBeenCalled()
  })

  it('rejects invitations when the inviter lacks the full user role', async () => {
    expect(
      await createUseCase().execute({
        inviteeIdentifier: 'invitee@test.te',
        inviterUuid: '1-2-3',
        inviterEmail: 'inviter@test.te',
        inviterRoles: [RoleName.NAMES.PlusUser],
      }),
    ).toEqual({
      success: false,
      refusal: 'not-entitled',
    })

    expect(sharedSubscriptionInvitationRepository.save).not.toHaveBeenCalled()

    expect(domainEventFactory.createSharedSubscriptionInvitationCreatedEvent).not.toHaveBeenCalled()
    expect(domainEventPublisher.publish).not.toHaveBeenCalled()
  })

  it('should not create an inivitation if user is already reached the max limit of invites', async () => {
    sharedSubscriptionInvitationRepository.countByInviterEmailAndStatus = jest.fn().mockReturnValue(5)

    expect(
      await createUseCase().execute({
        inviteeIdentifier: 'invitee@test.te',
        inviterUuid: '1-2-3',
        inviterEmail: 'inviter@test.te',
        inviterRoles: [RoleName.NAMES.FullUser],
      }),
    ).toEqual({
      success: false,
      refusal: 'invite-limit-reached',
    })

    expect(sharedSubscriptionInvitationRepository.save).not.toHaveBeenCalled()

    expect(domainEventFactory.createSharedSubscriptionInvitationCreatedEvent).not.toHaveBeenCalled()
    expect(domainEventPublisher.publish).not.toHaveBeenCalled()
  })

  it('should create an inivitation for sharing the subscription', async () => {
    await createUseCase().execute({
      inviteeIdentifier: 'invitee@test.te',
      inviterUuid: '1-2-3',
      inviterEmail: 'inviter@test.te',
      inviterRoles: [RoleName.NAMES.FullUser],
    })

    expect(sharedSubscriptionInvitationRepository.save).toHaveBeenCalledWith({
      createdAt: 1,
      inviteeIdentifier: 'invitee@test.te',
      inviteeIdentifierType: 'email',
      inviterIdentifier: 'inviter@test.te',
      inviterIdentifierType: 'email',
      status: 'sent',
      subscriptionId: 2,
      updatedAt: 1,
    })

    expect(domainEventFactory.createSharedSubscriptionInvitationCreatedEvent).toHaveBeenCalledWith({
      inviteeIdentifier: 'invitee@test.te',
      inviteeIdentifierType: 'email',
      inviterEmail: 'inviter@test.te',
      inviterSubscriptionId: 2,
      sharedSubscriptionInvitationUuid: '1-2-3',
    })
    expect(domainEventPublisher.publish).toHaveBeenCalled()
  })

  it('should create an inivitation for sharing the subscription with a vault account', async () => {
    await createUseCase().execute({
      inviteeIdentifier: 'a75a31ce95365904ef0e0a8e6cefc1f5e99adfef81bbdb6d4499eeb10ae0ff67',
      inviterEmail: 'inviter@test.te',
      inviterUuid: '1-2-3',
      inviterRoles: [RoleName.NAMES.FullUser],
    })

    expect(sharedSubscriptionInvitationRepository.save).toHaveBeenCalledWith({
      createdAt: 1,
      inviteeIdentifier: 'a75a31ce95365904ef0e0a8e6cefc1f5e99adfef81bbdb6d4499eeb10ae0ff67',
      inviteeIdentifierType: 'hash',
      inviterIdentifier: 'inviter@test.te',
      inviterIdentifierType: 'email',
      status: 'sent',
      subscriptionId: 2,
      updatedAt: 1,
    })

    expect(domainEventFactory.createSharedSubscriptionInvitationCreatedEvent).toHaveBeenCalledWith({
      inviteeIdentifier: 'a75a31ce95365904ef0e0a8e6cefc1f5e99adfef81bbdb6d4499eeb10ae0ff67',
      inviteeIdentifierType: 'hash',
      inviterEmail: 'inviter@test.te',
      inviterSubscriptionId: 2,
      sharedSubscriptionInvitationUuid: '1-2-3',
    })
    expect(domainEventPublisher.publish).toHaveBeenCalled()
  })

  it('should not create an inivitation for sharing the subscription if the inviter is on a shared subscription', async () => {
    userSubscriptionRepository.findOneByUserUuid = jest.fn().mockReturnValue({
      subscriptionId: 2,
      subscriptionType: UserSubscriptionType.Shared,
    } as jest.Mocked<UserSubscription>)

    expect(
      await createUseCase().execute({
        inviteeIdentifier: 'invitee@test.te',
        inviterUuid: '1-2-3',
        inviterEmail: 'inviter@test.te',
        inviterRoles: [RoleName.NAMES.FullUser],
      }),
    ).toEqual({
      success: false,
      refusal: 'subscription-already-shared',
    })

    expect(sharedSubscriptionInvitationRepository.save).not.toHaveBeenCalled()

    expect(domainEventFactory.createSharedSubscriptionInvitationCreatedEvent).not.toHaveBeenCalled()

    expect(domainEventPublisher.publish).not.toHaveBeenCalled()
  })

  it('should not create an invitation if it already exists', async () => {
    sharedSubscriptionInvitationRepository.findOneByInviteeAndInviterEmail = jest
      .fn()
      .mockReturnValue({ status: InvitationStatus.Sent } as jest.Mocked<SharedSubscriptionInvitation>)

    expect(
      await createUseCase().execute({
        inviteeIdentifier: 'invitee@test.te',
        inviterUuid: '1-2-3',
        inviterEmail: 'inviter@test.te',
        inviterRoles: [RoleName.NAMES.FullUser],
      }),
    ).toEqual({
      success: false,
      refusal: 'already-invited',
    })

    expect(sharedSubscriptionInvitationRepository.save).not.toHaveBeenCalled()

    expect(domainEventFactory.createSharedSubscriptionInvitationCreatedEvent).not.toHaveBeenCalled()
    expect(domainEventPublisher.publish).not.toHaveBeenCalled()
  })

  it('should create an invitation if it already exists but was canceled', async () => {
    sharedSubscriptionInvitationRepository.findOneByInviteeAndInviterEmail = jest
      .fn()
      .mockReturnValue({ status: InvitationStatus.Canceled } as jest.Mocked<SharedSubscriptionInvitation>)

    expect(
      await createUseCase().execute({
        inviteeIdentifier: 'invitee@test.te',
        inviterUuid: '1-2-3',
        inviterEmail: 'inviter@test.te',
        inviterRoles: [RoleName.NAMES.FullUser],
      }),
    ).toEqual({
      success: true,
      sharedSubscriptionInvitationUuid: '1-2-3',
    })

    expect(sharedSubscriptionInvitationRepository.save).toHaveBeenCalled()

    expect(domainEventFactory.createSharedSubscriptionInvitationCreatedEvent).toHaveBeenCalled()
    expect(domainEventPublisher.publish).toHaveBeenCalled()
  })

  const inviteDto = {
    inviteeIdentifier: 'invitee@test.te',
    inviterUuid: '1-2-3',
    inviterEmail: 'inviter@test.te',
    inviterRoles: [RoleName.NAMES.FullUser],
  }

  it('uses the recipient preference and keeps the invitation URL in the translated message', async () => {
    userRepository.findAllByUsernameOrEmail.mockResolvedValue([{ uuid: 'recipient-uuid' } as never])
    getSetting.execute.mockResolvedValue(Result.ok({ setting: {} as never, decryptedValue: 'fr' }))

    expect(await createUseCase().execute(inviteDto)).toMatchObject({ success: true })

    expect(getSetting.execute).toHaveBeenCalledWith(
      expect.objectContaining({ userUuid: 'recipient-uuid', settingName: SettingName.NAMES.AccountEmailLocale }),
    )
    expect(domainEventFactory.createEmailRequestedEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userEmail: inviteDto.inviteeIdentifier,
        subject: 'Vous avez reçu une invitation à un abonnement Standard Red Notes',
        body: expect.stringContaining("?accept-subscription-invite=1-2-3'>Accepter l’invitation"),
      }),
    )
  })

  it('uses the default language if the address matches more than one account', async () => {
    userRepository.findAllByUsernameOrEmail.mockResolvedValue([{ uuid: 'one' } as never, { uuid: 'two' } as never])

    expect(await createUseCase().execute(inviteDto)).toMatchObject({ success: true })

    expect(getSetting.execute).not.toHaveBeenCalled()
    expect(domainEventFactory.createEmailRequestedEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'You have been invited to a Standard Red Notes subscription',
      }),
    )
  })

  it('runs the mutation inside the invite transaction runner and enqueues the realtime event', async () => {
    const wired = wiredInvite()

    expect(await wired.useCase().execute(inviteDto)).toMatchObject({ success: true })

    expect(wired.runnerSpy).toHaveBeenCalledTimes(1)
    expect(wired.commits).toEqual([true])
    expect(wired.resolver.resolve).toHaveBeenCalledWith(['1-2-3'], ['invitee@test.te'])
    // Enqueued inside the runner, so it commits or rolls back with the mutation.
    expect(wired.producer.recordSubscriptionInvite).toHaveBeenCalledWith(
      expect.objectContaining({ affectedUserUuids: ['affected-uuid'] }),
    )
  })

  it('tells the runner to roll back when the inviter has no subscription to share', async () => {
    userSubscriptionRepository.findOneByUserUuid = jest.fn().mockReturnValue(null)
    const wired = wiredInvite()

    expect(await wired.useCase().execute(inviteDto)).toMatchObject({ success: false })

    expect(wired.commits).toEqual([false])
    expect(wired.producer.recordSubscriptionInvite).not.toHaveBeenCalled()
  })
})
