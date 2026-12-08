/** @jest-environment jsdom */

/**
 * The touch gestures through the REAL CheckListPlugin: a double-tap goes down
 * the checkbox's own toggle path, a long-press becomes a contextmenu event on the
 * pressed element (which EditorElementContextMenu turns into the row's menu),
 * and the expanded-row marker follows the selection. The recogniser itself is
 * covered in checklistTouchGestures.spec.ts; this is the wiring, which could rot
 * with every unit test still green.
 */
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $createListItemNode, $createListNode, ListItemNode, ListNode } from '@lexical/list'
import {
  $createParagraphNode,
  $createRangeSelection,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $setSelection,
  type LexicalEditor,
  type TextNode,
} from 'lexical'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { initializeI18n } from '@/Internationalization/i18n'
import { CheckListPlugin } from './CheckListPlugin'
import { CHECKLIST_EXPANDED_ATTR, CHECKLIST_LONG_PRESS_MS } from '../Checklist/checklistTouchGestures'
import { $selectChecklistItemText } from '../Checklist/checklistItemSelection'

jest.mock('../../ApplicationProvider', () => ({
  useApplication: () => ({
    platform: 'web',
    sessions: { getUser: () => ({ uuid: 'alice' }) },
    keyboardService: {
      activeModifiers: new Set(),
      registerExternalKeyboardShortcutHelpItem: () => () => undefined,
    },
  }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ROW_LABELS = ['first task', 'second task', 'third task']
let editor: LexicalEditor | undefined

function CaptureAndSeed() {
  const [composerEditor] = useLexicalComposerContext()
  useEffect(() => {
    editor = composerEditor
    composerEditor.update(
      () => {
        const list = $createListNode('check')
        for (const label of ROW_LABELS) {
          list.append($createListItemNode(false).append($createTextNode(label)))
        }
        $getRoot()
          .clear()
          .append(list, $createParagraphNode().append($createTextNode('after the list')))
      },
      { discrete: true },
    )
  }, [composerEditor])
  return null
}

function Harness() {
  return createElement(
    LexicalComposer,
    {
      initialConfig: {
        namespace: 'checklist-touch',
        nodes: [ListNode, ListItemNode],
        onError: (error: Error) => {
          throw error
        },
      },
    },
    createElement(RichTextPlugin, {
      contentEditable: createElement(ContentEditable, { 'aria-label': 'editor' }),
      placeholder: null,
      ErrorBoundary: LexicalErrorBoundary,
    }),
    createElement(CaptureAndSeed),
    createElement(CheckListPlugin),
  )
}

function touch(type: string, target: Element, x = 120, y = 8) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  const point = { clientX: x, clientY: y, identifier: 1 }
  Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [point] })
  Object.defineProperty(event, 'changedTouches', { value: [point] })
  act(() => {
    target.dispatchEvent(event)
  })
  return event.defaultPrevented
}

/** Lexical commits a non-discrete update in a microtask. */
const flushUpdates = () =>
  act(async () => {
    await Promise.resolve()
  })

const checkedStates = () =>
  (editor as LexicalEditor)
    .getEditorState()
    .read(() => ($getRoot().getFirstChild() as ListNode).getChildren().map((row) => (row as ListItemNode).getChecked()))

const rowNodes = () =>
  (editor as LexicalEditor)
    .getEditorState()
    .read(() => ($getRoot().getFirstChild() as ListNode).getChildren() as ListItemNode[])

describe('checklist touch gestures through the real plugin', () => {
  let container: HTMLElement
  let root: Root

  beforeAll(() => {
    // Lexical scrolls a new caret into view; jsdom has no Range geometry.
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => new DOMRect() })
    Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [] })
    initializeI18n()
  })

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] })
    const computed = window.getComputedStyle.bind(window)
    jest.spyOn(window, 'getComputedStyle').mockImplementation((element: Element) => computed(element))
    editor = undefined
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => root.render(createElement(Harness)))
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  const rows = () => Array.from(container.querySelectorAll<HTMLElement>('li'))
  const textOf = (index: number) => rows()[index].querySelector('span[data-lexical-text]') as HTMLElement

  const tap = (target: Element) => {
    touch('touchstart', target)
    jest.advanceTimersByTime(40)
    return touch('touchend', target)
  }

  it('toggles a row on a double-tap of its text, through the checkbox toggle path', async () => {
    expect(checkedStates()).toEqual([false, false, false])
    expect(tap(textOf(1))).toBe(false)
    jest.advanceTimersByTime(120)
    expect(tap(textOf(1))).toBe(true)
    await flushUpdates()
    expect(checkedStates()).toEqual([false, true, false])
    jest.advanceTimersByTime(400)
    tap(textOf(1))
    jest.advanceTimersByTime(120)
    tap(textOf(1))
    await flushUpdates()
    expect(checkedStates()).toEqual([false, false, false])
  })

  it('does not toggle on two slow taps or on a mouse click on the text', async () => {
    tap(textOf(0))
    jest.advanceTimersByTime(600)
    tap(textOf(0))
    act(() => {
      textOf(0).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 120, clientY: 8 }))
    })
    await flushUpdates()
    expect(checkedStates()).toEqual([false, false, false])
  })

  it('turns a long-press into a contextmenu event on the pressed text at the touch point', async () => {
    const menus: MouseEvent[] = []
    container.addEventListener('contextmenu', (event) => menus.push(event))
    touch('touchstart', textOf(2), 130, 9)
    jest.advanceTimersByTime(CHECKLIST_LONG_PRESS_MS)
    expect(menus).toHaveLength(1)
    expect(menus[0].target).toBe(textOf(2))
    expect([menus[0].clientX, menus[0].clientY]).toEqual([130, 9])
    expect(touch('touchend', textOf(2), 130, 9)).toBe(true)
    await flushUpdates()
    expect(checkedStates()).toEqual([false, false, false])
  })

  it('does nothing while the editor is read-only', async () => {
    const menus: Event[] = []
    container.addEventListener('contextmenu', (event) => menus.push(event))
    act(() => (editor as LexicalEditor).setEditable(false))
    tap(textOf(0))
    jest.advanceTimersByTime(100)
    tap(textOf(0))
    touch('touchstart', textOf(0))
    jest.advanceTimersByTime(CHECKLIST_LONG_PRESS_MS)
    await flushUpdates()
    expect(menus).toHaveLength(0)
    expect(checkedStates()).toEqual([false, false, false])
  })

  it('puts the caret at the end when a tap lands on a collapsed row’s ellipsis', async () => {
    const row = rows()[0]
    // jsdom has no layout: describe the collapsed row the stylesheet would produce.
    const computed = jest.mocked(window.getComputedStyle).getMockImplementation()!
    const collapsedRow = {
      textOverflow: 'ellipsis',
      direction: 'ltr',
      fontSize: '16px',
      lineHeight: '24px',
    } as CSSStyleDeclaration
    jest.mocked(window.getComputedStyle).mockImplementation((element: Element, pseudo?: string | null) => {
      return element === row ? collapsedRow : computed(element, pseudo)
    })
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 600 })
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 300 })
    jest
      .spyOn(row, 'getBoundingClientRect')
      .mockReturnValue({ left: 0, right: 300, top: 0, bottom: 24, width: 300, height: 24 } as DOMRect)
    const tapAt = (x: number) => {
      touch('touchstart', textOf(0), x, 8)
      jest.advanceTimersByTime(40)
      return touch('touchend', textOf(0), x, 8)
    }
    // On the visible text the native caret placement is right: leave it alone.
    expect(tapAt(60)).toBe(false)
    jest.advanceTimersByTime(600)
    expect(tapAt(292)).toBe(true)
    await flushUpdates()
    const caret = (editor as LexicalEditor).getEditorState().read(() => {
      const selection = $getSelection()
      return $isRangeSelection(selection) && selection.isCollapsed()
        ? [selection.anchor.getNode().getTextContent(), selection.anchor.offset]
        : null
    })
    expect(caret).toEqual(['first task', 'first task'.length])
    expect(rows()[0].hasAttribute(CHECKLIST_EXPANDED_ATTR)).toBe(true)
  })

  it('expands exactly the rows the selection touches', () => {
    const expanded = () => rows().map((row) => row.hasAttribute(CHECKLIST_EXPANDED_ATTR))
    expect(expanded()).toEqual([false, false, false])
    act(() => (editor as LexicalEditor).update(() => rowNodes()[1].selectEnd(), { discrete: true }))
    expect(expanded()).toEqual([false, true, false])
    act(() =>
      (editor as LexicalEditor).update(
        () => {
          const [first, , third] = rowNodes().map((row) => row.getFirstChild() as TextNode)
          const selection = $createRangeSelection()
          selection.setTextNodeRange(first, 3, third, 2)
          $setSelection(selection)
        },
        { discrete: true },
      ),
    )
    expect(expanded()).toEqual([true, true, true])
    act(() =>
      (editor as LexicalEditor).update(() => ($getRoot().getLastChild() as ListNode).selectEnd(), {
        discrete: true,
      }),
    )
    expect(expanded()).toEqual([false, false, false])
  })

  it('selects exactly a row’s own text (triple-click, and the menu’s Select text)', () => {
    let selected = ''
    act(() =>
      (editor as LexicalEditor).update(
        () => {
          $selectChecklistItemText(rowNodes()[1])
          const selection = $getSelection()
          selected = $isRangeSelection(selection) ? selection.getTextContent() : ''
        },
        { discrete: true },
      ),
    )
    expect(selected).toBe('second task')
  })
})
