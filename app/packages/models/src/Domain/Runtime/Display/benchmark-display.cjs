// From packages/models after tsc -p tsconfig.json:
// node src/Domain/Runtime/Display/benchmark-display.cjs [notes] [runs]
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { performance } = require('node:perf_hooks')
const {
  DecryptedPayload,
  FillItemContent,
  PayloadTimestampDefaults,
  SNTag,
  SNFolder,
  notesAndFilesMatchingOptions,
} = require('../../../../dist')
const { sortTwoItems } = require('../../../../dist/Domain/Runtime/Display/SortTwoItems')
const [size = 12000, runs = 5] = process.argv.slice(2).map(Number)
const notes = Array.from({ length: size }, (_, i) => ({
  uuid: 'note-' + i,
  title: 'Project ' + ((i * 13) % 2048),
  pinned: i % 47 === 0,
  archived: i % 71 === 0,
  conflictOf: i % 101 === 0 ? 'parent' : undefined,
  content_type: 'Note',
  userModifiedDate: new Date(1700000000000 + ((i * 7919) % 4096) * 60000),
}))
function owner(Type, type, stride) {
  const references = notes.filter((_, i) => i % stride === 0).map(({ uuid }) => ({ uuid, content_type: 'Note' }))
  return new Type(
    new DecryptedPayload({
      uuid: type,
      content_type: type,
      ...PayloadTimestampDefaults(),
      content: FillItemContent({ title: type, references }),
    }),
  )
}
const options = { tags: [owner(SNTag, 'Tag', 2)], folders: [owner(SNFolder, 'Folder', 3)], includeArchived: false }
const visible = notes.filter((n, i) => i % 6 === 0 && !n.archived && !n.conflictOf)
const compare = (a, b) => sortTwoItems(a, b, 'userModifiedDate', 'dsc')
const referenceOrder = (a, b) => Number(b.pinned) - Number(a.pinned) || b.userModifiedDate - a.userModifiedDate
function measure(name, work, expected) {
  const times = []
  for (let run = 0; run <= runs; run++) {
    const start = performance.now()
    const result = work()
    const elapsed = performance.now() - start
    if (run) times.push(elapsed)
    assert.equal(result.length, expected.length)
    result.forEach((row, i) => assert.equal(row, expected[i]))
  }
  const digest = createHash('sha256')
    .update(expected.map((n) => n.uuid).join(','))
    .digest('hex')
    .slice(0, 12)
  console.log(name, times.sort((a, b) => a - b)[Math.floor(runs / 2)].toFixed(3), 'ms median', expected.length, digest)
}
// Allow normal model freezing before timing the reference lookups.
setTimeout(() => {
  console.log({ size, runs, node: process.version })
  measure(
    'tag + folder + date sort',
    () => notesAndFilesMatchingOptions(options, notes, {}).sort(compare),
    visible.sort(referenceOrder),
  )
  measure('all by date', () => notes.slice().sort(compare), notes.slice().sort(referenceOrder))
}, 0)
