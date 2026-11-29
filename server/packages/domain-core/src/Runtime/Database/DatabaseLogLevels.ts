const levels = ['error', 'warn', 'query', 'schema', 'info', 'log', 'migration'] as const
type DatabaseLogLevel = (typeof levels)[number]

/** TypeORM expects an array for individual levels, even for a single value. */
export function databaseLogLevels(value?: string): 'all' | false | DatabaseLogLevel[] {
  const selection = (value ?? '').trim().toLowerCase()
  if (selection === 'all' || selection === 'true') {
    return 'all'
  }
  if (selection === 'false' || selection === 'none') {
    return false
  }
  const requested = selection.split(',').map((level) => level.trim())
  const selected = levels.filter((level) => requested.includes(level))
  return selected.length ? selected : ['error', 'warn']
}
