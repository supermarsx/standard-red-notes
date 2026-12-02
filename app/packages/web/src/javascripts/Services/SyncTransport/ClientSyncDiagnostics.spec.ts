/** @jest-environment jsdom */
import { ApplicationEvent } from '@standardnotes/snjs'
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
  expect(diagnostics.snapshot()).toEqual({ events: [], eventsDropped: 0 })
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
    startup: { prepared: false, unlocked: false, localDatabaseLoaded: false },
    transport: { state: 'not-installed', worker: { state: 'not-installed' } },
  })
  expect(JSON.stringify(report)).not.toContain('private-workspace')
})
