import { ToastType } from '@standardrednotes/toast'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import Icon from '@/Components/Icon/Icon'
import { AdminNotice } from './AdminNotice'
import { FunctionComponent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import englishLogCopy from '@/Internationalization/Resources/en/adminLogDetails'
import { ApplicationEvent, isErrorResponse } from '@standardrednotes/snjs'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Dropdown from '@/Components/Dropdown/Dropdown'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import Spinner from '@/Components/Spinner/Spinner'
import { SkeletonList } from '@/Components/Skeleton/Skeleton'
import { LogEntry, formatLogTimestampUTC, orderLogEntries, logLevelColorClass, logMatchesText } from './adminHelpers'
import {
  LogExportFormat,
  logEntriesToJSON,
  logEntriesToText,
  adminExportFilename,
  triggerBlobDownload,
} from './adminExportUtils'

type Props = {
  application: WebApplication
  noteIfForbidden: (response: { status?: number }) => void
}

// The server clamps to 500; offer the common tail sizes.
const LIMIT_OPTIONS = [100, 200, 500] as const

const LEVEL_OPTIONS = [
  { key: 'adminLogAllLevels', value: '' },
  { key: 'adminLogError', value: 'error' },
  { key: 'adminLogWarn', value: 'warn' },
  { key: 'adminLogInfo', value: 'info' },
  { label: 'HTTP', value: 'http' },
  { key: 'adminLogVerbose', value: 'verbose' },
  { key: 'adminLogDebug', value: 'debug' },
  { key: 'adminLogSilly', value: 'silly' },
  { key: 'adminLogTrace', value: 'trace' },
  { key: 'adminLogFatal', value: 'fatal' },
] as const

const FORMAT_OPTIONS = [
  { key: 'adminLogPlain', value: 'log' },
  { label: 'JSON (.json)', value: 'json' },
] as const

const ALL_SERVICES = ''
const ORDER_OPTIONS = [
  { key: 'adminLogNewest', value: 'desc' },
  { key: 'adminLogOldest', value: 'asc' },
] as const
const WINDOW_OPTIONS = [
  { key: 'adminLogRetained', value: 'all' },
  { key: 'adminLogLastMinutes', count: 15, value: '15' },
  { key: 'adminLogLastHour', value: '60' },
  { key: 'adminLogLastHours', count: 24, value: '1440' },
] as const
type Query = { limit: string; service: string; level: string; order: 'asc' | 'desc'; search: string; window: string }

// After this long, tell the user the wait is expected rather than a hang.
const SLOW_HINT_MS = 8000
const AUTO_REFRESH_SECONDS = 15

/**
 * Admin logs: a read-only tail of the server logs across all services, newest
 * first by default, colour-coded by level. Loaded lazily when Logs opens.
 * Service, level, message search, time window and order query the retained server
 * tail. Message filtering also applies immediately to the currently fetched rows.
 *
 * Loading UX: the first fetch (and any fetch that has no logs yet to show)
 * renders a skeleton in the log-list area only; a fetch that already has logs
 * on screen (Refresh / filter change) keeps them visible under a subtle
 * "Refreshing…" indicator. Log tailing can be slow, so after {@link SLOW_HINT_MS}
 * a reassuring hint appears. Requests run serially; filter changes queue only the
 * latest query. Account and request generations prevent stale responses from
 * replacing current rows or notifying the parent after sign-out or unmount.
 */
const AdminLogsTab: FunctionComponent<Props> = ({ application, noteIfForbidden }) => {
  const { t, i18n } = useTranslation(['settings', 'common'])
  const locale = i18n.resolvedLanguage ?? i18n.language
  const copy = useCallback(
    (key: keyof typeof englishLogCopy, values?: Record<string, string>) =>
      t(key, {
        ...values,
        defaultValue: englishLogCopy[key].replace(
          /\{\{(\w+)\}\}/g,
          (original, name: string) => values?.[name] ?? original,
        ),
      }),
    [t],
  )
  const number = (value: number) => value.toLocaleString(locale)
  const translatedOptions = (
    options: readonly (
      | { readonly key: keyof typeof englishLogCopy; readonly value: string; readonly count?: number }
      | { readonly label: string; readonly value: string }
    )[],
  ) =>
    options.map((option) => ({
      value: option.value,
      label:
        'key' in option
          ? copy(option.key, option.count === undefined ? undefined : { number: number(option.count) })
          : option.label,
    }))
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [truncated, setTruncated] = useState(false)
  const [loading, setLoading] = useState(false)
  const [slowHint, setSlowHint] = useState(false)
  const [loadError, setLoadError] = useState<'adminLogAvailable' | 'adminLogFailed' | null>(null)

  const [limit, setLimit] = useState('200')
  const [service, setService] = useState(ALL_SERVICES)
  const [level, setLevel] = useState('')
  const [textFilter, setTextFilter] = useState('')
  const [exportFormat, setExportFormat] = useState<LogExportFormat>('log')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [timeWindow, setTimeWindow] = useState('all')
  const [search, setSearch] = useState('')
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [lastLoadedAt, setLastLoadedAt] = useState<string>()

  // Only the latest requested query can write state, even while a prior request drains.
  const requestRef = useRef(0)
  const mountedRef = useRef(true)
  const accountGenerationRef = useRef(0)
  const busyRef = useRef(false)
  const queuedRef = useRef<Query | undefined>(undefined)
  const loadRef = useRef<(options: Query) => Promise<void>>(async () => undefined)
  const latestQueryRef = useRef<Query>({ limit, service, level, order, search, window: timeWindow })
  latestQueryRef.current = { limit, service, level, order, search, window: timeWindow }
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const load = useCallback<(options: Query) => Promise<void>>(
    async (options: Query) => {
      if (!mountedRef.current || !application.sessions.getUser()) {
        return
      }
      const requestId = ++requestRef.current
      if (busyRef.current) {
        queuedRef.current = options
        return
      }
      busyRef.current = true
      const accountUuid = application.sessions.getUser()?.uuid
      const accountGeneration = accountGenerationRef.current
      const isCurrent = () =>
        mountedRef.current &&
        requestId === requestRef.current &&
        accountGeneration === accountGenerationRef.current &&
        accountUuid === application.sessions.getUser()?.uuid

      setLoading(true)
      setSlowHint(false)
      if (slowTimerRef.current) {
        clearTimeout(slowTimerRef.current)
      }
      slowTimerRef.current = setTimeout(() => {
        if (isCurrent()) {
          setSlowHint(true)
        }
      }, SLOW_HINT_MS)

      try {
        const response = await application.legacyApi.adminGetLogs({
          limit: Number(options.limit),
          service: options.service || undefined,
          level: options.level || undefined,
          order: options.order,
          search: options.search || undefined,
          since:
            options.window === 'all' ? undefined : new Date(Date.now() - Number(options.window) * 60_000).toISOString(),
        })
        if (!isCurrent()) {
          return
        }
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          setLoadError('adminLogAvailable')
          setEntries([])
          setTruncated(false)
          return
        }
        const data = (response as { data?: { entries?: LogEntry[]; truncated?: boolean } }).data
        setEntries(data?.entries ?? [])
        setTruncated(Boolean(data?.truncated))
        setLoadError(null)
        setLastLoadedAt(new Date().toISOString())
      } catch {
        if (!isCurrent()) {
          return
        }
        setLoadError('adminLogFailed')
        setEntries([])
      } finally {
        busyRef.current = false
        if (isCurrent()) {
          setLoading(false)
          setSlowHint(false)
          if (slowTimerRef.current) {
            clearTimeout(slowTimerRef.current)
            slowTimerRef.current = undefined
          }
        }
        const queued = queuedRef.current
        queuedRef.current = undefined
        if (queued && mountedRef.current) {
          void loadRef.current(queued)
        }
      }
    },
    [application, noteIfForbidden],
  )
  loadRef.current = load

  // Clear any pending slow-hint timer on unmount and mark in-flight requests stale.
  useEffect(() => {
    mountedRef.current = true
    const reset = () => {
      accountGenerationRef.current += 1
      requestRef.current += 1
      queuedRef.current = undefined
      setEntries([])
      setTruncated(false)
      setLoadError(null)
      setLastLoadedAt(undefined)
      setTextFilter('')
      setSearch('')
      setService(ALL_SERVICES)
      setLevel('')
      setLoading(false)
      setSlowHint(false)
      if (slowTimerRef.current) {
        clearTimeout(slowTimerRef.current)
      }
    }
    reset()
    const dispose = application.addEventObserver(async (event) => {
      if (event === ApplicationEvent.SignedOut || event === ApplicationEvent.SignedIn) {
        reset()
      }
    })
    return () => {
      mountedRef.current = false
      dispose()
      requestRef.current += 1
      queuedRef.current = undefined
      if (slowTimerRef.current) {
        clearTimeout(slowTimerRef.current)
      }
    }
  }, [application])

  // Lazy-fetch on first open, and refetch when a server-side filter changes.
  useEffect(() => {
    void load(latestQueryRef.current)
  }, [load, limit, service, level, order, search, timeWindow])

  useEffect(() => {
    const generation = accountGenerationRef.current
    const timer = setTimeout(() => {
      if (mountedRef.current && generation === accountGenerationRef.current) {
        setSearch(textFilter.trim().slice(0, 256))
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [textFilter])

  useEffect(() => {
    if (!autoRefresh) {
      return
    }
    const timer = setInterval(() => {
      if (!busyRef.current && !document.hidden) {
        void load(latestQueryRef.current)
      }
    }, AUTO_REFRESH_SECONDS * 1000)
    return () => clearInterval(timer)
  }, [autoRefresh, load])

  // Distinct services seen in the current page power the service dropdown; the
  // "All services" option is always present even before anything has loaded.
  const serviceOptions = useMemo(() => {
    const names = new Set<string>()
    for (const entry of entries) {
      if (entry.service) {
        names.add(entry.service)
      }
    }
    return [
      { label: copy('adminLogAllServices'), value: ALL_SERVICES },
      ...Array.from(names)
        .sort((a, b) => a.localeCompare(b))
        .map((name) => ({ label: name, value: name })),
    ]
  }, [entries, copy])

  const visibleEntries = useMemo(
    () =>
      orderLogEntries(
        entries.filter((entry) => logMatchesText(entry, textFilter)),
        order,
      ),
    [entries, textFilter, order],
  )

  const downloadLogs = useCallback(() => {
    if (visibleEntries.length === 0) {
      return
    }
    const filename = adminExportFilename(exportFormat, (date) => copy('adminLogExportFilename', { date }))
    if (exportFormat === 'json') {
      triggerBlobDownload(filename, logEntriesToJSON(visibleEntries), 'application/json;charset=utf-8')
    } else {
      triggerBlobDownload(filename, logEntriesToText(visibleEntries), 'text/plain;charset=utf-8')
    }
  }, [copy, exportFormat, visibleEntries])

  // Skeleton only when there is nothing to keep on screen; an in-place refresh
  // keeps the existing lines visible under a subtle indicator instead.
  const showSkeleton = loading && entries.length === 0 && !loadError
  const refreshDetails = [
    autoRefresh ? copy('adminLogRefreshEvery', { number: number(AUTO_REFRESH_SECONDS) }) : copy('adminLogPaused'),
    lastLoadedAt && copy('adminLogLastRefresh', { timestamp: formatLogTimestampUTC(lastLoadedAt) }),
    truncated && copy('adminLogTruncated'),
  ]
    .filter(Boolean)
    .join(' ')
  const showRefreshing = loading && entries.length > 0
  const timestampUnavailable = copy('adminLogTimestampUnavailable')

  return (
    <PreferencesSegment>
      <Title>{copy('adminLogTitle')}</Title>
      <Text>{copy('adminLogIntro')}</Text>

      {/* Compact, aligned toolbar: the server-side query controls (service /
          level / limit) group on the left, the client-side message search grows
          to fill, and Refresh anchors the right — wrapping gracefully on narrow
          widths. The export controls sit on a lighter second row. */}
      <div className="border-border mt-3 rounded-md border p-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col">
            <Text className="text-passive-1 mb-1 text-xs font-medium">{copy('adminLogService')}</Text>
            <Dropdown
              label={copy('adminLogServiceFilter')}
              items={serviceOptions}
              value={service}
              onChange={setService}
              disabled={loading}
            />
          </div>
          <div className="flex flex-col">
            <Text className="text-passive-1 mb-1 text-xs font-medium">{copy('adminLogLevel')}</Text>
            <Dropdown
              label={copy('adminLogLevelFilter')}
              items={translatedOptions(LEVEL_OPTIONS)}
              value={level}
              onChange={setLevel}
              disabled={loading}
            />
          </div>
          <div className="flex flex-col">
            <Text className="text-passive-1 mb-1 text-xs font-medium">{copy('adminLogLimit')}</Text>
            <Dropdown
              label={copy('adminLogLimitFilter')}
              items={LIMIT_OPTIONS.map((value) => ({
                value: String(value),
                label: copy('adminLogLines', { number: number(value) }),
              }))}
              value={limit}
              onChange={setLimit}
              disabled={loading}
            />
          </div>
          <div className="flex min-w-[220px] flex-grow flex-col">
            <Text className="text-passive-1 mb-1 text-xs font-medium">{copy('adminLogSearch')}</Text>
            <DecoratedInput
              className={{ container: 'w-full' }}
              aria-label={copy('adminLogSearch')}
              placeholder={copy('adminLogSearchPlaceholder')}
              value={textFilter}
              onChange={(value) => setTextFilter(value.slice(0, 256))}
            />
          </div>
          <Dropdown
            label={copy('adminLogChronology')}
            items={translatedOptions(ORDER_OPTIONS)}
            value={order}
            onChange={(value) => setOrder(value as 'asc' | 'desc')}
          />
          <Dropdown
            label={copy('adminLogWindowFilter')}
            items={translatedOptions(WINDOW_OPTIONS)}
            value={timeWindow}
            onChange={setTimeWindow}
          />
          <Button
            label={copy('adminLogRefresh')}
            onClick={() => void load(latestQueryRef.current)}
            disabled={loading}
          />
          <Button
            label={copy(autoRefresh ? 'adminLogPause' : 'adminLogStart')}
            onClick={() => {
              setAutoRefresh(!autoRefresh)
              addLocalizedToast({ type: ToastType.Regular }, () => ({
                message: autoRefresh
                  ? copy('adminLogPaused')
                  : copy('adminLogRefreshEvery', { number: number(AUTO_REFRESH_SECONDS) }),
              }))
            }}
          />
          <button
            type="button"
            className="hover:bg-contrast rounded p-2"
            aria-label={refreshDetails}
            title={refreshDetails}
            onClick={() => addLocalizedToast({ type: ToastType.Regular }, () => ({ message: refreshDetails }))}
          >
            <Icon type="info" size="small" />
          </button>
        </div>

        <div className="border-border mt-3 flex flex-wrap items-end gap-3 border-t pt-3">
          <div className="flex flex-col">
            <Text className="text-passive-1 mb-1 text-xs font-medium">{copy('adminLogExport')}</Text>
            <Dropdown
              label={copy('adminLogExportFilter')}
              items={translatedOptions(FORMAT_OPTIONS)}
              value={exportFormat}
              onChange={(value) => setExportFormat(value as LogExportFormat)}
              disabled={loading}
            />
          </div>
          <Button
            label={t('common:download', { defaultValue: 'Download' })}
            onClick={downloadLogs}
            disabled={loading || visibleEntries.length === 0}
          />
          <Text className="text-passive-1 ml-auto max-w-xs pb-1.5 text-xs">{copy('adminLogExportHelp')}</Text>
        </div>
      </div>
      <AdminNotice message={loadError ? copy(loadError) : null} />
      <AdminNotice info message={truncated && !loadError ? copy('adminLogTruncated') : null} />

      <HorizontalSeparator classes="my-3" />

      {showRefreshing && (
        <div className="mb-2 flex items-center gap-2" role="status" aria-live="polite">
          <Spinner className="h-3 w-3" />
          <Subtitle>{copy('adminLogRefreshing')}</Subtitle>
        </div>
      )}

      {showSkeleton ? (
        <div className="border-border bg-contrast rounded border p-2">
          <Text className="text-passive-1 mb-2 text-xs">{copy('adminLogLoading')}</Text>
          <SkeletonList count={10} label={copy('adminLogLoadingLabel')} rowClassName="max-w-full" />
          {slowHint && <Text className="text-passive-1 mt-2 text-xs">{copy('adminLogSlow')}</Text>}
        </div>
      ) : loadError ? null : entries.length === 0 ? (
        <Text>{copy('adminLogEmpty')}</Text>
      ) : visibleEntries.length === 0 ? (
        <Text>{copy('adminLogNoMatch', { search: textFilter })}</Text>
      ) : (
        <div className="border-border bg-contrast max-h-[28rem] overflow-auto rounded border p-2 font-mono text-xs">
          {visibleEntries.map((entry, index) => (
            <div
              key={`${entry.timestamp ?? ''}-${index}`}
              className={`py-0.5 break-words whitespace-pre-wrap ${logLevelColorClass(entry.level)}`}
            >
              <span className="text-passive-1">{formatLogTimestampUTC(entry.timestamp, timestampUnavailable)} </span>
              {entry.level && <span className="font-bold">[{entry.level.toUpperCase()}] </span>}
              {entry.service && <span className="text-passive-0">{entry.service}: </span>}
              {entry.message}
            </div>
          ))}
        </div>
      )}

      {!showSkeleton && !loadError && entries.length > 0 && (
        <Subtitle className="mt-2">
          {visibleEntries.length === entries.length
            ? copy('adminLogCount', { number: number(visibleEntries.length) })
            : copy('adminLogCountTotal', { visible: number(visibleEntries.length), total: number(entries.length) })}
        </Subtitle>
      )}
    </PreferencesSegment>
  )
}

export default AdminLogsTab
