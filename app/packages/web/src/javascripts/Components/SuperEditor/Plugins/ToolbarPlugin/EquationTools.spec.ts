/** @jest-environment jsdom */
import { createHeadlessEditor } from '@lexical/headless'
import { $generateNodesFromDOM } from '@lexical/html'
import { $convertFromMarkdownString, $convertToMarkdownString, TRANSFORMERS } from '@lexical/markdown'
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isNodeSelection,
  $isParagraphNode,
} from 'lexical'
import { CodeNode } from '@lexical/code'
import { InlineMathNode, $createInlineMathNode, $isInlineMathNode } from '../../Lexical/Nodes/InlineMathNode'
import { MathNode, $isMathNode } from '../../Lexical/Nodes/MathNode'
import { BRACKET_DISPLAY_EQUATION, DOLLAR_DISPLAY_EQUATION, INLINE_EQUATION } from '../../MarkdownEquationTransformers'
import { $convertEquation } from './EquationTools'

const transformers = [DOLLAR_DISPLAY_EQUATION, BRACKET_DISPLAY_EQUATION, INLINE_EQUATION, ...TRANSFORMERS]

function run(update: (editor: ReturnType<typeof createHeadlessEditor>) => void) {
  const editor = createHeadlessEditor({
    namespace: 'EquationToolsTest',
    nodes: [MathNode, InlineMathNode, CodeNode],
    onError: (error) => {
      throw error
    },
  })

  editor.update(() => update(editor), { discrete: true })
  return editor
}

it('converts an inline equation while preserving both sides of the paragraph and the selected equation', () => {
  run(() => {
    const before = $createTextNode('before').toggleFormat('bold')
    const after = $createTextNode('after').toggleFormat('italic')
    const inline = $createInlineMathNode('\\sqrt{x}')
    $getRoot().append($createParagraphNode().setFormat('right').append(before, inline, after))

    expect($convertEquation(inline.getKey())).toBe(true)
    const [first, display, last] = $getRoot().getChildren()
    expect(first.getTextContent()).toBe('before')
    expect(last.getTextContent()).toBe('after')
    expect(before.hasFormat('bold')).toBe(true)
    expect(after.hasFormat('italic')).toBe(true)
    expect($isParagraphNode(last) && last.getFormatType()).toBe('right')
    expect($isMathNode(display) && display.getEquation()).toBe('\\sqrt{x}')
    expect($isNodeSelection($getSelection()) && $getSelection()?.getNodes()).toEqual([display])

    expect($convertEquation(display.getKey())).toBe(true)
    const paragraph = $getRoot().getChildren()[1]
    const converted = $isParagraphNode(paragraph) ? paragraph.getFirstChild() : null
    expect($isInlineMathNode(converted) && converted.getEquation()).toBe('\\sqrt{x}')
  })
})

it('imports and exports inline and multiline Markdown equations while leaving code and currency alone', () => {
  // Preserve the two TeX backslashes in the matrix row separator.
  const markdown =
    'Inline $x^2$ and \\(\\alpha\\), price $10 with code ' +
    '\u0060$x$\u0060.\n\n$$\n\\begin{matrix}\na & b \\\\\nc & d\n\\end{matrix}\n$$\n\n\\[y=2\\]'
  const editor = run(() => $convertFromMarkdownString(markdown, transformers, undefined, true))
  editor.getEditorState().read(() => {
    const root = $getRoot()
    const paragraph = root.getFirstChild()
    const inline = $isParagraphNode(paragraph) ? paragraph.getChildren().filter($isInlineMathNode) : []
    expect(inline.map((node) => node.getEquation())).toEqual(['x^2', '\\alpha'])
    expect(paragraph?.getTextContent()).toContain('price $10')
    expect(paragraph?.getTextContent()).toContain('with code $x$')
    const block = root.getChildren().filter($isMathNode)
    expect(block).toHaveLength(2)
    expect(block[0].getEquation()).toContain('a & b \\\\\nc & d')
    expect(block[1].getEquation()).toBe('y=2')
    expect($convertToMarkdownString(transformers)).toContain('Inline $x^2$ and $\\alpha$')
    expect($convertToMarkdownString(transformers)).toContain('$$\ny=2\n$$')
  })
})

it('recovers exported HTML math nodes without appending raw source as extra content', () => {
  const editor = run((editorForImport) => {
    const doc = new DOMParser().parseFromString(
      '<p>Amount <span data-lexical-math="true" data-display-mode="false">x &lt; 1</span></p>' +
        '<div data-lexical-math="true" data-display-mode="true">x &gt; 0</div>',
      'text/html',
    )
    const nodes = $generateNodesFromDOM(editorForImport, doc)
    $getRoot().append(...nodes)
  })
  editor.getEditorState().read(() => {
    const [paragraph, display] = $getRoot().getChildren()
    const inline = $isParagraphNode(paragraph) ? paragraph.getLastChild() : null
    expect($isInlineMathNode(inline) && inline.getEquation()).toBe('x < 1')
    expect($isMathNode(display) && display.getEquation()).toBe('x > 0')
    expect($getRoot().getChildren()).toHaveLength(2)
  })
})
