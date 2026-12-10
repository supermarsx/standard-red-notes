import type { EmailLocale } from '@standardnotes/domain-core'

export type GenerateMagicLinkCodeDto = {
  userIdentifier: string
  locale?: EmailLocale
}
