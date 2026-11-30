/** @jest-environment jsdom */
import { createEmptyHistoryState, registerHistory } from '@lexical/history'
import { registerRichText } from '@lexical/rich-text'
import {
  $createParagraphNode,
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  COLLABORATION_TAG,
  createEditor,
  PASTE_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
  type TextNode,
} from 'lexical'
import { registerLocalMultiCursor } from './localMultiCursor'

let dispose: () => void
const originalPoint = Object.getOwnPropertyDescriptor(document, 'caretRangeFromPoint')
afterEach(() => {
  dispose?.()
  if (originalPoint) Object.defineProperty(document, 'caretRangeFromPoint', originalPoint)
  else Reflect.deleteProperty(document, 'caretRangeFromPoint')
})

function setup(lines: string[], start: number, end = start) {
  const root = document.createElement('div')
  root.contentEditable = 'true'
  document.body.append(root)
  const editor = createEditor({
    onError(error) {
      throw error
    },
  })
  editor.setRootElement(root)
  const rich = registerRichText(editor),
    history = registerHistory(editor, createEmptyHistoryState(), 250)
  const stop = registerLocalMultiCursor(editor)
  const keys: string[] = []
  editor.update(
    () => {
      for (const s of lines) {
        const text = $createTextNode(s)
        $getRoot().append($createParagraphNode().append(text))
        keys.push(text.getKey())
      }
      ;($getNodeByKey(keys[0]) as TextNode).select(start, end)
    },
    { discrete: true },
  )
  Object.defineProperty(document, 'caretRangeFromPoint', {
    configurable: true,
    value: (x: number, y: number) => {
      const dom = document.createRange()
      dom.setStart(root.children[y].querySelector('[data-lexical-text]')!.firstChild!, x)
      dom.collapse(true)
      return dom
    },
  })
  dispose = () => {
    stop()
    history()
    rich()
    editor.setRootElement(null)
    root.remove()
  }
  const click = (line: number, offset: number, button = 0, altKey = button === 0) => {
    const node = root.children[line].querySelector('[data-lexical-text]')!
    for (const type of ['mousedown', 'mouseup'])
      node.dispatchEvent(
        new MouseEvent(type, { button, altKey, clientX: offset, clientY: line, bubbles: true, cancelable: true }),
      )
  }
  const key = (key: string, options: KeyboardEventInit = {}) =>
    root.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }))
  const input = (data: string) =>
    root.dispatchEvent(
      new InputEvent('beforeinput', { inputType: 'insertText', data, bubbles: true, cancelable: true }),
    )
  const text = () =>
    editor.read(() =>
      $getRoot()
        .getChildren()
        .map((n) => n.getTextContent()),
    )
  return { root, editor, keys, click, key, input, text }
}

it('toggles pointer carets and applies repeated insertions, paste, Backspace and Delete in one text run', () => {
  const u = setup(['abcdef'], 1)
  u.click(0, 4)
  expect(u.root.dataset.srnCaretCount).toBe('2')
  u.click(0, 4, 1)
  expect(u.root.dataset.srnCaretCount).toBeUndefined()
  u.click(0, 4, 1)
  u.input('X')
  u.input('Y')
  expect(u.text()).toEqual(['aXYbcdXYef'])
  const paste = new Event('paste', { cancelable: true })
  Object.defineProperty(paste, 'clipboardData', { value: { getData: () => '+', files: [] } })
  u.editor.dispatchCommand(PASTE_COMMAND, paste as ClipboardEvent)
  expect(u.text()).toEqual(['aXY+bcdXY+ef'])
  u.key('Backspace')
  u.key('Delete')
  expect(u.text()).toEqual(['aXYcdXYf'])
  u.key('Escape')
  expect(u.root.dataset.srnCaretCount).toBeUndefined()
})

