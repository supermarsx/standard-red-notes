/** @jest-environment jsdom */
jest.mock('lexical', () => {
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => new DOMRect() })
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [] })
  return jest.requireActual('lexical')
})
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { registerRichText } from '@lexical/rich-text'
import { $createListItemNode, $createListNode, ListItemNode, ListNode } from '@lexical/list'
import { $createParagraphNode, $createTextNode, $getRoot, type LexicalEditor } from 'lexical'
import DraggableBlockPlugin, { getSelectionBlockElement } from './index'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let coarse = true
Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  value: (query: string) => ({
    matches: query === '(pointer: coarse)' ? coarse : false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  }),
})

/**
 * A stand-in layout: the anchor sits at y=50 and each block of the editable is
 * 30px tall, stacked from y=50 and moved up by the editable's scrollTop. That
 * is all the plugin reads to place its handle.
 */
const ANCHOR_TOP = 50
const ROW = 30
let scrollTop = 0
const realRect = Element.prototype.getBoundingClientRect
function layout(element: Element): DOMRect {
  if (element.classList.contains('editor')) {
    return new DOMRect(0, ANCHOR_TOP, 390, 400)
  }
  if (element.classList.contains('draggable-block-menu')) {
    return new DOMRect(0, 0, 14, 20)
  }
  const editable = element.closest('[contenteditable]')
  if (editable && element !== editable) {
    const blocks = Array.from(editable.querySelectorAll(':scope > *, :scope li'))
    const index = blocks.indexOf(element)
    if (index >= 0) {
      return new DOMRect(0, ANCHOR_TOP + index * ROW - scrollTop, 390, ROW)
    }
  }
  return realRect.call(element)
}

/** The handle's top inside the anchor, from the transform the plugin wrote. */
function handleTop(): number | null {
  const menu = document.querySelector<HTMLElement>('.draggable-block-menu')
  if (!menu || menu.style.opacity !== '1') {
    return null
  }
  const match = /translate\([^,]+,\s*([-\d.]+)px\)/.exec(menu.style.transform)
  return match ? Number(match[1]) : null
}

/** Where the handle sits for the block at `index` (line-height 20, handle 20 tall). */
const expectedTop = (index: number) => index * ROW - scrollTop

const frame = () => act(async () => new Promise((resolve) => setTimeout(resolve, 40)))

describe('DraggableBlockPlugin on a touch screen', () => {
  let editor: LexicalEditor
  let editable: HTMLDivElement
  let anchor: HTMLDivElement
  let root: Root
  let container: HTMLDivElement
  let style: HTMLStyleElement

  function Fixture() {
    const [current] = useLexicalComposerContext()
    useEffect(() => {
      editor = current
      editor.setRootElement(editable)
      const stop = registerRichText(editor)
      return () => {
        stop()
        editor.setRootElement(null)
      }
    }, [current])
    return createElement(DraggableBlockPlugin, { anchorElem: anchor })
  }

  async function mount() {
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    await act(async () => {
      root.render(
        createElement(
          LexicalComposer,
          {
            initialConfig: {
              namespace: 'DraggableTouch',
              nodes: [ListNode, ListItemNode],
              onError: (error: Error) => {
                throw error
              },
            },
          },
          createElement(Fixture),
        ),
      )
    })
    await act(async () => {
      editor.update(
        () => {
          const rootNode = $getRoot()
          rootNode.clear()
          for (let i = 0; i < 6; i++) {
            rootNode.append($createParagraphNode().append($createTextNode(`Block ${i}`)))
          }
        },
        { discrete: true },
      )
    })
  }

  async function caretInto(index: number) {
    await act(async () => {
      editor.update(
        () => {
          $getRoot().getChildAtIndex(index)?.selectEnd()
        },
        { discrete: true },
      )
    })
    await frame()
  }

  beforeEach(() => {
    coarse = true
    scrollTop = 0
    style = document.createElement('style')
    style.textContent = 'p, li { line-height: 20px; margin: 0; }'
    document.head.append(style)
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return layout(this)
    })
    const scroller = document.createElement('div')
    anchor = document.createElement('div')
    anchor.className = 'editor'
    editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    anchor.append(editable)
    scroller.append(anchor)
    document.body.append(scroller)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    anchor.parentElement?.remove()
    style.remove()
    jest.restoreAllMocks()
  })

  it('puts the handle beside the block holding the caret, and moves it with the caret', async () => {
    await mount()
    await caretInto(2)
    expect(handleTop()).toBe(expectedTop(2))
    await caretInto(4)
    expect(handleTop()).toBe(expectedTop(4))
  })

  it('keeps the handle on its block while the note scrolls', async () => {
    await mount()
    await caretInto(3)
    scrollTop = 45
    editable.dispatchEvent(new Event('scroll'))
    await frame()
    expect(handleTop()).toBe(expectedTop(3))
  })

  it("ignores the hover replay WebKit sends at the last tap's point after a scroll", async () => {
    await mount()
    await caretInto(1)
    const tapX = 100
    const tapY = ANCHOR_TOP + 1 * ROW + 10
    const block1 = editable.children[1]
    await act(async () => {
      block1.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: tapX, clientY: tapY }))
    })
    expect(handleTop()).toBe(expectedTop(1))
    // Block 3 is now under the old tap point.
    scrollTop = 60
    editable.dispatchEvent(new Event('scroll'))
    await act(async () => {
      editable.children[3].dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: tapX, clientY: tapY }))
    })
    await frame()
    expect(handleTop()).toBe(expectedTop(1))
  })

  it('follows the innermost list item, the same block the hover handle uses', async () => {
    await mount()
    await act(async () => {
      editor.update(
        () => {
          const list = $createListNode('check')
          list.append($createListItemNode().append($createTextNode('one')))
          list.append($createListItemNode().append($createTextNode('two')))
          $getRoot().append(list)
          list.getChildAtIndex(1)?.selectEnd()
        },
        { discrete: true },
      )
    })
    const block = getSelectionBlockElement(editor)
    expect(block?.tagName).toBe('LI')
    expect(block?.textContent).toBe('two')
  })

  it("drags the caret's block by touch, using client coordinates while the page is panned", async () => {
    await mount()
    await caretInto(4)
    const menu = document.querySelector<HTMLElement>('.draggable-block-menu')!
    // iOS pans the page under the keyboard: pageY runs 300px ahead of clientY.
    const fire = (type: string, clientY: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      const point = { identifier: 1, target: menu, clientX: 20, clientY, pageX: 20, pageY: clientY + 300 }
      const live = type === 'touchend' ? [] : [point]
      Object.defineProperty(event, 'touches', { value: live })
      Object.defineProperty(event, 'targetTouches', { value: live })
      Object.defineProperty(event, 'changedTouches', { value: [point] })
      menu.dispatchEvent(event)
    }
    const overBlock1TopHalf = ANCHOR_TOP + 1 * ROW + 5
    await act(async () => {
      fire('touchstart', ANCHOR_TOP + 4 * ROW + 10)
      fire('touchmove', overBlock1TopHalf)
      fire('touchend', overBlock1TopHalf)
    })
    const order = editor.getEditorState().read(() =>
      $getRoot()
        .getChildren()
        .map((node) => node.getTextContent()),
    )
    expect(order).toEqual(['Block 0', 'Block 4', 'Block 1', 'Block 2', 'Block 3', 'Block 5'])
  })

  it('leaves a fine pointer on hover only: the caret does not move the handle', async () => {
    coarse = false
    await mount()
    await caretInto(2)
    expect(handleTop()).toBeNull()
  })
})
