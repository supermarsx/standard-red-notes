import { Result, SettingName, UseCaseInterface, Uuid } from '@standardrednotes/domain-core'
import { PermissionName } from '@standardnotes/features'

import { TriggerEmailBackupForUserDTO } from './TriggerEmailBackupForUserDTO'
import { RoleServiceInterface } from '../../Role/RoleServiceInterface'
import { GetUserKeyParams } from '../GetUserKeyParams/GetUserKeyParams'
import { DomainEventPublisherInterface } from '@standardrednotes/domain-events'
import { DomainEventFactoryInterface } from '../../Event/DomainEventFactoryInterface'
import { getEmailLocale } from '../../Email/GetEmailLocale'
import { GetSetting } from '../GetSetting/GetSetting'

export class TriggerEmailBackupForUser implements UseCaseInterface<void> {
  constructor(
    private roleService: RoleServiceInterface,
    private getUserKeyParamsUseCase: GetUserKeyParams,
    private domainEventPublisher: DomainEventPublisherInterface,
    private domainEventFactory: DomainEventFactoryInterface,
    private emailBackupsEnabled: boolean,
    private getSetting: GetSetting,
  ) {}

  async execute(dto: TriggerEmailBackupForUserDTO): Promise<Result<void>> {
    if (!this.emailBackupsEnabled) {
      return Result.ok()
    }

    const userUuidOrError = Uuid.create(dto.userUuid)
    if (userUuidOrError.isFailed()) {
      return Result.fail(userUuidOrError.getError())
    }
    const userUuid = userUuidOrError.getValue()

    const userIsPermittedForEmailBackups = await this.roleService.userHasPermission(
      userUuid.value,
      PermissionName.DailyEmailBackup,
    )

    if (!userIsPermittedForEmailBackups) {
      return Result.fail(`User ${userUuid.value} is not permitted for email backups`)
    }

    const keyParamsResponse = await this.getUserKeyParamsUseCase.execute({
      userUuid: userUuid.value,
      authenticated: false,
    })

    const locale = await getEmailLocale(this.getSetting, userUuid.value, SettingName.NAMES.EmailBackupLocale)
    await this.domainEventPublisher.publish(
      this.domainEventFactory.createEmailBackupRequestedEvent(userUuid.value, keyParamsResponse.keyParams, locale),
    )

    return Result.ok()
  }
}
