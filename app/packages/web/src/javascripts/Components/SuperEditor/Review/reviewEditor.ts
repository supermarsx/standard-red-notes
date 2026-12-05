import {
  $addUpdateTag,
  $getRoot,
  $getSlot,
  $getSlotNames,
  $getState,
  $hasUpdateTag,
  $isElementNode,
  $parseSerializedNode,
  $setState,
  COLLABORATION_TAG,
  createState,
  HISTORY_MERGE_TAG,
  HISTORIC_TAG,
  RootNode,
  SKIP_COLLAB_TAG,
  type LexicalEditor,
  type LexicalNode,
  type SerializedLexicalNode,
} from 'lexical'
import {
  collectReviewChanges,
  locateReviewChange,
  mergeReviewChanges,
  reviewChangeKinds,
  type ReviewAuthor,
  type ReviewBlock,
  type ReviewChange,
  type ReviewChangeKind,
} from './trackedChanges'

const REVIEW_TAG = 'srn-review'
const CAPTURE_TAG = 'srn-review-capture'
const ENTRY_PREFIX = 'srnReviewEntry:'
const MAX_ENTRIES = 500
const MAX_ENTRY_LENGTH = 128_000
const MAX_JOURNAL_LENGTH = 750_000
export const REVIEW_KINDS: readonly ReviewChangeKind[] = [
  'text',
  'formatting',
  'media',
  'insertion',
  'deletion',
  'comments',
]

export interface ReviewPolicy {
  locked: boolean
  kinds: ReviewChangeKind[]
  excludedAuthorIds: string[]
}

const DEFAULT_POLICY: ReviewPolicy = { locked: false, kinds: [...REVIEW_KINDS], excludedAuthorIds: [] }
const policyState = createState('srnReviewPolicy', {
  parse(value): ReviewPolicy {
    if (typeof value !== 'object' || value === null) {
      return DEFAULT_POLICY
    }
    const policy = value as Partial<ReviewPolicy>
    return {
      locked: policy.locked === true,
      kinds: Array.isArray(policy.kinds)
        ? REVIEW_KINDS.filter((kind) => policy.kinds?.includes(kind))
        : [...REVIEW_KINDS],
      excludedAuthorIds: Array.isArray(policy.excludedAuthorIds)
        ? [...new Set(policy.excludedAuthorIds.filter((id) => typeof id === 'string' && id.length <= 128))].slice(
            0,
            500,
          )
        : [],
    }
  },
})

const limitState = createState('srnReviewCaptureLimited', { parse: (value) => value === true })

const createEntryState = (id: string) =>
  createState(ENTRY_PREFIX + id, {
    parse(value): ReviewChange | null {
      if (typeof value !== 'object' || value === null) {
        return null
      }
      const change = value as ReviewChange
      return change.id === id &&
        typeof change.author?.id === 'string' &&
        typeof change.author?.name === 'string' &&
        Number.isFinite(change.timestamp) &&
        ['pending', 'accepted', 'rejected', 'merged'].includes(change.status) &&
        Array.isArray(change.before) &&
        Array.isArray(change.after)
        ? change
        : null
    },
  })

const entryStates = new Map<string, ReturnType<typeof createEntryState>>()
function entryState(id: string) {
  const existing = entryStates.get(id)
  if (existing) {
    return existing
  }
  const state = createEntryState(id)
  entryStates.set(id, state)
  return state
}

export function $readReview() {
  const root = $getRoot()
  const fields = (root.exportJSON() as SerializedLexicalNode & { $?: Record<string, unknown> }).$
  const changes: ReviewChange[] = []
  for (const key of Object.keys(fields ?? {})) {
    if (!key.startsWith(ENTRY_PREFIX)) {
      continue
    }
    const change = $getState(root, entryState(key.slice(ENTRY_PREFIX.length)))
    if (change) {
      changes.push(change)
    }
  }

  return { policy: $getState(root, policyState), limited: $getState(root, limitState), changes }
}

export function $writeReviewPolicy(policy: ReviewPolicy) {
  $addUpdateTag(REVIEW_TAG)
  $setState($getRoot(), policyState, policy)
}

function $setReviewChange(change: ReviewChange) {
  $setState($getRoot(), entryState(change.id), change)
}

