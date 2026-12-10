import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { mergeRegister } from '@lexical/utils'
import {
  $createRangeSelection,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $isElementNode,
  $isTextNode,
  $setSelection,
  COMMAND_PRIORITY_NORMAL,
  KEY_MODIFIER_COMMAND,
  LexicalNode,
  TextNode,
} from 'lexical'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from '@/Components/Modal/Modal'
import ModalOverlay from '@/Components/Modal/ModalOverlay'
import i18n from '@/Internationalization/i18n'
import { registerLocalMultiCursor } from './localMultiCursor'

/**
 * MultiCursorPlugin
 *
 * The optional local multi-cursor layer mirrors edits at visual carets. These
 * original occurrence shortcuts remain available when that layer is disabled:
 *
 *  - Cmd/Ctrl+D            "Select next occurrence" — moves the selection to the
 *                          next occurrence of the currently selected text
 *                          (wrapping around to the top). Repeated presses walk
 *                          through every occurrence, mirroring how you'd add
 *                          cursors one-by-one in a real multi-cursor editor.
 *
 *  - Cmd/Ctrl+Shift+L      "Edit all occurrences" — atomically replaces every
 *                          occurrence of the currently selected text with a
 *                          prompted replacement, in a single undoable edit.
 *                          This is the real outcome users want multi-cursor for
 *                          (rename / refactor a token everywhere at once).
 *
 * Both shortcuts are additive: they only act when there is a non-empty text
 * selection and otherwise return `false`, leaving normal typing untouched.
 */

type Occurrence = {
  node: TextNode
  start: number
  end: number
}

type ReplaceRequest = {
  term: string
  count: number
}

/**
 * Returns the editor's text nodes in document order together with a flat,
 * concatenated string of their content plus a map from a global string offset
 * back to the owning text node and local offset. This lets us search across
 * node boundaries the same way a textarea would.
 */
function $collectTextNodesInOrder(): TextNode[] {
  // We walk the tree depth-first to preserve document order.
  const ordered: TextNode[] = []
  const visit = (node: LexicalNode): void => {
    if ($isTextNode(node)) {
      ordered.push(node)
      return
    }
    if ($isElementNode(node)) {
      for (const child of node.getChildren()) {
        visit(child)
      }
    }
  }
  visit($getRoot())
  return ordered
}

/**
 * Finds occurrences of `needle` within a single text node. We intentionally
 * search per-node (not across boundaries) to keep replacements well-defined and
 * to avoid splitting selections across inline formatting runs. This matches the
 * common rename use-case where the token lives inside one text run.
 */
function findOccurrencesInNode(node: TextNode, needle: string): Occurrence[] {
  const occurrences: Occurrence[] = []
  const haystack = node.getTextContent()
  if (needle.length === 0) {
    return occurrences
  }
  let fromIndex = 0
  for (;;) {
    const index = haystack.indexOf(needle, fromIndex)
    if (index === -1) {
      break
    }
    occurrences.push({ node, start: index, end: index + needle.length })
    fromIndex = index + needle.length
  }
  return occurrences
}

function $findAllOccurrences(needle: string): Occurrence[] {
  const result: Occurrence[] = []
  for (const node of $collectTextNodesInOrder()) {
    result.push(...findOccurrencesInNode(node, needle))
  }
  return result
}

/**
 * Returns the trimmed, single-run text of the current selection, or null if the
 * selection is empty, spans multiple nodes, or contains a line break. Limiting
 * to a single text node keeps "what is the search term" unambiguous.
 */
function $getSelectedSearchTerm(): string | null {
  const selection = $getSelection()
  if (!$isRangeSelection(selection) || selection.isCollapsed()) {
    return null
  }
  const text = selection.getTextContent()
  if (text.length === 0 || text.includes('\n')) {
    return null
  }
  return text
}

/**
 * Selects the next occurrence of `term` strictly after the current selection
 * focus, wrapping to the start of the document if none is found ahead.
 */
function $selectNextOccurrence(term: string): boolean {
  const occurrences = $findAllOccurrences(term)
  if (occurrences.length === 0) {
    return false
  }

  const selection = $getSelection()
  let afterNodeKey: string | null = null
  let afterOffset = -1
  if ($isRangeSelection(selection)) {
    const focus = selection.focus
    afterNodeKey = focus.key
    afterOffset = focus.offset
  }

  // Build a positional order so we can find the "next" match after the caret.
  const ordered = $collectTextNodesInOrder()
  const nodeOrder = new Map<string, number>()
  ordered.forEach((node, index) => nodeOrder.set(node.getKey(), index))

  const isAfterCaret = (occ: Occurrence): boolean => {
    if (afterNodeKey === null) {
      return true
    }
    const occOrder = nodeOrder.get(occ.node.getKey()) ?? 0
    const caretOrder = nodeOrder.get(afterNodeKey) ?? 0
    if (occOrder !== caretOrder) {
      return occOrder > caretOrder
    }
    return occ.start >= afterOffset
  }

  const next = occurrences.find(isAfterCaret) ?? occurrences[0]

  const rangeSelection = $createRangeSelection()
  rangeSelection.setTextNodeRange(next.node, next.start, next.node, next.end)
  $setSelection(rangeSelection)
  return true
}

