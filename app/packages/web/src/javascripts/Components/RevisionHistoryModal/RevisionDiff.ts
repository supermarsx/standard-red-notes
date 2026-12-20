import { NoteContent, NoteType } from '@standardrednotes/snjs'

export type DiffLineType = 'context' | 'added' | 'removed'

export type DiffLine = {
  type: DiffLineType
  /** 1-based line number in the original (left) text; null for added lines. */
  oldNumber: number | null
  /** 1-based line number in the new (right) text; null for removed lines. */
  newNumber: number | null
  text: string
}

/**
 * Recursively extracts readable plain text from a Super (Lexical) note's JSON
 * `text` payload. Falls back to the raw string when the content cannot be
 * parsed as Lexical JSON (e.g. plain notes or malformed data).
 */
const extractPlaintextFromLexicalJSON = (raw: string): string => {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return raw
  }

  if (!parsed || typeof parsed !== 'object') {
    return raw
  }

  const lines: string[] = []
  let current = ''

  const isBlockNode = (type: unknown) => {
    return (
      type === 'paragraph' ||
      // Standard Red Notes styled block overrides (see StyledBlockNodes.ts).
      type === 'paragraph-styled' ||
      type === 'heading' ||
      type === 'heading-styled' ||
      type === 'listitem' ||
      type === 'quote' ||
      type === 'quote-styled' ||
      type === 'code' ||
      type === 'horizontalrule'
    )
  }

  const flush = () => {
    lines.push(current)
    current = ''
  }

  const walk = (node: Record<string, unknown>) => {
    const type = node.type

    if (type === 'linebreak') {
      flush()
      return
    }

    if (typeof node.text === 'string') {
      current += node.text
    }

    const children = node.children
    if (Array.isArray(children)) {
      children.forEach((child) => {
        if (child && typeof child === 'object') {
          walk(child as Record<string, unknown>)
        }
      })
    }

    if (isBlockNode(type)) {
      flush()
    }
  }

  const root = (parsed as { root?: unknown }).root
  if (root && typeof root === 'object') {
    walk(root as Record<string, unknown>)
    if (current.length > 0) {
      flush()
    }
    return lines.join('\n').replace(/\n+$/, '')
  }

  return raw
}

/**
 * Resolves a note's content into a single diffable plain-text string. Super
 * notes are decoded from their Lexical JSON to plain text; everything else
 * uses the raw text. The title is prepended so title changes are diffed too.
 */
export const getDiffableTextFromContent = (content: NoteContent): string => {
  const title = content.title ?? ''
  const rawText = content.text ?? ''

  const body = content.noteType === NoteType.Super ? extractPlaintextFromLexicalJSON(rawText) : rawText

  return title.length > 0 ? `${title}\n${body}` : body
}

const splitLines = (text: string): string[] => {
  if (text.length === 0) {
    return []
  }
  return text.replace(/\r\n/g, '\n').split('\n')
}

/** Use unique common lines as anchors when the full LCS would be too large. */
function orderedCommonLines(oldLines: string[], newLines: string[], start: number, oldEnd: number, newEnd: number) {
  const uniqueIndices = (lines: string[], end: number) => {
    const indices = new Map<string, number>()
    for (let index = start; index < end; index++) {
      const line = lines[index]
      indices.set(line, indices.has(line) ? -1 : index)
    }
    return indices
  }
  const newIndices = uniqueIndices(newLines, newEnd)
  type Anchor = { old: number; next: number; previous?: Anchor }
  const tails: Anchor[] = []
  for (const [line, old] of uniqueIndices(oldLines, oldEnd)) {
    const next = newIndices.get(line)
    if (old === -1 || next === undefined || next === -1) {
      continue
    }
    let low = 0
    let high = tails.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (tails[middle].next < next) {
        low = middle + 1
      } else {
        high = middle
      }
    }
    tails[low] = { old, next, previous: tails[low - 1] }
  }
  const anchors: [number, number][] = []
  for (let anchor = tails.at(-1); anchor; anchor = anchor.previous) {
    anchors.push([anchor.old, anchor.next])
  }
  return anchors.reverse()
}

/**
 * Computes a line-based diff between two strings using a Longest Common
 * Subsequence (LCS) dynamic-programming algorithm. Returns an ordered list of
 * diff lines suitable for both unified and split rendering.
 *
 * No external dependency is used.
 */
