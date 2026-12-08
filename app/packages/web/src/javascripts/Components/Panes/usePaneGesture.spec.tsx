/** @jest-environment jsdom */
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { usePaneSwipeGesture } from './usePaneGesture'

jest.mock('../ApplicationProvider', () => ({
  useApplication: () => ({
    getPreference: (_key: unknown, fallback: unknown) => fallback,
    addSingleEventObserver: () => () => undefined,
  }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  value: (query: string) => ({
    // A phone: the gesture only runs on the small-screen breakpoint.
    matches: query.includes('max-width: 767px'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  }),
})

/** jsdom has no layout: make `scroller` report overflow so getScrollParent picks it. */
function makeScrollable(scroller: HTMLElement) {
  Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 2000 })
  Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 500 })
}

function touch(target: HTMLElement, type: string, x: number, y = 300) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  const point = { identifier: 1, target, clientX: x, clientY: y }
  const live = type === 'touchend' || type === 'touchcancel' ? [] : [point]
  Object.defineProperty(event, 'touches', { value: live })
  Object.defineProperty(event, 'changedTouches', { value: [point] })
  target.dispatchEvent(event)
}

describe('usePaneSwipeGesture scroll container release', () => {
  let container: HTMLDivElement
  let root: Root
  let pane: HTMLDivElement
  let scroller: HTMLDivElement
  let onSwipeEnd: jest.Mock

  function Pane() {
    const [setElement] = usePaneSwipeGesture('inline-end', onSwipeEnd)
    useEffect(() => setElement(pane), [setElement])
    return null
  }

  beforeEach(async () => {
    jest.useFakeTimers()
    onSwipeEnd = jest.fn()
    pane = document.createElement('div')
    pane.id = 'editor-pane'
    scroller = document.createElement('div')
    scroller.style.overflowY = ''
    makeScrollable(scroller)
    pane.append(scroller)
    document.body.append(pane)
    Element.prototype.animate = jest.fn(() => ({ finished: Promise.resolve() })) as never
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    await act(async () => root.render(createElement(Pane)))
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    pane.remove()
    document.querySelectorAll('[data-pane-underlay]').forEach((node) => node.remove())
    jest.useRealTimers()
  })

  /** An edge swipe far enough for the gesture to take the scroller's overflow. */
  function swipeFromEdge() {
    touch(scroller, 'touchstart', 10)
    for (const x of [25, 40, 60]) {
      touch(scroller, 'touchmove', x)
    }
    expect(scroller.style.overflowY).toBe('hidden')
  }

  it('gives the overflow back when the touch ends', () => {
    swipeFromEdge()
    touch(scroller, 'touchend', 60)
    expect(scroller.style.overflowY).toBe('')
    expect(onSwipeEnd).not.toHaveBeenCalled()
  })

  it('gives the overflow back when iOS cancels the touch, and does not navigate', () => {
    swipeFromEdge()
    touch(scroller, 'touchcancel', 60)
    expect(scroller.style.overflowY).toBe('')
    expect(onSwipeEnd).not.toHaveBeenCalled()
    // The next gesture starts from a scroller that can scroll.
    touch(scroller, 'touchstart', 200)
    touch(scroller, 'touchend', 200)
    expect(scroller.style.overflowY).toBe('')
  })

  it('removes the swipe underlay after a cancelled swipe', async () => {
    swipeFromEdge()
    expect(document.querySelectorAll('[data-pane-underlay]')).toHaveLength(1)
    touch(scroller, 'touchcancel', 60)
    await act(async () => {
      await Promise.resolve()
    })
    expect(document.querySelectorAll('[data-pane-underlay]')).toHaveLength(0)
  })

  it('restores the overflow if the pane unmounts mid-swipe', async () => {
    swipeFromEdge()
    await act(async () => root.unmount())
    expect(scroller.style.overflowY).toBe('')
    root = createRoot(container)
  })

  it('still completes a real swipe', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    swipeFromEdge()
    touch(scroller, 'touchmove', 300)
    touch(scroller, 'touchend', 300)
    expect(onSwipeEnd).toHaveBeenCalledWith(pane)
    expect(scroller.style.overflowY).toBe('')
  })
})
