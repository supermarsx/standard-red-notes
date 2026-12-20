import type { EmailLocale } from '@standardrednotes/domain-core'
import { RegistrationConfig } from '../../Registration/RegistrationConfig'

export interface SendEmailConfirmationDTO {
  userUuid: string
  email: string
  /** Request language when the account has no saved email language. */
  locale?: EmailLocale
  /** The already-resolved registration policy (carries the templates + base URL). */
  registrationConfig: RegistrationConfig
}
