import { Email, EmailLocale, isEmailLocale, SettingName } from '@standardrednotes/domain-core'
import { GetSetting } from '../UseCase/GetSetting/GetSetting'
import { UserRepositoryInterface } from '../User/UserRepositoryInterface'

export async function getEmailLocale(
  getSetting: GetSetting,
  userUuid: string,
  settingName: string = SettingName.NAMES.AccountEmailLocale,
): Promise<EmailLocale | undefined> {
  try {
    const result = await getSetting.execute({
      userUuid,
      settingName,
      decrypted: true,
      allowSensitiveRetrieval: false,
    })
    if (!result.isFailed()) {
      const { decryptedValue } = result.getValue()
      return isEmailLocale(decryptedValue) ? decryptedValue : undefined
    }
  } catch {
    // The optional language preference must not prevent delivery.
  }
  return undefined
}

export async function getRecipientEmailLocale(
  userRepository: UserRepositoryInterface,
  getSetting: GetSetting,
  address: string,
): Promise<EmailLocale | undefined> {
  try {
    const email = Email.create(address)
    if (email.isFailed()) {
      return undefined
    }
    const accounts = await userRepository.findAllByUsernameOrEmail(email.getValue())
    // An address shared by several workspaces does not identify a single account preference.
    return accounts.length === 1 ? await getEmailLocale(getSetting, accounts[0].uuid) : undefined
  } catch {
    return undefined
  }
}
