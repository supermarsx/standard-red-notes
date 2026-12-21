import type { ChangeEditorFunction } from '../Plugins/ChangeContentCallback/ChangeContentCallback'
import type { NoteEncryptionIdentity } from './CollaborationKeyDerivation'
import { STAMP_SAVE_WINDOW_MS } from './CollaborationRevisionStamp'
import { retrievedNoteBodiesEqual } from './RetrievedNoteBody'
import { persistedJsonValuesEqual } from '@standardrednotes/utils'
import {
  isLitePayload,
  PayloadSource,
  type DecryptedPayloadInterface,
  type FullyFormedPayloadInterface,
  type NoteContent,
} from '@standardrednotes/snjs'

export { retrievedNoteBodiesEqual }

type AttachedCollaboration = {
  isAttached(): boolean
}

// Only operations that can change a Super body qualify. A rename, reminder
// or other metadata edit must never turn a stale snapshot into room content.
const mcpBodyTools = new Set([
  'notes.update',
  'format.apply',
  'format.insert',
  'format.move',
  'format.delete',
  'spreadsheet.create',
  'spreadsheet.updateRange',
  'spreadsheet.setFormula',
  'charts.create',
  'charts.linkData',
  'charts.update',
  'charts.unlink',
  'todos.add',
  'todos.update',
  'todos.remove',
  'bookmarks.add',
  'bookmarks.remove',
  'templates.apply',
])

type LedgerEntry = { id: string; tool: string; createdAt: string; roomEdit?: true }

function receiptId(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined
  }
  const { id } = value as Record<string, unknown>
  return typeof id === 'string' && id.length <= 256 && id.trim() && !/[\p{Cc}]/u.test(id) ? id : undefined
}

/**
 * Observe every receipt, including local edits, before considering publication.
 * The receipt is a single overwritten field, so comparing consecutive items
 * alone would let a later revision replay an older edit after an undo.
 */
export function observeAssistantChange(
  seen: Set<string>,
  previous: unknown,
  incoming: unknown,
  modifiedAt: number,
  bodyChanged: boolean,
  titleChanged: boolean,
) {
  const prior = receiptId(previous)
  if (prior) {
    seen.add(prior)
  }
  const id = receiptId(incoming)
  if (!id || seen.has(id)) {
    return undefined
  }
  seen.add(id)
  const { at, roomEdit, body, title } = incoming as Record<string, unknown>
  if (
    roomEdit !== false ||
    typeof at !== 'number' ||
    !Number.isSafeInteger(at) ||
    at <= 0 ||
    !Number.isFinite(modifiedAt) ||
    Math.abs(modifiedAt - at) > STAMP_SAVE_WINDOW_MS ||
    body !== bodyChanged ||
    title !== titleChanged ||
    (!bodyChanged && !titleChanged)
  ) {
    return undefined
  }
  return { body: bodyChanged, title: titleChanged }
}

/** Both clocks are written by the MCP mutator on the same device. */
export function freshMcpChange(previous: LedgerEntry[], incoming: LedgerEntry[], modifiedAt: number) {
  const head = incoming[0]
  // A relay worker with an attached editor already originated the Yjs
  // transaction. Replaying its durable receipt would insert the body twice.
  if (!head || head.roomEdit || previous.some((entry) => entry.id === head.id)) {
    return undefined
  }
  const difference = Math.abs(modifiedAt - Date.parse(head.createdAt))
  if (
    !Number.isFinite(difference) ||
    difference > STAMP_SAVE_WINDOW_MS ||
    (previous.length && !incoming.slice(1).some((entry) => entry.id === previous[0].id))
  ) {
    return undefined
  }
  const body = mcpBodyTools.has(head.tool)
  const title = head.tool === 'notes.rename' || head.tool === 'notes.update'
  return body || title ? { body, title } : undefined
}

export type RetrievedEditorUpdateToken = object

const MAX_RETRIEVED_EDITOR_RESTORE_ATTEMPTS = 3

type PersistedPayloadEnvelope = Pick<
  DecryptedPayloadInterface,
  | 'uuid'
  | 'content_type'
  | 'content'
  | 'deleted'
  | 'created_at'
  | 'created_at_timestamp'
  | 'updated_at'
  | 'updated_at_timestamp'
  | 'dirty'
  | 'duplicate_of'
  | 'user_uuid'
  | 'key_system_identifier'
  | 'shared_vault_uuid'
  | 'last_edited_by_uuid'
