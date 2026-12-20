import type { EmailLocale } from '@standardrednotes/domain-core'
import { SIGN_IN_EMAIL_COPY } from './SignInEmailCopy'
import { html } from './user-signed-in.html'

export function getSubject(email: string, locale: EmailLocale = 'en-US'): string {
  return SIGN_IN_EMAIL_COPY[locale].subject.replace('{{email}}', () => email)
}

export function getBody(
  email: string,
  device: string,
  browser: string,
  date: Date,
  locale: EmailLocale = 'en-US',
): string {
  const timestamp = date.toLocaleString(locale, { timeZone: 'UTC', timeZoneName: 'short' })
  return html(email, device, browser, timestamp, locale)
}
