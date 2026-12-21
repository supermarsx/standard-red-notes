/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import type { WebApplication } from '@/Application/WebApplication'
import { AdminClientHealthTab, useHealthSummary } from './AdminClientHealthTab'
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
          error: error ? 'Read failed' : undefined,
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

describe('admin client health summary read', () => {
  let host: HTMLDivElement
  let root: Root
  const read = jest.fn()
  const forbidden = jest.fn()
  const app = { httpOnlyJsonRequest: read } as unknown as WebApplication
  const snapshot = { capturedAt: '2026-01-01T10:00:00Z', days: [day('1.1.0', 2, 18)] }
  function Panel() {
    const health = useHealthSummary(app, true, forbidden)
    return <AdminClientHealthTab health={health} />
  }
  const mount = () => act(async () => root.render(<Panel />))
  const refresh = () => act(async () => host.querySelector('button')!.click())
  const message = (role: string) => host.querySelector(`[role="${role}"]`)?.textContent
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    jest.useFakeTimers()
    read.mockReset()
    forbidden.mockReset()
    host = document.createElement('div')
    root = createRoot(host)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    jest.useRealTimers()
  })

  it('keeps an initial network error visible until the next successful poll', async () => {
    read.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: true, data: snapshot })
    await mount()
    await act(async () => jest.advanceTimersByTimeAsync(59_999))
    expect(message('alert')).toContain('Check your connection')
    expect(host.textContent).not.toContain('No reports')
    await act(async () => jest.advanceTimersByTimeAsync(1))
    expect(message('alert')).toBeUndefined()
    expect(host.textContent).toContain('Seven-day trend')
  })

  it('settles a hung read, allows a manual retry and accepts an enveloped summary', async () => {
    read.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce({ ok: true, data: { data: snapshot } })
    await mount()
    expect(read).toHaveBeenCalledWith('GET', '/v1/client-health/summary', undefined, expect.any(AbortSignal))
    expect(message('status')).toContain('Loading')
    expect(host.querySelector('button')!.disabled).toBe(true)
    await act(async () => jest.advanceTimersByTimeAsync(15_000))
    expect(message('alert')).toContain('timed out')
    expect(read.mock.calls[0][3].aborted).toBe(true)
    await refresh()
    expect(message('alert')).toBeUndefined()
    expect(host.textContent).toContain('10.0%')
    expect(host.textContent).toContain('Seven-day trend')
  })

  it('distinguishes an empty summary from malformed data and a missing endpoint', async () => {
    read
      .mockResolvedValueOnce({ ok: true, data: { ...snapshot, days: [] } })
      .mockResolvedValueOnce({ ok: true, data: { ...snapshot, days: [null] } })
      .mockResolvedValueOnce({ ok: false, status: 404 })
    await mount()
    expect(message('status')).toContain('No reports')
    await refresh()
    expect(message('alert')).toContain('invalid')
    expect(host.textContent).toContain('Stale')
    await refresh()
    expect(message('alert')).toContain('server version')
  })

  it.each([401, 403])('keeps stale data on a temporary failure but removes it after %i', async (status) => {
    read
      .mockResolvedValueOnce({ ok: true, data: snapshot })
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: false, status })
    await mount()
    expect(host.textContent).toContain('10.0%')
    await refresh()
    expect(message('alert')).toContain('Redis')
    expect(host.textContent).toContain('10.0%')
    await refresh()
    expect(forbidden).toHaveBeenCalledWith(expect.objectContaining({ status }))
    expect(message('alert')).toContain(status === 401 ? 'Sign in again' : 'admin access')
    expect(host.textContent).not.toContain('10.0%')
    await act(async () => jest.advanceTimersByTimeAsync(60_000))
    expect(read).toHaveBeenCalledTimes(3)
  })
})