>

/**
 * Build the teardown fallback from the latest authorized primary content, not
 * from the earlier incoming snapshot. The JSON round trip independently owns
 * nested references/appData so a later live mutation cannot rewrite the copy
 * while it is being persisted.
 */
export function buildRetrievedEditorFallbackContent(input: {
  currentContent: NoteContent
  text: string
  previewPlain: string
  previewHtml: string | undefined
}): NoteContent {
  const currentContent = JSON.parse(JSON.stringify(input.currentContent)) as NoteContent
  return {
    ...currentContent,
    text: input.text,
    preview_plain: input.previewPlain,
    preview_html: input.previewHtml ?? '',
  }
}

export function persistedPayloadEnvelopesEqual(
  first: PersistedPayloadEnvelope,
  second: PersistedPayloadEnvelope,
): boolean {
  return (
    first.uuid === second.uuid &&
    first.content_type === second.content_type &&
    first.deleted === second.deleted &&
    first.created_at.getTime() === second.created_at.getTime() &&
    first.created_at_timestamp === second.created_at_timestamp &&
    first.updated_at.getTime() === second.updated_at.getTime() &&
    first.updated_at_timestamp === second.updated_at_timestamp &&
    first.dirty === second.dirty &&
    first.duplicate_of === second.duplicate_of &&
    first.user_uuid === second.user_uuid &&
    first.key_system_identifier === second.key_system_identifier &&
    first.shared_vault_uuid === second.shared_vault_uuid &&
    first.last_edited_by_uuid === second.last_edited_by_uuid &&
    persistedJsonValuesEqual(first.content, second.content)
  )
}

/**
 * Verify the stable payload envelope written by LocalStorage conversion plus the
 * complete decrypted content. Dirty-index/last-sync bookkeeping is intentionally
 * excluded because the LocalStorage contextual payload does not persist it;
 * source and all fields it does persist are checked explicitly.
 */
export function isExactLocalDatabasePayload(
  persisted: DecryptedPayloadInterface | undefined,
  expected: PersistedPayloadEnvelope,
): persisted is DecryptedPayloadInterface {
  return Boolean(
    persisted &&
    persisted.source === PayloadSource.LocalDatabaseLoaded &&
    !isLitePayload(persisted) &&
    persistedPayloadEnvelopesEqual(persisted, expected),
  )
}

/**
 * Persist both representations in one storage transaction and independently
 * prove both exact UUIDs came back from the local database. Resolution of the
 * persistence call alone is deliberately insufficient: SyncService may be
 * deallocated and no-op, and a stale/session-swapped read must fail closed.
 */
export async function persistAndVerifyRetrievedPayloadPair(input: {
  first: DecryptedPayloadInterface
  second: DecryptedPayloadInterface
  validate(): boolean
  persist(payloads: FullyFormedPayloadInterface[]): Promise<void>
  read(uuid: string): Promise<DecryptedPayloadInterface | undefined>
}): Promise<void> {
  const validate = (): boolean => {
    try {
      return input.validate()
    } catch {
      return false
    }
  }
  if (
    !validate() ||
    input.first.uuid === input.second.uuid ||
    isLitePayload(input.first) ||
    isLitePayload(input.second)
  ) {
    throw new Error('retrieved-conflict-persistence-not-authorized')
  }

  await input.persist([input.first, input.second])
  if (!validate()) {
    throw new Error('retrieved-conflict-persistence-identity-changed')
  }

  const [firstReadback, secondReadback] = await Promise.all([
    input.read(input.first.uuid),
    input.read(input.second.uuid),
  ])
  if (
    !validate() ||
    !isExactLocalDatabasePayload(firstReadback, input.first) ||
    !isExactLocalDatabasePayload(secondReadback, input.second)
  ) {
    throw new Error('retrieved-conflict-persistence-readback-mismatch')
  }
}

/** Schedule ordinary upload only after the complete local proof succeeded. */
export async function scheduleRetrievedSyncAfterPreservation(input: {
  work: Promise<boolean>
  validate(): boolean
  schedule(): void
}): Promise<boolean> {
  const preserved = await input.work
  let valid: boolean
  try {
    valid = input.validate()
  } catch {
    valid = false
  }
  if (preserved && valid) {
    input.schedule()
  }
  return preserved && valid
}

