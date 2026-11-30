import { useEffect, useState } from 'react'
import { $getNodeByKey, $getRoot, type LexicalEditor, type NodeKey } from 'lexical'
import { $isPageBreakNode, PAGE_BREAK_KINDS, type PageBreakKind } from '../Lexical/Nodes/PageBreakNode'

type Break = { key: NodeKey; kind: PageBreakKind }

function readBreaks(editor: LexicalEditor): Break[] {
  return editor.getEditorState().read(() =>
    $getRoot()
      .getChildren()
      .filter($isPageBreakNode)
      .map((node) => ({ key: node.getKey(), kind: node.getKind() })),
  )
}

export function ManagePageBreaks({ editor }: { editor: LexicalEditor }) {
  const [breaks, setBreaks] = useState(() => readBreaks(editor))

  useEffect(() => editor.registerUpdateListener(() => setBreaks(readBreaks(editor))), [editor])

  function updateBreak(key: NodeKey, kind?: PageBreakKind) {
    if (!editor.isEditable()) {
      return
    }
    editor.update(() => {
      const node = $getNodeByKey(key)
      if ($isPageBreakNode(node)) {
        if (kind) {
          node.setKind(kind)
        } else {
          node.remove()
        }
      }
    })
  }

  if (breaks.length === 0) {
    return <p className="text-passive-1 p-2 text-sm">This note has no breaks.</p>
  }

  return (
    <ol className="max-h-[50vh] space-y-2 overflow-auto p-1">
      {breaks.map(({ key, kind }, index) => (
        <li key={key} className="border-border flex flex-wrap items-center justify-between gap-2 rounded border p-2">
          <label className="flex flex-wrap items-center gap-2 text-sm">
            Break {index + 1}
            <select
              value={kind}
              onChange={(event) => updateBreak(key, event.currentTarget.value as PageBreakKind)}
              className="border-border bg-default text-text rounded border px-2 py-1"
            >
              {Object.entries(PAGE_BREAK_KINDS).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-label={`Remove break ${index + 1}`}
            className="text-danger hover:bg-danger-faded rounded px-2 py-1 text-sm"
            onClick={() => updateBreak(key)}
          >
            Remove
          </button>
        </li>
      ))}
    </ol>
  )
}
