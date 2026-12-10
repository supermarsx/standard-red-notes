// The hosted iframe widgets use different locale codes from the charting library.
const widgetLocaleByAppLocale: Readonly<Partial<Record<string, string>>> = {
  ar: 'ar_AE',
  de: 'de_DE',
  es: 'es',
  fr: 'fr',
  it: 'it',
  ja: 'ja',
  ko: 'kr',
  pl: 'pl',
  'pt-BR': 'br',
  'pt-PT': 'br',
  ru: 'ru',
  tr: 'tr',
  'zh-CN': 'zh_CN',
}

export function tradingViewLocale(appLocale: string): string {
  return widgetLocaleByAppLocale[appLocale] ?? 'en'
}