type PreserveDivergentRetrieved = (value: {
  incomingText: string
  collaborativeText: string
  serverUpdatedAtTimestamp: number
}) => boolean | Promise<boolean>

type RetrievedConflictTask = {
  revision: number
  incomingText: string
  collaborativeText: string
  currentCollaborativeText?: () => string
  preserve: PreserveDivergentRetrieved
}

type RetrievedConflictQueue = {
  active?: RetrievedConflictTask
  queued?: RetrievedConflictTask
}

export type RetrievedDurableState = {
  serverUpdatedAtTimestamp: number
  text: string
  /** At most one in-flight preservation and one coalesced latest revision. */
  pending?: RetrievedConflictQueue
}

export type RetrievedReconciliationLifetime = {
  seenAssistantReceipts: Set<string>
  identity?: NoteEncryptionIdentity
  noteUuid: string
  latestEditorText: { current: string }
  latestEditorPreview: {
    current: {
      previewPlain: string
      previewHtml: string | undefined
    }
  }
  durableState: RetrievedDurableState
  conflictPreservationQueue: { current: Promise<void> }
}

function identitiesMatch(
  first: NoteEncryptionIdentity | undefined,
  second: NoteEncryptionIdentity | undefined,
): boolean {
  if (!first || !second) {
    return first === second
  }
  return (
    first.noteUuid === second.noteUuid &&
    first.userUuid === second.userUuid &&
    first.sessionUser === second.sessionUser &&
    first.sourceId === second.sourceId &&
    first.keySystemIdentifier === second.keySystemIdentifier &&
    first.sharedVaultUuid === second.sharedVaultUuid
  )
}

/**
 * A detached relay does not erase an editor body that was already accepted by
 * this exact committed session/root-key lifetime. Preserve that demonstrably
 * divergent body, but fail closed for a speculative render, identity rollover,
 * or a clean detached editor that has nothing local to protect.
 */
export function ownsRetrievedEditorBody(input: {
  committedLifetime: RetrievedReconciliationLifetime | undefined
  expectedLifetime: RetrievedReconciliationLifetime
  expectedIdentity: NoteEncryptionIdentity | undefined
  liveIdentity: NoteEncryptionIdentity | undefined
  ownerMatchesCurrentPrincipal: boolean
  collaboration: { validateAttachment(): boolean } | undefined
  /**
   * True while this lifetime's mounted binding holds a Y.Doc that once
   * established canonical state. Its body is what the room will serve and the
   * saver will persist, so a detached-but-established editor owns it even when
   * nothing was typed locally.
   */
  retainsEstablishedDocument?(): boolean
  latestEditorText: string
  durableText: string
}): boolean {
  if (
    input.committedLifetime !== input.expectedLifetime ||
    !input.ownerMatchesCurrentPrincipal ||
    !input.expectedIdentity ||
    !identitiesMatch(input.expectedLifetime.identity, input.expectedIdentity) ||
    !identitiesMatch(input.expectedIdentity, input.liveIdentity)
  ) {
    return false
  }

  try {
    if (input.collaboration?.validateAttachment()) {
      return true
    }
  } catch {
    // A closed lease is expected while offline; divergence below remains the
    // only accepted proof that this committed lifetime still owns local work.
  }
  try {
    if (input.retainsEstablishedDocument?.()) {
      return true
    }
  } catch {
    // Fail closed to the divergence proof below.
  }
  return !retrievedNoteBodiesEqual(input.latestEditorText, input.durableText)
}

/**
 * Bind all mutable reconciliation state to one exact note/session/root-key
 * lifetime. Old asynchronous tasks retain the old object and therefore cannot
 * advance or overwrite a same-UUID lifetime created after sign-in/key rotation.
 */
export function bindRetrievedReconciliationLifetime(
  current: RetrievedReconciliationLifetime | undefined,
  input: {
    identity?: NoteEncryptionIdentity
    noteUuid: string
    serverUpdatedAtTimestamp: number
    text: string
    previewPlain: string
    previewHtml: string | undefined
  },
): RetrievedReconciliationLifetime {
  if (current?.noteUuid === input.noteUuid && identitiesMatch(current.identity, input.identity)) {
    return current
  }
  return {
    seenAssistantReceipts: new Set(),
    identity: input.identity,
    noteUuid: input.noteUuid,
    latestEditorText: { current: input.text },
    latestEditorPreview: {
      current: {
        previewPlain: input.previewPlain,
        previewHtml: input.previewHtml,
      },
    },
    durableState: {
      serverUpdatedAtTimestamp: input.serverUpdatedAtTimestamp,
      text: input.text,
    },
    conflictPreservationQueue: { current: Promise.resolve() },
  }
}

