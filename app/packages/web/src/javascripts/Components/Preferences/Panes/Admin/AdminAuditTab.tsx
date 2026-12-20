import { AdminNotice } from './AdminNotice'
import { FunctionComponent, useCallback, useEffect, useState } from 'react'
import { isErrorResponse } from '@standardrednotes/snjs'
import { Trans, useTranslation } from 'react-i18next'

import { WebApplication } from '@/Application/WebApplication'
import { Subtitle, Text, Title } from '@/Components/Preferences/PreferencesComponents/Content'
import PreferencesSegment from '@/Components/Preferences/PreferencesComponents/PreferencesSegment'
import HorizontalSeparator from '@/Components/Shared/HorizontalSeparator'
import Button from '@/Components/Button/Button'
import Dropdown from '@/Components/Dropdown/Dropdown'
import Switch from '@/Components/Switch/Switch'
import Spinner from '@/Components/Spinner/Spinner'
import AdminPagination from './AdminPagination'
import { ADMIN_USERS_MAX_LIMIT } from './adminHelpers'
import {
  AuditExportEntry,
  AuditExportFormat,
  auditEntriesToCSV,
  auditEntriesToJSON,
  adminExportFilename,
  triggerBlobDownload,
} from './adminExportUtils'

type AuditLogEntry = AuditExportEntry

const PAGE_SIZE = 50

const FORMAT_OPTIONS = [
  { label: 'CSV (.csv)', value: 'csv' },
  { label: 'JSON (.json)', value: 'json' },
]

/**
 * Compact, E2E-safe one-liner for an entry's metadata (the server already
 * withholds sensitive values — this only renders what it was given).
 */
const describeMetadata = (metadata: Record<string, unknown> | null): string => {
  if (!metadata) {
    return ''
  }
  const parts = Object.entries(metadata)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
  return parts.join(', ')
}

const formatTimestamp = (createdAt: string, locale: string | undefined): string => {
  const date = new Date(createdAt)
  return Number.isNaN(date.getTime()) ? createdAt : date.toLocaleString(locale)
}

type Props = {
  application: WebApplication
  noteIfForbidden: (response: { status?: number }) => void
}

/**
 * Admin audit log: a paginated, newest-first view over the server's admin
 * audit-log endpoint (sign-ins, role/ban/setting changes, webhook management,
 * MFA resets, quota recalculations...). Loaded lazily — this component only
 * mounts when the Audit log tab is opened.
 *
 * The audit payload carries only uuids for the actor and target. When "Show
 * friendly names" is on, uuids are resolved to emails via a best-effort
 * uuid->email map built from the existing admin users-list endpoint (no new
 * server route). A uuid the map does not cover degrades gracefully to the raw
 * identifier.
 */