export const computeLineDiff = (oldText: string, newText: string): DiffLine[] => {
  const oldLines = splitLines(oldText)
  const newLines = splitLines(newText)
  const result: DiffLine[] = []
  let i = 0
  let j = 0
  const context = (oldIndex: number, newIndex: number) => {
    result.push({ type: 'context', oldNumber: oldIndex + 1, newNumber: newIndex + 1, text: oldLines[oldIndex] })
  }
  const removeLine = (index: number) => {
    result.push({ type: 'removed', oldNumber: index + 1, newNumber: null, text: oldLines[index] })
  }
  const addLine = (index: number) => {
    result.push({ type: 'added', oldNumber: null, newNumber: index + 1, text: newLines[index] })
  }
  const replaceUntil = (oldIndex: number, newIndex: number) => {
    while (i < oldIndex) {
      removeLine(i++)
    }
    while (j < newIndex) {
      addLine(j++)
    }
  }

  while (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
    context(i++, j++)
  }
  let oldEnd = oldLines.length
  let newEnd = newLines.length
  while (oldEnd > i && newEnd > j && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd--
    newEnd--
  }

  const offset = i
  const oldCount = oldEnd - offset
  const newCount = newEnd - offset
  const stride = newCount + 1
  // Cap the quadratic middle. A large replacement still shows both sides, while
  // a small edit in a long note only allocates a table for the changed region.
  if (oldCount > 0 && newCount > 0 && (oldCount + 1) * stride <= 1_000_000) {
    const lcs = new Uint32Array((oldCount + 1) * stride)
    for (let row = oldCount - 1; row >= 0; row--) {
      for (let column = newCount - 1; column >= 0; column--) {
        const index = row * stride + column
        lcs[index] =
          oldLines[offset + row] === newLines[offset + column]
            ? lcs[index + stride + 1] + 1
            : Math.max(lcs[index + stride], lcs[index + 1])
      }
    }

    while (i < oldEnd && j < newEnd) {
      const index = (i - offset) * stride + j - offset
      if (oldLines[i] === newLines[j]) {
        context(i++, j++)
      } else if (lcs[index + stride] >= lcs[index + 1]) {
        removeLine(i++)
      } else {
        addLine(j++)
      }
    }
  } else if (oldCount > 0 && newCount > 0) {
    for (const [old, next] of orderedCommonLines(oldLines, newLines, offset, oldEnd, newEnd)) {
      replaceUntil(old, next)
      context(i++, j++)
    }
  }
  replaceUntil(oldEnd, newEnd)
  while (i < oldLines.length) {
    context(i++, j++)
  }

  return result
}

export function buildDiffHunks(lines: DiffLine[]): DiffLine[][] {
  const ranges: { start: number; end: number }[] = []
  lines.forEach((line, index) => {
    if (line.type === 'context') {
      return
    }
    const start = Math.max(0, index - 3)
    const end = Math.min(lines.length, index + 4)
    const previous = ranges[ranges.length - 1]
    if (previous && previous.end >= start) {
      previous.end = end
    } else {
      ranges.push({ start, end })
    }
  })
  return ranges.map(({ start, end }) => lines.slice(start, end))
}

/** The edited span within a replacement line, keeping Unicode code points whole. */
export function changedTextRange(text: string, other: string): [start: number, end: number] | undefined {
  if (text.length > 4096 || other.length > 4096) {
    return undefined
  }
  const chars = Array.from(text)
  const otherChars = Array.from(other)
  let prefix = 0
  let suffix = 0
  while (prefix < chars.length && prefix < otherChars.length && chars[prefix] === otherChars[prefix]) {
    prefix++
  }
  while (
    suffix < chars.length - prefix &&
    suffix < otherChars.length - prefix &&
    chars[chars.length - suffix - 1] === otherChars[otherChars.length - suffix - 1]
  ) {
    suffix++
  }
  if (prefix === 0 && suffix === 0) {
    return undefined
  }
  return [chars.slice(0, prefix).join('').length, text.length - chars.slice(chars.length - suffix).join('').length]
}

export type SplitDiffRow = {
  left: DiffLine | null
  right: DiffLine | null
}

/**
 * Pairs the linear diff into left/right rows for a side-by-side (split) view.
 * Removed and added lines that occur consecutively are aligned on the same row.
 */
export const buildSplitRows = (lines: DiffLine[]): SplitDiffRow[] => {
  const rows: SplitDiffRow[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]

    if (line.type === 'context') {
      rows.push({ left: line, right: line })
      index++
      continue
    }

    // Gather a contiguous block of removed and added lines.
    const removed: DiffLine[] = []
    const added: DiffLine[] = []
    while (index < lines.length && lines[index].type !== 'context') {
      if (lines[index].type === 'removed') {
        removed.push(lines[index])
      } else {
        added.push(lines[index])
      }
      index++
    }

    const maxLength = Math.max(removed.length, added.length)
    for (let k = 0; k < maxLength; k++) {
      rows.push({
        left: removed[k] ?? null,
        right: added[k] ?? null,
      })
    }
  }

  return rows
}

export type DiffStats = {
  added: number
  removed: number
}

export const computeDiffStats = (lines: DiffLine[]): DiffStats => {
  return lines.reduce<DiffStats>(
    (stats, line) => {
      if (line.type === 'added') {
        stats.added++
      } else if (line.type === 'removed') {
        stats.removed++
      }
      return stats
    },
    { added: 0, removed: 0 },
  )
}
