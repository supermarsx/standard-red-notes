/**
 * Standard Red Notes: conflict view-tab render/close decision.
 *
 * A `kind: 'conflict'` view tab references a note by uuid. By the time the tab is
 * rendered that note may no longer exist — it was deleted, the conflict was
 * resolved/merged elsewhere, or the item never synced. Rendering the conflict
 * resolution view with a missing `currentNote` dereferences `undefined` and
 * crashes the whole NoteGroupView render; the tab must instead be closed and
 * nothing rendered.
 *
 * The same holds once the note has no conflicted copies left: every copy was kept,
 * merged or trashed (in this tab, in Settings, or on another device), so there is
 * nothing left to compare and the tab closes itself.
 *
 * `ConflictTabView` looks the note and its copies up and passes them here. This
 * predicate is the single, pure decision, extracted so it is unit-testable without
 * a live application or React render.
 *
 * Returns `'render'` when the looked-up note exists and, if a copy count is given,
 * at least one copy remains; `'close'` otherwise.
 */
export type ConflictTabDecision = 'render' | 'close'

export function decisionForConflictTab(lookedUpNote: unknown, conflictedCopyCount?: number): ConflictTabDecision {
  if (!lookedUpNote) {
    return 'close'
  }
  return conflictedCopyCount === 0 ? 'close' : 'render'
}
