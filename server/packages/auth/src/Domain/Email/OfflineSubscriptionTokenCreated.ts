import type { EmailLocale } from '@standardrednotes/domain-core'
import { SUBSCRIPTION_EMAIL_COPY } from './SubscriptionEmailCopy'
import { html } from './offline-subscription-token-created.html'

export function getSubject(locale: EmailLocale = 'en-US'): string {
  return SUBSCRIPTION_EMAIL_COPY[locale].dashboardSubject
}

export function getBody(email: string, offlineSubscriptionDashboardUrl: string, locale: EmailLocale = 'en-US'): string {
  return html(email, offlineSubscriptionDashboardUrl, locale)
}
