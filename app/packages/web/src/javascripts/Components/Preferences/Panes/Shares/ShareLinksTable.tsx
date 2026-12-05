import { useTranslation } from 'react-i18next'
import { useCallback, useMemo, useState } from 'react'
import { shareExpiresAt, shareStatus, type ShareExpiryMetadata } from './shareExpiry'

export type ShareLinkRow = ShareExpiryMetadata & {
  uuid: string
  type: string
  nickname: string | null
  createdAt: string
}
const statuses = ['All', 'Active', 'Expired', 'Burned (opened)', 'Revoked'] as const
const statusKeys = {
  All: 'linkAll',
  Active: 'linkActive',
  Expired: 'linkExpired',
  'Burned (opened)': 'linkUsedOnce',
  Revoked: 'linkRevoked',
} as const

export default function ShareLinksTable({
  shares,
  now,
  onRevoke,
}: {
  shares: ShareLinkRow[]
  now: number
  onRevoke: (id: string) => void
}) {
  const { t, i18n } = useTranslation('sharing')
  const locale = i18n.resolvedLanguage
  const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale])
  const dates = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      }),
    [locale],
  )
  const dateText = (value?: string | number | null) => {
    if (value == null) {
      return '—'
    }
    const date = new Date(value)
    return Number.isFinite(date.getTime()) ? dates.format(date) : t('permission_unknown')
  }
  const typeLabel = useCallback(
    (value: string) => {
      if (value === 'account') {
        return t('account:account')
      }
      if (value === 'note') {
        return t('settings:importPlanNote')
      }
      return value === 'tag' ? t('settings:importPlanTopic') : value
    },
    [t],
  )
  const [query, setQuery] = useState(''),
    [status, setStatus] = useState<string>('All')
  const [type, setType] = useState('all'),
    [policy, setPolicy] = useState('all'),
    [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1),
    [size, setSize] = useState(20)
  const types = useMemo(() => [...new Set(shares.map((share) => share.type))].sort(), [shares])
  const counts = useMemo(
    () =>
      Object.fromEntries(
        statuses.map((value) => [
          value,
          value === 'All' ? shares.length : shares.filter((share) => shareStatus(share, now) === value).length,
        ]),
      ),
    [shares, now],
  )
  const filtered = useMemo(() => {
    const search = query.trim().toLocaleLowerCase(locale)
    return shares
      .filter(
        (share) =>
          (status === 'All' || shareStatus(share, now) === status) &&
          (type === 'all' || share.type === type) &&
          (policy === 'all' ||
            (policy === 'one-time'
              ? share.oneTimeView
              : policy === 'timed'
                ? !!share.viewExpiresMinutes
                : !share.oneTimeView && !share.viewExpiresMinutes)) &&
          (!search ||
            `${share.nickname ?? ''} ${share.uuid} ${share.type} ${typeLabel(share.type)}`
              .toLocaleLowerCase(locale)
              .includes(search)),
      )
      .sort((a, b) => {
        return sort === 'name'
          ? (a.nickname ?? '').localeCompare(b.nickname ?? '', locale)
          : sort === 'expiry'
            ? (shareExpiresAt(a) ?? Infinity) - (shareExpiresAt(b) ?? Infinity)
            : (Date.parse(a.createdAt) - Date.parse(b.createdAt)) * (sort === 'oldest' ? 1 : -1)
      })
  }, [shares, now, query, status, type, policy, sort, locale, typeLabel])
  const pages = Math.max(1, Math.ceil(filtered.length / size)),
    currentPage = Math.min(page, pages)
  const start = (currentPage - 1) * size,
    rows = filtered.slice(start, start + size)
  const input = 'border-border bg-default text-foreground min-w-0 max-w-full rounded border px-2 py-1.5 text-sm'
  const reset = () => {
    setQuery('')
    setStatus('All')
    setType('all')
    setPolicy('all')
    setPage(1)
  }
  return (
    <div className="mt-3 max-w-full min-w-0">
      <div className="flex flex-wrap gap-1" role="group" aria-label={t('linkStatusFilters')}>
        {statuses.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => {
              setStatus(value)
              setPage(1)
            }}
            className="border-border hover:bg-contrast aria-pressed:bg-info aria-pressed:text-info-contrast rounded border px-2 py-1 text-xs"
          >
            {t(statusKeys[value])} ({numbers.format(counts[value])})
          </button>
        ))}
      </div>
      <div className="my-3 flex min-w-0 flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label={t('linkSearch')}
          placeholder={t('linkSearchHint')}
          value={query}
          className={input + ' min-w-32 flex-1'}
          onChange={(event) => {
            setQuery(event.target.value)
            setPage(1)
          }}
        />
        <select
          aria-label={t('linkType')}
          className={input}
          value={type}
          onChange={(event) => {
            setType(event.target.value)
            setPage(1)
          }}
        >
          <option value="all">{t('search:noteTypeAny')}</option>
          {types.map((value) => (
            <option key={value} value={value}>
              {typeLabel(value)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('linkPolicy')}
          className={input}
          value={policy}
          onChange={(event) => {
            setPolicy(event.target.value)
            setPage(1)
          }}
        >
          <option value="all">{t('linkAllPolicies')}</option>
          <option value="one-time">{t('linkOneTime')}</option>
          <option value="timed">{t('linkTimed')}</option>
          <option value="unlimited">{t('linkNoExpiry')}</option>
        </select>
        <select
          aria-label={t('linkSort')}
          className={input}
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="newest">{t('settings:adminLogNewest')}</option>
          <option value="oldest">{t('settings:adminLogOldest')}</option>
          <option value="name">{t('settings:adminProfilesName')}</option>
          <option value="expiry">{t('settings:adminSignupExpires')}</option>
        </select>
        <button type="button" className="text-info text-xs underline" onClick={reset}>
          {t('settings:adminUserFilterClear')}
        </button>
      </div>
      <div className="border-border max-h-[60vh] max-w-full overflow-auto rounded border">
        <table className="w-full min-w-[40rem] border-collapse text-start text-sm" aria-label={t('linkHistory')}>
          <thead className="bg-contrast sticky top-0">
            <tr>
              {[
                'settings:adminProfilesName',
                'settings:syncItemType',
                'settings:adminSignupStatus',
                'settings:adminSignupCreated',
                'linkFirstOpened',
                'settings:adminSignupExpires',
                'settings:adminGroupActions',
              ].map((column) => (
                <th
                  key={column}
                  scope="col"
                  className="border-border border-b px-3 py-2 text-xs font-semibold whitespace-nowrap"
                >
                  {t(column)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((share) => (
              <tr key={share.uuid} className="border-border hover:bg-contrast border-b last:border-b-0">
                <td className="max-w-64 px-3 py-2">
                  <div className="truncate font-medium" title={share.nickname ?? ''}>
                    {share.nickname || t('linkTypeFallback', { type: typeLabel(share.type) })}
                  </div>
                  <div className="text-passive-1 font-mono text-xs" title={share.uuid}>
                    {share.uuid.slice(0, 12)}
                  </div>
                </td>
                <td className="px-3 py-2">{typeLabel(share.type)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{t(statusKeys[shareStatus(share, now)])}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{dateText(share.createdAt)}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{dateText(share.firstOpenedAt)}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">
                  {shareExpiresAt(share) !== undefined
                    ? dateText(shareExpiresAt(share))
                    : share.viewExpiresMinutes
                      ? t('linkAfterMinutes', { minutes: share.viewExpiresMinutes })
                      : share.oneTimeView
                        ? t('linkAfterView')
                        : t('linkNoExpiry')}
                </td>
                <td className="px-3 py-2">
                  {shareStatus(share, now) === 'Active' && (
                    <button
                      type="button"
                      aria-label={t('linkRevokeName', { name: share.nickname || share.uuid })}
                      className="text-danger rounded border border-current px-2 py-1 text-xs"
                      onClick={() => onRevoke(share.uuid)}
                    >
                      {t('settings:adminSignupRevoke')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="text-passive-1 p-4 text-sm" role="status">
            {t('linkNoMatches')}
          </p>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span role="status">
          {t('settings:adminUserTableRange', {
            first: filtered.length ? start + 1 : 0,
            last: Math.min(start + size, filtered.length),
            total: filtered.length,
          })}
        </span>
        <div className="flex items-center gap-2">
          <label>
            {t('linkPerPage')}{' '}
            <select
              aria-label={t('linkPerPage')}
              value={size}
              className={input}
              onChange={(event) => {
                setSize(Number(event.target.value))
                setPage(1)
              }}
            >
              {[20, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {numbers.format(n)}
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
            {t('common:back')}
          </button>
          <span>{t('settings:adminUserTablePage', { page: currentPage, total: pages })}</span>
          <button type="button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>
            {t('common:next')}
          </button>
        </div>
      </div>
    </div>
  )
}
