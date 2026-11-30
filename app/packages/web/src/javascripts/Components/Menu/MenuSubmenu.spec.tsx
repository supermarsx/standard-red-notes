/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import Menu from './Menu'
import MenuItem from './MenuItem'
import MenuSubmenu from './MenuSubmenu'

jest.mock('../Popover/Popover', () => ({
  __esModule: true,
  default: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => document.documentElement.removeAttribute('dir'))
it.each(['ltr', 'rtl'])('applies %s menu arrows and restores focus after activation', (dir) => {
  document.documentElement.dir = dir
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container),
    activate = jest.fn()
  act(() =>
    root.render(
      <Menu a11yLabel="Note actions">
        <MenuSubmenu label="Export & print">
          <MenuItem onClick={activate}>Print note</MenuItem>
        </MenuSubmenu>
        <MenuSubmenu label="Empty">{false}</MenuSubmenu>
      </Menu>,
    ),
  )
  expect(container.textContent).not.toContain('Print note')
  expect(container.textContent).not.toContain('Empty')
  const button = container.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!
  const openKey = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
  const closeKey = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft'
  act(() => button.dispatchEvent(new KeyboardEvent('keydown', { key: closeKey, bubbles: true })))
  expect(button.getAttribute('aria-expanded')).toBe('false')
  act(() => button.dispatchEvent(new KeyboardEvent('keydown', { key: openKey, bubbles: true })))
  const submenu = container.querySelector<HTMLElement>('[role="menu"]')!
  expect(button.getAttribute('aria-expanded')).toBe('true')
  act(() => submenu.querySelector<HTMLButtonElement>('button')!.click())
  expect(activate).toHaveBeenCalledTimes(1)
  expect(container.textContent).not.toContain('Print note')
  expect(document.activeElement).toBe(button)
  act(() => button.click())
  const reopened = container.querySelector<HTMLElement>('[role="menu"]')!
  act(() => reopened.dispatchEvent(new KeyboardEvent('keydown', { key: closeKey, bubbles: true })))
  expect(button.getAttribute('aria-expanded')).toBe('false')
  act(() => root.unmount())
  container.remove()
})
