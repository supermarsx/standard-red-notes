import { safeHtml } from '@standardrednotes/common'
import type { EmailLocale } from '@standardrednotes/domain-core'
import { ACCOUNT_EMAIL_COPY } from './AccountEmailCopy'
import { SUBSCRIPTION_EMAIL_COPY } from './SubscriptionEmailCopy'

export function html(userEmail: string, offlineSubscriptionDashboardUrl: string, locale: EmailLocale): string {
  const copy = SUBSCRIPTION_EMAIL_COPY[locale]
  const support = ACCOUNT_EMAIL_COPY[locale]
  const direction = locale === 'ar' ? 'rtl' : 'ltr'

  return safeHtml`<div class="sn-component" lang="${locale}" dir="${direction}">
<div class="sk-panel static">
  <div class="sk-panel-content">
    <div class="sk-panel-section">
      <h1 class="h1 title sk-panel-row">
        <div class="sk-panel-column">
          ${copy.dashboardTitle}
        </div>
      </h1>
      <div class="faded sk-panel-row small">${copy.registeredEmail.replace('{{email}}', () => userEmail)}</div>
    </div>
    <div class="sk-panel-section">
      <div class="title">${copy.dashboardLink}: <a
          href="${offlineSubscriptionDashboardUrl}">${offlineSubscriptionDashboardUrl}</a></div>
    </div>
    <div class="sk-panel-section">
      <p>
        ${support.helpBefore}<a href="https://supermarsx.github.io/standard-red-notes/app-guide.html">${support.helpLink}</a>${support.helpAfter}
      </p>
    </div>
  </div>
</div>
</div>`
}
