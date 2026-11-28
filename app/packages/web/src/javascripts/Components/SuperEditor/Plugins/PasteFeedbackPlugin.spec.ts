/** @jest-environment jsdom */
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $addUpdateTag,
  PASTE_TAG,
  COMMAND_PRIORITY_HIGH,
  $isElementNode,
  createEditor,
  PASTE_COMMAND,
  type LexicalNode,
} from 'lexical'
import { registerRichText } from '@lexical/rich-text'
import { $isListItemNode, $isListNode, registerList } from '@lexical/list'
import { BlockEditorNodes } from '../Lexical/Nodes/AllNodes'
import {
  normalizePastedChecklist,
  PASTE_FLASH_MS,
  registerChecklistPaste,
  registerPasteFeedback,
} from './PasteFeedbackPlugin'

describe('pasted checklist conversion and temporary feedback', () => {
  it('highlights only the inserted range when rich paste splits existing text', () => {
    const originalCSS = Object.getOwnPropertyDescriptor(globalThis, 'CSS')
    const originalHighlight = Object.getOwnPropertyDescriptor(globalThis, 'Highlight')
    const highlights = new Map<string, Set<Range>>()
    Object.defineProperty(globalThis, 'CSS', { configurable: true, value: { highlights } })
    Object.defineProperty(globalThis, 'Highlight', {
      configurable: true,
      value: class extends Set<Range> {
        constructor(...ranges: Range[]) {
          super(ranges)
        }
      },
    })
    const element = document.createElement('div')
    document.body.append(element)
    const editor = createEditor({
      namespace: 'rich-paste',
      nodes: BlockEditorNodes,
      onError: (error) => {
        throw error
      },
    })
    editor.setRootElement(element)
    const stopRich = registerRichText(editor)
    const stopFeedback = registerPasteFeedback(editor)
    const pasted = 'Inserted text '.repeat(30)
    const stopInsert = editor.registerCommand(
      PASTE_COMMAND,
      () => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection)) {
          return false
        }
        selection.insertNodes([$createTextNode(pasted).toggleFormat('bold')])
        $addUpdateTag(PASTE_TAG)
        return true
      },
      COMMAND_PRIORITY_HIGH,
    )
    try {
      editor.update(
        () => {
          const text = $createTextNode('BeforeAfter')
          $getRoot().append($createParagraphNode().append(text))
          text.select(6, 6)
        },
        { discrete: true },
      )
      const event = new Event('paste', { cancelable: true })
      Object.defineProperty(event, 'clipboardData', {
        value: { getData: (type: string) => (type === 'text/plain' ? pasted : '') },
      })
      editor.update(
        () => {
          editor.dispatchCommand(PASTE_COMMAND, event as ClipboardEvent)
        },
        { discrete: true },
      )
      expect([...highlights.get('sn-paste-flash')!].map((range) => range.toString()).join('')).toBe(pasted)
      expect(element.textContent).toBe(`Before${pasted}After`)
    } finally {
      stopInsert()
      stopFeedback()
      stopRich()
      editor.setRootElement(null)
      element.remove()
      if (originalCSS) {
        Object.defineProperty(globalThis, 'CSS', originalCSS)
      } else {
        Reflect.deleteProperty(globalThis, 'CSS')
      }
      if (originalHighlight) {
        Object.defineProperty(globalThis, 'Highlight', originalHighlight)
      } else {
        Reflect.deleteProperty(globalThis, 'Highlight')
      }
    }
  })
  it('normalizes recognizable markers without changing prose or ordinary bullets', () => {
    expect(normalizePastedChecklist('Shopping\n☐ Milk\n☑ Bread\n  [X] Bag\nAfter')).toBe(
      'Shopping\n- [ ] Milk\n- [x] Bread\n  - [x] Bag\n\nAfter',
    )
    expect(normalizePastedChecklist('Ordinary prose\n- ordinary bullet\n2026-11-28')).toBeUndefined()
  })
  it('inserts real nested checklists at the caret, preserves surrounding content, and clears the flash without saving styles', () => {
    jest.useFakeTimers()
    const root = document.createElement('div')
    document.body.append(root)
    const editor = createEditor({
      namespace: 'paste-test',
      nodes: BlockEditorNodes,
      onError: (error) => {
        throw error
      },
    })
    editor.setRootElement(root)
    const stopRich = registerRichText(editor),
      stopList = registerList(editor)
    const stopPaste = registerChecklistPaste(editor),
      stopFeedback = registerPasteFeedback(editor)
    editor.update(
      () => {
        const paragraph = $createParagraphNode().append($createTextNode('Before'))
        $getRoot().append(paragraph)
        paragraph.selectEnd()
      },
      { discrete: true },
    )
    const text = 'Shopping\n☐ Milk (£2.50)\n☑ Bread (£1.20)\n  [ ] Bag (0.10)\nAfter'
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: (type: string) => (type === 'text/plain' ? text : '') },
    })
    editor.update(
      () => {
        editor.dispatchCommand(PASTE_COMMAND, event as ClipboardEvent)
      },
      { discrete: true },
    )
    expect(event.defaultPrevented).toBe(true)
    editor.getEditorState().read(() => {
      const rows: Array<[string, boolean | undefined]> = []
      const visit = (node: LexicalNode) => {
        if ($isListItemNode(node) && !$isListNode(node.getFirstChild())) {
          rows.push([node.getTextContent(), node.getChecked()])
        }
        if ($isElementNode(node)) {
          node.getChildren().forEach(visit)
        }
      }
      visit($getRoot())
      expect(rows).toEqual([
        ['Milk (£2.50)', false],
        ['Bread (£1.20)', true],
        ['Bag (0.10)', false],
      ])
      expect($getRoot().getTextContent()).toContain('Before')
      expect($getRoot().getTextContent()).toContain('After')
    })
    expect(root.querySelector('.note-paste-flash')).not.toBeNull()
    const saved = JSON.stringify(editor.getEditorState().toJSON())
    expect(saved).not.toContain('note-paste-flash')
    jest.advanceTimersByTime(PASTE_FLASH_MS)
    expect(root.querySelector('.note-paste-flash')).toBeNull()
    expect(JSON.stringify(editor.getEditorState().toJSON())).toBe(saved)
    stopPaste()
    stopFeedback()
    stopList()
    stopRich()
    editor.setRootElement(null)
    root.remove()
    jest.useRealTimers()
  })
})
