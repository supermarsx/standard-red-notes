// Resolves a chosen assistant context scope/selection into the concrete notes
// (and their plain text) that buildAssistantContext consumes. This is where we
// touch `application.items`; the assembly itself (assistantContext.ts) stays a
// pure, testable function with no app dependency.

import { ContentType, SNNote, SNTag, SNFolder, isNote, isTag, isFolderItem, isLitePayload } from '@standardrednotes/snjs'
import { WebApplication } from '@/Application/WebApplication'
import { extractPlaintextFromNoteText } from '@/Utils/NoteStats'
import { doesItemMatchSearchQuery } from '@/Utils/Items/Search/doesItemMatchSearchQuery'
import { AssistantContextScope, ContextNote, BuiltAssistantContext, buildAssistantContext } from './assistantContext'

/**
 * Identifies the source of a "collection" scope: either a tag/folder whose
 * referenced notes form the set, or an explicit list of note uuids the user
 * multi-selected.
 */
export type CollectionSelection =
  { type: 'tag'; uuid: string } | { type: 'folder'; uuid: string } | { type: 'notes'; uuids: string[] }

export interface AssistantContextSelection {
  scope: AssistantContextScope
  /** In-memory, explicitly selected excerpt with its original note provenance. */
  excerpt?: { noteUuid: string; text: string }
  /** Present only when scope === 'collection'. */
  collection?: CollectionSelection
  /** Present only when scope === 'topic': the free-text query to match notes by. */
  topicQuery?: string
}

/**
 * Hard cap on how many notes a broad scope (open-notes / all-notes / topic /
 * collection) may resolve to BEFORE the character budget is applied. Even with a
 * generous budget, sending hundreds of note headers is rarely useful and risks
 * blowing the token budget; we keep the most-relevant first (notes arrive in the
 * app's sort/relevance order) and report the rest as omitted via the truncation
 * flag downstream.
 */
export const MAX_CONTEXT_NOTES = 30

/** Take at most MAX_CONTEXT_NOTES notes, preserving order. */
const capNotes = <T>(notes: T[]): T[] => (notes.length > MAX_CONTEXT_NOTES ? notes.slice(0, MAX_CONTEXT_NOTES) : notes)

/** Prompt context is a read boundary: never disclose locked, partial, or render-denied notes. */
function isReadableContextNote(application: WebApplication, note: SNNote): boolean {
  if (note.trashed || note.locked || isLitePayload(note.payload)) {
    return false
  }
  const authorize = application.isAuthorizedToRenderItem
  if (typeof authorize !== 'function') {
    return false
  }
  try {
    return authorize.call(application, note)
  } catch {
    return false
  }
}

function isReadableContextCollection(application: WebApplication, item: SNTag | SNFolder): boolean {
  if (item.locked || isLitePayload(item.payload)) {
    return false
  }
  try {
    return application.isAuthorizedToRenderItem(item)
  } catch {
    return false
  }
}

function readableTagLabel(application: WebApplication, tag: SNTag): string {
  const parents: SNTag[] = []
  const seen = new Set([tag.uuid])
  let current = tag
  for (let depth = 0; depth < 100; depth++) {
    const parent = application.items.getTagParent?.(current)
    if (!parent) {
      return [...parents, tag].map((entry) => entry.title).join('/')
    }
    if (seen.has(parent.uuid) || !isReadableContextCollection(application, parent)) {
      return tag.title
    }
    seen.add(parent.uuid)
    parents.unshift(parent)
    current = parent
  }
  return tag.title
}

/** Convert a note to the plain-text record context assembly expects. */
function toContextNote(application: WebApplication, note: SNNote): ContextNote {
  return {
    uuid: note.uuid,
    title: note.title,
    text: extractPlaintextFromNoteText(note.text ?? '', note.noteType),
  }
}

const allNotes = (application: WebApplication): SNNote[] =>
  application.items.getItems<SNNote>(ContentType.TYPES.Note).filter((note) => isReadableContextNote(application, note))

/**
 * Notes currently open in editor tabs, in tab order. Each open tab is backed by an
 * item-view controller; we take only the note controllers (skipping files and
 * unsaved template notes) and de-duplicate by uuid in case the same note is open
 * in more than one tab.
 */
