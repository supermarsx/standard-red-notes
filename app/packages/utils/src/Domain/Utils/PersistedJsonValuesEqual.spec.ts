import { persistedJsonValuesEqual } from './PersistedJsonValuesEqual'

describe('persistedJsonValuesEqual', () => {
  it('treats the same reference and equal primitives as equal', () => {
    const value = { a: 1 }
    expect(persistedJsonValuesEqual(value, value)).toBe(true)
    expect(persistedJsonValuesEqual('text', 'text')).toBe(true)
    expect(persistedJsonValuesEqual(null, null)).toBe(true)
  })

  it('distinguishes different primitives and null from an object', () => {
    expect(persistedJsonValuesEqual(1, 2)).toBe(false)
    expect(persistedJsonValuesEqual('1', 1)).toBe(false)
    expect(persistedJsonValuesEqual(null, {})).toBe(false)
  })

  it('ignores object property order, including in nested objects', () => {
    expect(persistedJsonValuesEqual({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true)
    expect(persistedJsonValuesEqual({ a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 } })).toBe(false)
  })

  it('drops undefined properties the way JSON persistence does', () => {
    expect(persistedJsonValuesEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true)
    expect(persistedJsonValuesEqual({ a: 1, b: undefined }, { a: 1, b: null })).toBe(false)
  })

  it('keeps array order and persists undefined array entries as null', () => {
    expect(persistedJsonValuesEqual([1, undefined, { b: 2, a: 1 }], [1, null, { a: 1, b: 2 }])).toBe(true)
    expect(persistedJsonValuesEqual([1, 2], [2, 1])).toBe(false)
  })

  it('compares dates by their persisted ISO string', () => {
    const iso = '2026-12-08T12:00:00.000Z'
    expect(persistedJsonValuesEqual({ at: new Date(iso) }, { at: new Date(iso) })).toBe(true)
    expect(persistedJsonValuesEqual({ at: new Date(iso) }, { at: iso })).toBe(true)
    expect(persistedJsonValuesEqual({ at: new Date(iso) }, { at: new Date('2026-12-09T12:00:00.000Z') })).toBe(false)
  })

  it('reports values that cannot be serialised as unequal instead of throwing', () => {
    expect(persistedJsonValuesEqual({ big: BigInt(1) }, { big: BigInt(1) })).toBe(false)
  })
})
