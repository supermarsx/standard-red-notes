import type { WebApplication } from '@/Application/WebApplication'
import type { SNNote } from '@standardrednotes/snjs'
import { isLiteNote, rehydrateNoteForEditing } from './rehydrateLazyDecryptedNote'

// Multiple copies share an original. A conflict tab and the Settings pane can be open together.
const pending = new WeakMap<SNNote, Promise<SNNote>>()

export function loadConflictNote(app: WebApplication, note: SNNote): Promise<SNNote> {
  const request = pending.get(note)
  if (request) {
    return request
  }
  const task = readVersion(app, note).finally(() => pending.delete(note))
  pending.set(note, task)
  return task
}

async function readVersion(app: WebApplication, note: SNNote): Promise<SNNote> {
  if (!app.isAuthorizedToRenderItem(note)) {
    throw new Error('Conflict version unavailable')
  }
  await rehydrateNoteForEditing(app, note)
  // Rehydration updates the item manager. Its return value is the old projection.
  const live = app.items.findItem<SNNote>(note.uuid)
  if (
    !live ||
    live.trashed ||
    live.conflictOf !== note.conflictOf ||
    isLiteNote(live) ||
    !app.isAuthorizedToRenderItem(live)
  ) {
    throw new Error('Conflict version unavailable')
  }
  return live
}
