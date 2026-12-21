// From packages/models after compiling with tsc -p tsconfig.json.
// node benchmark-sync-collection.cjs [notes] [page size] [runs] [link every Nth note, 0 disables]
const assert = require('node:assert/strict')
const { performance } = require('node:perf_hooks')
const { DecryptedPayload, FillItemContent, PayloadCollection, PayloadTimestampDefaults } = require('./dist')
const [size = 30000, page = 500, runs = 5, linkEvery = 0] = process.argv.slice(2).map(Number)
assert(Number.isSafeInteger(linkEvery) && linkEvery >= 0)
assert([size, page, runs].every((n) => Number.isSafeInteger(n) && n > 0) && page <= size)

// Model the per-row set/discard calls made by PayloadManager. Build all payloads
// outside the timings. Every update changes a body, with UUIDs spread across the account.
const rows = Array.from(
  { length: size },
  (_, i) =>
    new DecryptedPayload({
      uuid: 'note-' + i,
      content_type: 'Note',
      ...PayloadTimestampDefaults(),
      content: FillItemContent({
        title: String(i),
        text: 'original',
        references:
          linkEvery && i % linkEvery === 0 ? [{ uuid: 'note-' + ((i + 1) % size), content_type: 'Note' }] : [],
      }),
    }),
)
const updates = Array.from({ length: page }, (_, i) => {
  const row = rows[Math.floor((i * size) / page)]
  return row.copy({ content: { ...row.content, text: 'remote edit' }, updated_at_timestamp: 42 })
})
const samples = { load: [], firstUpdate: [], update: [], readType: [], discard: [] }
function time(name, work) {
  const start = performance.now()
  const result = work()
  samples[name].push(performance.now() - start)
  return result
}
for (let run = 0; run <= runs; run++) {
  const collection = new PayloadCollection()
  time('load', () => rows.forEach((row) => collection.set(row)))
  time('update', () => {
    time('firstUpdate', () => collection.set(updates[0]))
    for (let i = 1; i < updates.length; i++) {
      collection.set(updates[i])
    }
  })
  const all = time('readType', () => collection.all('Note'))
  assert.equal(all.length, size)
  updates.forEach((row, i) => assert.equal(all[size - page + i], row))
  time('discard', () => updates.forEach((row) => collection.discard(row)))
  assert.equal(collection.all('Note').length, size - page)
  updates.forEach((row) => assert.equal(collection.find(row.uuid), undefined))
}
console.log({ node: process.version, size, page, runs, linkEvery })
for (const [phase, times] of Object.entries(samples)) {
  const sorted = times.slice(1).sort((a, b) => a - b)
  console.log(phase, sorted[Math.floor(runs / 2)].toFixed(3), 'ms median after warmup')
}
