import { ContentType } from '@standardnotes/domain-core'
import type { DecryptedPayloadInterface } from '../../Abstract/Payload/Interfaces/DecryptedPayload'
import type { NoteContent } from '../../Syncable/Note/NoteContent'
import { AppDataField } from '../../Abstract/Item/Types/AppDataField'
import { ItemContentsEqual } from '../../Utilities/Item/ItemContentsEqual'
import { isLitePayload } from '../../Abstract/Payload/Lite/LitePayload'

// Keep the fork point, not every intermediate keystroke. Multiple local branches
// share the same immutable parent. Nothing is serialized or trusted from a peer.
type Parent = { revision: number; content: NoteContent }
const parents = new WeakMap<DecryptedPayloadInterface, Parent>()

function sameNote(a: DecryptedPayloadInterface, b: DecryptedPayloadInterface) {
  return (
    a.uuid === b.uuid &&
    a.content_type === ContentType.TYPES.Note &&
    b.content_type === a.content_type &&
    a.shared_vault_uuid === b.shared_vault_uuid &&
    a.key_system_identifier === b.key_system_identifier &&
    !isLitePayload(a) &&
    !isLitePayload(b)
  )
}

export function linkNoteEdit(before: DecryptedPayloadInterface, after: DecryptedPayloadInterface) {
  if (!after.dirty || !sameNote(before, after)) {
    return
  }
  const revision = before.updated_at_timestamp
  if (!Number.isSafeInteger(revision) || revision <= 0 || revision !== after.updated_at_timestamp) {
    return
  }
  const parent = before.dirty ? parents.get(before) : { revision, content: before.content as NoteContent }
  if (parent) {
    parents.set(after, parent)
  }
}

// A save can finish after another local edit. The acknowledged upload, never
// the current editor contents, is the next common parent.
export function linkAcknowledgedNote(
  upload: DecryptedPayloadInterface,
  current: DecryptedPayloadInterface,
  revision: number,
) {
  if (
    current.dirty &&
    Number.isSafeInteger(revision) &&
    revision > 0 &&
    revision === current.updated_at_timestamp &&
    sameNote(upload, current)
  ) {
    parents.set(current, { revision, content: upload.content as NoteContent })
  }
}

export function matchesParent(parent: NoteContent, child: DecryptedPayloadInterface) {
  const content = child.content as NoteContent
  const ignored: (keyof NoteContent)[] = []
  if (parent.text && parent.text === content.text) {
    ignored.push('preview_plain', 'preview_html')
  }
  return ItemContentsEqual(parent, content, ignored, [
    AppDataField.UserModifiedDate,
    AppDataField.CollaborationRevision,
  ])
}

export function noteForkParent(local: DecryptedPayloadInterface, incoming: DecryptedPayloadInterface) {
  const parent = parents.get(local)
  if (
    parent &&
    parent.revision === local.updated_at_timestamp &&
    Number.isSafeInteger(incoming.updated_at_timestamp) &&
    incoming.updated_at_timestamp > parent.revision &&
    sameNote(local, incoming)
  ) {
    return parent.content
  }
  return undefined
}
