/** Use the interface locale for case matching and treat equivalent Unicode spellings alike. */
export function normalizeSearchText(text: string, locale?: string): string {
  return normalize(text, lowercaseLocale(locale))
}

export function createSearchNormalizer(locale?: string): (text: string) => string {
  const override = lowercaseLocale(locale)
  return (text) => normalize(text, override)
}

function lowercaseLocale(locale?: string): string | undefined {
  // These languages have lowercase mappings that differ from Unicode's default.
  return /^(?:az|lt|tr)(?:-|$)/i.test(locale ?? '') ? locale : undefined
}

function normalize(text: string, locale?: string): string {
  const normalized = text.normalize('NFC')
  const lowered = locale ? normalized.toLocaleLowerCase(locale) : normalized.toLowerCase()
  return lowered === normalized ? normalized : lowered.normalize('NFC')
}
