import { SettingsList } from './SettingsList'
import { API_MESSAGE_INVALID_SESSION } from '@standardrednotes/services'
import { getErrorFromErrorResponse, HttpStatusCode, isErrorResponse, User } from '@standardrednotes/responses'
import { SettingsServerInterface } from './SettingsServerInterface'
import { SettingName } from '@standardnotes/domain-core'

/**
 * SettingsGateway coordinates communication with the API service
 * wrapping the userUuid provision for simpler consumption
 */
export class SettingsGateway {
  constructor(
    private readonly settingsApi: SettingsServerInterface,
    private readonly userProvider: { getUser: () => User | undefined },
  ) {}

  isReadyForModification(): boolean {
    return this.getUser() != undefined
  }

  private getUser() {
    return this.userProvider.getUser()
  }

  private get userUuid() {
    const user = this.getUser()
    if (user == undefined || user.uuid == undefined) {
      throw new Error(API_MESSAGE_INVALID_SESSION)
    }
    return user.uuid
  }

  async listSettings() {
    const response = await this.settingsApi.listSettings(this.userUuid)

    if (isErrorResponse(response)) {
      throw new Error(getErrorFromErrorResponse(response).message)
    }

    if (response.data == undefined || response.data.settings == undefined) {
      return new SettingsList([])
    }

    const settings: SettingsList = new SettingsList(response.data.settings)
    return settings
  }

  async getSetting(name: SettingName, serverPassword?: string): Promise<string | undefined> {
    return this.getRawSetting(name.value, serverPassword)
  }

  async getSubscriptionSetting(name: SettingName): Promise<string | undefined> {
    return (await this.getSubscriptionSettingDetail(name)).value
  }

  /**
   * Standard Red Notes: the same read as `getSubscriptionSetting`, keeping the
   * server's `origin` alongside the value.
   *
   * It exists as a SEPARATE method rather than a widened return type so no
   * existing caller changes shape. `origin` says whether a value is a stored
   * per-account row or an EFFECTIVE one the server derived — which for
   * `FILE_UPLOAD_BYTES_LIMIT` is the difference between a limit somebody set and
   * the default the upload-token minter happens to apply. Both are true answers
   * and only one of them is a decision anybody made.
   *
   * An absent value and an absent origin are returned as an object with both
   * absent, never as `undefined`: a caller that needs to tell "no figure" from "no
   * answer" gets that from the thrown/not-thrown distinction, exactly as before.
   */
  async getSubscriptionSettingDetail(name: SettingName): Promise<{ value?: string; origin?: string }> {
    if (!name.isASubscriptionSetting()) {
      throw new Error(`Setting ${name.value} is not a subscription setting`)
    }

    const response = await this.settingsApi.getSubscriptionSetting(this.userUuid, name.value)

    if (response.status === HttpStatusCode.BadRequest) {
      return {}
    }

    if (isErrorResponse(response)) {
      throw new Error(getErrorFromErrorResponse(response).message)
    }

    const setting = response?.data?.setting

    return {
      ...(setting?.value == undefined ? {} : { value: setting.value }),
      ...(setting?.origin == undefined ? {} : { origin: setting.origin }),
    }
  }

  async updateSubscriptionSetting(name: SettingName, payload: string, sensitive: boolean): Promise<void> {
    const response = await this.settingsApi.updateSubscriptionSetting(this.userUuid, name.value, payload, sensitive)
    if (isErrorResponse(response)) {
      throw new Error(getErrorFromErrorResponse(response).message)
    }
  }

  async getDoesSensitiveSettingExist(name: SettingName): Promise<boolean> {
    if (!name.isSensitive()) {
      throw new Error(`Setting ${name.value} is not sensitive`)
    }

    return this.getDoesRawSensitiveSettingExist(name.value)
  }

  async getDoesRawSensitiveSettingExist(settingName: string): Promise<boolean> {
    const response = await this.settingsApi.getSetting(this.userUuid, settingName)

    if (response.status === HttpStatusCode.BadRequest) {
      return false
    }

    if (isErrorResponse(response)) {
      throw new Error(getErrorFromErrorResponse(response).message)
    }

    return response.data?.success ?? false
  }

  async updateSetting(name: SettingName, payload: string, sensitive: boolean, totpToken?: string): Promise<void> {
    return this.updateRawSetting(name.value, payload, sensitive, totpToken)
  }

  async deleteSetting(name: SettingName, serverPassword?: string): Promise<void> {
    return this.deleteRawSetting(name.value, serverPassword)
  }

  /**
   * Addresses server-recognized settings by raw name when the published
   * client-side SettingName enum does not yet include them. The server remains
   * responsible for validating the name.
   */
  async getRawSetting(settingName: string, serverPassword?: string): Promise<string | undefined> {
    const response = await this.settingsApi.getSetting(this.userUuid, settingName, serverPassword)

    if (response.status === HttpStatusCode.BadRequest) {
      return undefined
    }

    if (isErrorResponse(response)) {
      throw new Error(getErrorFromErrorResponse(response).message)
    }

    return response?.data?.setting?.value ?? undefined
  }

  async updateRawSetting(settingName: string, payload: string, sensitive: boolean, totpToken?: string): Promise<void> {
    const response = await this.settingsApi.updateSetting(this.userUuid, settingName, payload, sensitive, totpToken)
    if (isErrorResponse(response)) {
      throw new Error(getErrorFromErrorResponse(response).message)
    }
  }

  async deleteRawSetting(settingName: string, serverPassword?: string): Promise<void> {
    const response = await this.settingsApi.deleteSetting(this.userUuid, settingName, serverPassword)
    if (isErrorResponse(response)) {
      throw new Error(getErrorFromErrorResponse(response).message)
    }
  }

  async getMfaSecret(): Promise<string> {
    const response = await this.settingsApi.getMfaSecret(this.userUuid)
    if (isErrorResponse(response)) {
      throw new Error(getErrorFromErrorResponse(response).message)
    }
    return response.data.secret
  }

  deinit() {
    ;(this.settingsApi as unknown) = undefined
    ;(this.userProvider as unknown) = undefined
  }
}
