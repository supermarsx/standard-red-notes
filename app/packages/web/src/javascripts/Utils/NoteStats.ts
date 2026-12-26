import { NoteType } from '@standardrednotes/snjs'

import { extractSuperText } from './NoteStatsCore'
export { NOTE_STATS_MAX_SCAN_LENGTH, computePlaintextStats } from './NoteStatsCore'
export type { NoteStats } from './NoteStatsCore'

/**
 * Best-effort extraction of plain text from a note's stored `text`.
 *
 * For plain notes, `note.text` is already the plain text.
 *
 * For Super (Lexical) notes, `note.text` is Lexical editor-state JSON. Running the
 * real {@link HeadlessSuperConverter} would spin up a headless Lexical editor on
 * every keystroke, which is too heavy for a footer chip. Instead we pull the `text`
 * fields out of the serialized node tree (the same `"text"` keys Lexical text nodes
 * use) and join them on newlines, which is a close approximation of the visible
 * prose. This may slightly under/over-count for notes that lean heavily on tables,
 * code blocks, or embedded files, so the counts are documented as approximate.
 */
export function extractPlaintextFromNoteText(noteText: string, noteType: NoteType | undefined, limit = Infinity) {
  return noteType === NoteType.Super ? extractSuperText(noteText, limit) : noteText.slice(0, limit)
}
