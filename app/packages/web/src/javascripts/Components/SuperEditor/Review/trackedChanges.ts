import type { SerializedLexicalNode } from 'lexical'
import { persistedJsonValuesEqual } from '../Collaboration/RetrievedNoteReconciliation'

export type ReviewAuthor = { id: string; name: string }
export type ReviewBlock = { key: string; node: SerializedLexicalNode }
export type ReviewChangeStatus = 'pending' | 'accepted' | 'rejected' | 'merged'
export type ReviewChangeKind = 'text' | 'formatting' | 'media' | 'insertion' | 'deletion' | 'comments'

export type ReviewChange = {
  id: string
  author: ReviewAuthor
  timestamp: number
  status: ReviewChangeStatus
  before: SerializedLexicalNode[]
  after: SerializedLexicalNode[]
  /** Immediate unchanged neighbours, with null representing a document edge. */
  left: SerializedLexicalNode | null
  right: SerializedLexicalNode | null
}

export type ReviewReplacement = {
  start: number
  deleteCount: number
  insert: SerializedLexicalNode[]
}

function sameJson(a: unknown, b: unknown): boolean {
  return a === b || persistedJsonValuesEqual(a, b)
}

function sameRun(a: readonly SerializedLexicalNode[], b: readonly SerializedLexicalNode[]): boolean {
  return a.length === b.length && a.every((node, index) => sameJson(node, b[index]))
}

type Anchor = { before: number; after: number; node: SerializedLexicalNode }

/**
 * Keep an ordered subsequence of unchanged blocks as boundaries. A reordered block can
 * then be represented as removal and insertion without replacing all its neighbours.
 */
function orderedAnchors(before: readonly ReviewBlock[], after: readonly ReviewBlock[]): Anchor[] {
  const beforeIndices = new Map(before.map(({ key }, index) => [key, index]))
  const anchors: Anchor[] = []
  const tails: number[] = []
  const preceding: number[] = []

  for (let index = 0; index < after.length; index++) {
    const { key, node } = after[index]
    const oldIndex = beforeIndices.get(key)
    if (oldIndex === undefined || !sameJson(before[oldIndex].node, node)) {
      continue
    }

    let lower = 0
    let upper = tails.length
    while (lower < upper) {
      const middle = (lower + upper) >>> 1
      if (anchors[tails[middle]].before < oldIndex) {
        lower = middle + 1
      } else {
        upper = middle
      }
    }

    preceding.push(lower > 0 ? tails[lower - 1] : -1)
    tails[lower] = anchors.push({ before: oldIndex, after: index, node }) - 1
  }

  const ordered: Anchor[] = []
  for (let index = tails.at(-1) ?? -1; index >= 0; index = preceding[index]) {
    ordered.push(anchors[index])
  }
  return ordered.reverse()
}

/** Record each contiguous run of changed rich blocks, including added and removed runs. */
export function collectReviewChanges(
  before: readonly ReviewBlock[],
  after: readonly ReviewBlock[],
  author: ReviewAuthor,
  timestamp: number,
  nextId: () => string,
): ReviewChange[] {
  const changes: ReviewChange[] = []
  const anchors = orderedAnchors(before, after)
  let previous: Anchor | undefined
  for (const anchor of [...anchors, undefined]) {
    const original = before.slice(previous ? previous.before + 1 : 0, anchor?.before).map(({ node }) => node)
    const revised = after.slice(previous ? previous.after + 1 : 0, anchor?.after).map(({ node }) => node)
    if (!sameRun(original, revised)) {
      changes.push({
        id: nextId(),
        author,
        timestamp,
        status: 'pending',
        before: original,
        after: revised,
        left: previous?.node ?? null,
        right: anchor?.node ?? null,
      })
    }
    previous = anchor
  }
  return changes
}

/**
 * Locate an exact, unambiguous content match with the original surrounding context.
 * A stale proposal or a repeated matching span must be reviewed manually.
 */
