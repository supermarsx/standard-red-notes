/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */
import { $createListNode, $isListItemNode, $isListNode } from '@lexical/list'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { eventFiles } from '@lexical/rich-text'
import { $findMatchingParent, mergeRegister } from '@lexical/utils'
import {
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isNodeSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_LOW,
  DRAGOVER_COMMAND,
  DRAGEND_COMMAND,
  DROP_COMMAND,
  LexicalEditor,
  LexicalNode,
} from 'lexical'
import { DragEvent as ReactDragEvent, TouchEvent, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BlockIcon } from '@standardrednotes/icons'

import { useMediaQuery } from '@/Hooks/useMediaQuery'
import { isHTMLElement } from '../../Lexical/Utils/guard'
import { Point } from '../../Lexical/Utils/point'
import { ContainsPointReturn, Rect } from '../../Lexical/Utils/rect'

const DRAGGABLE_BLOCK_MENU_START_SPACE = -2
const TARGET_LINE_HALF_HEIGHT = 2
const DRAGGABLE_BLOCK_MENU_CLASSNAME = 'draggable-block-menu'
const DRAG_DATA_FORMAT = 'application/x-lexical-drag-block'
let draggedNodeKey = ''
const TEXT_BOX_HORIZONTAL_PADDING = 24

const Downward = 1
const Upward = -1
const Indeterminate = 0

let prevIndex = Infinity

function getCurrentIndex(keysLength: number): number {
  if (keysLength === 0) {
    return Infinity
  }
  if (prevIndex >= 0 && prevIndex < keysLength) {
    return prevIndex
  }

  return Math.floor(keysLength / 2)
}

function getTopLevelNodeKeys(editor: LexicalEditor): string[] {
  return editor.getEditorState().read(() => $getRoot().getChildrenKeys())
}

function elementContainingEventLocation(
  anchorElem: HTMLElement,
  element: HTMLElement,
  eventLocation: Point,
): { contains: ContainsPointReturn; element: HTMLElement } {
  const anchorElementRect = anchorElem.getBoundingClientRect()

  const elementDomRect = Rect.fromDOM(element)
  const { marginTop, marginBottom } = window.getComputedStyle(element)

  const rect = elementDomRect.generateNewRect({
    bottom: elementDomRect.bottom + parseFloat(marginBottom),
    left: anchorElementRect.left,
    right: anchorElementRect.right,
    top: elementDomRect.top - parseFloat(marginTop),
  })

  const children = Array.from(element.children)

  const recursableTags = ['UL', 'OL', 'LI']
  const shouldRecurseIntoChildren = recursableTags.includes(element.tagName)

  if (shouldRecurseIntoChildren) {
    for (const child of children) {
      const isLeaf = child.children.length === 0
      if (isLeaf) {
        continue
      }
      if (!recursableTags.includes(child.tagName)) {
        continue
      }
      const childResult = elementContainingEventLocation(anchorElem, child as HTMLElement, eventLocation)

      if (childResult.contains.result) {
        return childResult
      }
    }
  }

  return { contains: rect.contains(eventLocation), element: element }
}

function getBlockElement(anchorElem: HTMLElement, editor: LexicalEditor, eventLocation: Point): HTMLElement | null {
  const topLevelNodeKeys = getTopLevelNodeKeys(editor)

  let blockElem: HTMLElement | null = null

  editor.getEditorState().read(() => {
    let index = getCurrentIndex(topLevelNodeKeys.length)
    let direction = Indeterminate

    while (index >= 0 && index < topLevelNodeKeys.length) {
      const key = topLevelNodeKeys[index]
      const elem = editor.getElementByKey(key)
      if (elem === null) {
        break
      }
      const { contains, element } = elementContainingEventLocation(anchorElem, elem, eventLocation)

      if (contains.result) {
        blockElem = element
        prevIndex = index
        break
      }

      if (direction === Indeterminate) {
        if (contains.reason.isOnTopSide) {
          direction = Upward
        } else if (contains.reason.isOnBottomSide) {
          direction = Downward
        } else {
          // stop search block element
          direction = Infinity
        }
      }

      index += direction
    }
  })

  return blockElem
}

