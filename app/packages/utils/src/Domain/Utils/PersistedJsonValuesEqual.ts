function canonicalJsonValue(value: unknown): unknown {
  if (value instanceof Date) {
    return value.toISOString()
  }
  if (Array.isArray(value)) {
    return value.map((entry) => (entry === undefined ? null : canonicalJsonValue(entry)))
  }
  if (typeof value !== 'object' || value === null) {
    return value
  }

  const record = value as Record<string, unknown>
  return Object.fromEntries(
    Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => [key, canonicalJsonValue(record[key])]),
  )
}

/** Compares persisted JSON data independently of object property order. */
export function persistedJsonValuesEqual(first: unknown, second: unknown): boolean {
  if (first === second) {
    return true
  }
  try {
    return JSON.stringify(canonicalJsonValue(first)) === JSON.stringify(canonicalJsonValue(second))
  } catch {
    return false
  }
}
