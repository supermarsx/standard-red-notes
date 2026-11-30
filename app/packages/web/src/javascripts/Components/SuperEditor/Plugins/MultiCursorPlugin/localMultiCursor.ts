import { caretFromPoint } from '@lexical/clipboard'
import { createDOMRange } from '@lexical/selection'
import { mergeRegister } from '@lexical/utils'
import {
  $addUpdateTag,
  $createRangeSelection,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  BEFORE_INPUT_COMMAND,
  COLLABORATION_TAG,
  COMMAND_PRIORITY_CRITICAL,
  CONTROLLED_TEXT_INSERTION_COMMAND,
  CUT_COMMAND,
  FORMAT_TEXT_COMMAND,
  HISTORIC_TAG,
  HISTORY_PUSH_TAG,
  KEY_DOWN_COMMAND,
  PASTE_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
  getTextDirection,
  type LexicalEditor,
} from 'lexical'
import {
  $captureRange,
  $editRanges,
  $rangeSelection,
  distinctRanges,
  nextCharacter,
  rangeId,
  sameRange,
  type CursorEdit,
  type CursorRange,
} from './cursorRanges'

const LOCAL_EDIT = 'srn-local-multi-cursor'
const interactive = 'a,button,input,textarea,select,[role="button"],[contenteditable="false"],[data-lexical-decorator]'