/**
 * The block the handle belongs to when there is no hover: the one holding the
 * selection. Same granularity as `getBlockElement` — the innermost list item for
 * a caret in a list, otherwise the top-level block.
 */
export function getSelectionBlockElement(editor: LexicalEditor): HTMLElement | null {
  return editor.getEditorState().read(() => {
    const selection = $getSelection()
    let node: LexicalNode | undefined
    if ($isRangeSelection(selection)) {
      node = selection.anchor.getNode()
    } else if ($isNodeSelection(selection)) {
      node = selection.getNodes()[0]
    }
    if (!node) {
      return null
    }
    const block = $findMatchingParent(node, $isListItemNode) ?? node.getTopLevelElement()
    return block ? editor.getElementByKey(block.getKey()) : null
  })
}

function isOnMenu(element: HTMLElement): boolean {
  return !!element.closest(`.${DRAGGABLE_BLOCK_MENU_CLASSNAME}`)
}

function setMenuPosition(targetElem: HTMLElement | null, floatingElem: HTMLElement, anchorElem: HTMLElement) {
  if (!targetElem) {
    floatingElem.style.opacity = '0'
    return
  }

  const targetRect = targetElem.getBoundingClientRect()
  const targetStyle = window.getComputedStyle(targetElem)
  const floatingElemRect = floatingElem.getBoundingClientRect()
  const anchorElementRect = anchorElem.getBoundingClientRect()

  const top =
    targetRect.top + (parseInt(targetStyle.lineHeight, 10) - floatingElemRect.height) / 2 - anchorElementRect.top

  // Headings keep their text flush and put their fold control in the existing
  // gutter. Place the reorder handle beside it rather than over its hit area.
  const headingToggle = targetElem.querySelector<HTMLElement>(':scope > .Lexical__foldToggle--heading')
  const foldClearance = headingToggle?.getBoundingClientRect().width ?? 0
  const rtl = getComputedStyle(anchorElem).direction === 'rtl'
  const offset = DRAGGABLE_BLOCK_MENU_START_SPACE - foldClearance
  const left = rtl ? -offset : offset

  floatingElem.style.opacity = '1'
  floatingElem.style.transform = `translate(${left}px, ${top}px)`
}

function setDragImage(dataTransfer: DataTransfer, draggableBlockElem: HTMLElement) {
  const { transform } = draggableBlockElem.style

  // Remove dragImage borders
  draggableBlockElem.style.transform = 'translateZ(0)'
  dataTransfer.setDragImage(draggableBlockElem, 0, 0)

  setTimeout(() => {
    draggableBlockElem.style.transform = transform
  })
}

function setTargetLine(
  targetLineElem: HTMLElement,
  targetBlockElem: HTMLElement,
  mouseY: number,
  anchorElem: HTMLElement,
) {
  const targetStyle = window.getComputedStyle(targetBlockElem)
  const { top: targetBlockElemTop, height: targetBlockElemHeight } = targetBlockElem.getBoundingClientRect()
  const { top: anchorTop, width: anchorWidth } = anchorElem.getBoundingClientRect()

  let lineTop = targetBlockElemTop
  // At the bottom of the target
  if (mouseY - targetBlockElemTop > targetBlockElemHeight / 2) {
    lineTop += targetBlockElemHeight + parseFloat(targetStyle.marginBottom)
  } else {
    lineTop -= parseFloat(targetStyle.marginTop)
  }

  const top = lineTop - anchorTop - TARGET_LINE_HALF_HEIGHT
  const left = TEXT_BOX_HORIZONTAL_PADDING - DRAGGABLE_BLOCK_MENU_START_SPACE

  targetLineElem.style.transform = `translate(${left}px, ${top}px)`
  targetLineElem.style.width = `${anchorWidth - (TEXT_BOX_HORIZONTAL_PADDING - DRAGGABLE_BLOCK_MENU_START_SPACE) * 2}px`
  targetLineElem.style.opacity = '.6'
}

