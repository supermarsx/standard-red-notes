export type Release = {
  platform: string
  version: string
  build: string
  counts: Record<string, number>
  active: number
  affected: number
}
export type HealthDay = { day: string; active: number; affected: number; releases: Release[] }
export type Snapshot = { days: HealthDay[]; capturedAt: string }

const isCount = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0

export function readHealthSnapshot(body: unknown): Snapshot | undefined {
  const data = body && typeof body === 'object' && 'data' in body ? body.data : body
  const snapshot = data as Snapshot | undefined
  if (
    typeof snapshot?.capturedAt !== 'string' ||
    !Number.isFinite(Date.parse(snapshot.capturedAt)) ||
    !Array.isArray(snapshot.days) ||
    !snapshot.days.every(
      (day) =>
        typeof day?.day === 'string' &&
        isCount(day.active) &&
        isCount(day.affected) &&
        Array.isArray(day.releases) &&
        day.releases.every(
          (row) =>
            typeof row?.platform === 'string' &&
            typeof row.version === 'string' &&
            typeof row.build === 'string' &&
            isCount(row.active) &&
            isCount(row.affected) &&
            row.counts &&
            typeof row.counts === 'object' &&
            !Array.isArray(row.counts) &&
            Object.values(row.counts).every(isCount),
        ),
    )
  ) {
    return undefined
  }
  return snapshot
}

export function releaseName(r: Release) {
  return [r.platform, r.version, r.build].join(' · ')
}
export function totals(rows: Release[]) {
  const counts: Record<string, number> = {}
  for (const r of rows) {
    for (const [key, n] of Object.entries(r.counts)) {
      counts[key] = (counts[key] ?? 0) + n
    }
  }
  const failed = counts['sync-failed'] ?? 0
  const attempts = failed + (counts['sync-ok'] ?? 0)
  const errors = Object.entries(counts).reduce((sum, [key, n]) => (key.startsWith('error-') ? sum + n : sum), 0)
  return {
    failed,
    attempts,
    rate: attempts ? failed / attempts : undefined,
    errors,
    copies: counts['conflict-copy'] ?? 0,
    items: counts['conflict-items'] ?? 0,
  }
}
export function percent(n: number | undefined) {
  return n === undefined ? '—' : (100 * n).toFixed(1) + '%'
}
export function alertsFor(days: HealthDay[]) {
  const today = days[0]
  if (!today?.active) {
    return []
  }
  const alerts: string[] = []
  const { rate, attempts, copies, errors } = totals(today.releases)
  if (attempts >= 20 && rate !== undefined && rate >= 0.1) {
    alerts.push(percent(rate) + ' of syncs failed today')
  }
  if (errors >= 5) {
    alerts.push(errors + ' client errors today')
  }
  if (copies >= 5) {
    alerts.push(copies + ' conflict copies today')
  }
  if (today.active >= 10 && today.affected / today.active >= 0.2) {
    alerts.push(percent(today.affected / today.active) + ' of reporting sessions affected')
  }
  for (const row of today.releases) {
    const current = totals([row])
    const prior = days
      .slice(1)
      .flatMap((d) => d.releases)
      .filter(
        (r) =>
          r.platform === row.platform &&
          releaseName(r) !== releaseName(row) &&
          r.version.localeCompare(row.version, 'en', { numeric: true }) <= 0,
      )
    const baseline = totals(prior)
    const previousSessions = prior.reduce((total, r) => total + r.active, 0)
    const previousAffected = prior.reduce((total, r) => total + r.affected, 0)
    if (
      row.active >= 20 &&
      previousSessions >= 20 &&
      row.affected / row.active >= previousAffected / previousSessions + 0.1
    ) {
      alerts.push(
        releaseName(row) +
          ' • more affected sessions (' +
          percent(row.affected / row.active) +
          ' vs ' +
          percent(previousAffected / previousSessions) +
          ' on other builds in the previous six days)',
      )
    }
    if (
      current.attempts >= 20 &&
      baseline.attempts >= 20 &&
      current.rate !== undefined &&
      baseline.rate !== undefined &&
      current.rate >= baseline.rate + 0.05
    ) {
      alerts.push(
        releaseName(row) +
          ' • possible sync regression (' +
          percent(current.rate) +
          ' vs ' +
          percent(baseline.rate) +
          ' on other builds in the previous six days)',
      )
    }
  }
  return alerts
}
