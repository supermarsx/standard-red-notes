import {
  CONFLICT_COPY_ORIGIN_STORAGE_KEY,
  conflictCopyOriginsFromEmission,
  inferConflictCopyOrigin,
  labelConflictVersions,
  readConflictCopyOrigin,
  recordConflictCopyOrigins,
} from './conflictVersionOrigin'

const memoryStorage = () => {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  }
}

describe('inferConflictCopyOrigin', () => {
  it('DuplicateBaseKeepApply: a clean original took the server version, so the copy is the local edit', () => {
    expect(inferConflictCopyOrigin({ dirty: false })).toBe('local')
    expect(inferConflictCopyOrigin({})).toBe('local')
  })

  it('KeepBaseDuplicateApply (swapped): a dirty original kept the local edit, so the copy is the server version', () => {
    expect(inferConflictCopyOrigin({ dirty: true })).toBe('remote')
  })

  it('proves nothing without the original', () => {
    expect(inferConflictCopyOrigin(undefined)).toBeUndefined()
  })
})

describe('conflictCopyOriginsFromEmission', () => {
  const originals: Record<string, { dirty: boolean }> = { kept: { dirty: true }, replaced: { dirty: false } }
  const find = (uuid: string) => originals[uuid]

  it('records both directions for copies created on this device', () => {
    expect(
      conflictCopyOriginsFromEmission(
        [
          { uuid: 'copy-of-replaced', conflictOf: 'replaced', dirty: true },
          { uuid: 'copy-of-kept', conflictOf: 'kept', dirty: true },
        ],
        find,
      ),
    ).toEqual([
      ['copy-of-replaced', 'local'],
      ['copy-of-kept', 'remote'],
    ])
  })

  it('ignores a clean copy retrieved from the server: another device made it', () => {
    expect(conflictCopyOriginsFromEmission([{ uuid: 'c', conflictOf: 'replaced', dirty: false }], find)).toEqual([])
  })

  it('ignores ordinary notes and copies whose original is not loaded', () => {
    expect(
      conflictCopyOriginsFromEmission(
        [
          { uuid: 'plain', dirty: true },
          { uuid: 'orphan', conflictOf: 'gone', dirty: true },
        ],
        find,
      ),
    ).toEqual([])
  })
})

describe('recorded origins', () => {
  it('round-trips through storage and keeps the latest answer for a copy', () => {
    const storage = memoryStorage()
    recordConflictCopyOrigins([['a', 'local']], storage)
    recordConflictCopyOrigins(
      [
        ['b', 'remote'],
        ['a', 'remote'],
      ],
      storage,
    )
    expect(readConflictCopyOrigin('a', storage)).toBe('remote')
    expect(readConflictCopyOrigin('b', storage)).toBe('remote')
    expect(readConflictCopyOrigin('missing', storage)).toBeUndefined()
  })

  it('treats corrupt or foreign storage as no record', () => {
    const storage = memoryStorage()
    storage.setItem(CONFLICT_COPY_ORIGIN_STORAGE_KEY, '{"a":"sideways","b":"local"}')
    expect(readConflictCopyOrigin('a', storage)).toBeUndefined()
    expect(readConflictCopyOrigin('b', storage)).toBe('local')
    storage.setItem(CONFLICT_COPY_ORIGIN_STORAGE_KEY, 'not json')
    expect(readConflictCopyOrigin('b', storage)).toBeUndefined()
  })

  it('keeps at most 500 records, dropping the oldest', () => {
    const storage = memoryStorage()
    recordConflictCopyOrigins(
      Array.from({ length: 505 }, (_, index) => [`copy-${index}`, 'local'] as [string, 'local']),
      storage,
    )
    expect(readConflictCopyOrigin('copy-0', storage)).toBeUndefined()
    expect(readConflictCopyOrigin('copy-504', storage)).toBe('local')
  })
})

describe('labelConflictVersions', () => {
  it('copy is the local edit: the original is labelled as the server version', () => {
    const labels = labelConflictVersions('original', ['copy'], () => 'local')
    expect(labels.get('original')).toEqual({ role: 'original', origin: 'remote' })
    expect(labels.get('copy')).toEqual({ role: 'copy', origin: 'local' })
  })

  it('swapped: copy is the server version, so the original is the local edit', () => {
    const labels = labelConflictVersions('original', ['copy'], () => 'remote')
    expect(labels.get('original')).toEqual({ role: 'original', origin: 'local' })
    expect(labels.get('copy')).toEqual({ role: 'copy', origin: 'remote' })
  })

  it('labels only roles when nothing was recorded (another device detected it)', () => {
    const labels = labelConflictVersions('original', ['copy'], () => undefined)
    expect(labels.get('original')).toEqual({ role: 'original', origin: undefined })
    expect(labels.get('copy')).toEqual({ role: 'copy', origin: undefined })
  })

  it('does not label the original when its copies disagree or some are unknown', () => {
    const origins: Record<string, 'local' | 'remote' | undefined> = { a: 'local', b: 'remote', c: undefined }
    const mixed = labelConflictVersions('original', ['a', 'b'], (uuid) => origins[uuid])
    expect(mixed.get('original')?.origin).toBeUndefined()
    expect(mixed.get('a')?.origin).toBe('local')
    expect(mixed.get('b')?.origin).toBe('remote')

    const partial = labelConflictVersions('original', ['a', 'c'], (uuid) => origins[uuid])
    expect(partial.get('original')?.origin).toBeUndefined()
    expect(partial.get('c')).toEqual({ role: 'copy', origin: undefined })
  })
})
