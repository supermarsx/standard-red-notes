import { $getNodeByKey, $getRoot, $isParagraphNode, $isTextNode, type UpdateListenerPayload } from 'lexical'

/** Editing a text leaf in an unchanged top-level paragraph cannot alter a
 * heading boundary, list subtree or table. Lexical can dirty the root itself to
 * refresh cached text, even when the paragraph is only an indirect ancestor. */
export function isParagraphTextEdit({
  dirtyElements,
  dirtyLeaves,
  editorState,
  prevEditorState,
}: UpdateListenerPayload) {
  if (dirtyLeaves.size !== 1 || dirtyElements.size !== 2) {
    return false
  }
  const [key] = dirtyLeaves
  const previousSize = prevEditorState.read(() => $getRoot().getChildrenSize())
  return editorState.read(() => {
    const text = $getNodeByKey(key)
    const paragraph = $isTextNode(text) ? text.getParent() : null
    const root = $getRoot()
    return (
      $isParagraphNode(paragraph) &&
      paragraph.getParent() === root &&
      dirtyElements.get(paragraph.getKey()) === false &&
      dirtyElements.has(root.getKey()) &&
      root.getChildrenSize() === previousSize
    )
  })
}
