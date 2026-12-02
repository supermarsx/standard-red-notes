import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WebApplication } from '@/Application/WebApplication'
import Button from '@/Components/Button/Button'
import { Subtitle, Text, Title } from '../../PreferencesComponents/Content'
import PreferencesGroup from '../../PreferencesComponents/PreferencesGroup'
import PreferencesSegment from '../../PreferencesComponents/PreferencesSegment'
import { readClientSyncReport } from '@/Services/SyncTransport/ClientSyncDiagnostics'

export default function SyncTroubleshooting({ application }: { application: WebApplication }) {
  const { t, i18n } = useTranslation('settings')
  const [snapshot, setSnapshot] = useState(() => readClientSyncReport(application))
  const [report, setReport] = useState<string>()
  const [copyState, setCopyState] = useState<'copied' | 'failed'>()
  const [retrying, setRetrying] = useState(false)

  useEffect(() => {
    const read = () => setSnapshot(readClientSyncReport(application))
    read()
    const timer = setInterval(read, 2000)
    return () => clearInterval(timer)
  }, [application])

  const { account, browser, startup, transport, events } = snapshot
  const recentEvents = events.slice().reverse()
  const lastFailure = recentEvents.find(
    (entry) => entry.event === 'local-read-failed' || entry.event === 'startup-failed',
  )
  const lastSyncEvent = recentEvents.find((entry) =>
    ['sync-failed', 'initial-sync-completed', 'full-sync-completed'].includes(entry.event),
  )
  const none = t('syncDiagNone')
  const yesNo = (value: boolean) => t(value ? 'syncDiagYes' : 'syncDiagNo')

  const makeReport = () => JSON.stringify(readClientSyncReport(application), undefined, 2)
  const copyReport = async () => {
    const current = makeReport()
    try {
      await navigator.clipboard.writeText(current)
      setCopyState('copied')
    } catch {
      setReport(current)
      setCopyState('failed')
    }
  }
  const retry = async () => {
    if (!application.isLaunched() || !application.sync.isDatabaseLoaded() || !application.hasAccount()) return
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
            ? new Date(account.lastSync).toLocaleString(i18n.resolvedLanguage)
            : none

  const rows = [
    { label: t('syncDiagLocalDatabase'), value: localStatus },
    { label: t('syncDiagLastSync'), value: syncStatus },
    { label: t('syncDiagTransport'), value: transport.state },
    {
      label: t('syncDiagReason'),
      value:
        transport.fallbackReason ??
        lastSyncEvent?.code ??
        (lastSyncEvent?.httpStatus ? `HTTP ${lastSyncEvent.httpStatus}` : lastFailure?.code) ??
        none,
    },
    { label: t('syncDiagBrowserOnline'), value: yesNo(browser.online) },
    { label: t('syncDiagManualSync'), value: yesNo(account.manualSync) },
  ]

  return (
    <PreferencesGroup>
      <PreferencesSegment>
        <Title className="mb-1">{t('syncTroubleshooting')}</Title>
        <Text className="mb-3">{t('syncDiagIntro')}</Text>
        <dl className="divide-border divide-y text-sm">
          {rows.map(({ label, value }) => (
            <div key={label} className="flex items-start justify-between gap-3 py-2">
              <dt>{label}</dt>
              <dd className="text-passive-0 text-end break-all">{value}</dd>
            </div>
          ))}
        </dl>
        {transport.fallbackReason && transport.fallbackExplanation && (
          <Text className="mt-2">
            {t(`syncTransportReason_${transport.fallbackReason}`, { defaultValue: transport.fallbackExplanation })}
          </Text>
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
                <time className="text-passive-1 shrink-0 text-xs">{(elapsedMs / 1000).toFixed(1)} s</time>
              </li>
            ))}
          </ol>
        ) : (
          <Text>{t('syncDiagNoEvents')}</Text>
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
                      {state}
                      {reason && <code className="text-passive-1 ms-2 text-xs">{reason}</code>}
                    </span>
                    <time className="text-passive-1 shrink-0 text-xs">{(msSinceLedgerStart / 1000).toFixed(1)} s</time>
                  </li>
                ))}
            </ol>
          </details>
        )}
      </PreferencesSegment>
      <PreferencesSegment>
        <Subtitle className="mb-2">{t('syncDiagReport')}</Subtitle>
        <Text className="mb-3">{t('syncDiagPrivacy')}</Text>
        <div className="flex flex-wrap gap-2">
          <Button small onClick={() => void copyReport()}>
            {t('syncDiagCopy')}
          </Button>
          <Button small onClick={() => setReport(report === undefined ? makeReport() : undefined)}>
            {t(report === undefined ? 'syncDiagView' : 'syncDiagHide')}
          </Button>
        </div>
        {copyState && (
          <p className="mt-2 text-sm" role="status">
            {t(copyState === 'copied' ? 'syncDiagCopied' : 'syncDiagCopyFailed')}
          </p>
        )}
        {report !== undefined && (
          <textarea
            aria-label={t('syncDiagReport')}
            className="border-border bg-default text-text mt-3 w-full rounded border p-2 font-mono text-xs"
            dir="ltr"
            value={report}
            rows={10}
            readOnly
          />
        )}
      </PreferencesSegment>
    </PreferencesGroup>
  )
}
