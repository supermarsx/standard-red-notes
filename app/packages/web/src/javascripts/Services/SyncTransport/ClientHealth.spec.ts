/** @jest-environment jsdom */
import { ApplicationEvent, Environment } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { ClientSyncDiagnostics } from './ClientSyncDiagnostics'
import { reportRenderError, reportingEnabled, setReporting, startReporting } from './ClientHealth'

it('reports by default, scopes opt-outs to the account and discards pending errors on opt-out', async () => {
  jest.useFakeTimers()
  const diagnostics = new ClientSyncDiagnostics()
  const http = jest.fn().mockResolvedValue({ ok: true })
  let uuid = 'first'
  const app = {
    version: '1.2.3-beta',
    identifier: 'work',
    environment: Environment.Web,
    isNativeMobileWeb: () => false,
    sessions: { getUser: () => ({ uuid }), isCurrentSessionReadOnly: () => false },
    clientSyncDiagnostics: diagnostics,
    httpOnlyJsonRequest: http,
  } as unknown as WebApplication
  const stop = startReporting(app)
  try {
    expect(reportingEnabled(app)).toBe(true)
    await jest.advanceTimersByTimeAsync(10000)
    expect(http.mock.calls[0][2].counts).toEqual({})
    reportRenderError('editor', new TypeError('secret'))
    reportRenderError('secret', new SyntaxError('private'))
    await diagnostics.observe(ApplicationEvent.FailedSync, { message: 'secret' })
    await diagnostics.observe(ApplicationEvent.CompletedFullSync)
    diagnostics.record('conflict-copy-created')
    diagnostics.recordSyncRequest({ route: '/v1/items', method: 'POST', carrier: 'http', durationMs: 10, status: 409 })
    await jest.advanceTimersByTimeAsync(2600)
    expect(http.mock.calls[1][2]).toEqual({
      platform: 'web',
      version: '1.2.3',
      build: expect.any(String),
      counts: {
        'error-editor-type': 1,
        'error-other-syntax': 1,
        'sync-failed': 1,
        'sync-ok': 1,
        'conflict-copy': 1,
        'sync-409': 1,
      },
    })
    reportRenderError('editor', new Error())
    setReporting(app, false)
    await jest.advanceTimersByTimeAsync(60000)
    expect(http).toHaveBeenCalledTimes(2)
    setReporting(app, true)
    await jest.advanceTimersByTimeAsync(1)
    expect(http.mock.calls[2][2].counts).toEqual({})
    setReporting(app, false)
    await diagnostics.observe(ApplicationEvent.SignedOut)
    uuid = ''
    expect(reportingEnabled(app)).toBe(false)
    uuid = 'second'
    expect(reportingEnabled(app)).toBe(true)
    reportRenderError('editor', new Error())
    await jest.advanceTimersByTimeAsync(3000)
    expect(http.mock.calls[3][2].counts).toEqual({ 'error-editor-other': 1 })
    uuid = 'first'
    expect(reportingEnabled(app)).toBe(false)
    reportRenderError('editor', new Error())
    await jest.advanceTimersByTimeAsync(1000000)
    expect(http).toHaveBeenCalledTimes(4)
  } finally {
    stop()
    localStorage.clear()
    jest.useRealTimers()
  }
})

