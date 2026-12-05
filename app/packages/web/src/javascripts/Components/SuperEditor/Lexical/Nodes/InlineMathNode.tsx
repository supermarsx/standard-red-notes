import * as React from 'react'
import {
  DecoratorNode,
  DOMConversionMap,
  DOMExportOutput,
  EditorConfig,
  LexicalEditor,
  LexicalNode,
  NodeKey,
  SerializedLexicalNode,
  Spread,
} from 'lexical'
import { EquationView } from './EquationView'

const DEFAULT_INLINE_EQUATION = 'x^2 + y^2 = z^2'

export type SerializedInlineMathNode = Spread<{ equation: string }, SerializedLexicalNode>

export class InlineMathNode extends DecoratorNode<React.JSX.Element> {
  __equation: string

  static getType(): string {
    return 'inline-math'
  }

  static clone(node: InlineMathNode): InlineMathNode {
    return new InlineMathNode(node.__equation, node.__key)
  }

  constructor(equation: string, key?: NodeKey) {
    super(key)
    this.__equation = equation
  }

  static importJSON(serializedNode: SerializedInlineMathNode): InlineMathNode {
    return $createInlineMathNode(serializedNode.equation ?? '')
  }

  exportJSON(): SerializedInlineMathNode {
    return {
      type: 'inline-math',
      version: 1,
      equation: this.__equation,
    }
  }

  static importDOM(): DOMConversionMap {
    return {
      span: (element) => {
        return element.getAttribute('data-lexical-math') === 'true' &&
          element.getAttribute('data-display-mode') === 'false'
          ? {
              conversion: (element) => ({ node: $createInlineMathNode(element.textContent ?? ''), after: () => [] }),
              priority: 3,
            }
          : null
      },
    }
  }
  exportDOM(): DOMExportOutput {
    const element = document.createElement('span')
    element.setAttribute('data-lexical-math', 'true')
    element.setAttribute('data-display-mode', 'false')
    element.textContent = this.__equation
    return { element }
  }

  createDOM(): HTMLElement {
    const span = document.createElement('span')
    span.style.display = 'inline-block'
    return span
  }

  updateDOM(): false {
    return false
  }

  getEquation(): string {
    return this.getLatest().__equation
  }

  setEquation(equation: string): void {
    this.getWritable().__equation = equation
  }

  getTextContent(): string {
    return '$' + this.__equation + '$'
  }

  isInline(): true {
    return true
  }

  decorate(_editor: LexicalEditor, _config: EditorConfig): React.JSX.Element {
    return <EquationView equation={this.__equation} nodeKey={this.getKey()} display={false} />
  }
}

export function $createInlineMathNode(equation = DEFAULT_INLINE_EQUATION): InlineMathNode {
  return new InlineMathNode(equation)
}

export function $isInlineMathNode(node: LexicalNode | null | undefined): node is InlineMathNode {
  return node instanceof InlineMathNode
}
