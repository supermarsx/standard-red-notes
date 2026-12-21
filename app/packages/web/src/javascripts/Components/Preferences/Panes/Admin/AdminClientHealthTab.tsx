import { useEffect, useState } from 'react'
import type { WebApplication } from '@/Application/WebApplication'
import { alertsFor, percent, readHealthSnapshot, releaseName, totals, type Snapshot } from './clientHealthSummary'

function readFailure(status: number) {
  switch (status) {
    case 401:
      return 'Your session has expired. Sign in again to view client health.'
    case 403:
      return 'This session does not have permission to view client health. Check your admin access.'
    case 404:
      return 'This server does not expose the client health summary. Check the server version and routing.'
    case 503:
      return 'Client health storage is unavailable. Check the server’s Redis connection and refresh.'
    default:
      return `The server could not return client health (HTTP ${status}). Try refreshing.`
  }
}

export function useHealthSummary(app: WebApplication, admin: boolean, forbidden: (r: { status: number }) => void) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [failure, setFailure] = useState<string>()
  const [loading, setLoading] = useState(false)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (!admin) {
      setSnapshot(undefined)
      setLoading(false)
      setFailure(undefined)
      return
    }
    let stopped = false
    let request: AbortController | undefined
    async function load() {
      if (request || document.hidden || stopped) {
        return
      }
      const controller = new AbortController()
      request = controller
      setLoading(true)
      const timeout = setTimeout(() => controller.abort(), 15000)
      try {
        // Settle the panel even if an embedded HTTP client ignores cancellation.
        const result = await Promise.race([
          app.httpOnlyJsonRequest<unknown>('GET', '/v1/client-health/summary', undefined, controller.signal),
          new Promise<never>((_, reject) =>
            controller.signal.addEventListener('abort', () => reject(), { once: true }),
          ),
        ])
        if (stopped) {
          return
        }
        if (!result.ok) {
          setFailure(readFailure(result.status))
          if (result.status === 403 || result.status === 401) {
            forbidden(result)
            setSnapshot(undefined)
            stopped = true
            setLoading(false)
          }
          return
        }
        const summary = readHealthSnapshot(result.data)
        if (!summary) {
          setFailure('The server returned an invalid client health summary. Check the server version and refresh.')
          return
        }
        setSnapshot(summary)
        setFailure(undefined)
      } catch {
        if (!stopped) {
          setFailure(
            controller.signal.aborted
              ? 'Client health timed out after 15 seconds. Try refreshing.'
              : 'Could not reach the client health service. Check your connection and refresh.',
          )
        }
      } finally {
        request = undefined
        clearTimeout(timeout)
        if (!stopped) {
          setLoading(false)
        }
      }
    }
    const wake = () => void load()
    wake()
    const timer = setInterval(wake, 60000)
    document.addEventListener('visibilitychange', wake)
    return () => {
      stopped = true
      request?.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [app, admin, forbidden, refresh])
  return {
    snapshot,
    error: failure,
    loading,
    reload: () => setRefresh((v) => v + 1),
    alerts: alertsFor(snapshot?.days ?? []),
  }
}

