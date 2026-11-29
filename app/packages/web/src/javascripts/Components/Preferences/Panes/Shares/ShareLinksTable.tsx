import { useMemo, useState } from 'react'
import { shareExpiresAt, shareStatus, type ShareExpiryMetadata } from './shareExpiry'

export type ShareLinkRow = ShareExpiryMetadata & {
  uuid: string
  type: string
  nickname: string | null
  createdAt: string
}
const statuses = ['All', 'Active', 'Expired', 'Burned (opened)', 'Revoked'] as const
const dateText = (value?: string | number | null) => {
  if (value == null) {
    return '—'
  }
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : 'Unknown'
}

export default function ShareLinksTable({
  shares,
  now,
  onRevoke,
}: {
  shares: ShareLinkRow[]
  now: number
  onRevoke: (id: string) => void
}) {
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
    const search = query.trim().toLocaleLowerCase()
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
          (!search || `${share.nickname ?? ''} ${share.uuid} ${share.type}`.toLocaleLowerCase().includes(search)),
      )
      .sort((a, b) => {
        return sort === 'name'
          ? (a.nickname ?? '').localeCompare(b.nickname ?? '')
          : sort === 'expiry'
            ? (shareExpiresAt(a) ?? Infinity) - (shareExpiresAt(b) ?? Infinity)
            : (Date.parse(a.createdAt) - Date.parse(b.createdAt)) * (sort === 'oldest' ? 1 : -1)
      })
  }, [shares, now, query, status, type, policy, sort])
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
      <div className="flex flex-wrap gap-1" role="group" aria-label="Share link status filters">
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
            {value === 'Burned (opened)' ? 'Used once' : value} ({counts[value]})
          </button>
        ))}
      </div>
      <div className="my-3 flex min-w-0 flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Search share links"
          placeholder="Search name or ID…"
          value={query}
          className={input + ' min-w-32 flex-1'}
          onChange={(event) => {
            setQuery(event.target.value)
            setPage(1)
          }}
        />
        <select
          aria-label="Share link type"
          className={input}
          value={type}
          onChange={(event) => {
            setType(event.target.value)
            setPage(1)
          }}
        >
          <option value="all">All types</option>
          {types.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <select
          aria-label="Share link policy"
          className={input}
          value={policy}
          onChange={(event) => {
            setPolicy(event.target.value)
            setPage(1)
          }}
        >
          <option value="all">All access policies</option>
          <option value="one-time">One-time</option>
          <option value="timed">Timed</option>
          <option value="unlimited">No expiry</option>
        </select>
        <select
          aria-label="Sort share links"
          className={input}
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="name">Name</option>
          <option value="expiry">Expiry</option>
        </select>
        <button type="button" className="text-info text-xs underline" onClick={reset}>
          Clear filters
        </button>
      </div>
      <div className="border-border max-h-[60vh] max-w-full overflow-auto rounded border">
        <table className="w-full min-w-[40rem] border-collapse text-left text-sm" aria-label="Share link history">
          <thead className="bg-contrast sticky top-0">
            <tr>
              {['Name', 'Type', 'Status', 'Created', 'First opened', 'Expires', 'Actions'].map((column) => (
                <th
                  key={column}
                  scope="col"
                  className="border-border border-b px-3 py-2 text-xs font-semibold whitespace-nowrap"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((share) => (
              <tr key={share.uuid} className="border-border hover:bg-contrast border-b last:border-b-0">
                <td className="max-w-64 px-3 py-2">
                  <div className="truncate font-medium" title={share.nickname ?? ''}>
                    {share.nickname || `${share.type} share`}
                  </div>
                  <div className="text-passive-1 font-mono text-xs" title={share.uuid}>
                    {share.uuid.slice(0, 12)}
                  </div>
                </td>
                <td className="px-3 py-2">{share.type}</td>
                <td className="px-3 py-2 whitespace-nowrap">{shareStatus(share, now)}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{dateText(share.createdAt)}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{dateText(share.firstOpenedAt)}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">
                  {shareExpiresAt(share) !== undefined
                    ? `Expires ${dateText(shareExpiresAt(share))}`
                    : share.viewExpiresMinutes
                      ? `${share.viewExpiresMinutes} min after opening`
                      : share.oneTimeView
                        ? 'After first view'
                        : 'No expiry'}
                </td>
                <td className="px-3 py-2">
                  {shareStatus(share, now) === 'Active' && (
                    <button
                      type="button"
                      aria-label={`Revoke ${share.nickname || share.uuid}`}
                      className="text-danger rounded border border-current px-2 py-1 text-xs"
                      onClick={() => onRevoke(share.uuid)}
                    >
                      Revoke
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="text-passive-1 p-4 text-sm" role="status">
            No links match these filters.
          </p>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span role="status">
          {filtered.length ? start + 1 : 0}–{Math.min(start + size, filtered.length)} of {filtered.length} links
        </span>
        <div className="flex items-center gap-2">
          <label>
            Rows{' '}
            <select
              aria-label="Share links per page"
              value={size}
              className={input}
              onChange={(event) => {
                setSize(Number(event.target.value))
                setPage(1)
              }}
            >
              {[20, 50, 100].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
            Previous
          </button>
          <span>
            Page {currentPage} of {pages}
          </span>
          <button type="button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>
            Next
          </button>
        </div>
      </div>
    </div>
  )
}
