import type { EmailLocale } from '@standardrednotes/domain-core'

export type CreateOfflineSubscriptionTokenDTO = {
  userEmail: string
  locale?: EmailLocale
}
