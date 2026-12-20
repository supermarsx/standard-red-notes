import type { SNNote, NoteMutator } from '@standardrednotes/snjs'
import { fingerprintText } from '../SuperEditor/Collaboration/CollaborationRevisionStamp'

export type NoteChangeAuthor = { userUuid: string; name?: string }
export const NOTE_CHANGE_AUTHOR_KEY = 'latestChangeAuthor'

export function parseNoteChangeAuthor(value: unknown): NoteChangeAuthor | undefined {
  if (!value || typeof value !== 'object') {
    return undefined
  }
  const author = value as Partial<NoteChangeAuthor>
  if (typeof author.userUuid !== 'string' || !/^[\w-]{1,96}$/.test(author.userUuid)) {
    return undefined
  }
  return {
    userUuid: author.userUuid,
    ...(typeof author.name === 'string' && author.name.trim() ? { name: author.name.trim().slice(0, 160) } : {}),
  }
}

export function noteChangeAuthorRecord(author: NoteChangeAuthor | null, title: string, text: string) {
  return { v: 1, at: Date.now(), author, title: fingerprintText(title), text: fingerprintText(text) }
}

export function writeNoteChangeAuthor(
  mutator: NoteMutator,
  author: NoteChangeAuthor | null,
  title: string,
  text: string,
) {
  const appData = mutator as unknown as { setAppDataItem(key: string, value: unknown): void }
  appData.setAppDataItem(NOTE_CHANGE_AUTHOR_KEY, noteChangeAuthorRecord(author, title, text))
}

/** Bind attribution to this exact revision; history/import metadata cannot label a new body. */
export function readNoteChangeAuthor(note: SNNote): NoteChangeAuthor | null | undefined {
  const appData = note as unknown as { getAppDomainValue?(key: string): unknown }
  const value = appData.getAppDomainValue?.(NOTE_CHANGE_AUTHOR_KEY) as
    ReturnType<typeof noteChangeAuthorRecord> | undefined
  if (!value || value.v !== 1 || !Array.isArray(value.title) || !Array.isArray(value.text)) {
    return undefined
  }
  const modified = note.userModifiedDate?.getTime()
  if (!Number.isFinite(value.at) || !modified || modified < value.at || modified - value.at > 2_000) {
    return undefined
  }
  if (
    String(value.title) !== String(fingerprintText(note.title)) ||
    String(value.text) !== String(fingerprintText(note.text))
  ) {
    return undefined
  }
  return value.author === null ? null : parseNoteChangeAuthor(value.author)
}