/** Secondary cursors live only in this editor instance; the document and collaborative awareness keep their normal shape. */
export function registerLocalMultiCursor(
  editor: LexicalEditor,
  describe = (count: number) => (count > 1 ? `${count} cursors. Escape returns to one cursor.` : 'One cursor.'),
) {
  let ranges: CursorRange[] = []
  let root: HTMLElement | null = null
  let overlay: HTMLDivElement | undefined
  let status: HTMLSpanElement | undefined
  let frame: number | undefined
  let lastMiddle = false
  let down: { x: number; y: number; button: number; range: CursorRange; primary: CursorRange } | undefined
  const set = (next: CursorRange[]) => {
    const count = next.length > 1 ? next.length : 1
    const oldCount = Math.max(1, ranges.length)
    ranges = count > 1 ? next : []
    if (root && count !== oldCount) {
      if (count > 1) {
        root.dataset.srnCaretCount = String(count)
      } else {
        delete root.dataset.srnCaretCount
      }
      if (status) {
        status.textContent = describe(count)
      }
    }
    if (!ranges.length) {
      overlay?.remove()
      overlay = undefined
    } else {
      schedule()
    }
  }
  const clear = () => {
    down = undefined
    set([])
  }
  const paint = () => {
    frame = undefined
    if (!root || !ranges.length) {
      return
    }
    const doc = root.ownerDocument
    if (!overlay) {
      overlay = doc.createElement('div')
      overlay.setAttribute('aria-hidden', 'true')
      Object.assign(overlay.style, {
        position: 'fixed',
        inset: '0',
        pointerEvents: 'none',
        zIndex: '10',
        overflow: 'hidden',
      })
      doc.body.append(overlay)
    }
    const content = doc.createDocumentFragment()
    let { top, bottom, left, right } = root.getBoundingClientRect()
    for (let ancestor = root.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const style = doc.defaultView!.getComputedStyle(ancestor)
      if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
        const rect = ancestor.getBoundingClientRect()
        if (style.overflowX && style.overflowX !== 'visible') {
          left = Math.max(left, rect.left)
          right = Math.min(right, rect.right)
        }
        if (style.overflowY && style.overflowY !== 'visible') {
          top = Math.max(top, rect.top)
          bottom = Math.min(bottom, rect.bottom)
        }
      }
    }
    const color = doc.defaultView!.getComputedStyle(root).color
    const box = (rect: DOMRect, caret: boolean) => {
      const x = Math.max(left, rect.left),
        y = Math.max(top, rect.top)
      const width = Math.min(right, rect.left + (caret ? 2 : rect.width)) - x,
        height = Math.min(bottom, rect.bottom) - y
      if (width <= 0 || height <= 0) {
        return
      }
      const span = doc.createElement('span')
      span.setAttribute(caret ? 'data-srn-local-cursor' : 'data-srn-local-selection', '')
      Object.assign(span.style, {
        position: 'absolute',
        left: x + 'px',
        top: y + 'px',
        width: width + 'px',
        height: height + 'px',
        background: color,
        opacity: caret ? '1' : '0.22',
      })
      content.append(span)
    }
    editor.getEditorState().read(() => {
      for (const span of ranges.slice(1)) {
        const selection = $rangeSelection(span)
        if (!selection) {
          continue
        }
        const { anchor, focus } = selection
        const range = createDOMRange(editor, anchor.getNode(), anchor.offset, focus.getNode(), focus.offset)
        if (!range?.getBoundingClientRect) {
          continue
        }
        if (!selection.isCollapsed()) {
          for (const rect of Array.from(range.getClientRects())) {
            box(rect, false)
          }
          range.collapse(false)
        }
        const rect = range.getBoundingClientRect()
        if (rect.height > 0) {
          box(rect, true)
        } else {
          const el = editor.getElementByKey(focus.key)
          if (el) {
            const fallback = el.getBoundingClientRect()
            box(
              new DOMRect(
                fallback.left,
                fallback.top,
                0,
                Math.min(
                  fallback.height,
                  parseFloat(doc.defaultView!.getComputedStyle(el).lineHeight) || fallback.height,
                ),
              ),
              true,
            )
          }
        }
      }
    })
    overlay.replaceChildren(content)
  }
  function schedule() {
    if (ranges.length && frame === undefined) {
      frame = root?.ownerDocument.defaultView?.requestAnimationFrame(paint)
    }
  }

  const $primary = () => {
    const selection = $getSelection()
    return $isRangeSelection(selection) ? $captureRange(selection) : null
  }
  const $perform = (edit: CursorEdit) => {
    if (!ranges.length) {
      return false
    }
    const primary = $primary()
    if (!editor.isEditable() || editor.isComposing() || !primary || !sameRange(primary, ranges[0])) {
      clear()
      return false
    }
    const result = $editRanges(ranges, edit)
    if (!result?.length) {
      clear()
      return false
    }
    $setSelection($rangeSelection(result[0]))
    $addUpdateTag(LOCAL_EDIT)
    $addUpdateTag(HISTORY_PUSH_TAG)
    set(result)
    return true
  }
  const $input = (event: InputEvent) => {
    if (!ranges.length) {
      return false
    }
    if (event.isComposing || !event.cancelable) {
      clear()
      return false
    }
    let edit: CursorEdit
    switch (event.inputType) {
      case 'insertText':
        if (!event.data) {
          return false
        }
        edit = { kind: 'type', text: event.data }
        break
      case 'deleteContentBackward':
        edit = { kind: 'back' }
        break
      case 'deleteContentForward':
        edit = { kind: 'delete' }
        break
      case 'insertParagraph':
        edit = { kind: 'enter' }
        break
      case 'insertLineBreak':
        edit = { kind: 'break' }
        break
      default:
        clear()
        return false
    }
    if (!$perform(edit)) {
      return false
    }
    event.preventDefault()
    return true
  }
  const beforeInput = (event: InputEvent) => {
    if (!ranges.length || !owns(event.target)) {
      return
    }
    editor.update(
      () => {
        if ($input(event)) {
          event.stopImmediatePropagation()
        }
      },
      { discrete: true },
    )
  }
  const owns = (target: EventTarget | null) => {
    const element = target instanceof Element ? target : null
    return !!element && element.closest('[data-lexical-editor]') === root && !element.closest(interactive)
  }
  const $captureDOMRange = (dom: Range) => {
    const selection = $createRangeSelection()
    selection.applyDOMRange(dom)
    const node = selection.anchor.getNode()
    if ($isTextNode(node)) {
      selection.format = node.getFormat()
      selection.style = node.getStyle()
    }
    return $captureRange(selection)
  }
  const press = (event: MouseEvent) => {
    lastMiddle = false
    down = undefined
    if (!root || !owns(event.target) || !editor.isEditable() || editor.isComposing() || event.defaultPrevented) {
      return
    }
    const alt = event.button === 0 && event.altKey,
      middle = event.button === 1 && !event.altKey
    if (
      (!alt && !middle) ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      (event.buttons && event.buttons !== (alt ? 1 : 4))
    ) {
      if (event.button === 0) {
        clear()
      }
      return
    }
    const point = caretFromPoint(event.clientX, event.clientY, root)
    if (
      !point ||
      !root.contains(point.node) ||
      !owns(point.node.nodeType === 1 ? point.node : point.node.parentElement)
    ) {
      return
    }
    const dom = root.ownerDocument.createRange()
    dom.setStart(point.node, point.offset)
    dom.collapse(true)
    const nativeSelection = root.ownerDocument.getSelection()
    const nativePrimary = nativeSelection?.rangeCount ? nativeSelection.getRangeAt(0) : undefined
    if (nativePrimary && (!root.contains(nativePrimary.startContainer) || !root.contains(nativePrimary.endContainer))) {
      return
    }
    editor.read(() => {
      let primary = $primary()
      const clickedPrimary = nativePrimary && $captureDOMRange(nativePrimary)
      if (clickedPrimary && (!primary || !sameRange(primary, clickedPrimary))) {
        primary = clickedPrimary
      }
      if (!primary) {
        return
      }
      const range = $captureDOMRange(dom)
      if (!range) {
        return
      }
      down = { x: event.clientX, y: event.clientY, button: event.button, range, primary }
      event.preventDefault()
    })
  }
  const release = (event: MouseEvent) => {
    const gesture = down
    down = undefined
    if (
      !gesture ||
      !owns(event.target) ||
      !editor.isEditable() ||
      event.button !== gesture.button ||
      Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 4
    ) {
      return
    }
    if (!ranges.length) {
      // Native selectionchange can arrive after a quick ordinary click followed by Alt/middle click.
      const stale = editor.read(() => {
        const current = $primary()
        return !current || !sameRange(current, gesture.primary)
      })
      if (stale) {
        editor.update(() => $setSelection($rangeSelection(gesture.primary)), { discrete: true })
      }
    }
    const next = ranges.length ? [...ranges] : [gesture.primary]
    const match = next.findIndex((range) => sameRange(range, gesture.range))
    if (match > 0) {
      next.splice(match, 1)
    } else if (match < 0) {
      next.push(gesture.range)
    }
    set(next)
    event.preventDefault()
    lastMiddle = event.button === 1
  }
  const move = (event: MouseEvent) => {
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) {
      down = undefined
    }
  }
  const aux = (event: MouseEvent) => {
    if (lastMiddle && event.button === 1 && owns(event.target)) {
      event.preventDefault()
    }
    lastMiddle = false
  }
  const $occurrences = (all: boolean) => {
    const selection = $getSelection()
    const primary = $primary()
    if (
      !$isRangeSelection(selection) ||
      !primary ||
      selection.isCollapsed() ||
      selection.anchor.key !== selection.focus.key ||
      !editor.isEditable()
    ) {
      return false
    }
    const term = selection.getTextContent()
    if (!term || term.includes('\n')) {
      return false
    }
    const found: CursorRange[] = []
    for (const node of $getRoot().getAllTextNodes()) {
      const text = node.getTextContent()
      const first = text.indexOf(term)
      if (first < 0) {
        continue
      }
      const match = $createRangeSelection()
      match.setTextNodeRange(node, 0, node, 0)
      match.format = node.getFormat()
      match.style = node.getStyle()
      const base = $captureRange(match)
      if (!base) {
        continue
      }
      for (let i = first; i >= 0; i = text.indexOf(term, i + term.length)) {
        found.push({ ...base, start: base.start + i, end: base.start + i + term.length })
      }
    }
    const next = ranges.length ? [...ranges] : [primary]
    const selected = new Set(next.map(rangeId))
    const last = found.findIndex((range) => sameRange(range, next[next.length - 1]))
    for (const match of [...found.slice(last + 1), ...found.slice(0, last + 1)]) {
      if (!selected.has(rangeId(match))) {
        next.push(match)
        selected.add(rangeId(match))
        if (!all) {
          break
        }
      }
    }
    set(next)
    return true
  }
  const $key = (event: KeyboardEvent) => {
    if (!editor.isEditable() || event.isComposing || editor.isComposing()) {
      clear()
      return false
    }
    const command = event.ctrlKey || event.metaKey
    if (
      command &&
      !event.altKey &&
      ((event.code === 'KeyD' && !event.shiftKey) || (event.code === 'KeyL' && event.shiftKey)) &&
      $occurrences(event.shiftKey)
    ) {
      event.preventDefault()
      return true
    }
    if (!ranges.length) {
      return false
    }
    const key = event.key
    if (key === 'Escape') {
      clear()
      event.preventDefault()
      return true
    }
    if (['Alt', 'Meta', 'Control', 'Shift'].includes(key) || (command && key.toLowerCase() === 'v')) {
      return false
    }
    if (!command && !event.altKey && (key === 'Backspace' || key === 'Delete' || key === 'Enter')) {
      const ok = $perform({
        kind: key === 'Enter' ? (event.shiftKey ? 'break' : 'enter') : key === 'Backspace' ? 'back' : 'delete',
      })
      if (ok) {
        event.preventDefault()
      }
      return ok
    }
    if (!command && !event.altKey && !event.shiftKey && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) {
      const texts = new Map<string, string>()
      for (const range of ranges) {
        if (texts.has(range.block)) {
          continue
        }
        const block = $getNodeByKey(range.block)
        const text = block?.getTextContent() ?? ''
        // Visual positions in bidirectional text are determined by the browser's line layout.
        if (
          ($isElementNode(block) && block.getDirection() === 'rtl') ||
          /[\u202a-\u202e\u2066-\u2069]/u.test(text) ||
          Array.from(text).some((char) => char.charCodeAt(0) > 127 && getTextDirection(char) === 'rtl')
        ) {
          clear()
          return false
        }
        texts.set(range.block, text)
      }
      const next = ranges.map((range) => {
        const text = texts.get(range.block)!
        let offset = key === 'Home' ? 0 : key === 'End' ? text.length : key === 'ArrowLeft' ? range.start : range.end
        if (range.start === range.end && key.startsWith('Arrow')) {
          offset = nextCharacter(text, offset, key === 'ArrowLeft')
        }
        return { ...range, start: offset, end: offset }
      })
      $setSelection($rangeSelection(next[0]))
      set(distinctRanges(next))
      $addUpdateTag(LOCAL_EDIT)
      event.preventDefault()
      return true
    }
    if (
      command ||
      event.altKey ||
      key.startsWith('Arrow') ||
      ['Tab', 'PageDown', 'PageUp', 'Home', 'End'].includes(key)
    ) {
      clear()
    }
    return false
  }
  const stopRoot = editor.registerRootListener((next, previous) => {
    clear()
    if (frame !== undefined) {
      previous?.ownerDocument.defaultView?.cancelAnimationFrame(frame)
    }
    frame = undefined
    status?.remove()
    status = undefined
    const events = {
      mousedown: press,
      mouseup: release,
      mousemove: move,
      auxclick: aux,
      dragstart: clear,
      blur: clear,
      compositionstart: clear,
      beforeinput: beforeInput,
    }
    for (const [name, handler] of Object.entries(events)) {
      previous?.removeEventListener(name, handler as EventListener, true)
      next?.addEventListener(name, handler as EventListener, true)
    }
    previous?.ownerDocument.removeEventListener('scroll', schedule, true)
    previous?.ownerDocument.defaultView?.removeEventListener('resize', schedule)
    root = next
    if (!next) {
      return
    }
    next.ownerDocument.addEventListener('scroll', schedule, true)
    next.ownerDocument.defaultView?.addEventListener('resize', schedule)
    status = next.ownerDocument.createElement('span')
    status.className = 'sr-only'
    status.setAttribute('role', 'status')
    status.setAttribute('aria-live', 'polite')
    next.after(status)
  })
  const abandon = () => {
    clear()
    return false
  }
  return mergeRegister(
    stopRoot,
    () => {
      clear()
      status?.remove()
    },
    editor.registerEditableListener((editable) => {
      if (!editable) {
        clear()
      }
    }),
    editor.registerUpdateListener(({ dirtyElements, dirtyLeaves, tags, editorState }) => {
      if (!ranges.length) {
        return
      }
      if (
        tags.has(COLLABORATION_TAG) ||
        tags.has(HISTORIC_TAG) ||
        (!tags.has(LOCAL_EDIT) && (dirtyElements.size || dirtyLeaves.size))
      ) {
        clear()
        return
      }
      editorState.read(() => {
        const primary = $primary()
        if (!primary || !sameRange(primary, ranges[0])) {
          clear()
        } else {
          schedule()
        }
      })
    }),
    editor.registerCommand(KEY_DOWN_COMMAND, $key, COMMAND_PRIORITY_CRITICAL),
    editor.registerCommand(BEFORE_INPUT_COMMAND, $input, COMMAND_PRIORITY_CRITICAL),
    editor.registerCommand(
      CONTROLLED_TEXT_INSERTION_COMMAND,
      (value) => (typeof value === 'string' ? $perform({ kind: 'type', text: value }) : $input(value)),
      COMMAND_PRIORITY_CRITICAL,
    ),
    editor.registerCommand(
      PASTE_COMMAND,
      (event) => {
        if (!ranges.length) {
          return false
        }
        const data = event && 'clipboardData' in event && event.clipboardData
        const text = data && data.getData('text/plain')
        if (!data || data.files?.length || !text) {
          return abandon()
        }
        if (!$perform({ kind: 'paste', text })) {
          return false
        }
        event.preventDefault()
        return true
      },
      COMMAND_PRIORITY_CRITICAL,
    ),
    editor.registerCommand(UNDO_COMMAND, abandon, COMMAND_PRIORITY_CRITICAL),
    editor.registerCommand(REDO_COMMAND, abandon, COMMAND_PRIORITY_CRITICAL),
    editor.registerCommand(FORMAT_TEXT_COMMAND, abandon, COMMAND_PRIORITY_CRITICAL),
    editor.registerCommand(CUT_COMMAND, abandon, COMMAND_PRIORITY_CRITICAL),
  )
}