/** Clear composer-owned references before a replacement identity can prepare access. */
export type RetrievedEditorSurfaceState<Owner, Note> = {
  owner: Owner
  lifetime: RetrievedReconciliationLifetime
  generation: number
  note: Note
}

/**
 * Publish a render-local surface plan only after React commits that render.
 * The expected-previous guard makes an obsolete concurrent render a no-op,
 * while an abandoned render never calls this function at all and therefore
 * cannot invalidate the editor that is still mounted on screen.
 */
export function commitRetrievedEditorSurfaceForLifetime<Owner, Note>(input: {
  expectedPrevious: RetrievedEditorSurfaceState<Owner, Note>
  next: RetrievedEditorSurfaceState<Owner, Note>
  committedSurfaceRef: { current: RetrievedEditorSurfaceState<Owner, Note> }
  ownerRef: { current: Owner }
  lifetimeRef: { current: RetrievedReconciliationLifetime }
  generationRef: { current: number }
  noteRef: { current: Note }
  changeEditorFunctionRef: { current: ChangeEditorFunction | undefined }
  ignoreNextChangeRef: { current: RetrievedEditorUpdateToken | undefined }
}): boolean {
  if (input.committedSurfaceRef.current === input.next) {
    return true
  }
  if (input.committedSurfaceRef.current !== input.expectedPrevious) {
    return false
  }

  const resetComposerOwnedState =
    input.expectedPrevious.owner !== input.next.owner || input.expectedPrevious.lifetime !== input.next.lifetime
  input.committedSurfaceRef.current = input.next
  input.ownerRef.current = input.next.owner
  input.lifetimeRef.current = input.next.lifetime
  input.generationRef.current = input.next.generation
  input.noteRef.current = input.next.note
  if (resetComposerOwnedState) {
    input.changeEditorFunctionRef.current = undefined
    input.ignoreNextChangeRef.current = undefined
  }
  return true
}

/**
 * Flush a pending serialize while the handler that owns it still sees its exact
 * committed lifetime. React runs layout-effect cleanup before publishing the
 * replacement layout effects, which prevents a later passive editor cleanup
 * from finding the new lifetime and silently discarding the old note's tail.
 */
export function flushAuthorizedRetrievedEditorSurfaceBeforeTransition<Owner>(input: {
  expectedOwner: Owner
  expectedLifetime: RetrievedReconciliationLifetime
  ownerRef: { current: Owner }
  lifetimeRef: { current: RetrievedReconciliationLifetime }
  validateAuthorization(): boolean
  hasPendingChanges(): boolean
  flushPendingChanges(): void
}): boolean {
  if (input.ownerRef.current !== input.expectedOwner || input.lifetimeRef.current !== input.expectedLifetime) {
    return false
  }

  try {
    if (!input.validateAuthorization()) {
      return false
    }
    if (input.hasPendingChanges()) {
      input.flushPendingChanges()
    }
    return true
  } catch {
    return false
  }
}

/**
 * Consume the ignore token with the exact programmatic Lexical update. Lexical's
 * onUpdate runs after update listeners have queued BlocksEditor's serialization,
 * so flushing here cannot coalesce a later user keystroke into the ignored work.
 */