function openNotes(application: WebApplication): SNNote[] {
  const seen = new Set<string>()
  const notes: SNNote[] = []
  for (const controller of application.itemControllerGroup.itemControllers) {
    if ('isTemplateNote' in controller && controller.isTemplateNote === true) {
      continue
    }
    const note = controller.item
    if (!note || !isNote(note) || !isReadableContextNote(application, note) || seen.has(note.uuid)) {
      continue
    }
    seen.add(note.uuid)
    notes.push(note)
  }
  return notes
}

/** Notes whose title/preview matches a free-text query, using the app's search helper. */
function notesMatchingTopic(application: WebApplication, query: string): SNNote[] {
  const trimmed = query.trim()
  if (!trimmed) {
    return []
  }
  return allNotes(application).filter((note) => doesItemMatchSearchQuery(note, trimmed, application))
}

/** Notes referencing a tag (notes point at tags), most relevant first by app sort. */
function notesForTag(application: WebApplication, tag: SNTag): SNNote[] {
  return application.items
    .itemsReferencingItem(tag)
    .filter(isNote)
    .filter((note) => isReadableContextNote(application, note))
}

/** Notes a folder references (folders point at notes). */
function notesForFolder(application: WebApplication, folder: SNFolder): SNNote[] {
  return application.items
    .referencesForItem<SNNote>(folder, ContentType.TYPES.Note)
    .filter((note) => isReadableContextNote(application, note))
}

/** The notes resolved for a selection, plus how many were dropped by the count cap. */
export interface ResolvedContextNotes {
  notes: ContextNote[]
  collectionLabel?: string
  /** Notes that matched the scope but were dropped to honor MAX_CONTEXT_NOTES. */
  cappedNoteCount: number
}

type RawContextSelection = { notes: SNNote[]; collectionLabel?: string }

/**
 * Resolve the note the editor most recently owned without treating DOM focus as
 * note ownership. The assistant pane can have keyboard focus while the list's
 * sole selected note still identifies the note the user was working on. When
 * neither source is explicit we fail closed rather than authorizing stale
 * recently-opened history as the "current" note.
 */
function currentContextItem(application: WebApplication) {
  // ItemGroupController publishes callbacks, not MobX changes. The list's
  // computed activeControllerItem can therefore retain a previous editor.
  return application.itemControllerGroup
    ? application.itemControllerGroup.activeItemViewController?.item
    : application.itemListController.activeControllerItem
}

/** Lightweight identity for refreshing a preview without extracting note text. */
export function assistantContextOwnerKey(
  application: WebApplication,
  scope: AssistantContextSelection['scope'],
): string {
  if (scope === 'open-notes') {
    return application.itemControllerGroup.itemControllers.map((controller) => controller.item?.uuid ?? '').join(':')
  }
  if (scope !== 'current-note' && scope !== 'selection') {
    return ''
  }
  return (
    currentContextItem(application)?.uuid ??
    (application.itemListController.selectedItemsCount === 1
      ? application.itemListController.firstSelectedItem?.uuid
      : undefined) ??
    ''
  )
}

function currentNote(application: WebApplication): SNNote | undefined {
  const active = currentContextItem(application)
  if (active) {
    // An explicit active file/tag/other item owns the user's current context.
    // Never fall through to a stale note selection and disclose it instead.
    return isNote(active) && isReadableContextNote(application, active) ? active : undefined
  }

  const selected = application.itemListController.firstSelectedItem
  if (
    application.itemListController.selectedItemsCount === 1 &&
    selected &&
    isNote(selected) &&
    isReadableContextNote(application, selected)
  ) {
    return selected
  }

  return undefined
}