function $serializeBlock(node: LexicalNode): SerializedLexicalNode {
  const result: SerializedLexicalNode & {
    children?: SerializedLexicalNode[]
    $slots?: Record<string, SerializedLexicalNode>
  } = node.exportJSON()
  if ($isElementNode(node)) {
    result.children = node.getChildren().map($serializeBlock)
  }
  const slots = $getSlotNames(node)
  if (slots.length) {
    result.$slots = Object.fromEntries(
      slots.flatMap((name) => {
        const child = $getSlot(node, name)
        return child ? [[name, $serializeBlock(child)]] : []
      }),
    )
  }
  return result
}

export function $reviewBlocks(): ReviewBlock[] {
  return $getRoot()
    .getChildren()
    .map((node) => ({ key: node.getKey(), node: $serializeBlock(node) }))
}

type CaptureActor = ReviewAuthor & { enabled: boolean; editable: boolean }

function $appendReviewChanges(changes: ReviewChange[]) {
  if (!changes.length) {
    return
  }
  const saved = $readReview().changes
  let usage = saved.reduce((total, entry) => total + JSON.stringify(entry).length, 0)
  let count = saved.length
  let latest = saved
    .filter((entry) => entry.status === 'pending')
    .reduce<ReviewChange | undefined>(
      (current, entry) => (!current || entry.timestamp >= current.timestamp ? entry : current),
      undefined,
    )
  for (const change of changes) {
    const updated =
      latest && change.timestamp - latest.timestamp <= 1200 ? mergeReviewChanges(latest, change) : undefined
    const candidate = updated ?? change
    const bytes = JSON.stringify(candidate).length
    const projectedUsage = usage + bytes - (updated && latest ? JSON.stringify(latest).length : 0)
    if ((!updated && count >= MAX_ENTRIES) || bytes > MAX_ENTRY_LENGTH || projectedUsage > MAX_JOURNAL_LENGTH) {
      $setState($getRoot(), limitState, true)
      continue
    }
    $setReviewChange(candidate)
    latest = candidate
    usage = projectedUsage
    if (!updated) {
      count++
    }
  }
}

function $captureReview(before: ReviewBlock[], actor: CaptureActor) {
  const policy = $getState($getRoot(), policyState)
  if (!actor.editable || (!actor.enabled && !policy.locked) || policy.excludedAuthorIds.includes(actor.id)) {
    return
  }
  const now = Date.now()
  const changes = collectReviewChanges(before, $reviewBlocks(), { id: actor.id, name: actor.name }, now, () =>
    crypto.randomUUID(),
  )
  $appendReviewChanges(
    changes.filter((change) => reviewChangeKinds(change).some((kind) => policy.kinds.includes(kind))),
  )
}

/** Capture content and its review entries in the same editor/Yjs transaction. */
export function registerReviewCapture(editor: LexicalEditor, currentActor: () => CaptureActor) {
  const removeTransform = editor.registerNodeTransform(RootNode, () => {
    if (
      $hasUpdateTag(REVIEW_TAG) ||
      $hasUpdateTag(CAPTURE_TAG) ||
      $hasUpdateTag(COLLABORATION_TAG) ||
      $hasUpdateTag(HISTORIC_TAG) ||
      $hasUpdateTag(SKIP_COLLAB_TAG)
    ) {
      return
    }
    const actor = currentActor()
    const policy = $getState($getRoot(), policyState)
    if (!actor.editable || (!actor.enabled && !policy.locked) || policy.excludedAuthorIds.includes(actor.id)) {
      return
    }
    $addUpdateTag(CAPTURE_TAG)
    const previous = editor.getEditorState().read($reviewBlocks, { editor })
    $captureReview(previous, actor)
  })

  // History restores complete snapshots. Preserve the current review ledger and
  // policy, and capture the resulting content change as a regular edit.
  const removeListener = editor.registerUpdateListener(({ tags, prevEditorState, editorState }) => {
    if (!tags.has(HISTORIC_TAG)) {
      return
    }
    const actor = currentActor()
    const previous = prevEditorState.read($readReview, { editor })
    if (!actor.editable || (!previous.changes.length && previous.policy === DEFAULT_POLICY && !actor.enabled)) {
      return
    }
    const restored = editorState.read($readReview, { editor })
    const before = prevEditorState.read($reviewBlocks, { editor })
    editor.update(
      () => {
        $writeReviewPolicy(previous.policy)
        const known = new Set(previous.changes.map((change) => change.id))
        for (const change of restored.changes) {
          if (!known.has(change.id)) {
            $setState($getRoot(), entryState(change.id), null)
          }
        }
        for (const change of previous.changes) {
          $setReviewChange(change)
        }
        $setState($getRoot(), limitState, previous.limited)
        $captureReview(before, actor)
      },
      { tag: HISTORY_MERGE_TAG },
    )
  })
  return () => {
    removeTransform()
    removeListener()
  }
}

