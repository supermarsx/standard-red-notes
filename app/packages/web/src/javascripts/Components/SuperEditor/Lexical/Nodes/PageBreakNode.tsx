import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import {
  $getNodeByKey,
  DecoratorNode,
  EditorConfig,
  LexicalEditor,
  LexicalNode,
  NodeKey,
  SerializedLexicalNode,
} from 'lexical'
import { PAGE_BREAK_CLASS } from '../../Layout/applyPrintLayout'

export const PAGE_BREAK_KINDS = {
  page: 'Page break',
  column: 'Column break',
  'text-wrap': 'Text wrapping break',
  'section-next': 'Section break (next page)',
  'section-column': 'Section break (next column)',
  'section-continuous': 'Section break (continuous)',
  'section-even': 'Section break (even page)',
  'section-odd': 'Section break (odd page)',
} as const
export type PageBreakKind = keyof typeof PAGE_BREAK_KINDS

function PageBreakComponent({
  editor,
  nodeKey,
  kind,
}: {
  editor: LexicalEditor
  nodeKey: NodeKey
  kind: PageBreakKind
}) {
  const editable = useLexicalEditable()
  return (
    <div
      className={`${PAGE_BREAK_CLASS} text-passive-1 my-4 flex items-center gap-3 text-xs font-medium select-none`}
      contentEditable={false}
      data-page-break="true"
      data-break-kind={kind}
    >
      <span className="border-border h-px flex-grow border-t border-dashed" />
      {editable ? (
        <span className="flex shrink-0 items-center gap-2" data-srn-print-exclude="true">
          <select
            aria-label="Break type"
            className="bg-default text-text rounded px-1"
            value={kind}
            onChange={(event) => {
              const value = event.target.value as PageBreakKind
              editor.update(() => {
                const node = $getNodeByKey(nodeKey)
                if ($isPageBreakNode(node)) node.setKind(value)
              })
            }}
          >
            {Object.entries(PAGE_BREAK_KINDS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="hover:text-danger px-1"
            aria-label="Remove break"
            onClick={() => editor.update(() => $getNodeByKey(nodeKey)?.remove())}
          >
            ×
          </button>
        </span>
      ) : (
        <span className="shrink-0">{PAGE_BREAK_KINDS[kind]}</span>
      )}
      <span className="border-border h-px flex-grow border-t border-dashed" />
    </div>
  )
}

export type SerializedPageBreakNode = SerializedLexicalNode & { breakKind?: PageBreakKind }

export class PageBreakNode extends DecoratorNode<React.JSX.Element> {
  __kind: PageBreakKind

  static getType(): string {
    return 'page-break'
  }

  static clone(node: PageBreakNode): PageBreakNode {
    return new PageBreakNode(node.__kind, node.__key)
  }

  constructor(kind: PageBreakKind = 'page', key?: NodeKey) {
    super(key)
    this.__kind = Object.hasOwn(PAGE_BREAK_KINDS, kind) ? kind : 'page'
  }

  static importJSON(serialized: SerializedPageBreakNode): PageBreakNode {
    return $createPageBreakNode(serialized.breakKind)
  }

  exportJSON(): SerializedPageBreakNode {
    const kind = this.getKind()
    return { type: 'page-break', version: 1, ...(kind === 'page' ? {} : { breakKind: kind }) }
  }

  getKind(): PageBreakKind {
    return this.getLatest().__kind
  }

  setKind(kind: PageBreakKind): void {
    if (Object.hasOwn(PAGE_BREAK_KINDS, kind)) {
      this.getWritable().__kind = kind
    }
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div')
    div.style.display = 'contents'
    return div
  }

  updateDOM(): false {
    return false
  }

  getTextContent(): string {
    return '\n'
  }

  isInline(): false {
    return false
  }

  decorate(editor: LexicalEditor, _config: EditorConfig): React.JSX.Element {
    return <PageBreakComponent editor={editor} nodeKey={this.getKey()} kind={this.getKind()} />
  }
}

export function $createPageBreakNode(kind: PageBreakKind = 'page'): PageBreakNode {
  return new PageBreakNode(kind)
}

export function $isPageBreakNode(node: LexicalNode | null | undefined): node is PageBreakNode {
  return node instanceof PageBreakNode
}
