/** @jest-environment jsdom */
import { ApplicationEvent } from '@standardrednotes/snjs'
import type { WebApplication } from '@/Application/WebApplication'
import { ClientSyncDiagnostics, readClientSyncReport } from './ClientSyncDiagnostics'

it('keeps actionable database and sync failures without storing raw response data', async () => {
  const diagnostics = new ClientSyncDiagnostics()
  diagnostics.databaseStalled('getAllMetadata')
  await diagnostics.observe(ApplicationEvent.LocalDatabaseReadError, { name: 'IndexedDBBlocked', message: 'private' })
  await diagnostics.observe(ApplicationEvent.FailedSync, {
    status: 401,
    saved_items: ['private-note-uuid'],
    error: { code: 'OUTBOX_UNAVAILABLE', message: 'token or endpoint', token: 'private-token' },
  })
  await diagnostics.observe(ApplicationEvent.FailedSync, { code: 'PRIVATE_TOKEN', status: 12345 })

  const snapshot = diagnostics.snapshot()
  expect(snapshot.events).toEqual([
    expect.objectContaining({ event: 'database-stalled', code: 'getAllMetadata' }),
    expect.objectContaining({ event: 'local-read-failed', code: 'IndexedDBBlocked' }),
    expect.objectContaining({ event: 'sync-failed', code: 'OUTBOX_UNAVAILABLE', httpStatus: 401 }),
    { event: 'sync-failed', elapsedMs: expect.any(Number) },
  ])
  expect(JSON.stringify(snapshot)).not.toMatch(/private|token or endpoint|PRIVATE_TOKEN/)
})

it('bounds the log and clears it when the account signs out', async () => {
  const diagnostics = new ClientSyncDiagnostics()
  for (let index = 0; index < 65; index++) diagnostics.record('browser-online')
  expect(diagnostics.snapshot()).toMatchObject({ eventsDropped: 5 })
  expect(diagnostics.snapshot().events).toHaveLength(60)
  await diagnostics.observe(ApplicationEvent.SignedOut)
  expect(diagnostics.snapshot()).toMatchObject({ events: [], eventsDropped: 0, requests: [], requestsDropped: 0 })
})

it('retains the last 409 through later successes and filters sensitive request details', async () => {
  const diagnostics = new ClientSyncDiagnostics()
  diagnostics.recordSyncRequest({
    route: '/v1/items',
    method: 'POST',
    carrier: 'http',
    durationMs: 42.3,
    status: 409,
    error: { code: 'sync_command_pending', message: 'private message', item_uuid: 'private-item' },
    retryAfter: '1',
  })
  for (let index = 0; index < 43; index++) {
    diagnostics.recordSyncRequest({
      route: '/v1/items',
      method: 'POST',
      carrier: 'http',
      durationMs: 25,
      status: 200,
      error: { code: 'private-code' },
      retryAfter: 'private-retry',
    })
  }
  const snapshot = diagnostics.snapshot()
  expect(snapshot.requests).toHaveLength(40)
  expect(snapshot).toMatchObject({
    requestsDropped: 4,
    lastConflict: {
      route: '/v1/items',
      method: 'POST',
      carrier: 'http',
      httpStatus: 409,
      code: 'sync_command_pending',
      retryAfterSeconds: 1,
      durationMs: 42,
    },
  })
  expect(JSON.stringify(snapshot)).not.toContain('private')

  const finish = diagnostics.startControlPlaneRequest('POST', '/v1/sockets/sync/ticket')
  await diagnostics.observe(ApplicationEvent.SignedOut)
  finish({ status: 403 })
  expect(diagnostics.snapshot()).toMatchObject({ requests: [], requestsDropped: 0, lastConflict: undefined })
})

it('makes a report even with a stalled startup and no worker', () => {
  const application = {
    clientSyncDiagnostics: new ClientSyncDiagnostics(),
    version: '2.0.0',
    identifier: 'private-workspace',
    isStarted: () => false,
    isLaunched: () => false,
    hasAccount: () => false,
    sync: { isDatabaseLoaded: () => false, getLastSyncDate: () => undefined },
    syncSaveLane: { usable: false, code: 'SOCKET_NOT_READY' },
  } as unknown as WebApplication
  const report = readClientSyncReport(application)
  expect(report).toMatchObject({
    capturedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    traceStartedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    startup: { prepared: false, unlocked: false, localDatabaseLoaded: false, timingsMs: {} },
    transport: { state: 'not-installed', worker: { state: 'not-installed' } },
  })
  expect(JSON.stringify(report)).not.toContain('private-workspace')
})

it('records item-level reason codes and counts without exposing payloads', async () => {
  const diagnostics = new ClientSyncDiagnostics()
  for (let index = 0; index < 21; index++) {
    diagnostics.recordItemConflicts({
      conflicts: {
        sync_conflict: [{ serverItem: { uuid: 'private-id', text: 'private-text' } }],
        shared_vault_not_member_error: [{}, {}],
        'private-unknown-code': [{}],
      },
    })
  }
  const snapshot = diagnostics.snapshot()
  expect(snapshot.itemConflictRoundsDropped).toBe(1)
  expect(snapshot.itemConflictRounds).toHaveLength(20)
  expect(snapshot.itemConflictRounds[0].reasons).toEqual([
    expect.objectContaining({ code: 'sync_conflict', count: 1 }),
    expect.objectContaining({ code: 'shared_vault_not_member_error', count: 2 }),
  ])
  expect(JSON.stringify(snapshot)).not.toContain('private')
  await diagnostics.observe(ApplicationEvent.SignedOut)
  expect(diagnostics.snapshot()).toMatchObject({ itemConflictRounds: [], itemConflictRoundsDropped: 0 })
})
