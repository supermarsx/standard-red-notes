import { AdminNotice } from './AdminNotice'
import DevicePairing from '../Assistant/DevicePairing'
import { FunctionComponent, useCallback, useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { escapeHtmlString } from '@standardrednotes/utils'

import { AssistantSubscriptionStatus, WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import { ToastType } from '@standardrednotes/toast'
import { confirmDialog } from '@standardrednotes/ui-services'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import {
  assistantAuthorizeOrigin,
  DEFAULT_ASSISTANT_SUBSCRIPTION_ID,
  formatSubscriptionExpiry,
  isValidAssistantPairingState,
  isValidAssistantSubscriptionId,
  safeAssistantAuthorizeUrl,
  subscriptionStatusTranslationKey,
} from '@/Assistant/subscriptionPairing'

/**
 * Standard Red Notes: GUIDED ChatGPT / Codex subscription pairing wizard.
 *
 * A proper step-by-step UI over the REAL server pairing endpoints
 * (/v1/assistant/subscription/{status,start,complete,unpair,callback}) — nothing
 * is simulated. The PKCE verifier + OAuth token exchange all happen server-side;
 * this walks the admin through the manual external-OAuth step explicitly:
 *
 *   1. Generate the authorization URL (server creates PKCE + state).
 *   2. Open it, log in to ChatGPT, and authorize (external, manual).
 *   3a. The redirect lands on the server which completes the exchange, OR
 *   3b. paste the returned code here and the server completes it.
 *   4. Success — the token is held + auto-refreshed server-side, never shown.
 */

const POLL_INTERVAL_MS = 2500
const POLL_TIMEOUT_MS = 180000

type WizardStep = 'idle' | 'authorize' | 'done'

function pairingCompletionErrorKey(message?: string) {
  switch (message) {
    case 'Subscription pairing is not configured on this server.':
      return 'assistantPairStorage'
    case 'The pairing state or authorization code is invalid.':
      return 'codexPairInvalidStateOrCode'
    case 'Pairing could not be completed. Generate a new authorization link and try again.':
      return 'codexPairCompleteFailed'
    default:
      return message ? 'assistantPairRequestFailed' : 'codexPairCodeRejected'
  }
}

const StepBadge: FunctionComponent<{ n: string; active: boolean; done: boolean }> = ({ n, active, done }) => (
  <span
    className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold ${
      done ? 'bg-success text-success-contrast' : active ? 'bg-info text-info-contrast' : 'bg-passive-4 text-foreground'
    }`}
  >
    {done ? '✓' : n}
  </span>
)

const CodexPairingWizard: FunctionComponent<{ application: WebApplication; onStatusChange?: () => void }> = ({
  application,
  onStatusChange,
}) => {
  const { t, i18n } = useTranslation('settings')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const [status, setStatus] = useState<AssistantSubscriptionStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [step, setStep] = useState<WizardStep>('idle')
  const [authorizeUrl, setAuthorizeUrl] = useState('')
  const [state, setState] = useState('')
  // Standard Red Notes: MULTIPLE pairings — an optional slot id this pairing
  // lands in, so adding another never drops the existing ones. Empty = 'default'.
  const [subscriptionId, setSubscriptionId] = useState('')
  const [activeSubscriptionId, setActiveSubscriptionId] = useState(DEFAULT_ASSISTANT_SUBSCRIPTION_ID)
  const [pastedCode, setPastedCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [polling, setPolling] = useState(false)

  const pollRef = useRef<number | null>(null)
  const timeoutRef = useRef<number | null>(null)
  const mountedRef = useRef(true)
  const activeSubscriptionIdRef = useRef(DEFAULT_ASSISTANT_SUBSCRIPTION_ID)
  // Last paired state we told the parent about. Starts unknown (null) so the
  // very first (passive) status read never notifies.
  const lastNotifiedPairedRef = useRef<boolean | null>(null)

  const refreshStatus = useCallback(async (): Promise<AssistantSubscriptionStatus> => {
    const result = await application.assistantSubscriptionStatus(activeSubscriptionIdRef.current)
    if (mountedRef.current) {
      setStatus(result)
      if (result.paired) {
        setStep('done')
      }
    }
    // Only tell the parent to refresh when the paired state actually TRANSITIONS.
    // Notifying on every passive read (mount, poll tick) made the parent reload
    // its whole view, which unmounted+remounted this wizard, which read status
    // again and notified again — an endless spinner/flicker loop.
    if (lastNotifiedPairedRef.current !== null && lastNotifiedPairedRef.current !== result.paired) {
      onStatusChange?.()
    }
    lastNotifiedPairedRef.current = result.paired
    return result
  }, [application, onStatusChange])

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current)
      pollRef.current = null
    }
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
    if (mountedRef.current) {
      setPolling(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    setLoading(true)
    void refreshStatus().finally(() => mountedRef.current && setLoading(false))
    return () => {
      mountedRef.current = false
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current)
      }
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current)
      }
    }
  }, [refreshStatus])

  const startPolling = useCallback(() => {
    stopPolling()
    setPolling(true)
    let checking = false
    const timer = window.setInterval(() => {
      if (checking) return
      checking = true
      void refreshStatus()
        .then((result) => {
          if (pollRef.current !== timer || !mountedRef.current) return
          if (result.reason && !result.paired) {
            stopPolling()
            setError('assistantPairRequestFailed')
          } else if (result.paired) {
            stopPolling()
          }
        })
        .catch(() => {
          if (pollRef.current === timer && mountedRef.current) {
            stopPolling()
            setError('assistantPairRequestFailed')
          }
        })
        .finally(() => {
          checking = false
        })
    }, POLL_INTERVAL_MS)
    pollRef.current = timer
    timeoutRef.current = window.setTimeout(() => {
      stopPolling()
      if (mountedRef.current) {
        setError('codexPairTimeout')
      }
    }, POLL_TIMEOUT_MS)
  }, [refreshStatus, stopPolling])

  const handleGenerate = useCallback(async () => {
    setError(null)
    stopPolling()
    const targetId = subscriptionId === '' ? DEFAULT_ASSISTANT_SUBSCRIPTION_ID : subscriptionId
    if (!isValidAssistantSubscriptionId(targetId)) {
      setError('codexPairInvalidId')
      return
    }
    setLoading(true)
    try {
      // Send the (optional) target slot id so multiple subscriptions can be paired.
      const { ok, status: httpStatus, data } = await application.assistantSubscriptionStart(targetId)
      if (!mountedRef.current) {
        return
      }
      if (!ok || !data?.authorizeUrl || !isValidAssistantPairingState(data.state)) {
        if (httpStatus === 503) {
          addLocalizedToast({ type: ToastType.Error }, () => ({ message: i18n.t('settings:assistantPairStorage') }))
        } else {
          setError('assistantPairInvalid')
        }
        return
      }
      if (data.subscriptionId !== targetId) {
        setError('codexPairBoundMismatch')
        return
      }
      if (!safeAssistantAuthorizeUrl(data.authorizeUrl, data.state)) {
        setError('assistantPairUnsafe')
        return
      }
      activeSubscriptionIdRef.current = targetId
      setActiveSubscriptionId(targetId)
      setAuthorizeUrl(data.authorizeUrl)
      setState(data.state)
      setStep('authorize')
    } catch {
      if (mountedRef.current) {
        setError('assistantPairRequestFailed')
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false)
      }
    }
  }, [application, subscriptionId, i18n, stopPolling])

  const handleOpenAuthorize = useCallback(() => {
    const safeUrl = safeAssistantAuthorizeUrl(authorizeUrl, state)
    if (!safeUrl) {
      setError('codexPairOpenUnsafe')
      return
    }
    window.open(safeUrl, '_blank', 'noopener,noreferrer,width=520,height=760')
    startPolling()
  }, [authorizeUrl, startPolling, state])

  const handlePasteComplete = useCallback(async () => {
    setError(null)
    if (pastedCode.trim() === '') {
      setError('codexPairCodeMissing')
      return
    }
    setLoading(true)
    try {
      const { ok, data } = await application.serverJsonRequest<{ ok?: boolean; error?: { message?: string } }>(
        '/v1/assistant/subscription/complete',
        { state, code: pastedCode.trim() },
      )
      if (!ok || data?.ok === false) {
        if (mountedRef.current) {
          setError(pairingCompletionErrorKey(data?.error?.message))
        }
        return
      }
      stopPolling()
      setPastedCode('')
      await refreshStatus()
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('settings:codexPairPaired') }))
    } catch {
      if (mountedRef.current) {
        setError('assistantPairRequestFailed')
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false)
      }
    }
  }, [application, i18n, pastedCode, state, refreshStatus, stopPolling])

  const handleUnpair = useCallback(async () => {
    setError(null)
    const total = status?.referencedByProfiles?.length ?? 0
    if (status?.profileReferencesKnown === false) {
      setError('assistantPairReferences')
      return
    }
    if (
      !(await confirmDialog({
        title: () => i18n.t('settings:codexPairConfirm', { id: escapeHtmlString(activeSubscriptionId) }),
        text:
          total > 0
            ? () =>
                i18n.t('settings:assistantPairConfirmReferences', {
                  total: total.toLocaleString(i18n.resolvedLanguage ?? i18n.language),
                })
            : () => i18n.t('settings:assistantPairConfirmHelp'),
        confirmButtonText: () => i18n.t('settings:assistantPairRemove'),
        confirmButtonStyle: 'danger',
      }))
    ) {
      return
    }
    setLoading(true)
    try {
      const { ok } = await application.assistantSubscriptionUnpair(activeSubscriptionId, total > 0)
      if (!ok) {
        if (mountedRef.current) {
          setError('assistantPairRejected')
        }
        return
      }
      setStep('idle')
      setAuthorizeUrl('')
      setState('')
      await refreshStatus()
      addLocalizedToast({ type: ToastType.Success }, () => ({ message: i18n.t('settings:codexPairUnpaired') }))
    } catch {
      if (mountedRef.current) {
        setError('assistantPairRequestFailed')
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false)
      }
    }
  }, [
    activeSubscriptionId,
    application,
    i18n,
    refreshStatus,
    status?.profileReferencesKnown,
    status?.referencedByProfiles,
  ])

  const deviceOnly = status?.deviceOnly === true
  const paired = status?.paired === true
  const expiry = formatSubscriptionExpiry(locale, status?.expiresAt)
  const account = status?.accountLabel || status?.accountId
  const reasonKey = status?.reason ? subscriptionStatusTranslationKey(status.reason) : undefined
  const profileNames = status?.referencedByProfiles?.map((profile) => profile.name)
  const authorizeOrigin = assistantAuthorizeOrigin(authorizeUrl)
  const stepNumber = new Intl.NumberFormat(locale)

  return (
    <PreferencesSegment>
      <Title>{t('assistantPairTitle')}</Title>
      <Text className="mt-1">{t('assistantPairHelp')}</Text>
      <div className="border-warning bg-warning-faded mt-3 rounded border border-solid p-3">
        <Subtitle className="text-warning">{t('assistantPairNotice')}</Subtitle>
        <Text className="mt-1">{t('assistantPairNoticeHelp')}</Text>
        {!deviceOnly && (
          <Text className="mt-1">
            <Trans t={t} i18nKey="codexPairRedirect" components={{ loopback: <code dir="ltr">localhost</code> }} />
          </Text>
        )}
      </div>
      <div className="border-danger bg-danger-faded mt-3 rounded border border-solid p-3">
        <Subtitle className="text-danger">{t('codexPairSecurity')}</Subtitle>
        <Text className="mt-1">
          <Trans
            t={t}
            i18nKey="codexPairSecurityHelp"
            components={{ encryptionKey: <code dir="ltr">ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY</code> }}
          />
        </Text>
      </div>
      <HorizontalSeparator classes="my-4" />
      {/* Current status */}
      <div className="mb-4 flex items-center justify-between gap-2">
        <Subtitle>{t('codexPairStatus', { id: activeSubscriptionId })}</Subtitle>
        <span
          className={`inline-block rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${
            paired ? 'bg-success text-success-contrast' : 'bg-passive-4 text-foreground'
          }`}
        >
          {t(status === null ? 'codexPairStatusUnknown' : paired ? 'assistantPairPaired' : 'assistantPairNone')}
        </span>
      </div>
      {paired && (
        <Text className="mb-3">
          {account ? t('assistantPairAccount', { account }) : t('assistantPairPaired')}
          {expiry && <span className="block">{t('assistantPairExpiry', { date: expiry })}</span>}
          {status?.needsRepair && <span className="text-warning block">{t('assistantPairRepair')}</span>}
          {!status?.needsRepair && status?.refreshRetryAt && status.refreshRetryAt > Date.now() && (
            <span className="text-warning block">
              {t('assistantPairRetry', { date: new Date(status.refreshRetryAt).toLocaleString(locale) })}
            </span>
          )}
          {profileNames && profileNames.length > 0 && (
            <span className="text-passive-1 block">
              {t('codexPairProfiles', { profiles: new Intl.ListFormat(locale).format(profileNames) })}
            </span>
          )}
          {status?.profileReferencesKnown === false && (
            <span className="text-danger block">{t('assistantPairReferences')}</span>
          )}
        </Text>
      )}
      {!paired && status?.usingEnvFallback && <Text className="text-passive-1 mb-3">{t('assistantPairFallback')}</Text>}
      <AdminNotice message={error ? t(error) : !paired && reasonKey ? t(reasonKey) : null} />
      {/* Step 1 */}
      <div className="mb-4 flex items-start gap-3">
        {!deviceOnly && <StepBadge n={stepNumber.format(1)} active={step === 'idle'} done={step !== 'idle'} />}
        <div className="flex-1">
          {!deviceOnly && (
            <>
              <Subtitle>{t('codexPairGenerateHeading')}</Subtitle>
              <Text className="mt-1">{t('codexPairGenerateHelp')}</Text>
            </>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <DecoratedInput
              className={{ container: 'w-64' }}
              aria-label={t('codexPairIdPlaceholder', { example: 'team-a' })}
              placeholder={t('codexPairIdPlaceholder', { example: 'team-a' })}
              value={subscriptionId}
              onChange={setSubscriptionId}
              disabled={loading}
            />
            {!deviceOnly && (
              <Button
                label={t(loading && step === 'idle' ? 'codexPairGenerating' : 'codexPairGenerate')}
                primary
                onClick={() => void handleGenerate()}
                disabled={loading}
              />
            )}
          </div>
          <DevicePairing
            key={subscriptionId}
            application={application}
            subscriptionId={subscriptionId || DEFAULT_ASSISTANT_SUBSCRIPTION_ID}
            disabled={loading || polling || reasonKey === 'assistantPairStorage'}
            onPaired={(id) => {
              setError(null)
              activeSubscriptionIdRef.current = id
              setActiveSubscriptionId(id)
              void refreshStatus()
            }}
          />
          <Text className="text-passive-1 mt-1 text-xs">
            {t('codexPairIdHelp', { defaultId: DEFAULT_ASSISTANT_SUBSCRIPTION_ID })}
          </Text>
        </div>
      </div>
      {!deviceOnly && (
        <>
          {/* Step 2 */}
          <div className="mb-4 flex items-start gap-3">
            <StepBadge n={stepNumber.format(2)} active={step === 'authorize'} done={step === 'done'} />
            <div className="flex-1">
              <Subtitle>{t('codexPairOpenHeading')}</Subtitle>
              <Text className="mt-1">{t('codexPairOpenHelp')}</Text>
              {step === 'authorize' && authorizeUrl && (
                <>
                  <Text className="text-passive-1 mt-2">{t('codexPairLinkPrivate')}</Text>
                  {authorizeOrigin && (
                    <Text className="text-warning mt-1">
                      <Trans
                        t={t}
                        i18nKey="codexPairOrigin"
                        components={{ providerOrigin: <code dir="ltr">{authorizeOrigin}</code> }}
                      />
                    </Text>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Button label={t('codexPairOpen')} primary onClick={handleOpenAuthorize} disabled={loading} />
                    <Button label={t('codexPairCheck')} onClick={() => void refreshStatus()} disabled={loading} />
                    {polling && (
                      <>
                        <Text className="text-passive-1">{t('assistantPairWaiting')}</Text>
                        <Button label={t('common:cancel')} onClick={stopPolling} />
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
          {/* Step 3 */}
          <div className="mb-2 flex items-start gap-3">
            <StepBadge n={stepNumber.format(3)} active={step === 'authorize'} done={step === 'done'} />
            <div className="flex-1">
              <Subtitle>{t('codexPairFinishHeading')}</Subtitle>
              <Text className="mt-1">{t('codexPairFinishHelp')}</Text>
              {step === 'authorize' && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <DecoratedInput
                    className={{ container: 'w-80' }}
                    type="password"
                    autocomplete={false}
                    spellcheck={false}
                    aria-label={t('codexPairPaste')}
                    placeholder={t('codexPairPaste')}
                    value={pastedCode}
                    onChange={setPastedCode}
                    onEnter={() => void handlePasteComplete()}
                    disabled={loading}
                  />
                  <Button
                    label={t(loading ? 'codexPairCompleting' : 'codexPairComplete')}
                    primary
                    onClick={() => void handlePasteComplete()}
                    disabled={loading || pastedCode.trim() === ''}
                  />
                </div>
              )}
            </div>
          </div>
        </>
      )}
      {(paired || step === 'done') && (
        <>
          <HorizontalSeparator classes="my-4" />
          <div className="flex flex-wrap items-center gap-2">
            {!deviceOnly && (
              <Button label={t('assistantPairAgain')} onClick={() => void handleGenerate()} disabled={loading} />
            )}
            <Button
              label={t('assistantPairRemove')}
              colorStyle="danger"
              onClick={() => void handleUnpair()}
              disabled={loading}
            />
          </div>
        </>
      )}
    </PreferencesSegment>
  )
}

export default CodexPairingWizard