export function locateReviewChange(
  blocks: readonly ReviewBlock[],
  change: ReviewChange,
  direction: 'forward' | 'reverse',
): ReviewReplacement | undefined {
  const expected = direction === 'forward' ? change.before : change.after
  const replacement = direction === 'forward' ? change.after : change.before
  const lastStart = blocks.length - expected.length
  let match: number | undefined

  for (let start = change.left === null ? 0 : 1; start <= lastStart; start++) {
    if (change.left === null && start > 0) {
      break
    }
    const end = start + expected.length
    if (
      (change.left !== null && !sameJson(blocks[start - 1].node, change.left)) ||
      (change.right === null ? end !== blocks.length : !sameJson(blocks[end]?.node, change.right)) ||
      expected.some((node, offset) => !sameJson(blocks[start + offset].node, node))
    ) {
      continue
    }
    if (match !== undefined) {
      return undefined
    }
    match = start
  }

  return match === undefined ? undefined : { start: match, deleteCount: expected.length, insert: replacement }
}

/** Coalesce successive changes made by one author to the same contextual span. */
export function mergeReviewChanges(first: ReviewChange, second: ReviewChange): ReviewChange | undefined {
  if (
    first.id === second.id ||
    first.status !== 'pending' ||
    second.status !== 'pending' ||
    first.author.id !== second.author.id ||
    first.timestamp > second.timestamp ||
    !sameJson(first.left, second.left) ||
    !sameJson(first.right, second.right) ||
    !sameRun(first.after, second.before)
  ) {
    return undefined
  }
  return { ...first, after: second.after, timestamp: second.timestamp }
}

const mediaTypes = new Set([
  'embed',
  'excalidraw',
  'file-export',
  'gantt-chart',
  'inline-file',
  'mermaid',
  'shared-image',
  'snfile',
  'stock-chart',
  'timing-diagram',
  'tweet-embed',
  'unencrypted-image',
  'web-embed',
  'youtube',
])

type RichBlock = SerializedLexicalNode & { children?: RichBlock[]; text?: string }

function reviewContent(nodes: readonly RichBlock[]) {
  const media: Array<{ node: RichBlock; path: string }> = []
  const comments: Array<{ node: RichBlock; path: string }> = []
  const project = (node: RichBlock, path: string): RichBlock | undefined => {
    if (typeof node?.type !== 'string') {
      return undefined
    }
    if (mediaTypes.has(node.type)) {
      media.push({ node, path })
      return undefined
    }
    if (node.type === 'comment') {
      comments.push({ node, path })
      return undefined
    }
    if (!Array.isArray(node.children)) {
      return node
    }
    const children = node.children.flatMap((child, index) => project(child, `${path}.${index}`) ?? [])
    return { ...node, children }
  }
  const ordinary = nodes.flatMap((node, index) => project(node, String(index)) ?? [])
  return { ordinary, media, comments }
}

function documentText(nodes: readonly RichBlock[]): string {
  const text = (node: RichBlock): string => {
    if (typeof node.text === 'string') {
      return node.text
    }
    if (node.type === 'linebreak') {
      return '\n'
    }
    return Array.isArray(node.children) ? node.children.map(text).join('') : ''
  }
  return nodes.map(text).join('\n')
}

function isSubsequence(shorter: string, longer: string): boolean {
  if (shorter.length >= longer.length) {
    return false
  }
  let offset = 0
  for (let i = 0; i < longer.length && offset < shorter.length; i++) {
    if (longer[i] === shorter[offset]) {
      offset++
    }
  }
  return offset === shorter.length
}

/** Classify the changed effects independently so mixed rich edits can match multiple filters. */
export function reviewChangeKinds(change: Pick<ReviewChange, 'before' | 'after'>): ReviewChangeKind[] {
  const kinds: ReviewChangeKind[] = []
  const before = reviewContent(change.before)
  const after = reviewContent(change.after)
  if (!sameJson(before.media, after.media)) {
    kinds.push('media')
  }
  if (!sameJson(before.comments, after.comments)) {
    kinds.push('comments')
  }

  if (!sameRun(before.ordinary, after.ordinary)) {
    const original = documentText(before.ordinary)
    const revised = documentText(after.ordinary)
    if (isSubsequence(original, revised) || (original === revised && before.ordinary.length < after.ordinary.length)) {
      kinds.push('insertion')
    } else if (
      isSubsequence(revised, original) ||
      (original === revised && before.ordinary.length > after.ordinary.length)
    ) {
      kinds.push('deletion')
    } else {
      kinds.push(original === revised ? 'formatting' : 'text')
    }
  }
  return kinds
}
