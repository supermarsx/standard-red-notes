import type { EmailLocale } from '@standardrednotes/domain-core'
import { ACCOUNT_EMAIL_COPY } from './AccountEmailCopy'
import { html } from './user-email-changed.html'

export function getSubject(locale: EmailLocale = 'en-US'): string {
  return ACCOUNT_EMAIL_COPY[locale].changeSubject
}

export function getBody(newEmail: string, locale: EmailLocale = 'en-US'): string {
  return html(newEmail, locale)
}
