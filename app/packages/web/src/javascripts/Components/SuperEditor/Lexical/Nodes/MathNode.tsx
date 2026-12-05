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

const DEFAULT_EQUATION = '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}'

export type SerializedMathNode = Spread<{ equation: string }, SerializedLexicalNode>

export class MathNode extends DecoratorNode<React.JSX.Element> {
  __equation: string

  static getType(): string {
    return 'math'
  }

  static clone(node: MathNode): MathNode {
    return new MathNode(node.__equation, node.__key)
  }

  constructor(equation: string, key?: NodeKey) {
    super(key)
    this.__equation = equation
  }

  static importJSON(serializedNode: SerializedMathNode): MathNode {
    return $createMathNode(serializedNode.equation ?? '')
  }

  exportJSON(): SerializedMathNode {
    return {
      type: 'math',
      version: 1,
      equation: this.__equation,
    }
  }

  static importDOM(): DOMConversionMap {
    return {
      div: (element) => {
        return element.getAttribute('data-lexical-math') === 'true' &&
          element.getAttribute('data-display-mode') === 'true'
          ? {
              conversion: (element) => ({ node: $createMathNode(element.textContent ?? ''), after: () => [] }),
              priority: 3,
            }
          : null
      },
    }
  }
  exportDOM(): DOMExportOutput {
    const element = document.createElement('div')
    element.setAttribute('data-lexical-math', 'true')
    element.setAttribute('data-display-mode', 'true')
    element.textContent = this.__equation
    return { element }
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div')
    div.style.display = 'contents'
    return div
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
    return '$$\n' + this.__equation + '\n$$'
  }

  isInline(): false {
    return false
  }

  decorate(_editor: LexicalEditor, _config: EditorConfig): React.JSX.Element {
    return <EquationView equation={this.__equation} nodeKey={this.getKey()} display />
  }
}

export function $createMathNode(equation = DEFAULT_EQUATION): MathNode {
  return new MathNode(equation)
}

export function $isMathNode(node: LexicalNode | null | undefined): node is MathNode {
  return node instanceof MathNode
}
