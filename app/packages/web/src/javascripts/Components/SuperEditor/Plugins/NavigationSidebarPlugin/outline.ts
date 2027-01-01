/**
 * Standard Red Notes: document-outline builder for the navigation sidebar.
 *
 * A single depth-first walk of the Lexical tree, in document order, collecting
 * BOTH heading nodes and bookmark anchors in ONE pass so their relative order is
 * preserved. Must run inside `editorState.read(...)` (it calls `$getRoot` and node
 * accessors). Pure — no side effects, no editor writes.
 *
 * Notes:
 *  - `$isHeadingNode` matches `StyledHeadingNode` too (it extends `HeadingNode`),
 *    so every heading instance in this editor is collected.
 *  - We descend into EVERY element (not just root children) so a heading or anchor
 *    nested inside a collapsible / table / list is still found.
 *  - Blank headings are omitted from navigation while their editable blocks
 *    remain in the document.
 */
import { $getNodeByKey, $getRoot, $isElementNode, $isTextNode, ElementNode, type UpdateListenerPayload } from 'lexical'
import { $isHeadingNode } from '@lexical/rich-text'
import { $isBookmarkAnchorNode } from '../../Lexical/Nodes/BookmarkAnchorNode'

/** Lexical marks ancestors of an edited text leaf dirty with false. The root
 * itself may also be written to update its cached text. Skip only a simple
 * body edit, leaving structural edits and bookmark changes to the full walk. */
export function outlineMayHaveChanged({
  dirtyElements,
  dirtyLeaves,
  editorState,
  prevEditorState,
}: UpdateListenerPayload): boolean {
  if (dirtyLeaves.size !== 1) {
    return dirtyLeaves.size > 0 || dirtyElements.size > 0
  }
  const [key] = dirtyLeaves
  const previousSize = prevEditorState.read(() => $getRoot().getChildrenSize())
  return editorState.read(() => {
    if (!$isTextNode($getNodeByKey(key)) || $getRoot().getChildrenSize() !== previousSize) {
      return true
    }
    for (const [elementKey, changed] of dirtyElements) {
      if (elementKey !== 'root' && (changed || $isHeadingNode($getNodeByKey(elementKey)))) {
        return true
      }
    }
    return false
  })
}

/** A heading entry in the outline. `level` is 1..6 (from the `h1`..`h6` tag). */
export type OutlineHeading = { kind: 'heading'; nodeKey: string; level: number; text: string }

/** A bookmark-anchor entry in the outline, in document order. */
export type OutlineBookmark = { kind: 'bookmark'; nodeKey: string; bookmarkId: string }

export type DocumentOutline = {
  /** Headings in document order. */
  headings: OutlineHeading[]
  /** Bookmark anchors in document order. */
  bookmarks: OutlineBookmark[]
}

/**
 * Build the document outline from the current editor state. Call inside
 * `editor.getEditorState().read($buildDocumentOutline)`.
 */
export function $buildDocumentOutline(): DocumentOutline {
  const headings: OutlineHeading[] = []
  const bookmarks: OutlineBookmark[] = []

  const visit = (node: ElementNode): void => {
    for (const child of node.getChildren()) {
      if ($isHeadingNode(child)) {
        const tag = child.getTag()
        const level = Number(tag.slice(1)) || 1
        const text = child.getTextContent().trim()
        if (text.length > 0) {
          headings.push({ kind: 'heading', nodeKey: child.getKey(), level, text })
        }
      } else if ($isBookmarkAnchorNode(child)) {
        bookmarks.push({ kind: 'bookmark', nodeKey: child.getKey(), bookmarkId: child.getBookmarkId() })
      }
      if ($isElementNode(child)) {
        visit(child)
      }
    }
  }

  visit($getRoot())
  return { headings, bookmarks }
}
