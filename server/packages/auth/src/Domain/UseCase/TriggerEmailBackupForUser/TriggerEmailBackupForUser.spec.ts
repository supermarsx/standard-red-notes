import { Result, SettingName } from '@standardrednotes/domain-core'
import { DomainEventPublisherInterface, EmailBackupRequestedEvent } from '@standardrednotes/domain-events'

import { RoleServiceInterface } from '../../Role/RoleServiceInterface'
import { GetUserKeyParams } from '../GetUserKeyParams/GetUserKeyParams'
import { TriggerEmailBackupForUser } from './TriggerEmailBackupForUser'
import { DomainEventFactoryInterface } from '../../Event/DomainEventFactoryInterface'
import { GetSetting } from '../GetSetting/GetSetting'

describe('TriggerEmailBackupForUser', () => {
  let roleService: RoleServiceInterface
  let getUserKeyParamsUseCase: GetUserKeyParams
  let domainEventPublisher: DomainEventPublisherInterface
  let domainEventFactory: DomainEventFactoryInterface
  let emailBackupsEnabled: boolean
  let getSetting: jest.Mocked<GetSetting>

  const createUseCase = () =>
    new TriggerEmailBackupForUser(
      roleService,
      getUserKeyParamsUseCase,
      domainEventPublisher,
      domainEventFactory,
      emailBackupsEnabled,
      getSetting,
    )

  beforeEach(() => {
    roleService = {} as jest.Mocked<RoleServiceInterface>
    roleService.userHasPermission = jest.fn().mockResolvedValue(true)

    getUserKeyParamsUseCase = {} as jest.Mocked<GetUserKeyParams>
    getUserKeyParamsUseCase.execute = jest.fn().mockResolvedValue({ keyParams: {} })

    domainEventPublisher = {} as jest.Mocked<DomainEventPublisherInterface>
    domainEventPublisher.publish = jest.fn()

    domainEventFactory = {} as jest.Mocked<DomainEventFactoryInterface>
    domainEventFactory.createEmailBackupRequestedEvent = jest.fn().mockReturnValue({} as EmailBackupRequestedEvent)

    emailBackupsEnabled = true
    getSetting = {
      execute: jest.fn().mockResolvedValue(Result.fail('Missing locale')),
    } as unknown as jest.Mocked<GetSetting>
  })

  it('publishes EmailBackupRequestedEvent', async () => {
    const useCase = createUseCase()

    const result = await useCase.execute({ userUuid: '00000000-0000-0000-0000-000000000000' })

    expect(result.isFailed()).toBeFalsy()
    expect(domainEventFactory.createEmailBackupRequestedEvent).toHaveBeenCalledWith(
      '00000000-0000-0000-0000-000000000000',
      {},
      undefined,
    )
  })

  it('passes the saved backup email language to the event factory', async () => {
    const userUuid = '00000000-0000-0000-0000-000000000000'
    getSetting.execute.mockResolvedValue(Result.ok({ setting: {} as never, decryptedValue: 'pt-PT' }))

    await createUseCase().execute({ userUuid })

    expect(getSetting.execute).toHaveBeenCalledWith({
      userUuid,
      settingName: SettingName.NAMES.EmailBackupLocale,
      decrypted: true,
      allowSensitiveRetrieval: false,
    })
    expect(domainEventFactory.createEmailBackupRequestedEvent).toHaveBeenCalledWith(userUuid, {}, 'pt-PT')
  })

  it('returns error if user uuid is invalid', async () => {
    const useCase = createUseCase()

    const result = await useCase.execute({ userUuid: 'invalid-uuid' })

    expect(result.isFailed()).toBe(true)
  })

  it('returns error if user is not permitted for email backups', async () => {
    roleService.userHasPermission = jest.fn().mockResolvedValue(false)
    const useCase = createUseCase()

    const result = await useCase.execute({ userUuid: '00000000-0000-0000-0000-000000000000' })

    expect(result.isFailed()).toBe(true)
  })

  it('does not inspect the user or publish when the operator switch is off', async () => {
    emailBackupsEnabled = false

    const result = await createUseCase().execute({ userUuid: '00000000-0000-0000-0000-000000000000' })

    expect(result.isFailed()).toBe(false)
    expect(roleService.userHasPermission).not.toHaveBeenCalled()
    expect(domainEventPublisher.publish).not.toHaveBeenCalled()
  })
})