export function $reviewChange(id: string) {
  return $getState($getRoot(), entryState(id))
}

export function $clearResolvedReviewChanges() {
  $addUpdateTag(REVIEW_TAG)
  const root = $getRoot()
  for (const change of $readReview().changes) {
    if (change.status !== 'pending') {
      $setState(root, entryState(change.id), null)
    }
  }
  $setState(root, limitState, false)
}

export function $acceptReviewChange(change: ReviewChange) {
  $addUpdateTag(REVIEW_TAG)
  $setReviewChange({ ...change, status: 'accepted' })
}

export function $rejectReviewChange(change: ReviewChange): boolean {
  return $rejectReviewChanges([change])
}

export function $rejectReviewChanges(changes: readonly ReviewChange[]): boolean {
  const current = $reviewBlocks()
  const commands: { start: number; deleteCount: number; replacement: LexicalNode[]; change: ReviewChange }[] = []
  // Plan the full rollback before writing so a stale hunk cannot partially reject a batch.
  for (const change of [...changes].sort((a, b) => a.timestamp - b.timestamp).reverse()) {
    const patch = locateReviewChange(current, change, 'reverse')
    if (!patch) {
      return false
    }
    const replacement = patch.insert.map((block) => $parseSerializedNode(block))
    current.splice(
      patch.start,
      patch.deleteCount,
      ...patch.insert.map((node, index) => ({ key: `${change.id}:${index}`, node })),
    )
    commands.push({ start: patch.start, deleteCount: patch.deleteCount, replacement, change })
  }
  $addUpdateTag(REVIEW_TAG)
  const root = $getRoot()
  for (const { start, deleteCount, replacement, change } of commands) {
    root.splice(start, deleteCount, replacement)
    $setReviewChange({ ...change, status: 'rejected' })
  }
  return true
}

export function amendableReviewText(change: ReviewChange) {
  if (change.after.length !== 1) {
    return undefined
  }
  const block = change.after[0] as SerializedLexicalNode & { children?: (SerializedLexicalNode & { text?: string })[] }
  const child = block.children?.[0]
  return block.children?.length === 1 && child?.type === 'text' && typeof child.text === 'string'
    ? child.text
    : undefined
}

export function $amendReviewChange(change: ReviewChange, text: string): boolean {
  if (amendableReviewText(change) === undefined || !text.trim() || text.length > 10_000) {
    return false
  }
  const patch = locateReviewChange($reviewBlocks(), change, 'reverse')
  if (!patch) {
    return false
  }
  const previous = change.after[0] as SerializedLexicalNode & { children: (SerializedLexicalNode & { text: string })[] }
  const next = { ...previous, children: [{ ...previous.children[0], text }] }
  $addUpdateTag(REVIEW_TAG)
  $getRoot().splice(patch.start, patch.deleteCount, [$parseSerializedNode(next)])
  $setReviewChange({ ...change, after: [next] })
  return true
}

export function $mergeReviewChanges(changes: ReviewChange[]): boolean {
  const [first, ...rest] = [...changes].sort((left, right) => left.timestamp - right.timestamp)
  if (!first || !rest.length) {
    return false
  }
  let merged = first
  for (const next of rest) {
    const result = mergeReviewChanges(merged, next)
    if (!result) {
      return false
    }
    merged = result
  }
  if (!locateReviewChange($reviewBlocks(), merged, 'reverse')) {
    return false
  }
  $addUpdateTag(REVIEW_TAG)
  $setReviewChange(merged)
  for (const change of rest) {
    $setReviewChange({ ...change, status: 'merged' })
  }
  return true
}

export function $locateReviewChange(change: ReviewChange) {
  const patch = locateReviewChange($reviewBlocks(), change, change.status === 'rejected' ? 'forward' : 'reverse')
  if (!patch) {
    return undefined
  }
  const root = $getRoot()
  return (root.getChildAtIndex(patch.start) ?? root.getLastChild())?.getKey()
}
