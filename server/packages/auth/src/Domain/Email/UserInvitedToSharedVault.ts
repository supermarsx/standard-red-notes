import type { EmailLocale } from '@standardrednotes/domain-core'
import { ACCOUNT_EMAIL_COPY } from './AccountEmailCopy'
import { html } from './user-invited-to-shared-vault.html'

export function getSubject(locale: EmailLocale = 'en-US'): string {
  return ACCOUNT_EMAIL_COPY[locale].vaultSubject
}

export function getBody(locale: EmailLocale = 'en-US'): string {
  return html(locale)
}
