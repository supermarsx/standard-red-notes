/** A revision compares note contents, rather than encrypted or serialized byte counts. */
export function noteRevisionText(body: string): string {
  if (body.trimStart().startsWith('{')) {
    try {
      const root = (JSON.parse(body) as { root?: { type?: string; children?: unknown[] } }).root
      if (root?.type === 'root' && Array.isArray(root.children)) {
        const parts: string[] = []
        const pending: unknown[] = [...root.children].reverse()
        while (pending.length) {
          const value = pending.pop()
          if (!value || typeof value !== 'object') {
            continue
          }
          const node = value as { type?: string; text?: string; children?: unknown[] }
          if (typeof node.text === 'string') {
            parts.push(node.text)
          } else if (Array.isArray(node.children)) {
            for (let index = node.children.length - 1; index >= 0; index--) {
              pending.push(node.children[index])
            }
          } else if (node.type && node.type !== 'linebreak' && node.type !== 'tab' && node.type !== 'page-break') {
            // Atomic blocks such as images, embeds and diagrams also represent work.
            parts.push(JSON.stringify(node))
          }
        }
        return parts.join('').replace(/\s+/gu, ' ').trim()
      }
    } catch {
      // Non-Lexical notes can contain arbitrary JSON text.
    }
  }
  return body.replace(/\s+/gu, ' ').trim()
}

export function isDestructiveNoteChange(previous: string, next: string): boolean {
  if (!previous || previous === next || next.length >= previous.length) {
    return false
  }
  return next.length === 0 || (previous.length >= 100 && next.length <= previous.length * 0.1)
}

/** Counts the changed span, including replacements that leave the total length unchanged. */
export function noteRevisionChangeSize(previous: string, next: string): number {
  let start = 0
  const shorter = Math.min(previous.length, next.length)
  while (start < shorter && previous.charCodeAt(start) === next.charCodeAt(start)) {
    start++
  }
  let end = 0
  while (
    end < shorter - start &&
    previous.charCodeAt(previous.length - 1 - end) === next.charCodeAt(next.length - 1 - end)
  ) {
    end++
  }
  return Math.max(previous.length, next.length) - start - end
}
