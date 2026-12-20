import type { EmailLocale } from '@standardrednotes/domain-core'

export type GenerateMagicLinkCodeDto = {
  userIdentifier: string
  locale?: EmailLocale
}
