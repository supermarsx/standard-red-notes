/**
 * Review entries can hold previous text and removed attachments. Public
 * snapshots and other external readers should receive the current body only.
 */
export function stripPrivateReviewMetadata(text: string): string {
  if (!text.trimStart().startsWith('{')) {
    return text
  }

  let parsed: { root?: { type?: unknown; children?: unknown; $?: unknown } } | null
  try {
    parsed = JSON.parse(text)
  } catch {
    return text
  }

  const root = parsed?.root
  const state = root?.$
  if (
    root?.type !== 'root' ||
    !Array.isArray(root.children) ||
    !state ||
    typeof state !== 'object' ||
    Array.isArray(state)
  ) {
    return text
  }

  const keys = Object.keys(state)
  const privateKeys = keys.filter(
    (key) => key === 'srnReviewPolicy' || key === 'srnReviewCaptureLimited' || key.startsWith('srnReviewEntry:'),
  )
  if (privateKeys.length === 0) {
    return text
  }

  if (keys.length === privateKeys.length) {
    delete root.$
  } else {
    for (const key of privateKeys) {
      delete (state as Record<string, unknown>)[key]
    }
  }
  return JSON.stringify(parsed)
}
