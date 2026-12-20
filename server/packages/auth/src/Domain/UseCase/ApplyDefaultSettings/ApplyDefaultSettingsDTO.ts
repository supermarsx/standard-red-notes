import type { EmailLocale } from '@standardrednotes/domain-core'

export interface ApplyDefaultSettingsDTO {
  userUuid: string
  userName: string
  emailLocale?: EmailLocale
}
