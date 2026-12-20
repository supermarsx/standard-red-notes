import { Result, SettingName, UseCaseInterface, Uuid } from '@standardrednotes/domain-core'
import { GetSettingDto } from './GetSettingDto'
import { SettingRepositoryInterface } from '../../Setting/SettingRepositoryInterface'
import { Setting } from '../../Setting/Setting'
import { SettingCrypterInterface } from '../../Setting/SettingCrypterInterface'
import { VerifyUserServerPassword } from '../VerifyUserServerPassword/VerifyUserServerPassword'

const TOKEN_FEATURE_SETTINGS = [
  SettingName.NAMES.CollaborationEnabled,
  SettingName.NAMES.LiveSyncEnabled,
  SettingName.NAMES.AiEnabled,
  SettingName.NAMES.AiRequestLimit,
  SettingName.NAMES.AiFiveHourTokenLimit,
  SettingName.NAMES.AiWeeklyTokenLimit,
  SettingName.NAMES.WorkflowsEnabled,
  SettingName.NAMES.CaldavEnabled,
  SettingName.NAMES.DavBridgeAllowed,
  SettingName.NAMES.OcrServerAllowed,
]

export class GetSetting implements UseCaseInterface<{ setting: Setting; decryptedValue?: string | null }> {
  constructor(
    private settingRepository: SettingRepositoryInterface,
    private settingCrypter: SettingCrypterInterface,
    private verifyUserServerPassword: VerifyUserServerPassword,
  ) {}

  /** Fresh, internal-only projection of the fixed feature and quota fields used to mint a token. */
  async readTokenFeatureSettings(userUuid: string): Promise<Map<string, string | null>> {
    const values = new Map<string, string | null>()
    let rows: Setting[]
    try {
      rows = await this.settingRepository.findLatestByNamesAndUserUuid(TOKEN_FEATURE_SETTINGS, userUuid)
    } catch {
      // An unavailable authority denies grants, including the default-on flags.
      return new Map(TOKEN_FEATURE_SETTINGS.map((name) => [name, 'false']))
    }
    for (const row of rows) {
      try {
        values.set(row.props.name, await this.settingCrypter.decryptSettingValue(row, userUuid))
      } catch {
        values.set(row.props.name, 'false')
      }
    }
    return values
  }

  async execute(dto: GetSettingDto): Promise<Result<{ setting: Setting; decryptedValue?: string | null }>> {
    const userUuidOrError = Uuid.create(dto.userUuid)
    if (userUuidOrError.isFailed()) {
      return Result.fail(userUuidOrError.getError())
    }
    const userUuid = userUuidOrError.getValue()

    const settingNameOrError = SettingName.create(dto.settingName)
    if (settingNameOrError.isFailed()) {
      return Result.fail(settingNameOrError.getError())
    }
    const settingName = settingNameOrError.getValue()

    if (settingName.isASubscriptionSetting()) {
      return Result.fail(`Setting ${settingName.value} is a subscription setting!`)
    }

    if (dto.shouldVerifyUserServerPassword && [SettingName.NAMES.RecoveryCodes].includes(settingName.value)) {
      const verifyUserServerPasswordResult = await this.verifyUserServerPassword.execute({
        userUuid: dto.userUuid,
        serverPassword: dto.serverPassword,
        authTokenVersion: dto.authTokenVersion,
      })

      if (verifyUserServerPasswordResult.isFailed()) {
        return Result.fail(verifyUserServerPasswordResult.getError())
      }
    }

    const setting = await this.settingRepository.findLastByNameAndUserUuid(settingName.value, userUuid.value)
    if (setting === null) {
      return Result.fail(`Setting ${settingName.value} for user ${dto.userUuid} not found!`)
    }

    if (setting.props.sensitive && !dto.allowSensitiveRetrieval) {
      return Result.fail(`Setting ${settingName.value} for user ${dto.userUuid} is sensitive!`)
    }

    if (dto.decrypted) {
      const decryptedValue = await this.settingCrypter.decryptSettingValue(setting, userUuid.value)

      return Result.ok({
        setting,
        decryptedValue,
      })
    }

    return Result.ok({
      setting,
    })
  }
}