export function applyRetrievedEditorContent(input: {
  text: string
  changeEditor: ChangeEditorFunction
  ignoreNextChangeRef: { current: RetrievedEditorUpdateToken | undefined }
  isLifetimeCurrent(): boolean
  flushEditorSerialize(): void
  /** Assistant replacements must remain a distinct undo step. */
  history?: 'push'
}): boolean {
  let current: boolean
  try {
    current = input.isLifetimeCurrent()
  } catch {
    current = false
  }
  if (!current) {
    return false
  }

  const token: RetrievedEditorUpdateToken = {}
  input.ignoreNextChangeRef.current = token
  try {
    const onUpdate = () => {
      if (input.ignoreNextChangeRef.current !== token) {
        return
      }
      let lifetimeIsCurrent: boolean
      try {
        lifetimeIsCurrent = input.isLifetimeCurrent()
      } catch {
        lifetimeIsCurrent = false
      }
      if (!lifetimeIsCurrent) {
        input.ignoreNextChangeRef.current = undefined
        return
      }
      try {
        input.flushEditorSerialize()
      } finally {
        if (input.ignoreNextChangeRef.current === token) {
          input.ignoreNextChangeRef.current = undefined
        }
      }
    }
    if (input.history === 'push') {
      input.changeEditor(input.text, onUpdate, { history: 'push' })
    } else {
      input.changeEditor(input.text, onUpdate)
    }
    return true
  } catch {
    if (input.ignoreNextChangeRef.current === token) {
      input.ignoreNextChangeRef.current = undefined
    }
    return false
  }
}

export function authorizedRetrievedEditorSurfaceNote<Note>(input: {
  lifetime: RetrievedReconciliationLifetime
  identity: NoteEncryptionIdentity | undefined
  note: Note
}): Note | undefined {
  return input.identity && identitiesMatch(input.lifetime.identity, input.identity) ? input.note : undefined
}

export function retrievedEditorComposerLifetimeKey(input: {
  noteUuid: string
  generation: number
  leaseRequestId?: string
}): string {
  return input.leaseRequestId
    ? `${input.noteUuid}:${input.generation}:${input.leaseRequestId}`
    : `${input.noteUuid}:${input.generation}:solo`
}

/** Serialize conflict-copy writes and read the live editor body only after copy. */
export function serializeRetrievedConflictPreservation<Value>(input: {
  previous: Promise<void>
  validateBeforeDuplicate(): boolean
  /** Recheck after waiting for earlier writes, while this lifetime still owns the body. */
  isAlreadyPreserved?(): boolean
  duplicate(): Promise<void>
  validateBeforeSave(): boolean
  getLatestValue(): Value
  save(value: Value): Promise<void>
  preserveLatestFallback?(value: Value): Promise<void>
}): { work: Promise<boolean>; tail: Promise<void> } {
  const work = input.previous
    .catch(() => undefined)
    .then(async (): Promise<boolean> => {
      try {
        if (!input.validateBeforeDuplicate()) {
          return false
        }
        if (input.isAlreadyPreserved?.()) {
          return true
        }
        await input.duplicate()
        for (let attempt = 0; attempt < MAX_RETRIEVED_EDITOR_RESTORE_ATTEMPTS; attempt += 1) {
          if (!input.validateBeforeSave()) {
            return false
          }
          try {
            const exactValue = input.getLatestValue()
            await input.save(exactValue)
            return true
          } catch {
            // The conflict copy already exists. Retry only the authoritative E3
            // restore so one transient local persistence failure cannot advance
            // the retrieved revision high-water or create duplicate conflict copies.
          }
        }
        if (!input.preserveLatestFallback || !input.validateBeforeSave()) {
          return false
        }
        await input.preserveLatestFallback(input.getLatestValue())
        // The original may still contain the retrieved body, but both bodies are
        // now durably represented. This closes permanent-save/unmount loss without
        // duplicating the incoming conflict a second time.
        return true
      } catch {
        return false
      }
    })
  return {
    work,
    tail: work.then(
      () => undefined,
      () => undefined,
    ),
  }
}

function runRetrievedConflictTask(
  durableState: RetrievedDurableState,
  queue: RetrievedConflictQueue,
  task: RetrievedConflictTask,
): void {
  queue.active = task
  // Defer one microtask so an already-delivered Yjs update can settle before we
  // create a false conflict copy from its lagging HTTP echo.
  void Promise.resolve()
    .then(async (): Promise<boolean> => {
      if (task.revision <= durableState.serverUpdatedAtTimestamp) {
        return false
      }
      const currentCollaborativeText = task.currentCollaborativeText?.() ?? task.collaborativeText
      // An earlier queued write may just have secured this same branch under
      // a lower revision. A failed write leaves the old baseline, so we retry.
      if (
        retrievedNoteBodiesEqual(currentCollaborativeText, task.incomingText) ||
        retrievedNoteBodiesEqual(durableState.text, task.incomingText)
      ) {
        return true
      }
      return task.preserve({
        incomingText: task.incomingText,
        collaborativeText: currentCollaborativeText,
        serverUpdatedAtTimestamp: task.revision,
      })
    })
    .then((preserved) => {
      if (preserved && task.revision > durableState.serverUpdatedAtTimestamp) {
        durableState.serverUpdatedAtTimestamp = task.revision
        durableState.text = task.incomingText
      }
    })
    .catch(() => undefined)
    .finally(() => {
      if (durableState.pending !== queue || queue.active !== task) {
        return
      }
      queue.active = undefined
      const queued = queue.queued
      queue.queued = undefined
      if (queued && queued.revision > durableState.serverUpdatedAtTimestamp) {
        runRetrievedConflictTask(durableState, queue, queued)
        return
      }
      durableState.pending = undefined
    })
}

