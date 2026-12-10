const metadata = require('../src/javascripts/Internationalization/Resources/browserMetadata.json')

const appName = 'Standard Red Notes'
const entryFile = (locale) => (locale === 'en-US' ? 'index.html' : `index.${locale}.html`)
const manifestFile = (locale) => (locale === 'en-US' ? 'manifest.webmanifest' : `manifest.${locale}.webmanifest`)
const entryLink = (locale) => (locale === 'en-US' ? './' : entryFile(locale))
const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapedCopy = (value) => value.replace('{{appName}}', appName).replace(/[&<>"']/g, (char) => htmlEntities[char])

function localizeWebShell(content, locale, demo) {
  const copy = metadata[locale]
  const alternateLinks = Object.keys(metadata).map(
    (code) => `    <link rel="alternate" hreflang="${code}" href="${entryLink(code)}" />`,
  )
  const links = [
    `    <link rel="canonical" href="${entryLink(locale)}" />`,
    '    <link rel="alternate" hreflang="x-default" href="./" />',
    ...alternateLinks,
  ]
  const entryLocale = locale === 'en-US' ? '' : ` data-entry-locale="${locale}"`
  return content
    .toString()
    .replace(/<html(?:\s[^>]*)?>/, `<html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}"${entryLocale}>`)
    .replace(/(<title\b[^>]*>)[^<]*(<\/title>)/, (_, opening, closing) => {
      return opening + escapedCopy(demo ? copy.demoName : copy.notesTitle) + closing
    })
    .replace(/<meta\b[^>]*data-localized-copy="(\w+)"[^>]*>/g, (tag, key) =>
      tag.replace(/\bcontent="[^"]*"/, () => `content="${escapedCopy(copy[key])}"`),
    )
    .replace(/<link\b[^>]*data-localized-manifest[^>]*>/, (tag) =>
      tag.replace('href="manifest.webmanifest"', `href="${manifestFile(locale)}"`),
    )
    .replace(/^  <\/head>/m, () => `${links.join('\n')}\n  </head>`)
}

module.exports = { entryFile, localizeWebShell, manifestFile }
