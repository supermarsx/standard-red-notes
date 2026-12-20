import type { EmailLocale } from '@standardrednotes/domain-core'
import { SUBSCRIPTION_EMAIL_COPY } from './SubscriptionEmailCopy'
import { html } from './shared-subscription-invitation-created.html'

export function getSubject(locale: EmailLocale = 'en-US'): string {
  return SUBSCRIPTION_EMAIL_COPY[locale].inviteSubject
}

export function getBody(inviterIdentifier: string, inviteUuid: string, locale: EmailLocale = 'en-US'): string {
  return html(inviterIdentifier, inviteUuid, locale)
}
