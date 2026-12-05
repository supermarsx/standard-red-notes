import type { MultilineElementTransformer, TextMatchTransformer } from '@lexical/markdown'
import { $createInlineMathNode, $isInlineMathNode, InlineMathNode } from './Lexical/Nodes/InlineMathNode'
import { $createMathNode, $isMathNode, MathNode } from './Lexical/Nodes/MathNode'

function displayEquation(start: RegExp, end: RegExp): MultilineElementTransformer {
  return {
    dependencies: [MathNode],
    type: 'multiline-element',
    regExpStart: start,
    regExpEnd: end,
    export: (node) => ($isMathNode(node) ? node.getTextContent() : null),
    replace: (root, _children, _start, _end, lines, isImport) => {
      if (!isImport || !lines) {
        return false
      }
      const source = lines.join('\n').trim()
      if (!source) {
        return false
      }
      root.append($createMathNode(source))
    },
  }
}

export const DOLLAR_DISPLAY_EQUATION = displayEquation(/^[ \t]*\$\$(?!\$)/, /(?:^[ \t]*)?\$\$[ \t]*$/)
export const BRACKET_DISPLAY_EQUATION = displayEquation(/^[ \t]*\\\[/, /\\\][ \t]*$/)

const inlineSource = /(?<![\\$])\$(?![\s$])((?:\\.|[^\\$\r\n])*?(?<!\s))\$(?![\d$])|(?<!\\)\\\(([^\r\n]+?)\\\)/

export const INLINE_EQUATION: TextMatchTransformer = {
  dependencies: [InlineMathNode],
  type: 'text-match',
  importRegExp: inlineSource,
  regExp: new RegExp('(?:' + inlineSource.source + ')$'),
  trigger: '$',
  export: (node) => ($isInlineMathNode(node) ? node.getTextContent() : null),
  replace: (node, match) => {
    const source = match[1] ?? match[2]?.trim()
    if (source) {
      node.replace($createInlineMathNode(source))
    }
  },
}
