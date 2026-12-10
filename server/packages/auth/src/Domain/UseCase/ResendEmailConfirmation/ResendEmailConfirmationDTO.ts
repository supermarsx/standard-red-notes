import type { EmailLocale } from '@standardnotes/domain-core'

export interface ResendEmailConfirmationDTO {
  email: string
  locale?: EmailLocale
}
