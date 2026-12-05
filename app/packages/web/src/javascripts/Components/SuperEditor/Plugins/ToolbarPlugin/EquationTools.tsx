import {
  $copyNode,
  $createParagraphNode,
  $getNodeByKey,
  $getSelection,
  $isNodeSelection,
  $isParagraphNode,
  $isRangeSelection,
  $isRootNode,
  HISTORY_PUSH_TAG,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
} from 'lexical'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { $selectEquation, EquationPreview } from '../../Lexical/Nodes/EquationView'
import { $createInlineMathNode, $isInlineMathNode, type InlineMathNode } from '../../Lexical/Nodes/InlineMathNode'
import { $createMathNode, $isMathNode, type MathNode } from '../../Lexical/Nodes/MathNode'

type EquationNode = InlineMathNode | MathNode

type SelectedEquation = {
  key: NodeKey
  display: boolean
  canConvert: boolean
}

function $isEquation(node: LexicalNode | null | undefined): node is EquationNode {
  return $isMathNode(node) || $isInlineMathNode(node)
}

function $canConvertEquation(node: EquationNode): boolean {
  const parent = node.getParent()
  return Boolean($isMathNode(node) ? parent : $isParagraphNode(parent) && $isRootNode(parent.getParent()))
}

export function useSelectedEquation(editor: LexicalEditor): SelectedEquation | null {
  const [selection, setSelection] = useState<SelectedEquation | null>(null)
  useEffect(() => {
    const readSelection = () => {
      const next = editor.getEditorState().read(() => {
        const selected = $getSelection()
        const nodes = $isNodeSelection(selected) ? selected.getNodes() : []
        const candidate =
          nodes.length === 1
            ? nodes[0]
            : $isRangeSelection(selected) && selected.isCollapsed()
              ? selected.anchor.getNode()
              : undefined
        return $isEquation(candidate)
          ? { key: candidate.getKey(), display: $isMathNode(candidate), canConvert: $canConvertEquation(candidate) }
          : null
      })
      setSelection((previous) => {
        return previous?.key === next?.key &&
          previous?.display === next?.display &&
          previous?.canConvert === next?.canConvert
          ? previous
          : next
      })
    }
    readSelection()
    return editor.registerUpdateListener(readSelection)
  }, [editor])
  return selection
}

export function readEquation(editor: LexicalEditor, key: NodeKey) {
  return editor.getEditorState().read(() => {
    const node = $getNodeByKey(key)
    return $isEquation(node) ? { source: node.getEquation(), display: $isMathNode(node) } : undefined
  })
}

/** Split a top-level paragraph around an inline equation to preserve its text and formatting. */
export function $convertEquation(key: NodeKey): boolean {
  const node = $getNodeByKey(key)
  if (!$isEquation(node) || !$canConvertEquation(node)) {
    return false
  }

  const source = node.getEquation()
  if ($isMathNode(node)) {
    const inline = $createInlineMathNode(source)
    node.replace($createParagraphNode().append(inline))
    $selectEquation(inline.getKey())
    return true
  }

  const parent = node.getParent()
  if (!$isParagraphNode(parent)) {
    return false
  }
  const display = $createMathNode(source)
  const following = node.getNextSiblings()
  if (!node.getPreviousSibling()) {
    parent.insertBefore(display)
    node.remove()
    if (!parent.getChildrenSize()) {
      parent.remove()
    }
  } else {
    parent.insertAfter(display)
    node.remove()
    if (following.length) {
      display.insertAfter($copyNode(parent).append(...following))
    }
  }
  $selectEquation(display.getKey())
  return true
}

const EQUATION_TEMPLATES = [
  { label: 'equationFraction', code: '\\frac{a}{b}' },
  { label: 'equationPower', code: 'x^{2}' },
  { label: 'equationSubscript', code: 'x_{i}' },
  { label: 'equationRoot', code: '\\sqrt{x}' },
  { label: 'equationSum', code: '\\sum_{i=1}^{n} x_i' },
  { label: 'equationIntegral', code: '\\int_{a}^{b} f(x)\\,dx' },
  { label: 'equationLimit', code: '\\lim_{x \\to 0} f(x)' },
  { label: 'equationGreek', code: '\\alpha + \\beta = \\gamma' },
  { label: 'equationMatrix', code: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}' },
  { label: 'equationCases', code: '\\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}' },
  { label: 'equationAligned', code: '\\begin{aligned} a &= b + c \\\\ d &= e - f \\end{aligned}' },
] as const

export function EquationEditorDialog({
  editor,
  nodeKey,
  original,
  display,
  onClose,
}: {
  editor: LexicalEditor
  nodeKey: NodeKey
  original: string
  display: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('editor')
  const [draft, setDraft] = useState(original)
  const [stale, setStale] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const pendingCaret = useRef<number>(null)
  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [])
  useEffect(() => {
    if (pendingCaret.current === null) {
      return
    }
    inputRef.current?.focus()
    inputRef.current?.setSelectionRange(pendingCaret.current, pendingCaret.current)
    pendingCaret.current = null
  }, [draft])
  const insert = (code: string) => {
    const input = inputRef.current
    if (!input) {
      return
    }
    const { selectionStart, selectionEnd } = input
    setDraft(draft.slice(0, selectionStart) + code + draft.slice(selectionEnd))
    pendingCaret.current = selectionStart + code.length
    input.focus()
  }
  const save = () => {
    if (draft === original) {
      onClose()
      return
    }
    let updated = false
    if (editor.isEditable()) {
      editor.update(
        () => {
          const node = $getNodeByKey(nodeKey)
          if ($isEquation(node) && node.getEquation() === original && $isMathNode(node) === display) {
            node.setEquation(draft)
            $selectEquation(nodeKey)
            updated = true
          }
        },
        { tag: HISTORY_PUSH_TAG, discrete: true },
      )
    }
    if (updated) {
      onClose()
    } else {
      setStale(true)
    }
  }
  const secondary = 'border-border hover:bg-contrast rounded border px-2 py-1 text-sm'
  return (
    <div className="flex w-[min(32rem,calc(100vw-4rem))] min-w-0 flex-col gap-3">
      <div aria-label={t('equationTemplates')} className="flex flex-wrap gap-1" role="group">
        {EQUATION_TEMPLATES.map(({ label, code }) => (
          <button
            type="button"
            key={label}
            className={secondary}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => insert(code)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1 text-sm">
        {t('equationSource')}
        <textarea
          ref={inputRef}
          className="border-border bg-default min-h-28 resize-y rounded border p-2 font-mono"
          dir="ltr"
          spellCheck={false}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              save()
            }
          }}
        />
      </label>
      <section
        aria-label={t('equationPreview')}
        className="border-border max-h-52 overflow-auto rounded border p-3"
        dir="ltr"
      >
        <EquationPreview equation={draft} display={display} delay={120} />
      </section>
      {stale && (
        <p className="text-danger text-sm" role="alert">
          {t('equationChanged')}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondary} onClick={onClose}>
          {t('equationCancel')}
        </button>
        <button
          type="button"
          className="bg-info text-info-contrast hover:bg-info/90 rounded px-3 py-1 text-sm"
          onClick={save}
        >
          {t('equationApply')}
        </button>
      </div>
    </div>
  )
}
