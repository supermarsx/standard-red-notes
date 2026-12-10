import { applyDocumentLanguage, resolveStartupInterfaceLanguage } from './deviceLanguage'
import messages from './Resources/errorPages.json'
import { DEFAULT_LOCALE } from './Locales'

const language = resolveStartupInterfaceLanguage()
const catalog: Readonly<Record<string, (typeof messages)['en-US']>> = messages
const copy = catalog[language] ?? catalog[DEFAULT_LOCALE]
const code = document.documentElement.dataset.errorCode
const ownerHelp = document.querySelector('[data-error-owner-help]')
const heading = document.querySelector('h1')
const detail = document.querySelector('[data-error-detail]')

if (heading && ownerHelp && (code === '404' || code === '422' || code === '500')) {
  const page = {
    '404': { heading: copy.notFound, detail: copy.notFoundDetail },
    '422': { heading: copy.rejected, detail: copy.rejectedDetail },
    '500': { heading: copy.serverError, detail: undefined },
  }[code]
  heading.textContent = page.heading
  if (detail && page.detail) {
    detail.textContent = page.detail
  }
  ownerHelp.textContent = copy.ownerHelp
  document.title = `${code} · ${page.heading}`
  applyDocumentLanguage(language)
}
