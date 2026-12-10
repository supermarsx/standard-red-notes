import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BrandLockup } from '@/Branding/BrandMark'

type Props = {
  token: string
}

type VerificationServiceErrorKey =
  | 'emailConfirmInvalid'
  | 'emailConfirmUsed'
  | 'emailConfirmExpired'
  | 'emailConfirmVerificationFailed'
  | 'networkAddressBlocked'

type VerifyState =
  | { status: 'verifying' }
  | { status: 'success'; alreadyConfirmed: boolean }
  | {
      status: 'error'
      key:
        VerificationServiceErrorKey | 'emailConfirmInvalidOrExpired' | 'emailConfirmNetworkError' | 'signInRateLimited'
    }

const verificationErrorKeys = new Map<string, VerificationServiceErrorKey>([
  ['This confirmation link is invalid.', 'emailConfirmInvalid'],
  ['This confirmation link has already been used.', 'emailConfirmUsed'],
  ['This confirmation link has expired. Please request a new one.', 'emailConfirmExpired'],
  ['Could not verify the confirmation link.', 'emailConfirmVerificationFailed'],
  ['Your network address has been blocked by the server administrator.', 'networkAddressBlocked'],
] as const)

function verificationErrorKey(httpStatus: number, message?: string) {
  if (httpStatus === 429) {
    return 'signInRateLimited'
  }
  const knownKey = message && verificationErrorKeys.get(message)
  return (
    knownKey || (httpStatus === 400 && !message ? 'emailConfirmInvalidOrExpired' : 'emailConfirmVerificationFailed')
  )
}

/**
 * Standard Red Notes: public, unauthenticated landing for the email-confirmation
 * link. The raw token arrives in the `?email_confirmation=` query param; on mount
 * we POST it to the verify endpoint with a bare fetch (this screen has NO
 * WebApplication / session, mirroring SharedView) and show success/failure. On
 * failure the user can request a fresh link by entering their email (the resend
 * endpoint always responds uniformly, so it never reveals whether the address
 * exists).
 */
const EmailConfirmationView = ({ token }: Props) => {
  const { t, i18n } = useTranslation('auth')
  const emailInputId = useId()
  const [state, setState] = useState<VerifyState>({ status: 'verifying' })
  const [resendEmail, setResendEmail] = useState('')
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent'>('idle')

  // Reach the API at the same host the authed app uses; fall back to a relative
  // path for same-origin (reverse-proxied) deployments.
  const apiBase = ((window as { defaultSyncServer?: string }).defaultSyncServer ?? '').replace(/\/$/, '')

  useEffect(() => {
    let cancelled = false

    const verify = async () => {
      if (!token) {
        if (!cancelled) {
          setState({ status: 'error', key: 'emailConfirmInvalid' })
        }
        return
      }

      try {
        const response = await fetch(apiBase + '/v1/users/email-confirmation/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ token }),
        })
        const body = (await response.json().catch(() => null)) as {
          success?: boolean
          alreadyConfirmed?: boolean
          error?: { message?: string }
        } | null

        if (cancelled) {
          return
        }

        if (response.ok && body?.success) {
          setState({ status: 'success', alreadyConfirmed: body.alreadyConfirmed === true })
        } else {
          setState({ status: 'error', key: verificationErrorKey(response.status, body?.error?.message) })
        }
      } catch {
        if (!cancelled) {
          setState({ status: 'error', key: 'emailConfirmNetworkError' })
        }
      }
    }

    void verify()

    return () => {
      cancelled = true
    }
  }, [token, apiBase])

  const resend = async (event: React.FormEvent) => {
    event.preventDefault()
    if (resendEmail.trim() === '' || resendState === 'sending') {
      return
    }
    setResendState('sending')
    try {
      await fetch(apiBase + '/v1/users/email-confirmation/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: resendEmail.trim(), locale: i18n.language }),
      })
    } catch {
      // The endpoint responds uniformly; swallow network errors into the same
      // reassuring message so we never leak whether the address exists.
    }
    setResendState('sent')
  }

  return (
    <div className="bg-default text-foreground flex h-full w-full justify-center overflow-auto px-4 py-16">
      <div className="w-full max-w-md">
        <BrandLockup size={32} className="mb-4 justify-center text-sm" />
        <h1 className="mb-6 text-center text-2xl font-bold">{t('emailConfirmTitle')}</h1>

        {state.status === 'verifying' && (
          <div className="border-border text-passive-0 rounded border border-solid p-6 text-center" role="status">
            {t('emailConfirmVerifying')}
          </div>
        )}

        {state.status === 'success' && (
          <div className="border-info bg-info-faded rounded border border-solid p-6 text-center">
            <div role="status">
              <div className="text-info text-lg font-bold">
                {t(state.alreadyConfirmed ? 'emailConfirmAlreadyConfirmed' : 'emailConfirmConfirmed')}
              </div>
              <div className="text-passive-0 mt-2">
                {t(state.alreadyConfirmed ? 'emailConfirmAlreadyConfirmedMessage' : 'emailConfirmConfirmedMessage')}
              </div>
            </div>
            <a
              href="/"
              className="bg-info text-info-contrast mt-5 inline-block rounded px-4 py-2 font-semibold no-underline"
            >
              {t('emailConfirmContinue')}
            </a>
          </div>
        )}

        {state.status === 'error' && (
          <div className="border-border rounded border border-solid p-6">
            <div role="alert">
              <div className="text-danger text-center text-lg font-bold">{t('emailConfirmFailed')}</div>
              <div className="text-passive-0 mt-2 text-center" dir="auto">
                {t(state.key)}
              </div>
            </div>

            {resendState === 'sent' ? (
              <div
                className="border-info bg-info-faded mt-6 rounded border border-solid p-3 text-center text-sm"
                role="status"
              >
                {t('emailConfirmResendSent')}
              </div>
            ) : (
              <form onSubmit={resend} className="mt-6">
                <label className="mb-1 block text-sm font-semibold" htmlFor={emailInputId}>
                  {t('emailConfirmResendLabel')}
                </label>
                <input
                  id={emailInputId}
                  dir="ltr"
                  type="email"
                  autoComplete="email"
                  required
                  value={resendEmail}
                  onChange={(event) => setResendEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="border-border bg-default text-foreground w-full rounded border border-solid px-3 py-2"
                />
                <button
                  type="submit"
                  disabled={resendState === 'sending'}
                  className="bg-info text-info-contrast mt-3 w-full rounded px-4 py-2 font-semibold disabled:opacity-50"
                >
                  {t(resendState === 'sending' ? 'emailConfirmResendSending' : 'emailConfirmResendSubmit')}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default EmailConfirmationView
