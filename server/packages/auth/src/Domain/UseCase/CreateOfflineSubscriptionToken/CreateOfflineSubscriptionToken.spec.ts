import 'reflect-metadata'

import { Result } from '@standardrednotes/domain-core'
import { CryptoNode } from '@standardrednotes/sncrypto-node'
import { TimerInterface } from '@standardrednotes/time'
import { OfflineSubscriptionTokenRepositoryInterface } from '../../Auth/OfflineSubscriptionTokenRepositoryInterface'

import { CreateOfflineSubscriptionToken } from './CreateOfflineSubscriptionToken'
import { DomainEventPublisherInterface, EmailRequestedEvent } from '@standardrednotes/domain-events'
import { DomainEventFactoryInterface } from '../../Event/DomainEventFactoryInterface'
import { OfflineUserSubscriptionRepositoryInterface } from '../../Subscription/OfflineUserSubscriptionRepositoryInterface'
import { OfflineUserSubscription } from '../../Subscription/OfflineUserSubscription'
import { Logger } from 'winston'
import { UserRepositoryInterface } from '../../User/UserRepositoryInterface'
import { GetSetting } from '../GetSetting/GetSetting'

describe('CreateOfflineSubscriptionToken', () => {
  let offlineSubscriptionTokenRepository: OfflineSubscriptionTokenRepositoryInterface
  let offlineUserSubscriptionRepository: OfflineUserSubscriptionRepositoryInterface
  let cryptoNode: CryptoNode
  let domainEventPublisher: DomainEventPublisherInterface
  let domainEventFactory: DomainEventFactoryInterface
  let timer: TimerInterface
  let logger: Logger
  let userRepository: jest.Mocked<UserRepositoryInterface>
  let getSetting: jest.Mocked<GetSetting>

  const createUseCase = () =>
    new CreateOfflineSubscriptionToken(
      offlineSubscriptionTokenRepository,
      offlineUserSubscriptionRepository,
      cryptoNode,
      domainEventPublisher,
      domainEventFactory,
      timer,
      logger,
      userRepository,
      getSetting,
    )

  beforeEach(() => {
    offlineSubscriptionTokenRepository = {} as jest.Mocked<OfflineSubscriptionTokenRepositoryInterface>
    offlineSubscriptionTokenRepository.save = jest.fn()

    offlineUserSubscriptionRepository = {} as jest.Mocked<OfflineUserSubscriptionRepositoryInterface>
    offlineUserSubscriptionRepository.findOneByEmail = jest
      .fn()
      .mockReturnValue({ cancelled: false, endsAt: 100 } as jest.Mocked<OfflineUserSubscription>)

    cryptoNode = {} as jest.Mocked<CryptoNode>
    cryptoNode.generateRandomKey = jest.fn().mockReturnValueOnce('random-string')

    domainEventPublisher = {} as jest.Mocked<DomainEventPublisherInterface>
    domainEventPublisher.publish = jest.fn()

    domainEventFactory = {} as jest.Mocked<DomainEventFactoryInterface>
    domainEventFactory.createEmailRequestedEvent = jest.fn().mockReturnValue({} as jest.Mocked<EmailRequestedEvent>)

    timer = {} as jest.Mocked<TimerInterface>
    timer.convertStringDateToMicroseconds = jest.fn().mockReturnValue(1)
    timer.getUTCDateNHoursAhead = jest.fn().mockReturnValue(new Date(1))
    timer.getTimestampInMicroseconds = jest.fn().mockReturnValue(3)

    logger = {} as jest.Mocked<Logger>
    logger.debug = jest.fn()
    userRepository = {
      findAllByUsernameOrEmail: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<UserRepositoryInterface>
    getSetting = { execute: jest.fn() } as unknown as jest.Mocked<GetSetting>
  })

  it('should create an offline subscription token and persist it', async () => {
    await createUseCase().execute({
      userEmail: 'test@test.com',
    })

    expect(offlineSubscriptionTokenRepository.save).toHaveBeenCalledWith({
      userEmail: 'test@test.com',
      token: 'random-string',
      expiresAt: 1,
    })

    expect(domainEventFactory.createEmailRequestedEvent).toHaveBeenCalled()
    expect(domainEventPublisher.publish).toHaveBeenCalled()
    expect(logger.debug).toHaveBeenCalledWith('Created offline subscription token', {
      expiresAt: 1,
    })
    expect(JSON.stringify((logger.debug as jest.Mock).mock.calls)).not.toContain('random-string')
    expect(JSON.stringify((logger.debug as jest.Mock).mock.calls)).not.toContain('test@test.com')
  })

  it('should not create an offline subscription token if email has no offline subscription', async () => {
    offlineUserSubscriptionRepository.findOneByEmail = jest.fn().mockReturnValue(null)

    expect(
      await createUseCase().execute({
        userEmail: 'test@test.com',
      }),
    ).toEqual({
      success: false,
      error: 'no-subscription',
    })

    expect(offlineSubscriptionTokenRepository.save).not.toHaveBeenCalled()
    expect(domainEventFactory.createEmailRequestedEvent).not.toHaveBeenCalled()
    expect(domainEventPublisher.publish).not.toHaveBeenCalled()
    expect(userRepository.findAllByUsernameOrEmail).not.toHaveBeenCalled()
  })

  it('uses the requested language for an offline subscriber without an account', async () => {
    await createUseCase().execute({ userEmail: 'test@test.com', locale: 'pt-PT' })

    expect(getSetting.execute).not.toHaveBeenCalled()
    expect(domainEventFactory.createEmailRequestedEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'Acesso ao painel da sua subscrição do Standard Red Notes',
        body: expect.stringContaining('subscription_token=random-string&amp;email=test@test.com'),
      }),
    )
  })

  it('prefers the recipient account language over the request language', async () => {
    userRepository.findAllByUsernameOrEmail.mockResolvedValue([{ uuid: 'recipient-uuid' } as never])
    getSetting.execute.mockResolvedValue(Result.ok({ setting: {} as never, decryptedValue: 'ar' }))

    await createUseCase().execute({ userEmail: 'test@test.com', locale: 'pt-PT' })

    expect(domainEventFactory.createEmailRequestedEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'الوصول إلى لوحة إدارة اشتراك Standard Red Notes',
        body: expect.stringContaining('lang="ar" dir="rtl"'),
      }),
    )
  })
})
