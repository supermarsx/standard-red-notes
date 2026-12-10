import type { EmailLocale } from '@standardnotes/domain-core'

export type CreateOfflineSubscriptionTokenDTO = {
  userEmail: string
  locale?: EmailLocale
}
