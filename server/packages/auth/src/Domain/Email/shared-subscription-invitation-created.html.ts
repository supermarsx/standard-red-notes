import { safeHtml } from '@standardrednotes/common'
import type { EmailLocale } from '@standardrednotes/domain-core'
import { ACCOUNT_EMAIL_COPY } from './AccountEmailCopy'
import { SUBSCRIPTION_EMAIL_COPY } from './SubscriptionEmailCopy'

export function html(inviterIdentifier: string, inviteUuid: string, locale: EmailLocale): string {
  const copy = SUBSCRIPTION_EMAIL_COPY[locale]
  const direction = locale === 'ar' ? 'rtl' : 'ltr'
  return safeHtml`<div lang="${locale}" dir="${direction}">
<p>${ACCOUNT_EMAIL_COPY[locale].hello}</p>
<p>${copy.inviteIntro.replace('{{inviter}}', () => inviterIdentifier)}</p>
<p>
  <a href='https://app.standardnotes.com/?accept-subscription-invite=${inviteUuid}'>${copy.acceptInvite}</a>
</p>
</div>`
}
