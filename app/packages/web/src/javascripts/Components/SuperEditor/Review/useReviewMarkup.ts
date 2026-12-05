import { useEffect } from 'react'
import type { LexicalEditor, SerializedLexicalNode } from 'lexical'
import { changedTextRange } from '@/Components/RevisionHistoryModal/RevisionDiff'
import { $readReview, $reviewBlocks } from './reviewEditor'
import { locateReviewChange } from './trackedChanges'
import './ReviewMarkup.scss'

type TextBlock = SerializedLexicalNode & { text?: string; children?: TextBlock[] }
const highlightName = 'srn-review-inserted'
const rangesByEditor = new Map<LexicalEditor, Range[]>()

function publishHighlights() {
  if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') {
    return
  }
  const ranges = [...rangesByEditor.values()].flat()
  if (ranges.length) {
    CSS.highlights.set(highlightName, new Highlight(...ranges))
  } else {
    CSS.highlights.delete(highlightName)
  }
}

function blockText(blocks: readonly TextBlock[]): string {
  const read = (node: TextBlock): string => {
    if (node.type === 'text') {
      return node.text ?? ''
    }
    if (node.type === 'linebreak') {
      return '\n'
    }
    return node.children?.map(read).join('') ?? ''
  }
  return blocks.map(read).join('\n')
}

function markupRange(text: string, other: string): [number, number] | undefined {
  if (!text || text === other) {
    return undefined
  }
  return changedTextRange(text, other) ?? [0, text.length]
}

function contentRange(element: HTMLElement, expected: string, start: number, end: number) {
  if (start === end || element.textContent !== expected) {
    return undefined
  }
  const range = document.createRange()
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let node: Node | null
  let length = 0
  let started = false
  while ((node = walker.nextNode())) {
    const next = length + (node.textContent?.length ?? 0)
    if (!started && start <= next) {
      range.setStart(node, start - length)
      started = true
    }
    if (started && end <= next) {
      range.setEnd(node, end - length)
      return range
    }
    length = next
  }
  return undefined
}

/** Decorations are paint only. Never insert redline text into Lexical's editable DOM. */
export function useReviewMarkup(editor: LexicalEditor, enabled: boolean) {
  useEffect(() => {
    if (!enabled) {
      return
    }
    const decorated = new Set<HTMLElement>()
    let timer: ReturnType<typeof setTimeout> | undefined
    const clear = () => {
      for (const element of decorated) {
        delete element.dataset.srnReviewMarkup
        delete element.dataset.srnReviewRemoved
      }
      decorated.clear()
    }
    const render = () => {
      clear()
      const ranges: Range[] = []
      const state = editor.getEditorState()
      state.read(
        () => {
          const pending = $readReview().changes.filter((entry) => entry.status === 'pending')
          if (!pending.length) {
            return
          }
          const blocks = $reviewBlocks()
          for (const change of pending.slice(-150)) {
            const patch = locateReviewChange(blocks, change, 'reverse')
            if (!patch) {
              continue
            }
            const affected = blocks.slice(patch.start, patch.start + Math.max(1, patch.deleteCount))
            if (!affected.length && blocks.length) {
              affected.push(blocks[blocks.length - 1])
            }
            for (const block of affected) {
              const element = editor.getElementByKey(block.key)
              if (!element) {
                continue
              }
              element.dataset.srnReviewMarkup = 'true'
              decorated.add(element)
            }
            const element = affected[0] && editor.getElementByKey(affected[0].key)
            if (!element) {
              continue
            }
            const before = blockText(change.before)
            const after = blockText(change.after)
            const removed = markupRange(before, after)
            if (removed) {
              const excerpt = before
                .slice(...removed)
                .replace(/\s+/g, ' ')
                .trim()
              if (excerpt) {
                element.dataset.srnReviewRemoved = excerpt.length > 200 ? excerpt.slice(0, 199) + '…' : excerpt
              }
            }
            const inserted = markupRange(after, before)
            if (inserted && change.after.length === 1) {
              const range = contentRange(element, after, ...inserted)
              if (range) {
                ranges.push(range)
              }
            }
          }
        },
        { editor },
      )
      rangesByEditor.set(editor, ranges)
      publishHighlights()
    }
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(render, 150)
    }
    const stop = editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
      if (dirtyElements.size || dirtyLeaves.size) {
        schedule()
      }
    })
    const stopRoot = editor.registerRootListener(schedule)
    return () => {
      stop()
      stopRoot()
      clearTimeout(timer)
      clear()
      rangesByEditor.delete(editor)
      publishHighlights()
    }
  }, [editor, enabled])
}
