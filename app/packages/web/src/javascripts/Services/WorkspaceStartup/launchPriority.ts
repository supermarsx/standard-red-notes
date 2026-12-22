// Keep the first incremental note batch small even for legacy select-all snapshots.
export const MAX_LAUNCH_PRIORITIES = 32
export const MAX_VISIBLE_NOTES = 10
export const MAX_PINNED_NOTES = 6

export function boundedPriorities(ids: readonly string[]): string[] {
  const result = new Set<string>()
  for (const id of ids.slice(0, MAX_LAUNCH_PRIORITIES)) {
    if (typeof id === 'string' && id.length > 0 && id.length <= 128) {
      result.add(id)
    }
  }
  return [...result]
}
