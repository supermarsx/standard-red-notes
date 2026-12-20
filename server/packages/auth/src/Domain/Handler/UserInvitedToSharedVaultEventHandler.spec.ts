import { DomainEventPublisherInterface, UserInvitedToSharedVaultEvent } from '@standardrednotes/domain-events'
import { EmailLevel, Result, SettingName, Uuid } from '@standardrednotes/domain-core'

import { DomainEventFactoryInterface } from '../Event/DomainEventFactoryInterface'
import { getBody, getSubject } from '../Email/UserInvitedToSharedVault'
import { User } from '../User/User'
import { UserRepositoryInterface } from '../User/UserRepositoryInterface'

import { UserInvitedToSharedVaultEventHandler } from './UserInvitedToSharedVaultEventHandler'
import { GetSetting } from '../UseCase/GetSetting/GetSetting'

describe('UserInvitedToSharedVaultEventHandler', () => {
  let userRepository: UserRepositoryInterface
  let domainEventFactory: DomainEventFactoryInterface
  let domainEventPublisher: DomainEventPublisherInterface
  let getSetting: jest.Mocked<GetSetting>

  const userUuid = '00000000-0000-0000-0000-000000000000'
  const user = { uuid: userUuid, email: 'invitee@example.com' } as jest.Mocked<User>
  const emailRequestedEvent = { type: 'EMAIL_REQUESTED' }

  const eventWith = (inviteeUuid: string) =>
    ({ payload: { invite: { user_uuid: inviteeUuid } } }) as unknown as jest.Mocked<UserInvitedToSharedVaultEvent>

  const createHandler = () =>
    new UserInvitedToSharedVaultEventHandler(userRepository, domainEventFactory, domainEventPublisher, getSetting)

  beforeEach(() => {
    userRepository = {} as jest.Mocked<UserRepositoryInterface>
    userRepository.findOneByUuid = jest.fn().mockResolvedValue(user)

    domainEventFactory = {} as jest.Mocked<DomainEventFactoryInterface>
    domainEventFactory.createEmailRequestedEvent = jest.fn().mockReturnValue(emailRequestedEvent)

    domainEventPublisher = {} as jest.Mocked<DomainEventPublisherInterface>
    domainEventPublisher.publish = jest.fn().mockResolvedValue(undefined)
    getSetting = {
      execute: jest.fn().mockResolvedValue(Result.fail('No preference')),
    } as unknown as jest.Mocked<GetSetting>
  })

  it('should not publish anything if the invitee uuid is not a uuid', async () => {
    await createHandler().handle(eventWith('not-a-uuid'))

    expect(userRepository.findOneByUuid).not.toHaveBeenCalled()
    expect(domainEventPublisher.publish).not.toHaveBeenCalled()
  })

  it('should not publish anything if the invitee has no account', async () => {
    userRepository.findOneByUuid = jest.fn().mockResolvedValue(null)

    await createHandler().handle(eventWith(userUuid))

    expect(domainEventPublisher.publish).not.toHaveBeenCalled()
    expect(getSetting.execute).not.toHaveBeenCalled()
  })

  it('should request a system-level invitation email for the invitee', async () => {
    await createHandler().handle(eventWith(userUuid))

    const lookedUp = (userRepository.findOneByUuid as jest.Mock).mock.calls[0][0] as Uuid
    expect(lookedUp.value).toEqual(userUuid)

    expect(domainEventFactory.createEmailRequestedEvent).toHaveBeenCalledWith({
      body: getBody(),
      level: EmailLevel.LEVELS.System,
      subject: getSubject(),
      messageIdentifier: 'USER_INVITED_TO_SHARED_VAULT',
      userEmail: user.email,
      userUuid: user.uuid,
    })
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(emailRequestedEvent)
  })

  it('uses the invitee account language for the invitation and help link', async () => {
    getSetting.execute.mockResolvedValue(Result.ok({ setting: {} as never, decryptedValue: 'ar' }))

    await createHandler().handle(eventWith(userUuid))

    expect(getSetting.execute).toHaveBeenCalledWith(
      expect.objectContaining({ userUuid, settingName: SettingName.NAMES.AccountEmailLocale }),
    )
    expect(domainEventFactory.createEmailRequestedEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'دعوة للانضمام إلى خزنة مشتركة',
        body: expect.stringContaining('lang="ar" dir="rtl"'),
        userEmail: user.email,
      }),
    )
    const [{ body }] = (domainEventFactory.createEmailRequestedEvent as jest.Mock).mock.calls[0]
    expect(body).toContain('<a href="https://supermarsx.github.io/standard-red-notes/app-guide.html">صفحة المساعدة</a>')
  })
})
