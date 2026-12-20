import { safeHtml } from '@standardrednotes/common'
import type { EmailLocale } from '@standardrednotes/domain-core'
import { SIGN_IN_EMAIL_COPY } from './SignInEmailCopy'

export function html(email: string, device: string, browser: string, timeAndDate: string, locale: EmailLocale) {
  const copy = SIGN_IN_EMAIL_COPY[locale]
  const description = copy.intro.replace('{{email}}', () => email)
  const deviceName = !device || device === 'Unknown OS' ? copy.unknown : device
  const browserName = !browser || browser === 'Unknown Client' ? copy.unknown : browser
  const direction = locale === 'ar' ? 'rtl' : 'ltr'

  return safeHtml`
<div lang="${locale}" dir="${direction}">
<p>${copy.hello}</p>
<p>${description}</p>
<p>
  <b>${copy.device}</b>: ${deviceName}
</p>
<p>
  <b>${copy.browser}</b>: ${browserName}
</p>
<p>
  <strong>${copy.date}</strong>: <span>${timeAndDate}</span>
</p>
<p>
  ${copy.advice}
</p>
<p>
  ${copy.thanks}
  <br />
  SN
</p>
</div>
`
}
