import { escapeRegExp, getCachedRegex, IndexableNote, SearchIndex, tokenizeNormalized } from './SearchIndex'

const notes: IndexableNote[] = [
  { uuid: 'n1', title: 'Sourdough starter', text: 'Feed the starter with flour and water every day.' },
  { uuid: 'n2', title: 'Tax notes', text: 'Quarterly estimated tax is due in April. Keep receipts for deductions.' },
  { uuid: 'n3', title: 'Bread recipe', text: 'Mix flour, water, salt and the active sourdough starter.' },
  { uuid: 'n4', title: 'Empty', text: '' },
]

describe('tokenizeNormalized', () => {
  it('lowercases and keeps alphanumeric runs longer than one char', () => {
    expect(tokenizeNormalized('Hello, World! a 42')).toEqual(['hello', 'world', '42'])
  })

  it('memoizes: returns the same array reference for the same input', () => {
    const a = tokenizeNormalized('caching is nice')
    const b = tokenizeNormalized('caching is nice')
    expect(a).toBe(b)
  })

  it('returns an empty array for no tokens', () => {
    expect(tokenizeNormalized('!!! a')).toEqual([])
  })
})

describe('getCachedRegex / escapeRegExp', () => {
  it('returns the same compiled regex for the same pattern+flags', () => {
    const a = getCachedRegex('foo', 'gi')
    const b = getCachedRegex('foo', 'gi')
    expect(a).toBe(b)
  })

  it('resets lastIndex on cache hit so reuse is safe', () => {
    const re = getCachedRegex('a', 'g')
    re.exec('aaa')
    const again = getCachedRegex('a', 'g')
    expect(again.lastIndex).toBe(0)
  })

  it('escapes regex metacharacters', () => {
    const escaped = escapeRegExp('a.b*c(')
    expect(new RegExp(escaped).test('a.b*c(')).toBe(true)
    expect(new RegExp(escaped).test('axbxc(')).toBe(false)
  })
})