it('preserves later positions after splitting a shared paragraph, then undoes and redoes one whole edit', () => {
  const u = setup(['abcdef'], 2)
  u.click(0, 4)
  u.key('Enter')
  expect(u.text()).toEqual(['ab', 'cd', 'ef'])
  u.input('X')
  u.input('Y')
  expect(u.text()).toEqual(['ab', 'XYcd', 'XYef'])
  u.editor.dispatchCommand(UNDO_COMMAND, undefined)
  expect(u.text()).toEqual(['ab', 'Xcd', 'Xef'])
  expect(u.root.dataset.srnCaretCount).toBeUndefined()
  u.editor.dispatchCommand(REDO_COMMAND, undefined)
  expect(u.text()).toEqual(['ab', 'XYcd', 'XYef'])
})

it('deletes whole graphemes and clears on a remote edit or readonly transition', () => {
  const family = '👩‍👩‍👧‍👦'
  const u = setup(['a' + family + 'b', 'z' + family + 't'], family.length + 1)
  u.click(1, family.length + 1)
  u.key('Backspace')
  expect(u.text()).toEqual(['ab', 'zt'])
  u.editor.update(
    () => {
      ;($getNodeByKey(u.keys[1]) as TextNode).setTextContent('remote')
    },
    { discrete: true, tag: COLLABORATION_TAG },
  )
  expect(u.root.dataset.srnCaretCount).toBeUndefined()
  u.click(1, 1)
  expect(u.root.dataset.srnCaretCount).toBe('2')
  u.editor.setEditable(false)
  expect(u.root.dataset.srnCaretCount).toBeUndefined()
  u.click(1, 1)
  expect(u.root.dataset.srnCaretCount).toBeUndefined()
})

it('adds matching selections by keyboard and replaces each exactly once, including a pointer inside a match', () => {
  const u = setup(['one one', 'one'], 0, 3)
  u.key('d', { code: 'KeyD', ctrlKey: true })
  expect(u.root.dataset.srnCaretCount).toBe('2')
  u.key('L', { code: 'KeyL', ctrlKey: true, shiftKey: true })
  expect(u.root.dataset.srnCaretCount).toBe('3')
  u.click(0, 1)
  u.input('two')
  expect(u.text()).toEqual(['two two', 'two'])
  expect(u.root.dataset.srnCaretCount).toBe('3')
  u.key('ArrowLeft')
  u.input('!')
  expect(u.text()).toEqual(['tw!o tw!o', 'tw!o'])
  u.click(0, 0, 0, false)
  expect(u.root.dataset.srnCaretCount).toBeUndefined()
})

it('never claims interactive targets or a dragged or modified middle click', () => {
  const u = setup(['text'], 0)
  const link = document.createElement('a')
  link.href = '#here'
  u.root.append(link)
  expect(link.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 1 }))).toBe(true)
  const target = u.editor.getElementByKey(u.keys[0])!
  expect(
    target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 1, shiftKey: true })),
  ).toBe(true)
  target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 1, button: 1 }))
  target.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 20, buttons: 4 }))
  target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: 1, button: 1 }))
  expect(u.root.dataset.srnCaretCount).toBeUndefined()
  expect(
    u.editor.read(() => {
      const s = $getSelection()
      return $isRangeSelection(s) && s.isCollapsed()
    }),
  ).toBe(true)
})

it('uses the browser caret when the primary Lexical selection is still settling after a click', () => {
  const u = setup(['abcdef'], 0)
  const native = document.createRange()
  native.setStart(u.editor.getElementByKey(u.keys[0])!.firstChild!, 2)
  native.collapse(true)
  const selection = document.getSelection()!
  selection.removeAllRanges()
  selection.addRange(native)
  u.click(0, 4, 1)
  u.input('!')
  expect(u.text()).toEqual(['ab!cd!ef'])
})

it('hands visual navigation back to the browser in mixed left-to-right and right-to-left text', () => {
  const u = setup(['mix العربية'], 1)
  u.click(0, 5)
  expect(u.root.dataset.srnCaretCount).toBe('2')
  u.key('ArrowLeft')
  expect(u.root.dataset.srnCaretCount).toBeUndefined()
  expect(u.text()).toEqual(['mix العربية'])
})