const labels: Record<string, string> = {
  startup: 'Startup failed',
  database: 'Local database stall or failure',
  network: 'Sync network failure',
  timeout: 'Sync timeout',
  server: 'Sync server error',
  'session-invalid': 'Invalid session',
  'rate-limit': 'Sync rate limited',
  'sync-rejected': 'Sync request rejected',
  'sync-409': 'HTTP 409 conflict',
}
function Grid({ columns, rows }: { columns: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm whitespace-nowrap tabular-nums">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col" className="bg-contrast px-3 py-2">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-border border-b">
              {row.map((v, j) => (
                <td key={j} className="px-3 py-2">
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function AdminClientHealthTab({ health }: { health: ReturnType<typeof useHealthSummary> }) {
  const { snapshot, loading, error, reload, alerts } = health
  const [filter, setFilter] = useState('')
  const days = snapshot?.days ?? []
  const names = Array.from(new Set(days.flatMap((d) => d.releases.map(releaseName)))).sort()
  const selected = names.includes(filter) ? filter : ''
  const trend = days.map((day) => {
    const rows = day.releases.filter((r) => !selected || releaseName(r) === selected)
    const scope = selected ? rows[0] : day
    return { day: day.day, active: scope?.active ?? 0, affected: scope?.affected ?? 0, ...totals(rows) }
  })
  const today = trend[0]
  const groups = new Map<string, number>()
  for (const day of days) {
    for (const r of day.releases) {
      if (selected && releaseName(r) !== selected) {
        continue
      }
      for (const [key, n] of Object.entries(r.counts)) {
        const label = key.startsWith('error-') ? key.slice(6).replace('-', ' · ') : labels[key]
        if (label) {
          groups.set(label, (groups.get(label) ?? 0) + n)
        }
      }
    }
  }
  return (
    <section className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Client health</h2>
        <button type="button" className="border-border rounded border px-3 py-1" disabled={loading} onClick={reload}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      <p className="text-passive-0">
        Reporting is on by default for signed-in accounts. Sessions are daily estimates, including multiple sign-ins on
        the same device. Times are UTC.{' '}
        {snapshot &&
          (error ? 'Stale · last successful refresh ' : 'Updated ') +
            snapshot.capturedAt?.slice(0, 19).replace('T', ' ')}
      </p>
      {loading && <p role="status">{snapshot ? 'Refreshing client health…' : 'Loading client health…'}</p>}
      {!loading && !snapshot && !error && <p role="status">Waiting to load client health…</p>}
      {error && !loading && (
        <div role="alert" className="border-danger bg-danger-faded rounded border p-3">
          {error}
          {snapshot && ' Showing the last successful refresh.'}
        </div>
      )}
      {snapshot && !names.length && (
        <p role="status">
          No reports in seven days. Users can turn reporting off under Preferences → Sync. Health is unknown.
        </p>
      )}
      {names.length > 0 && (
        <>
          {alerts.length > 0 && (
            <div className="border-warning bg-warning-faded rounded border p-3">
              <strong>Across all releases today</strong>
              <ul>
                {alerts.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          )}
          <label className="block">
            Release{' '}
            <select
              className="bg-default border-border max-w-full rounded border p-2"
              value={selected}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">All platforms and builds</option>
              {names.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          {today?.active ? (
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {[
                ['Affected today', today.affected + ' / ' + today.active],
                ['Sync failure rate', percent(today.rate)],
                ['Client errors', today.errors],
                ['Conflict copies', today.copies],
              ].map(([label, value]) => (
                <div key={label} className="border-border rounded border p-3">
                  <div className="text-passive-0">{label}</div>
                  <strong className="text-xl">{value}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p>No reports today for this selection.</p>
          )}
          <h3 className="font-semibold">Seven-day trend</h3>
          <Grid
            columns={[
              'Day',
              'Affected / active',
              'Failed / syncs',
              'Failure rate',
              'Errors',
              'Conflict items',
              'Copies',
            ]}
            rows={trend.map((d) => {
              return d.active
                ? [
                    d.day,
                    d.affected + ' / ' + d.active,
                    d.failed + ' / ' + d.attempts,
                    percent(d.rate),
                    d.errors,
                    d.items,
                    d.copies,
                  ]
                : [d.day, 'No reports', '—', '—', '—', '—', '—']
            })}
          />
          {today.active > 0 && <h3 className="font-semibold">Releases today</h3>}
          {today.active > 0 && (
            <Grid
              columns={[
                'Platform · version · build',
                'Affected / active',
                'Failed / syncs',
                'Failure rate',
                'Errors',
                'Conflict items',
                'Copies',
              ]}
              rows={days[0].releases
                .filter((r) => !selected || releaseName(r) === selected)
                .sort((a, b) => b.affected - a.affected)
                .map((r) => {
                  const t = totals([r])
                  return [
                    releaseName(r),
                    r.affected + ' / ' + r.active,
                    t.failed + ' / ' + t.attempts,
                    percent(t.rate),
                    t.errors,
                    t.items,
                    t.copies,
                  ]
                })}
            />
          )}
          <h3 className="font-semibold">Error groups over seven days</h3>
          {groups.size ? (
            <Grid
              columns={['Area · error type or signal', 'Occurrences']}
              rows={Array.from(groups.entries()).sort((a, b) => b[1] - a[1])}
            />
          ) : (
            <p>No errors reported for this selection.</p>
          )}
          <p className="text-passive-0">
            Sync rates use completed and failed syncs. Retries can repeat item conflicts. Copies count newly created
            conflict notes separately. A possible regression means at least a five percentage point increase against
            other builds on the same platform over the prior six days, with at least 20 syncs per sample.
          </p>
        </>
      )}
    </section>
  )
}