/**
 * Atomically replaces the reviewed occurrences with `replacement`. Returns
 * the number of replacements made. Runs inside the active update so it is a
 * single undoable step.
 */
function $replaceAllOccurrences(matches: Occurrence[], replacement: string): number {
  // Snapshot occurrences first; mutating a node invalidates later offsets, so
  // we apply replacements per-node from the end backwards.
  const byNode = new Map<string, Occurrence[]>()
  for (const occ of matches) {
    const key = occ.node.getKey()
    const list = byNode.get(key)
    if (list) {
      list.push(occ)
    } else {
      byNode.set(key, [occ])
    }
  }

  let count = 0
  for (const [, occurrences] of byNode) {
    // Apply from the end so earlier offsets remain valid.
    occurrences.sort((a, b) => b.start - a.start)
    for (const occ of occurrences) {
      const node = occ.node
      if (!node.isAttached()) {
        continue
      }
      const text = node.getTextContent()
      const updated = text.slice(0, occ.start) + replacement + text.slice(occ.end)
      node.setTextContent(updated)
      count += 1
    }
  }
  return count
}

export default function MultiCursorPlugin({ enabled = false }: { enabled?: boolean } = {}) {
  const [editor] = useLexicalComposerContext()
  const { t } = useTranslation(['editor', 'common'])
  const inputRef = useRef<HTMLInputElement>(null)
  const [request, setRequest] = useState<ReplaceRequest | null>(null)
  const [replacement, setReplacement] = useState('')
  const close = useCallback(() => setRequest(null), [])
  useEffect(() => {
    if (enabled) {
      return registerLocalMultiCursor(editor, (count) =>
        i18n.t(count === 1 ? 'settings:localCursorStatus' : 'settings:localCursorStatusMultiple', { count }),
      )
    }
  }, [editor, enabled])

  useEffect(() => {
    return mergeRegister(
      editor.registerCommand<KeyboardEvent>(
        KEY_MODIFIER_COMMAND,
        (event) => {
          const { code, ctrlKey, metaKey, shiftKey } = event
          const primaryModifier = ctrlKey || metaKey

          if (!primaryModifier || !editor.isEditable()) {
            return false
          }

          // Cmd/Ctrl+D — select next occurrence of the current selection.
          if (code === 'KeyD' && !shiftKey) {
            let handled = false
            editor.update(() => {
              const term = $getSelectedSearchTerm()
              if (term === null) {
                return
              }
              handled = $selectNextOccurrence(term)
            })
            if (handled) {
              event.preventDefault()
              return true
            }
            return false
          }

          // Cmd/Ctrl+Shift+L — edit (replace) all occurrences of the selection.
          if (code === 'KeyL' && shiftKey) {
            const attempt = editor.getEditorState().read(() => {
              const term = $getSelectedSearchTerm()
              return term === null ? null : { term, count: $findAllOccurrences(term).length }
            })
            if (!attempt) {
              return false
            }
            event.preventDefault()

            setRequest(attempt)
            setReplacement(attempt.term)
            return true
          }

          return false
        },
        COMMAND_PRIORITY_NORMAL,
      ),
    )
  }, [editor])

  if (!request) {
    return null
  }

  const submit = () => {
    editor.update(() => {
      if (!editor.isEditable()) {
        close()
        return
      }

      const current = $findAllOccurrences(request.term)
      if (current.length !== request.count) {
        setRequest({ term: request.term, count: current.length })
        return
      }

      $replaceAllOccurrences(current, replacement)
      close()
    })
  }

  const title = t('searchReplaceAll')
  const disabled = request.count === 0
  return (
    <ModalOverlay isOpen close={close} aria-label={title} initialFocus={inputRef} modal>
      <Modal
        title={title}
        close={close}
        actions={[
          { label: t('common:cancel'), type: 'cancel', onClick: close, mobileSlot: 'left' },
          { label: t('searchReplace'), type: 'primary', onClick: submit, mobileSlot: 'right', disabled },
        ]}
      >
        <form
          className="p-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!disabled) {
              submit()
            }
          }}
        >
          <label className="flex flex-col gap-2">
            <span aria-live="polite">
              {t('multiCursorReplaceAllPrompt', { count: request.count, term: request.term })}
            </span>
            <input
              ref={inputRef}
              type="text"
              className="input"
              value={replacement}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => setReplacement(event.currentTarget.value)}
            />
          </label>
        </form>
      </Modal>
    </ModalOverlay>
  )
}
