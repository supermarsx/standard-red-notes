/** @jest-environment jsdom */
import { getPositionedPopoverStyles } from './GetPositionedPopoverStyles'
import type { PopoverAlignment, PopoverPlacement } from './Types'

jest.mock('@/Utils', () => ({ isMobileScreen: () => false }))

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true }) })
})

const position = (rtl: boolean, side: PopoverPlacement, align: PopoverAlignment, anchorX = 400) =>
  getPositionedPopoverStyles({
    rtl,
    side,
    align,
    anchorRect: new DOMRect(anchorX, 120, 50, 25),
    popoverRect: new DOMRect(0, 0, 200, 80),
    documentRect: new DOMRect(0, 0, 1024, 600),
  })!

it('aligns dropdowns with the logical edge of the anchor and preserves center alignment', () => {
  expect(position(false, 'bottom', 'start')['--translate-x']).toBe('400px')
  expect(position(true, 'bottom', 'start')['--translate-x']).toBe('250px')
  expect(position(true, 'top', 'end')['--translate-x']).toBe('400px')
  expect(position(true, 'bottom', 'center')['--translate-x']).toBe('325px')
})

it('opens nested menus toward the inline end and flips when that viewport edge is full', () => {
  expect(position(false, 'inline-end', 'start')['--translate-x']).toBe('450px')
  expect(position(true, 'inline-end', 'start')['--translate-x']).toBe('200px')
  expect(position(true, 'inline-end', 'start', 10)['--translate-x']).toBe('60px')
  expect(position(true, 'right', 'start')['--translate-x']).toBe('450px')
  expect(position(true, 'inline-end', 'end')['--translate-y']).toBe('65px')
})
