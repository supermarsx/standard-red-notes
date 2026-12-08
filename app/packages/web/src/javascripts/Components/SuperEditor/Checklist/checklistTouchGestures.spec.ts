/** @jest-environment jsdom */

import {
  CHECKLIST_DOUBLE_TAP_MS,
  CHECKLIST_EXPANDED_ATTR,
  CHECKLIST_LONG_PRESS_MS,
  CHECKLIST_PRESSING_ATTR,
  checklistItemFromTarget,
  registerChecklistTouchGestures,
  setExpandedChecklistItems,
  type ChecklistTouchClock,
  type ChecklistTouchHandlers,
} from './checklistTouchGestures'
import { CHECKLIST_DUE_SHELL_ATTR } from './ChecklistDueControls'

type Timer = { at: number; callback: () => void; id: number }

function fakeClock() {
  let now = 1000
  let id = 0
  let timers: Timer[] = []
  const clock: ChecklistTouchClock = {
    now: () => now,
    setTimeout: (callback, ms) => {
      const timer = { at: now + ms, callback, id: ++id }
      timers.push(timer)
      return timer.id
    },
    clearTimeout: (handle) => {
      timers = timers.filter((timer) => timer.id !== handle)
    },
  }
  const advance = (ms: number) => {
    const until = now + ms
    for (;;) {
      const due = timers.filter((timer) => timer.at <= until).sort((a, b) => a.at - b.at)[0]
      if (!due) {
        break
      }
      timers = timers.filter((timer) => timer !== due)
      now = due.at
      due.callback()
    }
    now = until
  }
  return { clock, advance }
}

function touchEvent(type: string, x: number, y: number, active: boolean, fingers = 1) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  const point = { clientX: x, clientY: y, identifier: 1 }
  Object.defineProperty(event, 'touches', { value: active ? Array.from({ length: fingers }, () => point) : [] })
  Object.defineProperty(event, 'changedTouches', { value: [point] })
  return event
}

function buildChecklist() {
  const root = document.createElement('div')
  root.setAttribute('contenteditable', 'true')
  const list = document.createElement('ul')
  ;(list as HTMLElement & { __lexicalListType?: string }).__lexicalListType = 'check'
  const rows = ['first task', 'second task'].map((label) => {
    const item = document.createElement('li')
    const text = document.createElement('span')
    text.textContent = label
    item.appendChild(text)
    const shell = document.createElement('span')
    shell.setAttribute(CHECKLIST_DUE_SHELL_ATTR, 'true')
    const button = document.createElement('button')
    shell.appendChild(button)
    item.appendChild(shell)
    list.appendChild(item)
    return { item, text, button }
  })
  root.appendChild(list)
  const paragraph = document.createElement('p')
  paragraph.textContent = 'not a checklist'
  root.appendChild(paragraph)
  document.body.appendChild(root)
  return { root, rows, paragraph }
}

