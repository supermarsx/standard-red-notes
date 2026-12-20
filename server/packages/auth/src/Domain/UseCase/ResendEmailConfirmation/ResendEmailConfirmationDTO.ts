import type { EmailLocale } from '@standardrednotes/domain-core'

export interface ResendEmailConfirmationDTO {
  email: string
  locale?: EmailLocale
}
