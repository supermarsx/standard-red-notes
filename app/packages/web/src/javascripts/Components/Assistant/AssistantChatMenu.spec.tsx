/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { AssistantChatMenu } from './AssistantChatMenu'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('assistant chat menu placement', () => {
  const viewport = Object.assign(new EventTarget(), { width: 640, height: 480, offsetLeft: 0, offsetTop: 0 })
  const originalViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport')
  const container = document.createElement('div')
  let root: ReturnType<typeof createRoot>
  let measure: jest.SpyInstance
  const open = (x: number, y: number) => {
    act(() => {
      root.render(
        <AssistantChatMenu x={x} y={y}>
          <button role="menuitem">Rename</button>
        </AssistantChatMenu>,
      )
    })
    return container.querySelector<HTMLElement>('[role="menu"]')!
  }

  beforeEach(() => {
    Object.assign(viewport, { width: 640, height: 480, offsetLeft: 0, offsetTop: 0 })
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
    document.body.append(container)
    root = createRoot(container)
    measure = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 140))
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    measure.mockRestore()
    if (originalViewport) {
      Object.defineProperty(window, 'visualViewport', originalViewport)
    } else {
      Reflect.deleteProperty(window, 'visualViewport')
    }
  })

  it('keeps the click position when possible and flips at the bottom right', () => {
    const menu = open(40, 50)
    expect([menu.style.left, menu.style.top]).toEqual(['40px', '50px'])
    open(638, 479)
    expect([menu.style.left, menu.style.top]).toEqual(['432px', '332px'])
    open(-1, 0)
    expect([menu.style.left, menu.style.top]).toEqual(['8px', '8px'])
  })

  it('repositions when the viewport shrinks or pans, and removes listeners on close', () => {
    const menu = open(300, 180)
    Object.assign(viewport, { width: 350, height: 240 })
    viewport.dispatchEvent(new Event('resize'))
    expect([menu.style.left, menu.style.top]).toEqual(['100px', '40px'])
    Object.assign(viewport, { offsetLeft: 310, offsetTop: 190 })
    viewport.dispatchEvent(new Event('scroll'))
    expect([menu.style.left, menu.style.top]).toEqual(['318px', '198px'])
    act(() => root.render(null))
    measure.mockClear()
    window.dispatchEvent(new Event('resize'))
    viewport.dispatchEvent(new Event('scroll'))
    expect(measure).not.toHaveBeenCalled()
  })

  it('constrains oversized menus and keeps the remaining actions scrollable', () => {
    Object.assign(viewport, { width: 150, height: 120 })
    const menu = open(120, 115)
    expect([menu.style.left, menu.style.top]).toEqual(['8px', '8px'])
    expect(menu.style.maxHeight).toBe('104px')
    expect(menu.style.maxWidth).toContain('134px')
    expect(menu.style.minWidth).toContain('134px')
    expect(menu.classList.contains('overflow-auto')).toBe(true)
  })
})
