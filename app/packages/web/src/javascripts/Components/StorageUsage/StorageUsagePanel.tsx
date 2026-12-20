import type { WebApplication } from '@/Application/WebApplication'
import { isErrorResponse, type AccountStorageUsage } from '@standardrednotes/snjs'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '@/Components/Button/Button'
import { presentStorageUsage, storageBytes } from './storageUsage'

type Queue = { active: number; pending: Array<() => void> }
const queues = new WeakMap<WebApplication, Queue>()
/** At most four storage measurements per application; offscreen rows never enqueue. */
function schedule<T>(application: WebApplication, run: () => Promise<T>): Promise<T> {
  let queue = queues.get(application)
  if (!queue) {
    queue = { active: 0, pending: [] }
    queues.set(application, queue)
  }
  const current = queue
  return new Promise((resolve, reject) => {
    const start = () => {
      current.active++
      void run()
        .then(resolve, reject)
        .finally(() => {
          current.active--
          current.pending.shift()?.()
        })
    }
    if (current.active < 4) {
      start()
    } else {
      current.pending.push(start)
    }
  })
}

const StorageUsagePanel = ({
  application,
  userUuid,
  compact = false,
  embedded = false,
  lazy = false,
  noteIfForbidden,
  refreshRevision = 0,
}: {
  application: WebApplication
  userUuid?: string
  compact?: boolean
  embedded?: boolean
  lazy?: boolean
  noteIfForbidden?: (response: { status?: number }) => void
  refreshRevision?: number
}) => {
  const { t, i18n } = useTranslation('settings')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const element = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(!lazy)
  const [revision, setRevision] = useState(0)
  const [snapshot, setSnapshot] = useState<{ owner?: string; subject?: string; usage: AccountStorageUsage }>()
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const owner = application.sessions.getUser()?.uuid
  useEffect(() => {
    if (!lazy || !element.current || typeof IntersectionObserver === 'undefined') {
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '0px' },
    )
    observer.observe(element.current)
    return () => observer.disconnect()
  }, [lazy, userUuid])
  useEffect(() => {
    if (!visible) {
      return
    }
    let cancelled = false
    setLoading(true)
    setFailed(false)
    void schedule(application, async () => {
      if (cancelled || application.sessions.getUser()?.uuid !== owner) {
        return undefined
      }
      return userUuid
        ? application.legacyApi.adminGetUserStorageUsage(userUuid)
        : application.legacyApi.getAccountStorageUsage()
    })
      .then((response) => {
        if (cancelled || !response || application.sessions.getUser()?.uuid !== owner) {
          return
        }
        noteIfForbidden?.(response)
        if (isErrorResponse(response) || !response.data) {
          setSnapshot(undefined)
          setFailed(true)
          return
        }
        setSnapshot({ owner, subject: userUuid, usage: response.data })
      })
      .catch(() => {
        if (!cancelled) {
          setSnapshot(undefined)
          setFailed(true)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [application, userUuid, owner, visible, revision, refreshRevision, noteIfForbidden])
  const reading =
    snapshot?.owner === owner && snapshot?.subject === userUuid && snapshot?.usage
      ? presentStorageUsage(snapshot.usage)
      : undefined
  const measuredAt = !compact && reading ? snapshot?.usage.measuredAt : undefined
  const measuredDate =
    measuredAt && Number.isFinite(Date.parse(measuredAt))
      ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'long', timeZone: 'UTC' }).format(
          new Date(measuredAt),
        )
      : t('storageUsageTimeUnknown')
  return (
    <div
      ref={element}
      aria-label={t(compact ? 'storageUsageLabel' : 'storageUsageAccountLabel')}
      className={compact ? 'text-xs' : `border-border bg-contrast rounded-lg border p-4 ${embedded ? 'mt-3' : 'my-3'}`}
    >
      {!compact && !embedded && <h3 className="mb-3 font-semibold">{t('storageUsageTitle')}</h3>}
      {loading && <p role="status">{t('storageUsageMeasuring')}</p>}
      {failed && (
        <p role="alert" className="text-danger">
          {t('storageUsageFailed')}
        </p>
      )}
      {reading && (
        <>
          <div
            data-test-id={compact ? 'admin-row-space-total' : 'storage-total'}
            className={compact ? '' : 'flex flex-wrap items-end justify-between gap-3'}
          >
            <span className={compact ? '' : 'text-passive-1 text-sm'}>
              {compact ? `${t('storageUsageTotalCompact')} ` : t('storageUsageTotal')}
            </span>
            <strong className={compact ? '' : 'text-2xl leading-none font-bold tabular-nums'}>
              {reading.totalBytes === undefined
                ? t('storageUsageUnavailable')
                : storageBytes(reading.totalBytes, locale)}
            </strong>
          </div>
          <dl className={compact ? 'text-passive-1' : 'divide-border mt-4 divide-y'}>
            {reading.parts.map((part) => (
              <div
                key={part.key}
                data-test-id={compact ? `admin-row-${part.key}` : undefined}
                className={compact ? '' : 'grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-2 text-sm'}
              >
                <dt>{t(`storageUsagePart_${part.key}`)}</dt>
                <dd className={compact ? '' : 'text-end tabular-nums'}>
                  <span className={compact ? '' : 'font-semibold'}>
                    {part.state === 'measured'
                      ? storageBytes(part.bytes, locale)
                      : t(part.state === 'partial' ? 'storageUsageNotFullyMeasured' : 'storageUsageNotReported')}
                  </span>
                  {part.count !== undefined && !compact && (
                    <span className="text-passive-1 mt-0.5 block text-xs">
                      {t('storageUsageRecordCount', { count: part.count })}
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {!reading.complete && <p className="text-passive-1 text-xs">{t('storageUsagePartialHelp')}</p>}
        </>
      )}
      {!visible && <p className="text-passive-1">{t('storageUsageNotMeasured')}</p>}
      <div
        className={compact ? '' : 'border-border mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3'}
      >
        {!compact && reading && (
          <p className="text-passive-1 text-xs">
            {t('storageUsageMeasuredAt', { date: measuredDate })}
            {' · '}
            {t(reading.complete ? 'storageUsageComplete' : 'storageUsagePartial')}
          </p>
        )}
        <Button
          small
          label={t(
            !visible
              ? 'storageUsageRead'
              : failed || reading?.complete === false
                ? 'storageUsageRetry'
                : 'storageUsageRefresh',
          )}
          disabled={loading}
          onClick={() => {
            setVisible(true)
            setRevision((value) => value + 1)
          }}
        />
      </div>
      {!compact && (
        <details className="text-passive-1 mt-3 text-xs">
          <summary className="cursor-pointer">{t('storageUsageHelpTitle')}</summary>
          <p className="text-passive-1 mt-2 text-xs">{t('storageUsageHelpText')}</p>
        </details>
      )}
    </div>
  )
}

export default StorageUsagePanel