function hideTargetLine(targetLineElem: HTMLElement | null) {
  if (targetLineElem) {
    targetLineElem.style.opacity = '0'
  }
}

function useDraggableBlockMenu(editor: LexicalEditor, anchorElem: HTMLElement, isEditable: boolean): React.JSX.Element {
  const scrollerElem = anchorElem.parentElement

  const menuRef = useRef<HTMLDivElement>(null)
  const targetLineRef = useRef<HTMLDivElement>(null)
  const [draggableBlockElem, setDraggableBlockElem] = useState<HTMLElement | null>(null)
  const dragDataRef = useRef<string | null>(null)
  const isCoarsePointer = useMediaQuery('(pointer: coarse)')

  useEffect(() => {
    let lastX = NaN
    let lastY = NaN
    function onMouseMove(event: MouseEvent) {
      if (isCoarsePointer) {
        // A touch screen's `mousemove`s are a tap's compatibility event and the
        // "hover refresh" WebKit replays at the SAME point after every scroll.
        // The replay re-picked whichever block had scrolled under the old tap,
        // undoing the selection follower below; a real pointer (an iPad
        // trackpad) moves, so only a moved pointer counts.
        if (event.clientX === lastX && event.clientY === lastY) {
          return
        }
        lastX = event.clientX
        lastY = event.clientY
      }
      const target = event.target
      if (!isHTMLElement(target)) {
        setDraggableBlockElem(null)
        return
      }

      if (isOnMenu(target)) {
        return
      }

      const _draggableBlockElem = getBlockElement(anchorElem, editor, new Point(event.clientX, event.clientY))

      setDraggableBlockElem(_draggableBlockElem)
    }

    function onMouseLeave() {
      // On a touch screen the handle belongs to the caret's block, not to a
      // pointer that a tap outside the editor "moved" away.
      if (!isCoarsePointer) {
        setDraggableBlockElem(null)
      }
    }

    scrollerElem?.addEventListener('mousemove', onMouseMove)
    scrollerElem?.addEventListener('mouseleave', onMouseLeave)

    return () => {
      scrollerElem?.removeEventListener('mousemove', onMouseMove)
      scrollerElem?.removeEventListener('mouseleave', onMouseLeave)
    }
  }, [scrollerElem, anchorElem, editor, isCoarsePointer])

  useEffect(() => {
    if (menuRef.current) {
      setMenuPosition(draggableBlockElem, menuRef.current, anchorElem)
    }
  }, [anchorElem, draggableBlockElem])

  /**
   * Touch screens have no hover, so `mousemove` only arrives as the single
   * event a tap synthesizes: the handle was placed once and then stayed put —
   * at the same pixel while the note scrolled under it (labelling whatever block
   * slid there, which is the one a drag would then NOT move), and on the old
   * block while the caret moved by typing, Enter or the arrow keys. On a coarse
   * pointer the handle follows the block holding the selection, and is
   * re-placed whenever anything scrolls or the viewport resizes. Fine pointers
   * keep the hover behaviour unchanged.
   */
  const draggableBlockElemRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    draggableBlockElemRef.current = draggableBlockElem
  }, [draggableBlockElem])

  useEffect(() => {
    if (!isCoarsePointer) {
      return
    }
    let frame = 0
    const place = () => {
      frame = 0
      const target = draggableBlockElemRef.current
      if (menuRef.current && target && target.isConnected) {
        setMenuPosition(target, menuRef.current, anchorElem)
      }
    }
    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(place)
      }
    }
    const followSelection = () => {
      const block = getSelectionBlockElement(editor)
      if (block) {
        draggableBlockElemRef.current = block
        setDraggableBlockElem(block)
      }
      // The same block may have moved (text wrapped above it, a block was
      // inserted), which a state update to an equal value would not re-place.
      schedule()
    }
    // Capture: scroll does not bubble, and the scroller is the editable itself
    // (or the page-view viewport around it), not an ancestor of the handle.
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('resize', schedule)
    const stopUpdates = editor.registerUpdateListener(followSelection)
    followSelection()
    return () => {
      if (frame) {
        cancelAnimationFrame(frame)
      }
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
      window.visualViewport?.removeEventListener('resize', schedule)
      stopUpdates()
    }
  }, [isCoarsePointer, editor, anchorElem])

  const insertDraggedNode = useCallback(
    (draggedNode: LexicalNode, targetNode: LexicalNode, targetBlockElem: HTMLElement, pageY: number) => {
      let nodeToInsert = draggedNode
      const targetParent = targetNode.getParent()
      const sourceParent = draggedNode.getParent()

      if ($isListNode(sourceParent) && !$isListNode(targetParent)) {
        const newList = $createListNode(sourceParent.getListType())
        newList.append(draggedNode)
        nodeToInsert = newList
      }

      const { top, height } = targetBlockElem.getBoundingClientRect()
      const shouldInsertAfter = pageY - top > height / 2
      if (shouldInsertAfter) {
        targetNode.insertAfter(nodeToInsert)
      } else {
        targetNode.insertBefore(nodeToInsert)
      }
    },
    [],
  )

  useEffect(() => {
    function onDragover(event: DragEvent): boolean {
      const [isFileTransfer] = eventFiles(event)
      if (isFileTransfer) {
        return false
      }
      const { pageY, target } = event
      if (!isHTMLElement(target)) {
        return false
      }
      if (!draggedNodeKey) {
        return false
      }
      const targetBlockElem = getBlockElement(anchorElem, editor, new Point(event.pageX, pageY))
      const targetLineElem = targetLineRef.current
      if (targetBlockElem === null || targetLineElem === null) {
        return false
      }
      setTargetLine(targetLineElem, targetBlockElem, pageY, anchorElem)
      // Prevent default event to be able to trigger onDrop events
      event.preventDefault()
      return true
    }

    function onDrop(event: DragEvent): boolean {
      const [isFileTransfer] = eventFiles(event)
      if (isFileTransfer) {
        return false
      }

      const { target, dataTransfer, pageY } = event
      if (!isHTMLElement(target)) {
        return false
      }

      const dragData = dataTransfer?.getData(DRAG_DATA_FORMAT) || draggedNodeKey || ''
      const draggedNode = $getNodeByKey(dragData)
      if (!draggedNode) {
        return false
      }

      const targetBlockElem = getBlockElement(anchorElem, editor, new Point(event.pageX, pageY))
      if (!targetBlockElem) {
        return false
      }

      const targetNode = $getNearestNodeFromDOMNode(targetBlockElem)
      if (!targetNode) {
        return false
      }
      if (targetNode === draggedNode) {
        return true
      }

      insertDraggedNode(draggedNode, targetNode, targetBlockElem, event.pageY)

      setDraggableBlockElem(null)

      return true
    }

    function onDragEnd(): boolean {
      hideTargetLine(targetLineRef.current)
      draggedNodeKey = ''
      return true
    }

    return mergeRegister(
      editor.registerCommand(
        DRAGOVER_COMMAND,
        (event) => {
          return onDragover(event)
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(
        DRAGEND_COMMAND,
        () => {
          return onDragEnd()
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(
        DROP_COMMAND,
        (event) => {
          return onDrop(event)
        },
        COMMAND_PRIORITY_HIGH,
      ),
    )
  }, [anchorElem, editor, insertDraggedNode])

  function onDragStart(event: ReactDragEvent<HTMLDivElement>): void {
    const dataTransfer = event.dataTransfer
    if (!dataTransfer || !draggableBlockElem) {
      return
    }
    setDragImage(dataTransfer, draggableBlockElem)
    let nodeKey = ''
    editor.update(() => {
      const node = $getNearestNodeFromDOMNode(draggableBlockElem)
      if (node) {
        nodeKey = node.getKey()
      }
    })
    dataTransfer.setData(DRAG_DATA_FORMAT, nodeKey)
    draggedNodeKey = nodeKey
  }

  function onDragEnd(): void {
    hideTargetLine(targetLineRef.current)
    draggedNodeKey = ''
  }

  function onTouchStart(): void {
    if (!draggableBlockElem) {
      return
    }
    editor.update(() => {
      const node = $getNearestNodeFromDOMNode(draggableBlockElem)
      if (!node) {
        return
      }
      const nodeKey = node.getKey()
      dragDataRef.current = nodeKey
    })
  }

  // Touch coordinates are CLIENT coordinates here: every rect they are compared
  // with comes from getBoundingClientRect. pageX/pageY only agree with those
  // while the document is unscrolled, which iOS breaks whenever the keyboard
  // pans the page — the drop then landed several blocks away from the finger.
  function onTouchMove(event: TouchEvent) {
    const { clientX, clientY } = event.targetTouches[0]
    const rootElement = editor.getRootElement()
    if (rootElement) {
      const { top, bottom } = rootElement.getBoundingClientRect()
      const scrollOffset = 20
      if (clientY - top < scrollOffset) {
        rootElement.scrollTop -= scrollOffset
      } else if (bottom - clientY < scrollOffset) {
        rootElement.scrollTop += scrollOffset
      }
    }
    const targetBlockElem = getBlockElement(anchorElem, editor, new Point(clientX, clientY))
    const targetLineElem = targetLineRef.current
    if (targetBlockElem === null || targetLineElem === null) {
      return
    }
    setTargetLine(targetLineElem, targetBlockElem, clientY, anchorElem)
  }

  function onTouchEnd(event: TouchEvent): void {
    hideTargetLine(targetLineRef.current)

    editor.update(() => {
      const { clientX, clientY } = event.changedTouches[0]

      const dragData = dragDataRef.current || ''
      dragDataRef.current = null
      const draggedNode = $getNodeByKey(dragData)
      if (!draggedNode) {
        return
      }

      const targetBlockElem = getBlockElement(anchorElem, editor, new Point(clientX, clientY))
      if (!targetBlockElem) {
        return
      }
      const targetNode = $getNearestNodeFromDOMNode(targetBlockElem)

      if (!targetNode) {
        return
      }
      if (targetNode === draggedNode) {
        return
      }

      insertDraggedNode(draggedNode, targetNode, targetBlockElem, clientY)
    })

    // On a touch screen the handle stays with the caret's block (re-placed by
    // the selection follower once the move commits); hiding it here left it
    // gone until the next tap.
    if (!isCoarsePointer) {
      setDraggableBlockElem(null)
    }
  }

  // iOS cancels the touch when it takes the gesture over (system edge swipe,
  // incoming call): no drop, and no target line left on screen.
  function onTouchCancel(): void {
    hideTargetLine(targetLineRef.current)
    dragDataRef.current = null
  }

  return createPortal(
    <>
      <div
        className="icon draggable-block-menu"
        ref={menuRef}
        draggable={true}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchCancel}
      >
        <div className={isEditable ? 'icon' : ''}>
          <BlockIcon className="text-text pointer-events-none" />
        </div>
      </div>
      <div className="draggable-block-target-line" ref={targetLineRef} />
    </>,
    anchorElem,
  )
}

export default function DraggableBlockPlugin({
  anchorElem = document.body,
}: {
  anchorElem?: HTMLElement
}): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  return useDraggableBlockMenu(editor, anchorElem, editor._editable)
}
