import { useEffect } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import {
  $addUpdateTag,
  $createParagraphNode,
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_HIGH,
  PASTE_COMMAND,
  PASTE_TAG,
  type LexicalEditor,
} from 'lexical'
import { createDOMRange } from '@lexical/selection'
import { mergeRegister } from '@lexical/utils'
import { $convertFromMarkdownString } from '@lexical/markdown'
import { MarkdownTransformers } from '../MarkdownTransformers'

export const PASTE_FLASH_MS = 2400
const HIGHLIGHT = 'sn-paste-flash'

export function normalizePastedChecklist(text: string): string | undefined {
  let matched = false
  let checklistIndent: number | undefined
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      const match = /^(\s*)(?:[-*+•]\s+)?(?:\[([ xX])?\]|([☐☑☒✅□]))\s+(.*)$/.exec(line)
      if (!match) {
        const endsList =
          checklistIndent !== undefined && line.trim() && (line.match(/^\s*/)?.[0].length ?? 0) <= checklistIndent
        if (endsList) {
          checklistIndent = undefined
          return `\n${line}`
        }
        return line
      }
      matched = true
      checklistIndent = match[1].length
      const checked = /x/i.test(match[2] ?? '') || /[☑☒✅]/.test(match[3] ?? '')
      return `${match[1]}- [${checked ? 'x' : ' '}] ${match[4]}`
    })
  return matched ? lines.join('\n') : undefined
}

export function registerChecklistPaste(editor: LexicalEditor): () => void {
  return editor.registerCommand(
    PASTE_COMMAND,
    (event) => {
      if (!editor.isEditable() || !event || !('clipboardData' in event) || !event.clipboardData) {
        return false
      }
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) {
        return false
      }
      let parent = selection.anchor.getNode()
      while (parent.getParent()) {
        if (parent.getType() === 'code') {
          return false
        }
        parent = parent.getParent()!
      }
      const data = event.clipboardData
      // Preserve native Lexical content and real HTML checkbox import, including formatting.
      if (
        data.getData('application/x-lexical-editor') ||
        /(?:type\s*=\s*["']?checkbox|aria-checked)/i.test(data.getData('text/html'))
      ) {
        return false
      }
      const normalized = normalizePastedChecklist(data.getData('text/plain'))
      if (!normalized) {
        return false
      }
      event.preventDefault()
      const container = $createParagraphNode()
      $convertFromMarkdownString(normalized, MarkdownTransformers, container)
      selection.insertNodes(container.getChildren())
      $addUpdateTag(PASTE_TAG)
      return true
    },
    COMMAND_PRIORITY_HIGH,
  )
}

/** Temporary DOM feedback only: no formatting, selection change, document mutation or undo entry. */
export function registerPasteFeedback(editor: LexicalEditor): () => void {
  let pendingLargePaste = false
  let pasteStart: { key: string; offset: number } | undefined
  let expiry: ReturnType<typeof setTimeout> | undefined
  let pendingExpiry: ReturnType<typeof setTimeout> | undefined
  const decorated = new Set<HTMLElement>()
  let highlight: Highlight | undefined
  const clear = () => {
    if (expiry) {
      clearTimeout(expiry)
    }
    for (const element of decorated) {
      element.classList.remove('note-paste-flash')
    }
    decorated.clear()
    if (typeof CSS !== 'undefined' && CSS.highlights?.get(HIGHLIGHT) === highlight) {
      CSS.highlights.delete(HIGHLIGHT)
    }
  }
  const stopCapture = editor.registerCommand(
    PASTE_COMMAND,
    (event) => {
      if (event && 'clipboardData' in event && event.clipboardData) {
        const selection = $getSelection()
        if ($isRangeSelection(selection)) {
          const start = selection.isBackward() ? selection.focus : selection.anchor
          pasteStart = { key: start.key, offset: start.offset }
        }
        const plain = event.clipboardData.getData('text/plain')
        pendingLargePaste =
          plain.length >= 200 ||
          plain.split(/\r?\n/).length >= 3 ||
          Boolean(event.clipboardData.files?.length) ||
          event.clipboardData.getData('text/html').length >= 400
        if (pendingExpiry) {
          clearTimeout(pendingExpiry)
        }
        pendingExpiry = setTimeout(() => {
          pendingLargePaste = false
          pasteStart = undefined
        }, 1000)
      }
      return false
    },
    COMMAND_PRIORITY_CRITICAL,
  )
  const stopUpdate = editor.registerUpdateListener(
    ({ editorState, prevEditorState, dirtyLeaves, dirtyElements, tags }) => {
      if (!pendingLargePaste && !tags.has(PASTE_TAG)) {
        return
      }
      const keys = new Set([...dirtyLeaves, ...dirtyElements.keys()])
      const before = new Map<string, string>()
      prevEditorState.read(() => {
        for (const key of keys) {
          const node = $getNodeByKey(key)
          if (node) {
            before.set(key, node.getTextContent())
          }
        }
      })
      const ranges: Range[] = []
      const elements = new Set<HTMLElement>()
      const blocks = new Set<HTMLElement>()
      let inserted = 0
      editorState.read(() => {
        for (const key of keys) {
          const node = $getNodeByKey(key)
          if (!node) {
            continue
          }
          if ($isTextNode(node)) {
            const old = before.get(key) ?? '',
              text = node.getTextContent()
            let start = 0,
              end = text.length,
              oldEnd = old.length
            while (start < old.length && start < text.length && old[start] === text[start]) {
              start += 1
            }
            while (end > start && oldEnd > start && text[end - 1] === old[oldEnd - 1]) {
              end -= 1
              oldEnd -= 1
            }
            if (end <= start) {
              continue
            }
            inserted += end - start
            const range = createDOMRange(editor, node, start, node, end)
            if (range) {
              ranges.push(range)
            }
            const element = editor.getElementByKey(key)
            if (element) {
              elements.add(element)
            }
          } else if (!before.has(key) && node.getParent()?.getType() === 'root') {
            const element = editor.getElementByKey(key)
            if (element) {
              elements.add(element)
              blocks.add(element)
            }
          }
        }
        const selection = $getSelection()
        const startNode = pasteStart && $getNodeByKey(pasteStart.key)
        if (startNode && pasteStart && $isRangeSelection(selection)) {
          try {
            const range = createDOMRange(
              editor,
              startNode,
              pasteStart.offset,
              selection.focus.getNode(),
              selection.focus.offset,
            )
            if (range && !range.collapsed) {
              ranges.splice(0, ranges.length, range)
            }
          } catch {
            // Replaced/deleted anchors use the changed-node ranges above.
          }
        }
      })
      const large = pendingLargePaste || inserted >= 200 || elements.size >= 3
      pendingLargePaste = false
      pasteStart = undefined
      if (!large || (!ranges.length && !elements.size)) {
        return
      }
      clear()
      const precise = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined'
      if (precise) {
        highlight = new Highlight(...ranges)
        CSS.highlights.set(HIGHLIGHT, highlight)
      }
      for (const element of precise ? blocks : elements) {
        element.classList.add('note-paste-flash')
        decorated.add(element)
      }
      expiry = setTimeout(clear, PASTE_FLASH_MS)
    },
  )
  return () => {
    stopCapture()
    stopUpdate()
    if (pendingExpiry) {
      clearTimeout(pendingExpiry)
    }
    clear()
  }
}

export function PasteFeedbackPlugin() {
  const [editor] = useLexicalComposerContext()
  useEffect(() => mergeRegister(registerChecklistPaste(editor), registerPasteFeedback(editor)), [editor])
  return null
}
