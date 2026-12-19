/** @jest-environment jsdom */
import { renderToStaticMarkup } from 'react-dom/server'
import { AdminClientHealthTab } from './AdminClientHealthTab'
import { alertsFor, totals, type HealthDay } from './clientHealthSummary'
function day(version: string, failed: number, ok: number, platform = 'web'): HealthDay {
  return {
    day: '2026-01-01',
    active: 4,
    affected: 1,
    releases: [
      {
        platform,
        build: 'unknown',
        version,
        active: 4,
        affected: 1,
        counts: {
          'sync-ok': ok,
          'sync-failed': failed,
          'conflict-copy': 1,
          'conflict-items': 7,
          'error-editor-type': 3,
          'sync-409': 9,
        },
      },
    ],
  }
}
it('detects regressions only with sufficient comparable samples and does not add transport failures to failed syncs', () => {
  const today = day('1.10.0', 2, 18)
  expect(totals(today.releases)).toMatchObject({ attempts: 20, rate: 0.1, errors: 3, copies: 1, items: 7 })
  expect(alertsFor([today, day('1.9.0', 0, 20)]).join()).toContain('regression')
  for (const prior of [
    day('1.9.0', 0, 19),
    day('1.10.0', 0, 20),
    day('1.9.0', 0, 20, 'mobile'),
    day('1.11.0', 0, 20),
  ]) {
    expect(alertsFor([today, prior]).join()).not.toContain('regression')
  }
  const prior = day('1.9.0', 0, 20)
  prior.releases[0].active = 20
  today.releases[0].active = 20
  today.releases[0].affected = 6
  expect(alertsFor([today, prior]).join()).toContain('more affected sessions')
  expect(totals([]).rate).toBeUndefined()
})
it('distinguishes missing data and stale results from healthy sessions', () => {
  const draw = (days: HealthDay[], error = false) =>
    renderToStaticMarkup(
      <AdminClientHealthTab
        health={{
          loading: false,
          error,
          reload: jest.fn(),
          snapshot: { days, capturedAt: '2026-01-01' },
          alerts: alertsFor(days),
        }}
      />,
    )
  expect(draw([])).toContain('Health is unknown')
  const html = draw([day('1.1.0', 2, 18)], true)
  expect(html).toContain('last successful refresh')
  expect(html).toContain('editor · type')
  expect(html).toContain('10.0%')
})