describe('SearchIndex', () => {
  const build = () => {
    const index = new SearchIndex()
    index.rebuild(notes)
    return index
  }

  it('returns null before it is built (substring fallback)', () => {
    const index = new SearchIndex()
    expect(index.search('flour')).toBeNull()
  })

  it('intersects posting lists: every query term must be present (AND)', () => {
    const index = build()
    // Both notes mention flour+water+starter -> n1 and n3.
    const result = index.search('flour water starter')
    expect(result).not.toBeNull()
    expect(new Set(result)).toEqual(new Set(['n1', 'n3']))
  })

  it('returns an empty array when a required term is absent', () => {
    const index = build()
    expect(index.search('flour nonexistentterm')).toEqual([])
  })

  it('matches a term that only appears in the note body (full-text)', () => {
    const index = build()
    // "receipts" appears only in n2's body, never in any title.
    const result = index.search('receipts')
    expect(new Set(result)).toEqual(new Set(['n2']))
  })

  it('matches a term that only appears in a note title', () => {
    const index = build()
    // "recipe" appears only in n3's title.
    const result = index.search('recipe')
    expect(new Set(result)).toEqual(new Set(['n3']))
  })

  it('returns null for a query with no indexable tokens', () => {
    const index = build()
    expect(index.search('!')).toBeNull()
  })

  it('ranks by BM25 relevance when rank is set', () => {
    const index = build()
    const ranked = index.search('sourdough starter', { rank: true })
    expect(ranked && ranked[0]).toBe('n1')
  })

  it('removes a note incrementally', () => {
    const index = build()
    index.remove('n1')
    const result = index.search('flour water starter')
    expect(new Set(result)).toEqual(new Set(['n3']))
  })

  it('adds/updates a note incrementally', () => {
    const index = build()
    index.addOrUpdate({ uuid: 'n5', title: 'New', text: 'flour water starter combined here' })
    const result = index.search('flour water starter')
    expect(new Set(result)).toEqual(new Set(['n1', 'n3', 'n5']))
  })

  it('coalesces a batch of updates via updateMany', () => {
    const index = build()
    index.updateMany([{ uuid: 'n6', title: 'Batch', text: 'flour water starter batch' }], ['n3'])
    const result = index.search('flour water starter')
    expect(new Set(result)).toEqual(new Set(['n1', 'n6']))
  })

  it('flush() drops the index so search falls back to null and rebuilds lazily', () => {
    const index = build()
    index.flush()
    expect(index.isBuilt).toBe(false)
    expect(index.search('flour')).toBeNull()
    index.ensureBuilt(() => notes)
    expect(index.isBuilt).toBe(true)
    expect(index.search('flour')).not.toBeNull()
  })

  it('invalidates cached query results across mutations', () => {
    const index = build()
    const first = index.search('flour water starter')
    expect(new Set(first)).toEqual(new Set(['n1', 'n3']))
    index.remove('n1')
    const second = index.search('flour water starter')
    expect(new Set(second)).toEqual(new Set(['n3']))
  })

  it('keeps metadata-only updates equivalent to removal and reinsertion, including cached ties', () => {
    const rows = ['one', 'two', 'three'].map((uuid) => ({ uuid, title: uuid, text: 'shared text old' }))
    const index = new SearchIndex({ maxTextLengthPerNote: 15 })
    const reference = new SearchIndex({ maxTextLengthPerNote: 15 })
    for (const target of [index, reference]) {
      target.rebuild(rows)
      expect(target.search('shared', { limit: 1 })).toEqual(['one'])
      expect(target.search('shared', { rank: true })).toEqual(['one', 'two', 'three'])
    }

    index.addOrUpdate({ ...rows[0], text: 'shared text new' })
    index.updateMany([rows[1]], [])
    for (const row of rows.slice(0, 2)) {
      reference.remove(row.uuid)
      reference.addOrUpdate(row)
    }
    expect(index.toSnapshot()).toEqual(reference.toSnapshot())
    expect(index.search('shared', { limit: 1 })).toEqual(['three'])
    expect(index.search('shared', { rank: true })).toEqual(reference.search('shared', { rank: true }))
    index.updateMany([{ ...rows[0], text: 'different' }], ['two'])
    expect(index.search('shared')).toEqual(['three'])
    expect(index.search('different')).toEqual(['one'])
  })

  it('respects the limit option', () => {
    const index = build()
    const result = index.search('flour water starter', { limit: 1 })
    expect(result?.length).toBe(1)
  })

  it('keeps the first posting order and rechecks universal terms after edits', () => {
    const index = new SearchIndex()
    const rows = ['a', 'b', 'c'].map((uuid) => ({ uuid, title: 'project', text: 'report' }))
    index.rebuild(rows)
    const snapshot = index.toSnapshot()!
    snapshot.invertedIndex.find(([term]) => term === 'report')![1].reverse()
    index.loadSnapshot(snapshot)
    expect(index.search('report project')).toEqual(['c', 'b', 'a'])
    expect(index.search('project report', { limit: 2 })).toEqual(['a', 'b'])
    index.addOrUpdate({ ...rows[1], text: 'other' })
    expect(index.search('project report')).toEqual(['c', 'a'])
    index.addOrUpdate({ ...rows[0], title: 'other' })
    expect(index.search('project report')).toEqual(['c'])
  })

  it('returns the ranked prefix and fills it when chunk boundaries hide an indexed term', () => {
    const index = new SearchIndex()
    index.rebuild([
      { uuid: 'split', title: '', text: 'x'.repeat(596) + ' project' },
      { uuid: 'weak', title: '', text: 'project meeting notes' },
      { uuid: 'strong', title: '', text: 'project project project' },
    ])
    const full = ['strong', 'weak', 'split']
    expect(index.search('project', { rank: true })).toEqual(full)
    for (const limit of [1, 2, 3, 5, -1]) {
      expect(index.search('project', { rank: true, limit })).toEqual(full.slice(0, limit))
    }
  })

  it('preserves order as single matches become shared across batches and shrink after edits', () => {
    const index = new SearchIndex()
    index.rebuild([])
    index.appendBatch([notes[0]], [['flour', 'starter']])
    expect(index.search('flour starter')).toEqual(['n1'])
    index.appendBatch([notes[2]], [['flour', 'recipe']])
    expect(index.search('flour')).toEqual(['n1', 'n3'])
    expect(index.search('starter recipe')).toEqual([])

    const snapshot = JSON.parse(JSON.stringify(index.toSnapshot()))
    const restored = new SearchIndex()
    restored.loadSnapshot(snapshot)
    restored.remove('n1')
    expect(restored.search('flour recipe')).toEqual(['n3'])
    expect(restored.search('starter')).toEqual([])
    restored.addOrUpdate(notes[0])
    expect(restored.search('flour')).toEqual(['n3', 'n1'])
    restored.updateMany([], ['n1', 'n3'])
    expect(restored.toSnapshot()?.invertedIndex).toEqual([])
    expect(index.toSnapshot()).toEqual(snapshot)
  })
})

it('keeps intersections stable across batched loads, cache eviction and snapshot restore', () => {
  const index = new SearchIndex({ queryCacheSize: 2 })
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    uuid: String(i),
    title: 'Title',
    text: 'words words test ' + (i % 2 ? 'odd' : 'even'),
  }))
  index.rebuild(rows)
  const restored = new SearchIndex()
  restored.loadSnapshot(index.toSnapshot()!)
  index.remove('1')
  expect(index.search('words odd test', { limit: 3 })).toEqual(['3', '5', '7'])
  expect(restored.search('words odd test', { limit: 3 })).toEqual(['1', '3', '5'])
  restored.updateMany([{ ...rows[1], text: 'changed' }], ['3'])
  expect(restored.search('words odd test', { limit: 3 })).toEqual(['5', '7', '9'])
  expect(restored.search('words odd test')).toHaveLength(498)
  expect(restored.search('test even')).toHaveLength(500)
})