function enqueueRetrievedConflict(durableState: RetrievedDurableState, task: RetrievedConflictTask): void {
  const queue = (durableState.pending ??= {})
  const active = queue.active
  if (!active) {
    runRetrievedConflictTask(durableState, queue, task)
    return
  }
  if (active.revision === task.revision && retrievedNoteBodiesEqual(active.incomingText, task.incomingText)) {
    return
  }
  // Durable server history is monotonic. While one revision is being secured,
  // only the newest later snapshot can affect the final high-water; replacing
  // intermediate closures keeps burst memory deterministic.
  if (task.revision > active.revision && (!queue.queued || task.revision >= queue.queued.revision)) {
    queue.queued = task
  }
}

function isCollaborationBindingMounted(input: {
  collaboration?: AttachedCollaboration
  collaborationBindingMounted?(): boolean
}): boolean {
  if (!input.collaboration) {
    return false
  }
  if (!input.collaborationBindingMounted) {
    return true
  }
  try {
    return input.collaborationBindingMounted()
  } catch {
    return true
  }
}

/**
 * Reconcile a durable retrieved note with the current editor ownership model.
 * While a collaborative binding is mounted, its Y.Doc is authoritative for the
 * body, attached or not: an HTTP revision can lag realtime state and must never
 * replace the collaborative editor. Replacing it makes the binding delete every
 * item it knows and insert a fresh copy of the body; once the transport returns
 * the CRDT operations behind the same edits arrive too and Yjs keeps both, so
 * every shared line doubles (and the doubled body is saved and retrieved again).
 * That holds for a joining editor still waiting for the room's document as well:
 * a seed written from HTTP would be merged with the room's copy. Such an editor
 * is filled by the room, or by bootstrap failover, which remounts from the
 * latest durable note. Metadata still advances in the caller. The single
 * exception is an independently authored MCP or assistant edit with no live document
 * stamp. Only the fenced saver may originate its operations in a clean room.
 */
