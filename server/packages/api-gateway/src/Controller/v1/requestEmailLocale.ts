import { EMAIL_LOCALES, EmailLocale, isEmailLocale } from '@standardrednotes/domain-core'
import type { Request } from 'express'

export function requestEmailLocale(request: Request, requested: unknown): EmailLocale | undefined {
  if (isEmailLocale(requested)) {
    return requested
  }
  const accepted = request.headers?.['accept-language'] && request.acceptsLanguages(...EMAIL_LOCALES)
  return isEmailLocale(accepted) ? accepted : undefined
}