describe('checklist touch gestures', () => {
  let dom: ReturnType<typeof buildChecklist>
  let time: ReturnType<typeof fakeClock>
  let handlers: jest.Mocked<Required<ChecklistTouchHandlers>>
  let dispose: () => void
  let enabled: boolean

  const press = (target: Element, x = 50, y = 10) => target.dispatchEvent(touchEvent('touchstart', x, y, true))
  const move = (target: Element, x: number, y = 10) => target.dispatchEvent(touchEvent('touchmove', x, y, true))
  /** Returns true when the touchend was cancelled (no native caret placement or click). */
  const release = (target: Element, x = 50, y = 10) => {
    const event = touchEvent('touchend', x, y, false)
    target.dispatchEvent(event)
    return event.defaultPrevented
  }
  const tap = (target: Element, x = 50, y = 10) => {
    press(target, x, y)
    time.advance(40)
    return release(target, x, y)
  }

  beforeEach(() => {
    // jsdom cannot compute pseudo-element styles (the checkbox is `::before`).
    const computed = window.getComputedStyle.bind(window)
    jest.spyOn(window, 'getComputedStyle').mockImplementation((element: Element) => computed(element))
    dom = buildChecklist()
    time = fakeClock()
    enabled = true
    handlers = {
      isEnabled: jest.fn(() => enabled),
      onTap: jest.fn((_item: HTMLElement, _target: Element, _point: { x: number; y: number }): boolean | void => false),
      onDoubleTap: jest.fn(),
      onLongPress: jest.fn(),
    }
    dispose = registerChecklistTouchGestures(dom.root, handlers, time.clock)
  })

  afterEach(() => {
    dispose()
    dom.root.remove()
    jest.restoreAllMocks()
  })

  it('opens the menu on a held press and swallows the release', () => {
    press(dom.rows[0].text)
    expect(dom.rows[0].item.getAttribute(CHECKLIST_PRESSING_ATTR)).toBe('true')
    time.advance(CHECKLIST_LONG_PRESS_MS - 1)
    expect(handlers.onLongPress).not.toHaveBeenCalled()
    time.advance(1)
    expect(handlers.onLongPress).toHaveBeenCalledTimes(1)
    expect(handlers.onLongPress.mock.calls[0][0]).toBe(dom.rows[0].item)
    expect(handlers.onLongPress.mock.calls[0][1]).toBe(dom.rows[0].text)
    expect(handlers.onLongPress.mock.calls[0][2]).toEqual({ x: 50, y: 10 })
    expect(release(dom.rows[0].text)).toBe(true)
    expect(dom.rows[0].item.hasAttribute(CHECKLIST_PRESSING_ATTR)).toBe(false)
    expect(handlers.onTap).not.toHaveBeenCalled()
  })

  it('cancels the long-press when the finger moves past the slop', () => {
    press(dom.rows[0].text)
    move(dom.rows[0].text, 50 + 11)
    expect(dom.rows[0].item.hasAttribute(CHECKLIST_PRESSING_ATTR)).toBe(false)
    time.advance(CHECKLIST_LONG_PRESS_MS * 2)
    expect(handlers.onLongPress).not.toHaveBeenCalled()
    expect(release(dom.rows[0].text, 61)).toBe(false)
  })

  it('keeps the long-press for a small wobble inside the slop', () => {
    press(dom.rows[0].text)
    move(dom.rows[0].text, 50 + 6)
    time.advance(CHECKLIST_LONG_PRESS_MS)
    expect(handlers.onLongPress).toHaveBeenCalledTimes(1)
  })

  it('cancels the long-press when anything scrolls', () => {
    press(dom.rows[0].text)
    window.dispatchEvent(new Event('scroll'))
    time.advance(CHECKLIST_LONG_PRESS_MS * 2)
    expect(handlers.onLongPress).not.toHaveBeenCalled()
  })

  it('toggles on a double-tap and cancels only the second tap', () => {
    expect(tap(dom.rows[1].text)).toBe(false)
    time.advance(120)
    expect(tap(dom.rows[1].text, 54, 12)).toBe(true)
    expect(handlers.onDoubleTap).toHaveBeenCalledTimes(1)
    expect(handlers.onDoubleTap.mock.calls[0][0]).toBe(dom.rows[1].item)
    expect(handlers.onTap).toHaveBeenCalledTimes(1)
  })

  it('does not toggle when the taps are too slow or too far apart', () => {
    tap(dom.rows[1].text)
    time.advance(CHECKLIST_DOUBLE_TAP_MS + 50)
    expect(tap(dom.rows[1].text)).toBe(false)
    time.advance(100)
    expect(tap(dom.rows[1].text, 80)).toBe(false)
    expect(handlers.onDoubleTap).not.toHaveBeenCalled()
  })

  it('toggles the FIRST tap row even if a layout shift puts another row under the second tap', () => {
    tap(dom.rows[0].text)
    time.advance(100)
    expect(tap(dom.rows[1].text)).toBe(true)
    expect(handlers.onDoubleTap.mock.calls[0][0]).toBe(dom.rows[0].item)
  })

  it('treats a triple tap as one toggle plus an ordinary tap', () => {
    tap(dom.rows[0].text)
    time.advance(100)
    tap(dom.rows[0].text)
    time.advance(100)
    expect(tap(dom.rows[0].text)).toBe(false)
    expect(handlers.onDoubleTap).toHaveBeenCalledTimes(1)
  })

  it('lets onTap claim a tap', () => {
    handlers.onTap.mockReturnValueOnce(true)
    expect(tap(dom.rows[0].text)).toBe(true)
    expect(handlers.onTap).toHaveBeenCalledWith(dom.rows[0].item, dom.rows[0].text, { x: 50, y: 10 })
  })

  it('ignores row controls, non-checklist content, multi-touch and a read-only editor', () => {
    tap(dom.rows[0].button)
    time.advance(100)
    tap(dom.rows[0].button)
    tap(dom.paragraph)
    time.advance(CHECKLIST_LONG_PRESS_MS)
    dom.rows[0].text.dispatchEvent(touchEvent('touchstart', 50, 10, true, 2))
    time.advance(CHECKLIST_LONG_PRESS_MS)
    enabled = false
    press(dom.rows[0].text)
    time.advance(CHECKLIST_LONG_PRESS_MS)
    expect(handlers.onTap).not.toHaveBeenCalled()
    expect(handlers.onDoubleTap).not.toHaveBeenCalled()
    expect(handlers.onLongPress).not.toHaveBeenCalled()
  })

  it('stops listening once disposed', () => {
    dispose()
    press(dom.rows[0].text)
    time.advance(CHECKLIST_LONG_PRESS_MS)
    expect(handlers.onLongPress).not.toHaveBeenCalled()
  })

  it('resolves rows but not the wrapper row of a nested list', () => {
    expect(checklistItemFromTarget(dom.rows[0].text.firstChild, dom.root)).toBe(dom.rows[0].item)
    expect(checklistItemFromTarget(dom.rows[0].button, dom.root)).toBeNull()
    const wrapper = document.createElement('li')
    wrapper.appendChild(document.createElement('ul'))
    dom.rows[0].item.parentElement!.appendChild(wrapper)
    expect(checklistItemFromTarget(wrapper, dom.root)).toBeNull()
  })

  it('marks exactly the given rows expanded', () => {
    setExpandedChecklistItems(dom.root, [dom.rows[0].item])
    expect(dom.rows.map((row) => row.item.hasAttribute(CHECKLIST_EXPANDED_ATTR))).toEqual([true, false])
    setExpandedChecklistItems(dom.root, [dom.rows[1].item])
    expect(dom.rows.map((row) => row.item.hasAttribute(CHECKLIST_EXPANDED_ATTR))).toEqual([false, true])
    setExpandedChecklistItems(dom.root, [])
    expect(dom.root.querySelector(`[${CHECKLIST_EXPANDED_ATTR}]`)).toBeNull()
  })
})
