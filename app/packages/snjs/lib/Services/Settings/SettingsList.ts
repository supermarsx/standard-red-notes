import { SettingName } from '@standardnotes/domain-core'
import { SettingData } from '@standardrednotes/responses'
import {
  MuteSignInEmailsOption,
  EmailBackupFrequency,
  LogSessionUserAgentOption,
  MuteMarketingEmailsOption,
} from '@standardnotes/settings'

type SettingType = EmailBackupFrequency | LogSessionUserAgentOption | MuteSignInEmailsOption | MuteMarketingEmailsOption

export class SettingsList {
  private map: Partial<Record<string, SettingData>> = {}

  constructor(settings: SettingData[]) {
    for (const setting of settings) {
      this.map[setting.name] = setting
    }
  }

  getSettingValue<T = SettingType, D = SettingType>(settingName: SettingName, defaultValue: D): T {
    return this.getRawSettingValue(settingName.value, defaultValue)
  }

  /**
   * Reads a server-recognized setting whose name is not yet available in the
   * client's published SettingName enum.
   */
  getRawSettingValue<T = SettingType, D = SettingType>(settingName: string, defaultValue: D): T {
    const settingData = this.map[settingName]
    return (settingData?.value as unknown as T) || (defaultValue as unknown as T)
  }
}