describe('signed-in health uploads', () => {
  const diagnostics = new ClientSyncDiagnostics()
  const http = jest.fn()
  let uuid: string | undefined
  let readOnly: boolean | undefined
  let stop: () => void
  const app = {
    version: '1.26.1',
    identifier: 'workspace',
    environment: Environment.Web,
    isNativeMobileWeb: () => false,
    sessions: { getUser: () => (uuid ? { uuid } : undefined), isCurrentSessionReadOnly: () => readOnly },
    clientSyncDiagnostics: diagnostics,
    httpOnlyJsonRequest: http,
  } as unknown as WebApplication

  beforeEach(() => {
    jest.useFakeTimers()
    http.mockReset().mockResolvedValue({ ok: true, status: 204 })
    uuid = undefined
    readOnly = undefined
    stop = startReporting(app)
  })

  afterEach(() => {
    stop()
    localStorage.clear()
    jest.useRealTimers()
  })

  it('wakes on sign-in and uploads only bounded conflict counts during the initial cooldown', async () => {
    diagnostics.record('conflict-copy-created')
    expect(http).not.toHaveBeenCalled()
    uuid = 'private-account'
    readOnly = false
    await diagnostics.observe(ApplicationEvent.SignedIn)
    expect(http).toHaveBeenCalledWith(
      'POST',
      '/v1/client-health/report',
      { platform: 'web', version: '1.26.1', build: expect.any(String), counts: {} },
      expect.any(AbortSignal),
    )
    diagnostics.recordItemConflicts({
      conflicts: {
        sync_conflict: [{ serverItem: { uuid: 'private-id', text: 'private-text' } }, {}],
        uuid_conflict: [{}],
        'private-unknown-code': [{}],
      },
    })
    diagnostics.record('conflict-copy-created')
    await diagnostics.observe(ApplicationEvent.CompletedFullSync)
    await jest.advanceTimersByTimeAsync(9999)
    expect(http).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(1)
    expect(http.mock.calls[1][2].counts).toEqual({ 'conflict-items': 3, 'conflict-copy': 1, 'sync-ok': 1 })
    expect(JSON.stringify(http.mock.calls)).not.toContain('private')
  })

  it('keeps routine sync successes on the existing minute timer', async () => {
    uuid = 'account'
    readOnly = false
    await diagnostics.observe(ApplicationEvent.SignedIn)
    for (let i = 0; i < 10; i++) {
      await diagnostics.observe(ApplicationEvent.CompletedFullSync)
      await jest.advanceTimersByTimeAsync(5000)
    }
    await jest.advanceTimersByTimeAsync(9999)
    expect(http).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(1)
    expect(http).toHaveBeenCalledTimes(2)
    expect(http.mock.calls[1][2].counts).toEqual({ 'sync-ok': 10 })
  })

  it('waits for a writable restored session and drains conflicts arriving during an upload', async () => {
    uuid = 'account'
    await diagnostics.observe(ApplicationEvent.LocalDataLoaded)
    readOnly = true
    await diagnostics.observe(ApplicationEvent.Launched)
    expect(http).not.toHaveBeenCalled()
    readOnly = false
    let finish!: () => void
    http.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ ok: true, status: 204 })
        }),
    )
    await diagnostics.observe(ApplicationEvent.LocalDataLoaded)
    diagnostics.recordItemConflicts({ conflicts: { sync_conflict: Array(1200).fill({}) } })
    await jest.advanceTimersByTimeAsync(3000)
    finish()
    await jest.advanceTimersByTimeAsync(7000)
    expect(http.mock.calls[1][2].counts).toEqual({ 'conflict-items': 1000 })
  })

  it('does not resurrect an aborted batch or block a new request after opt-out and re-enable', async () => {
    uuid = 'account'
    readOnly = false
    let fail!: () => void
    http.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = () => reject(new Error())
        }),
    )
    diagnostics.record('conflict-copy-created')
    await jest.advanceTimersByTimeAsync(2500)
    setReporting(app, false)
    expect(http.mock.calls[0][3].aborted).toBe(true)
    setReporting(app, true)
    expect(http.mock.calls[1][2].counts).toEqual({})
    fail()
    await jest.advanceTimersByTimeAsync(300000)
    expect(http).toHaveBeenCalledTimes(2)
  })

  it('retains failed counts through backoff and discards queued events at sign-out', async () => {
    uuid = 'account'
    readOnly = false
    http.mockResolvedValueOnce({ ok: false, status: 503 })
    diagnostics.record('conflict-copy-created')
    await jest.advanceTimersByTimeAsync(2500)
    diagnostics.record('conflict-copy-created')
    await jest.advanceTimersByTimeAsync(299999)
    expect(http).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(1)
    expect(http.mock.calls[1][2].counts).toEqual({ 'conflict-copy': 2 })
    diagnostics.record('conflict-copy-created')
    await diagnostics.observe(ApplicationEvent.SignedOut)
    uuid = 'next'
    await diagnostics.observe(ApplicationEvent.SignedIn)
    await jest.advanceTimersByTimeAsync(60000)
    expect(http.mock.calls[2][2].counts).toEqual({})
    expect(http).toHaveBeenCalledTimes(3)
  })
})
