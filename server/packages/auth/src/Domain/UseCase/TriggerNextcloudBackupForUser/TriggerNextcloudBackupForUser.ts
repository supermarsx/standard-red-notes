import { Result, SettingName, UseCaseInterface, Uuid } from '@standardrednotes/domain-core'
import { NextcloudBackupFrequency } from '@standardrednotes/settings'

import { TriggerNextcloudBackupForUserDTO } from './TriggerNextcloudBackupForUserDTO'
import { GetUserKeyParams } from '../GetUserKeyParams/GetUserKeyParams'
import { GetSetting } from '../GetSetting/GetSetting'
import { DomainEventPublisherInterface } from '@standardrednotes/domain-events'
import { DomainEventFactoryInterface } from '../../Event/DomainEventFactoryInterface'

/**
 * Standard Red Notes: per-user trigger for a scheduled Nextcloud backup.
 *
 * Mirrors TriggerEmailBackupForUser, but the per-user gate is SMTP-style
 * COMPLETENESS rather than a role permission: the user must have a recurring
 * frequency (daily|weekly|monthly), a destination URL, and an app password set.
 * This use case resolves those settings auth-side (decrypting the SENSITIVE app
 * password), fetches the user's key params, and publishes a
 * NEXTCLOUD_BACKUP_REQUESTED event carrying the destination + credential so the
 * syncing-server handler (which owns item access) can perform the WebDAV upload.
 */
export class TriggerNextcloudBackupForUser implements UseCaseInterface<void> {
  constructor(
    private getUserKeyParamsUseCase: GetUserKeyParams,
    private getSetting: GetSetting,
    private domainEventPublisher: DomainEventPublisherInterface,
    private domainEventFactory: DomainEventFactoryInterface,
  ) {}

  async execute(dto: TriggerNextcloudBackupForUserDTO): Promise<Result<void>> {
    const userUuidOrError = Uuid.create(dto.userUuid)
    if (userUuidOrError.isFailed()) {
      return Result.fail(userUuidOrError.getError())
    }
    const userUuid = userUuidOrError.getValue()
    const requestUuidOrError = Uuid.create(dto.requestUuid)
    if (requestUuidOrError.isFailed()) {
      return Result.fail(requestUuidOrError.getError())
    }

    // Standard Red Notes: per-user admin gate. The operator must opt this user in
    // via the admin panel (NEXTCLOUD_BACKUP_ALLOWED === 'true'). This composes with
    // the operator master switch (NEXTCLOUD_BACKUPS_ENABLED, enforced upstream in
    // TriggerNextcloudBackupForAllUsers) and the per-user completeness checks below.
    // Default OFF: absent/anything-but-'true' skips the upload.
    const allowed = await this.getUnsensitiveSetting(userUuid.value, SettingName.NAMES.NextcloudBackupAllowed)
    if (allowed !== 'true') {
      return Result.fail(`User ${userUuid.value} is not allowed Nextcloud backups by an administrator`)
    }

    const frequency = await this.getUnsensitiveSetting(userUuid.value, SettingName.NAMES.NextcloudBackupFrequency)
    if (frequency === null || !this.isRecurringFrequency(frequency)) {
      return Result.fail(`User ${userUuid.value} does not have a recurring Nextcloud backup frequency configured`)
    }

    const url = await this.getUnsensitiveSetting(userUuid.value, SettingName.NAMES.NextcloudBackupUrl)
    if (url === null || url.trim() === '') {
      return Result.fail(`User ${userUuid.value} does not have a Nextcloud backup URL configured`)
    }

    const appPassword = await this.getSensitiveSetting(userUuid.value, SettingName.NAMES.NextcloudBackupAppPassword)
    if (appPassword === null || appPassword.trim() === '') {
      return Result.fail(`User ${userUuid.value} does not have a Nextcloud backup app password configured`)
    }

    // An empty folder intentionally targets the user's WebDAV root. Preserve
    // that established behavior; the WebDAV client still rejects malformed
    // leading, trailing, interior-empty, and dot path components.
    const folder = (await this.getUnsensitiveSetting(userUuid.value, SettingName.NAMES.NextcloudBackupFolder)) ?? ''

    const keyParamsResponse = await this.getUserKeyParamsUseCase.execute({
      userUuid: userUuid.value,
      authenticated: false,
    })

    await this.domainEventPublisher.publish(
      this.domainEventFactory.createNextcloudBackupRequestedEvent({
        userUuid: userUuid.value,
        requestUuid: requestUuidOrError.getValue().value,
        keyParams: keyParamsResponse.keyParams,
        nextcloudUrl: url,
        nextcloudFolder: folder,
        nextcloudAppPassword: appPassword,
      }),
    )

    return Result.ok()
  }

  private isRecurringFrequency(value: string): boolean {
    return (
      value === NextcloudBackupFrequency.Daily ||
      value === NextcloudBackupFrequency.Weekly ||
      value === NextcloudBackupFrequency.Monthly
    )
  }

  private async getUnsensitiveSetting(userUuid: string, settingName: string): Promise<string | null> {
    const result = await this.getSetting.execute({
      userUuid,
      settingName,
      allowSensitiveRetrieval: false,
      decrypted: true,
    })

    if (result.isFailed()) {
      return null
    }

    return result.getValue().decryptedValue ?? null
  }

  private async getSensitiveSetting(userUuid: string, settingName: string): Promise<string | null> {
    const result = await this.getSetting.execute({
      userUuid,
      settingName,
      allowSensitiveRetrieval: true,
      decrypted: true,
    })

    if (result.isFailed()) {
      return null
    }

    return result.getValue().decryptedValue ?? null
  }
}
