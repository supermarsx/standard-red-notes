// Run node benchmark-display.cjs after building models. Median of five runs in milliseconds.
// Lookup counts cover all five runs. These are synthetic inputs, with no user data or disk I/O.
require('./dist')
const { notesAndFilesMatchingOptions } = require('./dist/Domain/Runtime/Display/DisplayOptionsToFilters')
const { sortTwoItems } = require('./dist/Domain/Runtime/Display/SortTwoItems')
const { CollectionSort } = require('./dist/Domain/Runtime/Collection/CollectionSort')
const notes = Array.from({ length: 20000 }, (_, i) => ({
  uuid: String(i),
  title: 'Project ' + ((i * 7919) % 20000),
  text: 'x'.repeat(2048),
  content_type: 'Note',
}))
let tags = 0,
  folders = 0
const collection = {
  elementsReferencingElement(_, type) {
    if (type === 'Tag') {
      tags++
    } else {
      folders++
    }
    return []
  },
}
function run(name, fn) {
  let n = 0,
    t = []
  for (let i = 0; i < 5; i++) {
    const start = performance.now()
    n = fn()
    t.push(Math.round(performance.now() - start))
  }
  console.log(name, { result: n, medianMs: t.sort((a, b) => a - b)[2], tags, folders })
  tags = folders = 0
}
run('sort', () => notes.slice().sort((a, b) => sortTwoItems(a, b, CollectionSort.Title, 'asc'))[2].title)
for (const query of ['project', 'project 104', 'absent']) {
  run(
    query,
    () =>
      notesAndFilesMatchingOptions({ searchQuery: { query, includeProtectedNoteText: false } }, notes, collection)
        .length,
  )
}