const AdminAuditTab: FunctionComponent<Props> = ({ application, noteIfForbidden }) => {
  const { t, i18n } = useTranslation('settings')
  const [entries, setEntries] = useState<AuditLogEntry[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<'adminAuditUnavailable' | 'adminAuditLoadFailed' | null>(null)
  const [exportFormat, setExportFormat] = useState<AuditExportFormat>('csv')

  // Filter state (persisted for the life of the tab): render friendly
  // names/emails for actor & target uuids, or the raw identifiers.
  const [showFriendlyNames, setShowFriendlyNames] = useState(true)
  // Best-effort uuid -> email map, loaded once (lazily, when friendly names are
  // first requested) from the admin users list. `null` = not yet attempted.
  const [emailByUuid, setEmailByUuid] = useState<Record<string, string> | null>(null)
  const [namesLoading, setNamesLoading] = useState(false)

  const loadPage = useCallback(
    async (pageOffset: number) => {
      setLoading(true)
      setLoadError(null)
      try {
        const response = await application.legacyApi.adminGetAuditLog({ limit: PAGE_SIZE, offset: pageOffset })
        if (isErrorResponse(response)) {
          noteIfForbidden(response)
          setLoadError('adminAuditUnavailable')
          return
        }
        const data = (
          response as {
            data?: { entries?: AuditLogEntry[]; total?: number; offset?: number }
          }
        ).data
        setEntries(data?.entries ?? [])
        setTotal(data?.total ?? 0)
        setOffset(data?.offset ?? pageOffset)
      } catch (error) {
        console.error(error)
        setLoadError('adminAuditLoadFailed')
      } finally {
        setLoading(false)
      }
    },
    [application, noteIfForbidden],
  )

  useEffect(() => {
    void loadPage(0)
  }, [loadPage])

  // Build the uuid->email map once, lazily, the first time friendly names are
  // wanted. Uses the existing admin users-list endpoint (best-effort: covers up
  // to the server's page cap of the most-recent users). No new server route.
  const loadEmailMap = useCallback(async () => {
    setNamesLoading(true)
    try {
      const response = await application.legacyApi.adminListUsers({
        limit: ADMIN_USERS_MAX_LIMIT,
        offset: 0,
        sort: '-createdAt',
      })
      if (isErrorResponse(response)) {
        // Degrade gracefully: leave the map empty so uuids render raw.
        setEmailByUuid({})
        return
      }
      const users = (response as { data?: { users?: Array<{ uuid: string; email: string }> } }).data?.users ?? []
      const map: Record<string, string> = {}
      for (const user of users) {
        if (user.uuid && user.email) {
          map[user.uuid] = user.email
        }
      }
      setEmailByUuid(map)
    } catch (error) {
      console.error(error)
      setEmailByUuid({})
    } finally {
      setNamesLoading(false)
    }
  }, [application])

  useEffect(() => {
    if (showFriendlyNames && emailByUuid === null && !namesLoading) {
      void loadEmailMap()
    }
  }, [showFriendlyNames, emailByUuid, namesLoading, loadEmailMap])

  // Resolve a uuid to its email when friendly names are on and the uuid is
  // covered by the map; otherwise fall back to the raw uuid.
  const friendlyFor = useCallback(
    (uuid: string): string => {
      if (!showFriendlyNames || !emailByUuid) {
        return uuid
      }
      return emailByUuid[uuid] ?? uuid
    },
    [showFriendlyNames, emailByUuid],
  )

  const downloadAudit = useCallback(() => {
    if (entries.length === 0) {
      return
    }
    const filename = adminExportFilename(exportFormat, (date) => t('adminAuditExportFilename', { date }))
    if (exportFormat === 'json') {
      triggerBlobDownload(filename, auditEntriesToJSON(entries), 'application/json;charset=utf-8')
    } else {
      triggerBlobDownload(filename, auditEntriesToCSV(entries), 'text/csv;charset=utf-8')
    }
  }, [entries, exportFormat, t])

  const hasNewer = offset > 0
  const hasOlder = offset + PAGE_SIZE < total
  const catalogLabel = (prefix: 'adminAuditAction' | 'adminAuditTarget', id: string): string => {
    const key = `${prefix}.${id}`
    const options = { ns: 'settings', keySeparator: false, nsSeparator: false } as const
    return i18n.exists(key, options) ? t(key, options) : id
  }

  return (
    <PreferencesSegment>
      <Title>{t('adminAuditTitle')}</Title>
      <Text>{t('adminAuditDescription')}</Text>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button label={t('adminLogRefresh')} onClick={() => void loadPage(offset)} disabled={loading} />
        {total > 0 && (
          <Text>
            {t('adminAuditShowing', {
              first: entries.length === 0 ? 0 : offset + 1,
              last: entries.length === 0 ? 0 : offset + entries.length,
              total,
            })}
          </Text>
        )}
        <div className="ms-auto flex items-center gap-2">
          <Text className="text-passive-1 text-xs">{t('adminAuditFriendlyNames')}</Text>
          {namesLoading && <Spinner className="h-3 w-3" label={t('adminAuditLoadingNames')} />}
          <Switch
            checked={showFriendlyNames}
            onChange={setShowFriendlyNames}
            aria-label={t('adminAuditFriendlyNames')}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Dropdown
          label={t('adminAuditExportFormat')}
          items={FORMAT_OPTIONS}
          value={exportFormat}
          onChange={(value) => setExportFormat(value as AuditExportFormat)}
          disabled={loading}
        />
        <Button label={t('common:download')} onClick={downloadAudit} disabled={loading || entries.length === 0} />
        <Text className="text-passive-1 text-xs">{t('adminAuditExportHelp', { count: entries.length })}</Text>
      </div>

      <HorizontalSeparator classes="my-3" />

      {loading ? (
        <Spinner className="h-5 w-5" label={t('common:loading')} />
      ) : loadError ? (
        <AdminNotice message={t(loadError)} />
      ) : entries.length === 0 ? (
        <Text>{t('adminAuditEmpty')}</Text>
      ) : (
        <div className="flex flex-col gap-2">
          {entries.map((entry) => {
            const metadataSummary = describeMetadata(entry.metadata)
            const actorLabel = entry.actorUuid ? friendlyFor(entry.actorUuid) : t('adminAuditAnonymous')
            // Only a "user" target is a person to resolve; other target types
            // (webhook, setting, …) keep their raw identifier.
            const targetLabel =
              entry.targetUuid && entry.targetType === 'user' ? friendlyFor(entry.targetUuid) : entry.targetUuid
            return (
              <div key={entry.uuid} className="border-border rounded border p-2">
                <div className="flex items-center justify-between gap-2">
                  <Subtitle className="min-w-0 wrap-break-word">
                    <span title={entry.action}>{catalogLabel('adminAuditAction', entry.action)}</span>
                  </Subtitle>
                  <Text className="text-xs">
                    <time dateTime={entry.createdAt}>{formatTimestamp(entry.createdAt, i18n.resolvedLanguage)}</time>
                  </Text>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  <span>
                    <Trans
                      t={t}
                      i18nKey="adminAuditActor"
                      values={{ identifier: actorLabel }}
                      components={{ identifier: <bdi /> }}
                    />
                  </span>
                  {entry.targetUuid ? (
                    <span>
                      <Trans
                        t={t}
                        i18nKey="adminAuditTarget"
                        values={{
                          type: entry.targetType
                            ? catalogLabel('adminAuditTarget', entry.targetType)
                            : t('adminAuditTargetFallback'),
                          identifier: targetLabel,
                        }}
                        components={{ identifier: <bdi /> }}
                      />
                    </span>
                  ) : null}
                  {entry.ip ? (
                    <span>
                      <Trans
                        t={t}
                        i18nKey="adminAuditIp"
                        values={{ ip: entry.ip }}
                        components={{ address: <bdi dir="ltr" /> }}
                      />
                    </span>
                  ) : null}
                </div>
                {metadataSummary && (
                  <Text className="text-xs">
                    <bdi>{metadataSummary}</bdi>
                  </Text>
                )}
              </div>
            )
          })}
        </div>
      )}

      {(hasNewer || hasOlder) && !loading && !loadError && (
        <AdminPagination
          className="mt-3"
          previousLabel={t('adminAuditNewer')}
          nextLabel={t('adminAuditOlder')}
          previousDisabled={!hasNewer || loading}
          nextDisabled={!hasOlder || loading}
          onPrevious={() => void loadPage(Math.max(0, offset - PAGE_SIZE))}
          onNext={() => void loadPage(offset + PAGE_SIZE)}
        />
      )}
    </PreferencesSegment>
  )
}

export default AdminAuditTab