export function reconcileRetrievedNoteContent(input: {
  text: string
  serverUpdatedAtTimestamp?: number
  collaboration?: AttachedCollaboration
  /**
   * Whether a Lexical/Yjs binding is mounted for `collaboration`. A lease can
   * exist without a binding (the editor then renders a plain composer); omitted,
   * any lease is treated as mounted, which fails closed against duplication.
   */
  collaborationBindingMounted?(): boolean
  externalChange?: {
    body: boolean
    previousText: string
    title?: {
      previous: string
      next: string
      binding(): { read(): string | undefined; write(title: string): boolean } | undefined
    }
    role(): 'saver' | 'peer' | undefined
    matchesLiveBody(text: string): boolean
  }
  collaborationHasLocalDivergence?(): boolean
  currentCollaborativeText?: () => string
  currentEditorText?: () => string
  durableState?: RetrievedDurableState
  preserveDivergentRetrieved?: PreserveDivergentRetrieved
  editorHasPendingChanges(): boolean
  flushEditorSerialize(): void
  changeEditor?: ChangeEditorFunction
  ignoreNextChangeRef: { current: RetrievedEditorUpdateToken | undefined }
  isEditorLifetimeCurrent?(): boolean
}): 'preserved-collaboration' | 'preserved-conflict' | 'unchanged' | 'applied' | 'deferred' {
  if (input.editorHasPendingChanges()) {
    input.flushEditorSerialize()
  }
  if (
    input.collaboration?.isAttached() ||
    isCollaborationBindingMounted(input) ||
    input.collaborationHasLocalDivergence?.()
  ) {
    input.ignoreNextChangeRef.current = undefined
    const revision = input.serverUpdatedAtTimestamp
    const durableState = input.durableState
    const collaborativeText = input.currentCollaborativeText?.()
    if (revision === undefined || !durableState || collaborativeText === undefined) {
      return 'preserved-collaboration'
    }
    if (revision <= durableState.serverUpdatedAtTimestamp) {
      return 'preserved-collaboration'
    }
    const matchesRoom = retrievedNoteBodiesEqual(input.text, collaborativeText)
    const external = input.externalChange
    if (external && input.collaboration?.isAttached() && isCollaborationBindingMounted(input)) {
      const role = external.role()
      if (role === 'peer' && !durableState.pending) {
        // The saver will publish the operations or preserve a conflict.
        // A second replacement or conflict copy here would duplicate it.
        durableState.serverUpdatedAtTimestamp = revision
        durableState.text = input.text
        return 'preserved-collaboration'
      }
      if (
        role === 'saver' &&
        !durableState.pending &&
        // A prior HTTP echo can use compact JSON. The live bridge must still
        // confirm the exact current editor snapshot before any replacement.
        retrievedNoteBodiesEqual(collaborativeText, durableState.text) &&
        (durableState.text === external.previousText ||
          retrievedNoteBodiesEqual(collaborativeText, external.previousText)) &&
        external.matchesLiveBody(collaborativeText)
      ) {
        const publishTitle = () => {
          const title = external.title
          if (!title || external.role() !== 'saver') {
            return
          }
          const binding = title.binding()
          // An absent title map inherits the durable title. An explicit
          // empty string is a collaborator's edit and must be respected.
          if (binding && (binding.read() ?? title.previous) === title.previous) {
            binding.write(title.next)
          }
        }
        if (matchesRoom) {
          publishTitle()
        } else if (external.body && input.changeEditor) {
          // Let normal serialization checkpoint the new Yjs revision. The
          // ordinary retrieved path suppresses onChange and cannot do that.
          try {
            input.changeEditor(
              input.text,
              () => {
                publishTitle()
                input.flushEditorSerialize()
              },
              { history: 'push' },
            )
            if (revision > durableState.serverUpdatedAtTimestamp) {
              durableState.serverUpdatedAtTimestamp = revision
              durableState.text = input.text
            }
            return 'applied'
          } catch {
            // A body the editor cannot load still needs conflict preservation.
          }
        }
      }
    }
    // A metadata-only revision of the last durable body adds no new branch,
    // even if the room has moved on. Do not jump ahead of an active write.
    if (matchesRoom || (!durableState.pending && retrievedNoteBodiesEqual(input.text, durableState.text))) {
      durableState.serverUpdatedAtTimestamp = revision
      durableState.text = input.text
      return 'preserved-collaboration'
    }
    if (!input.preserveDivergentRetrieved) {
      return 'preserved-collaboration'
    }
    enqueueRetrievedConflict(durableState, {
      revision,
      incomingText: input.text,
      collaborativeText,
      currentCollaborativeText: input.currentCollaborativeText,
      preserve: input.preserveDivergentRetrieved,
    })
    return 'preserved-conflict'
  }
  if (
    input.durableState &&
    input.serverUpdatedAtTimestamp !== undefined &&
    input.serverUpdatedAtTimestamp > input.durableState.serverUpdatedAtTimestamp
  ) {
    input.durableState.serverUpdatedAtTimestamp = input.serverUpdatedAtTimestamp
    input.durableState.text = input.text
  }
  if (input.changeEditor) {
    // Read after flushing pending serialization so an equal saved snapshot cannot
    // hide a newer local keystroke. Metadata still advances above. No Lexical
    // replacement means selection, node identity and undo history stay intact.
    const currentText = input.currentEditorText?.()
    if (currentText !== undefined && retrievedNoteBodiesEqual(currentText, input.text)) {
      return 'unchanged'
    }
    return applyRetrievedEditorContent({
      text: input.text,
      changeEditor: input.changeEditor,
      ignoreNextChangeRef: input.ignoreNextChangeRef,
      isLifetimeCurrent: input.isEditorLifetimeCurrent ?? (() => true),
      flushEditorSerialize: input.flushEditorSerialize,
    })
      ? 'applied'
      : 'deferred'
  }

  // Between composer lifetimes there is no editor update to ignore. The next
  // composer initializes from the latest note body.
  input.ignoreNextChangeRef.current = undefined
  return 'deferred'
}
