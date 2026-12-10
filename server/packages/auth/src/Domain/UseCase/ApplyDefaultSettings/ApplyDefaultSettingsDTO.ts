import type { EmailLocale } from '@standardnotes/domain-core'

export interface ApplyDefaultSettingsDTO {
  userUuid: string
  userName: string
  emailLocale?: EmailLocale
}