/** Resolve the user's explicit scope before prompt-size caps are applied. */
function resolveRawContextSelection(
  application: WebApplication,
  selection: AssistantContextSelection,
): RawContextSelection {
  if (selection.scope === 'no-note' || selection.scope === 'new-note') {
    return { notes: [] }
  }
  if (selection.scope === 'selection') {
    const note = currentNote(application)
    return { notes: note && selection.excerpt?.noteUuid === note.uuid && selection.excerpt.text.trim() ? [note] : [] }
  }
  if (selection.scope === 'current-note') {
    const active = currentNote(application)
    return active ? { notes: [active] } : { notes: [] }
  }
  if (selection.scope === 'open-notes') {
    return { notes: openNotes(application) }
  }
  if (selection.scope === 'all-notes') {
    return { notes: allNotes(application) }
  }
  if (selection.scope === 'topic') {
    const query = (selection.topicQuery ?? '').trim()
    return query ? { notes: notesMatchingTopic(application, query), collectionLabel: query } : { notes: [] }
  }

  const collection = selection.collection
  if (!collection) {
    return { notes: [] }
  }
  if (collection.type === 'tag') {
    const tag = application.items.findItem<SNTag>(collection.uuid)
    return tag && isTag(tag) && isReadableContextCollection(application, tag)
      ? { notes: notesForTag(application, tag), collectionLabel: readableTagLabel(application, tag) }
      : { notes: [] }
  }
  if (collection.type === 'folder') {
    const folder = application.items.findItem<SNFolder>(collection.uuid)
    return folder && isFolderItem(folder) && isReadableContextCollection(application, folder)
      ? { notes: notesForFolder(application, folder), collectionLabel: folder.title }
      : { notes: [] }
  }
  const selected = collection.uuids
    .map((uuid) => application.items.findItem<SNNote>(uuid))
    .filter(
      (note): note is SNNote =>
        Boolean(note) && isNote(note as SNNote) && isReadableContextNote(application, note as SNNote),
    )
  return {
    notes: selected,
    collectionLabel: `${selected.length} selected note${selected.length === 1 ? '' : 's'}`,
  }
}

/**
 * Every note UUID the user explicitly put in scope. Unlike prompt assembly this
 * is not capped: the model may use read/search tools across the chosen scope,
 * but note content can never widen that scope itself.
 */
export function resolveContextNoteUuids(application: WebApplication, selection: AssistantContextSelection): string[] {
  return [...new Set(resolveRawContextSelection(application, selection).notes.map((note) => note.uuid))]
}

/** Map raw notes to context records, capping at MAX_CONTEXT_NOTES and reporting the overflow. */
function resolveFrom(application: WebApplication, raw: SNNote[], collectionLabel?: string): ResolvedContextNotes {
  const capped = capNotes(raw)
  return {
    notes: capped.map((note) => toContextNote(application, note)),
    collectionLabel,
    cappedNoteCount: raw.length - capped.length,
  }
}

/**
 * Resolve the selection into the notes that should be sent as context.
 * Returns an empty array when nothing matches (e.g. no active note).
 */
export function resolveContextNotes(
  application: WebApplication,
  selection: AssistantContextSelection,
): ResolvedContextNotes {
  if (selection.scope === 'selection') {
    const note = currentNote(application)
    return {
      notes:
        note && selection.excerpt?.noteUuid === note.uuid && selection.excerpt.text.trim()
          ? [{ uuid: note.uuid, title: note.title, text: selection.excerpt.text.slice(0, 8000) }]
          : [],
      cappedNoteCount: 0,
    }
  }
  const resolved = resolveRawContextSelection(application, selection)
  return resolveFrom(application, resolved.notes, resolved.collectionLabel)
}

/** Resolve a selection and assemble its bounded context in one step. */
export function buildContextForSelection(
  application: WebApplication,
  selection: AssistantContextSelection,
  budget?: number,
): BuiltAssistantContext {
  const { notes, collectionLabel, cappedNoteCount } = resolveContextNotes(application, selection)
  const built = buildAssistantContext(selection.scope, notes, { budget, collectionLabel })
  if (cappedNoteCount <= 0) {
    return built
  }
  // Fold notes dropped by the COUNT cap (before budgeting) into the reported
  // omitted/truncated totals so the UI's "X chars (truncated)" notice is accurate.
  return {
    ...built,
    omittedNoteCount: built.omittedNoteCount + cappedNoteCount,
    truncated: true,
  }
}

/** Capture only a native selection inside the current first-party rich-text editor. */
export function captureAssistantTextSelection(
  application: WebApplication,
): AssistantContextSelection['excerpt'] | undefined {
  const note = currentNote(application)
  const selected = document.getSelection()
  if (!note || !selected || selected.isCollapsed || selected.rangeCount === 0) {
    return undefined
  }
  const range = selected.getRangeAt(0)
  const element =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? (range.commonAncestorContainer as Element)
      : range.commonAncestorContainer.parentElement
  const root = element?.closest<HTMLElement>('[data-assistant-note-uuid]')
  if (
    !root ||
    root.dataset.assistantNoteUuid !== note.uuid ||
    !root.contains(range.startContainer) ||
    !root.contains(range.endContainer)
  ) {
    return undefined
  }
  const text = selected.toString().slice(0, 8000)
  return text.trim() ? { noteUuid: note.uuid, text } : undefined
}
