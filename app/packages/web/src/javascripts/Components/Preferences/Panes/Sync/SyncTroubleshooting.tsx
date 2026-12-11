import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import Button from '@/Components/Button/Button'
import { Subtitle, Text, Title } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { readClientSyncReport } from '@/Services/SyncTransport/ClientSyncDiagnostics'
import type { LaneLedgerReason } from '@/Services/SyncTransport/LaneDegradationLedger'

const CONFLICT_MESSAGES = {
  sync_command_pending: 'syncDiagConflictPending',
  sync_command_digest_mismatch: 'syncDiagConflictDigest',
  collaboration_save_fence_lost: 'syncDiagConflictFenceLost',
  collaboration_save_fence_busy: 'syncDiagConflictFenceBusy',
} as const

export default function SyncTroubleshooting({ application }: { application: WebApplication }) {
  const { t, i18n } = useTranslation('settings')
  const [snapshot, setSnapshot] = useState(() => readClientSyncReport(application))
  const [report, setReport] = useState<string>()
  const [copyState, setCopyState] = useState<'copying' | 'copied' | 'failed'>()
  const [retrying, setRetrying] = useState(false)
  const reportId = useId()
  const reportingField = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const read = () => setSnapshot(readClientSyncReport(application))
    read()
    const timer = setInterval(read, 2000)
    return () => clearInterval(timer)
  }, [application])

  useEffect(() => {
    if (copyState === 'failed' && report !== undefined) {
      reportingField.current?.focus()
      reportingField.current?.select()
    }
  }, [copyState, report])

  const {
    account,
    browser,
    startup,
    transport,
    events,
    eventsDropped,
    requests,
    requestsDropped,
    lastConflict,
    itemConflictRounds,
  } = snapshot
  const recentEvents = events.slice().reverse()
  const recentRequests = requests.slice().reverse()
  const lastFailure = recentEvents.find(
    (entry) => entry.event === 'local-read-failed' || entry.event === 'startup-failed',
  )
  const lastSyncEvent = recentEvents.find((entry) =>
    ['sync-failed', 'initial-sync-completed', 'full-sync-completed'].includes(entry.event),
  )
  const lastSyncFailure = recentEvents.find((entry) => entry.event === 'sync-failed')
  const latestHttpFailure =
    recentRequests.find((entry) => entry.carrier === 'http' && (entry.httpStatus ?? 0) >= 400) ??
    recentEvents.find((entry) => entry.httpStatus !== undefined)
  const conflictCode = lastConflict?.code
  const conflictMessage =
    conflictCode && Object.hasOwn(CONFLICT_MESSAGES, conflictCode)
      ? CONFLICT_MESSAGES[conflictCode as keyof typeof CONFLICT_MESSAGES]
      : 'syncDiagConflictUnknown'
  const none = t('syncDiagNone')
  const yesNo = (value: boolean) => t(value ? 'syncDiagYes' : 'syncDiagNo')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const elapsed = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'short',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
  const transportLabel = (state: string) =>
    t(`syncTransportLabel_${state === 'not-installed' ? 'uninstalled' : state}`, { defaultValue: state })
  const reasonLabel = (reason: LaneLedgerReason) =>
    t(reason === 'other' ? 'syncDiagOtherTransportReason' : `syncTransportReason_${reason}`)
  const saveLaneCode = transport.saveLane.code

  const makeReport = () => JSON.stringify(readClientSyncReport(application), undefined, 2)
  const copyReport = async () => {
    const current = makeReport()
    setCopyState('copying')
    try {
      await navigator.clipboard.writeText(current)
      setReport((previous) => (previous === undefined ? undefined : current))
      setCopyState('copied')
    } catch {
      setReport(current)
      setCopyState('failed')
    }
  }
  const retry = async () => {
    if (!application.isLaunched() || !application.sync.isDatabaseLoaded() || !application.hasAccount()) {
      return
    }
    application.clientSyncDiagnostics.record('retry-requested')
    setRetrying(true)
    try {
      await application.sync.sync({ isUserInitiated: true, sourceDescription: 'Sync troubleshooting' })
    } catch (error) {
      application.clientSyncDiagnostics.record('retry-failed', error)
    } finally {
      setRetrying(false)
      setSnapshot(readClientSyncReport(application))
    }
  }
  const localStatus = startup.localDatabaseLoaded
    ? t('syncDiagReady')
    : lastFailure
      ? t('syncDiagLoadFailed')
      : t('syncDiagWaiting')
  const syncStatus = !account.signedIn
    ? t('syncDiagSignedOut')
    : !startup.localDatabaseLoaded
      ? t('syncDiagWaitingStorage')
      : !browser.online
        ? t('syncDiagOffline')
        : lastSyncEvent?.event === 'sync-failed'
          ? t('syncDiagLastFailed')
          : account.lastSync
            ? new Date(account.lastSync).toLocaleString(locale)
            : none

  const reason = transport.fallbackReason ?? lastFailure?.code
  const reportedReason = transport.fallbackReason
    ? reasonLabel(transport.fallbackReason)
    : lastFailure && t(`syncDiagEvent_${lastFailure.event}`)
  const rows = [
    { label: t('syncDiagLocalDatabase'), value: localStatus },
    { label: t('syncDiagLastSync'), value: syncStatus },
    { label: t('syncDiagTransport'), value: transportLabel(transport.state) },
    {
      label: t('syncDiagReason'),
      value: reportedReason ? (
        <>
          {reportedReason}
          {reason && (
            <code dir="ltr" className="text-passive-1 mt-1 block text-xs">
              {reason}
            </code>
          )}
        </>
      ) : (
        none
      ),
    },
    {
      label: t('syncDiagSaveLane'),
      value: saveLaneCode ? (
        <>
          {t(`syncDiagSaveLane_${saveLaneCode}`)}
          <code dir="ltr" className="text-passive-1 mt-1 block text-xs">
            {saveLaneCode}
          </code>
        </>
      ) : (
        yesNo(transport.saveLane.usable)
      ),
    },
    {
      label: t('syncDiagLastRound'),
      value: transport.lastRound ? t(`syncDiagRound_${transport.lastRound.carrier}`) : none,
    },
    { label: t('syncDiagBrowserOnline'), value: yesNo(browser.online) },
    { label: t('syncDiagManualSync'), value: yesNo(account.manualSync) },
  ]

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title className="mb-1">{t('syncTroubleshooting')}</Title>
        <Text className="mb-3">{t('syncDiagIntro')}</Text>
        <div className="border-border mb-4 rounded-md border p-3">
          <Subtitle className="mb-2">{t('syncDiagReport')}</Subtitle>
          <Text className="mb-3">{t('syncDiagPrivacy')}</Text>
          <div className="flex flex-wrap gap-2">
            <Button
              primary
              className="min-h-11 w-full sm:w-fit"
              disabled={copyState === 'copying'}
              loading={copyState === 'copying'}
              onClick={() => void copyReport()}
            >
              {t(copyState === 'copying' ? 'syncDiagCopyInProgress' : 'syncDiagCopyInformation')}
            </Button>
            <Button
              className="min-h-11 w-full sm:w-fit"
              aria-expanded={report !== undefined}
              aria-controls={report !== undefined ? reportId : undefined}
              onClick={() => {
                if (report === undefined) {
                  setReport(makeReport())
                } else {
                  setReport(undefined)
                  if (copyState === 'failed') {
                    setCopyState(undefined)
                  }
                }
              }}
            >
              {t(report === undefined ? 'syncDiagView' : 'syncDiagHide')}
            </Button>
          </div>
          <p className={copyState === 'copied' || copyState === 'failed' ? 'mt-2 text-sm' : 'sr-only'} role="status">
            {copyState === 'copied' ? t('syncDiagCopied') : copyState === 'failed' ? t('syncDiagCopyFailed') : ''}
          </p>
          {report !== undefined && (
            <textarea
              ref={reportingField}
              id={reportId}
              aria-label={t('syncDiagReport')}
              className="border-border bg-default text-text mt-3 w-full rounded border p-2 font-mono text-base sm:text-xs"
              dir="ltr"
              value={report}
              rows={8}
              readOnly
            />
          )}
        </div>
        <dl className="divide-border divide-y text-sm">
          {rows.map(({ label, value }) => (
            <div key={label} className="flex items-start justify-between gap-3 py-2">
              <dt>{label}</dt>
              <dd className="text-passive-0 text-end break-all">{value}</dd>
            </div>
          ))}
        </dl>
        {lastConflict && (
          <div className="border-border mt-3 rounded border p-3 text-sm">
            <p className="font-semibold">{t('syncDiagLastConflict')}</p>
            <p>{t(conflictMessage)}</p>
            <code dir="ltr" className="text-passive-0 mt-1 block break-all">
              {lastConflict.method} {lastConflict.route}
              {lastConflict.code && ` · ${lastConflict.code}`}
            </code>
          </div>
        )}
        {itemConflictRounds.length > 0 && (
          <div className="border-border mt-3 rounded border p-3 text-sm">
            <p className="font-semibold">{t('syncDiagItemConflicts')}</p>
            <ul className="mt-1 list-disc ps-5">
              {itemConflictRounds.at(-1)?.reasons.map(({ code, count, reason }) => (
                <li key={code}>
                  <code dir="ltr">{code}</code> × {count.toLocaleString(locale)}.{' '}
                  {t(`syncDiagItemReason_${code}`, { defaultValue: reason })}
                </li>
              ))}
            </ul>
          </div>
        )}
        {!startup.localDatabaseLoaded && lastFailure && <Text className="mt-2">{t('localDatabaseLoadFailed')}</Text>}
        {account.signedIn && startup.localDatabaseLoaded && (
          <Button className="mt-3" small disabled={retrying || !browser.online} onClick={() => void retry()}>
            {t(retrying ? 'syncDiagRetrying' : 'syncDiagRetry')}
          </Button>
        )}
      </PreferencesSegment>
      <PreferencesSegment>
        <Subtitle className="mb-2">{t('syncDiagRecentEvents')}</Subtitle>
        {(lastSyncFailure || latestHttpFailure) && (
          <dl className="border-border mb-3 rounded border px-3 text-sm">
            {lastSyncFailure && (
              <div className="flex flex-wrap items-start justify-between gap-2 py-2">
                <dt>{t('syncDiagLastSyncFailure')}</dt>
                <dd className="flex flex-wrap gap-2">
                  {lastSyncFailure.code && <code>{lastSyncFailure.code}</code>}
                  {lastSyncFailure.httpStatus && <code>HTTP {lastSyncFailure.httpStatus}</code>}
                  {!lastSyncFailure.code && !lastSyncFailure.httpStatus && t('syncDiagLastFailed')}
                </dd>
              </div>
            )}
            {latestHttpFailure && latestHttpFailure !== lastSyncFailure && (
              <div className="flex flex-wrap items-start justify-between gap-2 py-2">
                <dt>{t('syncDiagLatestHttpFailure')}</dt>
                <dd className="flex flex-wrap gap-2">
                  <code>HTTP {latestHttpFailure.httpStatus}</code>
                  {latestHttpFailure.code && <code>{latestHttpFailure.code}</code>}
                </dd>
              </div>
            )}
          </dl>
        )}
        {events.length ? (
          <ol className="divide-border max-h-60 divide-y overflow-auto text-sm">
            {recentEvents.map(({ elapsedMs, event, code, httpStatus, operation }, index) => (
              <li key={index} className="flex items-start justify-between gap-3 py-1.5">
                <span>
                  {t(`syncDiagEvent_${event}`, { defaultValue: event })}
                  {code && <code className="text-passive-1 ms-2 text-xs">{code}</code>}
                  {operation && <code className="text-passive-1 ms-2 text-xs">{operation}</code>}
                  {httpStatus && <code className="text-passive-1 ms-2 text-xs">HTTP {httpStatus}</code>}
                </span>
                <time className="text-passive-1 shrink-0 text-xs">{elapsed.format(elapsedMs / 1000)}</time>
              </li>
            ))}
          </ol>
        ) : (
          <Text>{t('syncDiagNoEvents')}</Text>
        )}
        {eventsDropped > 0 && (
          <Text className="mt-2">{t('syncDiagEarlierEntriesOmitted', { count: eventsDropped })}</Text>
        )}
        {!!transport.transitions?.length && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer">{t('syncDiagTransportHistory')}</summary>
            <ol className="divide-border max-h-60 divide-y overflow-auto">
              {transport.transitions
                .slice()
                .reverse()
                .map(({ state, reason, msSinceLedgerStart }, index) => (
                  <li key={index} className="flex items-start justify-between gap-3 py-1.5">
                    <span>
                      {transportLabel(state)}
                      {reason && (
                        <>
                          <span className="block">{reasonLabel(reason)}</span>
                          <code dir="ltr" className="text-passive-1 text-xs">
                            {reason}
                          </code>
                        </>
                      )}
                    </span>
                    <time className="text-passive-1 shrink-0 text-xs">{elapsed.format(msSinceLedgerStart / 1000)}</time>
                  </li>
                ))}
            </ol>
            {!!transport.transitionsDropped && (
              <Text className="mt-2">
                {t('syncDiagEarlierEntriesOmitted', { count: transport.transitionsDropped })}
              </Text>
            )}
          </details>
        )}
        {recentRequests.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer">{t('syncDiagRequestHistory')}</summary>
            <ol className="divide-border max-h-60 divide-y overflow-auto">
              {recentRequests.map((request, index) => (
                <li key={index} className="py-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <code dir="ltr" className="break-all">
                      {request.method} {request.route}
                    </code>
                    <span className="text-passive-1 text-xs">
                      {t('syncDiagRequestDuration', { duration: request.durationMs })}
                    </span>
                  </div>
                  <div className="text-passive-0 flex flex-wrap gap-2 text-xs">
                    <span>{request.carrier === 'http' ? t('syncDiagRound_http') : t('syncDiagRound_socket')}</span>
                    {request.httpStatus ? (
                      <code>{request.httpStatus}</code>
                    ) : (
                      <span>
                        {t(request.code === 'TimeoutError' ? 'syncDiagRequestTimeout' : 'syncDiagRequestNetworkError')}
                      </span>
                    )}
                    {request.httpStatus && request.code && <code>{request.code}</code>}
                    {request.retryAfterSeconds !== undefined && (
                      <span>{t('syncDiagRequestRetry', { delay: request.retryAfterSeconds })}</span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            {requestsDropped > 0 && (
              <Text className="mt-2">{t('syncDiagEarlierEntriesOmitted', { count: requestsDropped })}</Text>
            )}
          </details>
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
