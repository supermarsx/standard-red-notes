import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import { useTranslation } from 'react-i18next'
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
import { normalizeSectionLayout, sectionGeometryForPrint, type SectionLayout } from '../../Layout/sectionLayout'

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

export function isSectionBreak(kind: PageBreakKind): boolean {
  return kind.startsWith('section-')
}

function PageBreakComponent({
  editor,
  nodeKey,
  kind,
  sectionLayout,
}: {
  editor: LexicalEditor
  nodeKey: NodeKey
  kind: PageBreakKind
  sectionLayout?: SectionLayout
}) {
  const editable = useLexicalEditable()
  const { t } = useTranslation('editor')
  return (
    <div
      className={`${PAGE_BREAK_CLASS} text-passive-1 my-4 flex items-center gap-3 text-xs font-medium select-none`}
      contentEditable={false}
      data-page-break="true"
      data-break-kind={kind}
      data-srn-section-print={sectionLayout ? JSON.stringify(sectionGeometryForPrint(sectionLayout)) : undefined}
    >
      <span className="border-border h-px flex-grow border-t border-dashed" />
      {editable ? (
        <span className="flex shrink-0 items-center gap-2" data-srn-print-exclude="true">
          <select
            aria-label={t('layoutBreakType', { defaultValue: 'Break type' })}
            className="bg-default text-text rounded px-1"
            value={kind}
            onChange={(event) => {
              const value = event.target.value as PageBreakKind
              editor.update(() => {
                const node = $getNodeByKey(nodeKey)
                if ($isPageBreakNode(node)) {
                  node.setKind(value)
                }
              })
            }}
          >
            {Object.entries(PAGE_BREAK_KINDS).map(([id, label]) => (
              <option key={id} value={id}>
                {t(`layoutBreak_${id}`, { defaultValue: label })}
              </option>
            ))}
          </select>
          {sectionLayout && <span className="text-passive-1">{t('sectionLayoutCustom')}</span>}
          <button
            type="button"
            className="hover:text-danger px-1"
            aria-label={t('layoutRemoveBreak', { defaultValue: 'Remove break' })}
            onClick={() => editor.update(() => $getNodeByKey(nodeKey)?.remove())}
          >
            ×
          </button>
        </span>
      ) : (
        <span className="shrink-0">{t(`layoutBreak_${kind}`, { defaultValue: PAGE_BREAK_KINDS[kind] })}</span>
      )}
      <span className="border-border h-px flex-grow border-t border-dashed" />
    </div>
  )
}

export type SerializedPageBreakNode = SerializedLexicalNode & {
  breakKind?: PageBreakKind
  sectionLayout?: SectionLayout
}

export class PageBreakNode extends DecoratorNode<React.JSX.Element> {
  __kind: PageBreakKind
  __sectionLayout: SectionLayout | undefined

  static getType(): string {
    return 'page-break'
  }

  static clone(node: PageBreakNode): PageBreakNode {
    return new PageBreakNode(node.__kind, node.__key, node.__sectionLayout)
  }

  constructor(kind: PageBreakKind = 'page', key?: NodeKey, sectionLayout?: SectionLayout) {
    super(key)
    this.__kind = Object.hasOwn(PAGE_BREAK_KINDS, kind) ? kind : 'page'
    this.__sectionLayout = sectionLayout
  }

  static importJSON(serialized: SerializedPageBreakNode): PageBreakNode {
    return $createPageBreakNode(serialized.breakKind).setSectionLayout(serialized.sectionLayout)
  }

  exportJSON(): SerializedPageBreakNode {
    const kind = this.getKind()
    const sectionLayout = this.getSectionLayout()
    return {
      type: 'page-break',
      version: 1,
      ...(kind === 'page' ? {} : { breakKind: kind }),
      ...(sectionLayout ? { sectionLayout } : {}),
    }
  }

  getKind(): PageBreakKind {
    return this.getLatest().__kind
  }

  setKind(kind: PageBreakKind): void {
    if (Object.hasOwn(PAGE_BREAK_KINDS, kind)) {
      const writable = this.getWritable()
      writable.__kind = kind
      if (!isSectionBreak(kind)) {
        writable.__sectionLayout = undefined
      }
    }
  }

  getSectionLayout(): SectionLayout | undefined {
    const node = this.getLatest()
    return isSectionBreak(node.__kind) ? node.__sectionLayout : undefined
  }

  setSectionLayout(layout: SectionLayout | undefined): this {
    const writable = this.getWritable()
    if (isSectionBreak(writable.__kind)) {
      writable.__sectionLayout = normalizeSectionLayout(layout)
    }
    return writable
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
    return (
      <PageBreakComponent
        editor={editor}
        nodeKey={this.getKey()}
        kind={this.getKind()}
        sectionLayout={this.getSectionLayout()}
      />
    )
  }
}

export function $createPageBreakNode(kind: PageBreakKind = 'page'): PageBreakNode {
  return new PageBreakNode(kind)
}

export function $isPageBreakNode(node: LexicalNode | null | undefined): node is PageBreakNode {
  return node instanceof PageBreakNode
}
