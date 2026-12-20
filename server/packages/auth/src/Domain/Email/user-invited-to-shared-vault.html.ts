import { safeHtml } from '@standardrednotes/common'
import type { EmailLocale } from '@standardrednotes/domain-core'
import { ACCOUNT_EMAIL_COPY } from './AccountEmailCopy'

export function html(locale: EmailLocale): string {
  const copy = ACCOUNT_EMAIL_COPY[locale]
  const direction = locale === 'ar' ? 'rtl' : 'ltr'
  return safeHtml`
<div lang="${locale}" dir="${direction}">
<p>${copy.hello}</p>

<p>${copy.vaultIntro}</p>

<p>${copy.vaultInstructions}</p>

<ol>
    <li>${copy.openSettings}</li>
    <li>${copy.openVaults}</li>
    <li>${copy.acceptInvite}</li>
</ol>

<p>${copy.helpBefore}<a href="https://supermarsx.github.io/standard-red-notes/app-guide.html">${copy.helpLink}</a>${copy.helpAfter}</p>

<p>${copy.signOff}</p>
<p>Standard Red Notes</p>
</div>
`
}
