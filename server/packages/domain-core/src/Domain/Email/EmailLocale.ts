export const EMAIL_LOCALES = [
  'en-US',
  'en-GB',
  'ar',
  'de',
  'es',
  'fr',
  'it',
  'ja',
  'ko',
  'nl',
  'pl',
  'pt-BR',
  'pt-PT',
  'ru',
  'tr',
  'uk',
  'zh-CN',
] as const

export type EmailLocale = (typeof EMAIL_LOCALES)[number]

export function isEmailLocale(value: unknown): value is EmailLocale {
  return typeof value === 'string' && (EMAIL_LOCALES as readonly string[]).includes(value)
}
