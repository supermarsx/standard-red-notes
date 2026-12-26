export type NoteStats = {
  characters: number
  charactersNoSpaces: number
  words: number
  lines: number
  paragraphs: number
}

/**
 * Cap how much text we scan so that pathologically large notes can't lock up the
 * footer. 1M characters is well beyond any realistic hand-written note while still
 * being cheap to scan synchronously.
 */
export const NOTE_STATS_MAX_SCAN_LENGTH = 1_000_000

// ECMAScript whitespace and line terminators, indexed by UTF-16 code unit.
// Avoid invoking a regular expression per character on non-Latin documents.
const whitespace = new Uint8Array(0x10000)
for (const code of [9, 10, 11, 12, 13, 32, 0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff]) {
  whitespace[code] = 1
}
whitespace.fill(1, 0x2000, 0x200b)

/**
 * Computes character/word/line/paragraph counts for a block of plain text.
 *
 * Definitions:
 *  - characters: total length of the (possibly truncated) text, spaces included.
 *  - charactersNoSpaces: characters with all whitespace removed.
 *  - words: runs of non-whitespace separated by whitespace (empty strings ignored).
 *  - lines: number of newline-separated lines (newline count + 1), or 0 when empty.
 *  - paragraphs: blocks separated by one or more blank lines, or 0 when empty.
 */
export function computePlaintextStats(rawText: string): NoteStats {
  const characters = Math.min(rawText.length, NOTE_STATS_MAX_SCAN_LENGTH)
  let charactersNoSpaces = 0,
    words = 0,
    lines = characters ? 1 : 0,
    paragraphs = 0
  let inWord = false,
    breaks = 0
  // Match JS whitespace, preserving UTF-16 counts and treating CRLF as a
  // single line break. No word, line or paragraph arrays on each keystroke.
  for (let i = 0; i < characters; i++) {
    const code = rawText.charCodeAt(i)
    if (whitespace[code]) {
      inWord = false
      if (code === 13 || (code === 10 && rawText.charCodeAt(i - 1) !== 13)) {
        lines++
        breaks++
      }
    } else {
      if (!charactersNoSpaces || breaks >= 2) {
        paragraphs++
      }
      breaks = 0
      charactersNoSpaces++
      if (!inWord) {
        words++
      }
      inWord = true
    }
  }
  return { characters, charactersNoSpaces, words, lines, paragraphs }
}

export function extractSuperText(noteText: string, limit = Infinity): string {
  if (!noteText || limit <= 0) {
    return ''
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(noteText)
  } catch {
    return noteText.slice(0, limit)
  }
  const parts: string[] = []
  let remaining = limit
  // Stack frames only retain the current path, including for deeply nested lists.
  const stack = [{ nodes: [(parsed as { root?: unknown })?.root ?? parsed], index: 0 }]
  while (stack.length && remaining > 0) {
    const frame = stack[stack.length - 1]
    if (frame.index === frame.nodes.length) {
      stack.pop()
      continue
    }
    const node = frame.nodes[frame.index++]
    if (!node || typeof node !== 'object') {
      continue
    }
    const record = node as Record<string, unknown>
    if (typeof record.text === 'string' && record.text) {
      if (parts.length) {
        remaining--
      }
      parts.push(record.text.slice(0, remaining))
      remaining -= record.text.length
    }
    if (Array.isArray(record.children) && record.children.length) {
      stack.push({ nodes: record.children, index: 0 })
    }
  }
  return parts.join('\n')
}
