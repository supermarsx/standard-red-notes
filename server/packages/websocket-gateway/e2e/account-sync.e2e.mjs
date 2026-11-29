/**
 * Disposable accounts save private notes simultaneously through the public
 * socket lane. A second device for each account pulls the persisted ciphertext.
 * Run from the websocket-gateway workspace with BASE set to the test origin:
 *   BASE=http://localhost:3001 ACCOUNTS=4 WRITES_PER_ACCOUNT=8 yarn node e2e/account-sync.e2e.mjs
 */
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { Account, SyncLane, commandCommitted, noteHash, saveLanded } from './collab-end-to-end.e2e.mjs'

function sampleSize(name, fallback, maximum) {
  const value = Number(process.env[name] ?? fallback)
  assert.ok(Number.isInteger(value) && value >= 1 && value <= maximum, `${name} must be an integer from 1 to ${maximum}`)
  return value
}
const accountCount = sampleSize('ACCOUNTS', 4, 64)
const writesPerAccount = sampleSize('WRITES_PER_ACCOUNT', 8, 100)
const accounts = Array.from({ length: accountCount }, (_, index) => new Account(`private-${index}`))
const lanes = accounts.map((account) => ({ writer: new SyncLane(account), reader: new SyncLane(account) }))
const notes = accounts.map(() =>
  Array.from({ length: writesPerAccount }, () =>
    noteHash({ uuid: randomUUID(), content: '004:' + randomBytes(256).toString('base64') }),
  ),
)
const body = { api: '20200115', limit: 150, compute_integrity: false }

try {
  for (const account of accounts) {
    await account.register({ waitForRateLimit: true })
  }
  assert.equal(new Set(accounts.map((account) => account.uuid)).size, accounts.length)
  for (const { writer, reader } of lanes) {
    for (const lane of [writer, reader]) {
      const result = await lane.open()
      assert.ok(result.opened && result.operations.includes('SYNC_ITEMS'),
        `durable lane unavailable: ${result.reason ?? result.operations}`)
    }
  }

  const started = performance.now()
  const latencies = []
  await Promise.all(lanes.map(async ({ writer }, index) => {
    let syncToken = null
    for (const note of notes[index]) {
      const before = performance.now()
      const answer = await writer.command({ ...body, items: [note], sync_token: syncToken })
      assert.ok(commandCommitted(answer) && saveLanded(answer.result, note.uuid), `save failed: ${answer.code ?? answer.type}`)
      latencies.push(performance.now() - before)
      syncToken = answer.result.sync_token
      assert.ok(typeof syncToken === 'string' && syncToken.length > 0, 'write must return a sync token')
    }
  }))
  const elapsed = performance.now() - started

  await Promise.all(lanes.map(async ({ reader }, index) => {
    const answer = await reader.command({ ...body, items: [], sync_token: null })
    assert.ok(commandCommitted(answer), `pull failed: ${answer.code ?? answer.type}`)
    assert.ok(!answer.result.cursor_token, 'test corpus must fit one page')
    const received = new Map(answer.result.retrieved_items.map((item) => [item.uuid, item.content]))
    for (const [owner, corpus] of notes.entries()) {
      for (const note of corpus) {
        if (owner === index) {
          assert.equal(received.get(note.uuid), note.content)
        } else {
          assert.equal(received.has(note.uuid), false, 'pull included a private note owned by another account')
        }
      }
    }
  }))
  latencies.sort((left, right) => left - right)
  const percentile = (value) => Math.round(latencies[Math.ceil(value * latencies.length) - 1])
  const summary = {
    accounts: accountCount,
    sockets: lanes.length * 2,
    commits: latencies.length,
    committedPerSecond: Number((1000 * latencies.length / elapsed).toFixed(1)),
    writePhaseMs: Math.round(elapsed),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    verifiedPrivatePulls: accountCount,
  }
  process.stdout.write(`${JSON.stringify(summary)}\n`)
} finally {
  for (const { writer, reader } of lanes) {
    writer.close()
    reader.close()
  }
}
