/** @jest-environment jsdom */
import { ApplicationEvent, Environment } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { ClientSyncDiagnostics } from './ClientSyncDiagnostics'
import { reportRenderError, setReporting, startReporting } from './ClientHealth'

it('only sends opt-in counts, scopes consent to the account and discards pending errors on opt-out', async () => {
  jest.useFakeTimers()
  const diagnostics = new ClientSyncDiagnostics()
  const http = jest.fn().mockResolvedValue({ ok: true })
  let uuid = 'first'
  const app = {
    version: '1.2.3-beta',
    identifier: 'work',
    environment: Environment.Web,
    isNativeMobileWeb: () => false,
    sessions: { getUser: () => ({ uuid }) },
    clientSyncDiagnostics: diagnostics,
    httpOnlyJsonRequest: http,
  } as unknown as WebApplication
  const stop = startReporting(app)
  try {
    reportRenderError('editor', new TypeError('secret'))
    await jest.advanceTimersByTimeAsync(60000)
    expect(http).not.toHaveBeenCalled()
    expect(setReporting(app, true)).toBe(true)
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
    await diagnostics.observe(ApplicationEvent.SignedOut)
    uuid = 'second'
    reportRenderError('editor', new Error())
    await jest.advanceTimersByTimeAsync(1000000)
    expect(http).toHaveBeenCalledTimes(3)
  } finally {
    stop()
    localStorage.clear()
    jest.useRealTimers()
  }
})
