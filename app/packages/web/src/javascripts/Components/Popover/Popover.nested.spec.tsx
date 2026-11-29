/** @jest-environment jsdom */
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Popover from './Popover'
import Menu from '../Menu/Menu'
import MenuItem from '../Menu/MenuItem'
import MenuSubmenu from '../Menu/MenuSubmenu'

jest.mock('@/Hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
  MutuallyExclusiveMediaQueryBreakpoints: { sm: 'sm' },
}))
jest.mock('@/NativeMobileWeb/useAndroidBackHandler', () => ({ useAndroidBackHandler: () => () => undefined }))
jest.mock('@/Hooks/useLifecycleAnimation', () => ({
  useLifecycleAnimation: ({ open }: { open: boolean }) => [open, () => undefined],
}))
jest.mock('./PositionedPopoverContent', () => {
  const React = jest.requireActual<typeof import('react')>('react')
  const { createPortal } = jest.requireActual<typeof import('react-dom')>('react-dom')
  const { usePopoverCloseOnClickOutside } = jest.requireActual<typeof import('./Utils/usePopoverCloseOnClickOutside')>(
    './Utils/usePopoverCloseOnClickOutside',
  )
  return {
    __esModule: true,
    default: ({ id, anchorElement, children, togglePopover, childPopovers }: import('./Types').PopoverContentProps) => {
      const [element, setElement] = React.useState<HTMLDivElement | null>(null)
      usePopoverCloseOnClickOutside({
        popoverElement: element,
        anchorElement: anchorElement && 'current' in anchorElement ? anchorElement.current : anchorElement,
        togglePopover,
        childPopovers,
      })
      return createPortal(
        <div ref={setElement} data-popover={id}>
          {children}
        </div>,
        document.body,
      )
    },
  }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('keeps four portaled menu levels open while navigating and dismisses them on an outside click', async () => {
  const action = jest.fn()
  function Example() {
    const [open, setOpen] = useState(true)
    return (
      <Popover open={open} title="Root actions" anchorPoint={{ x: 3, y: 3 }} togglePopover={() => setOpen(false)}>
        <Menu a11yLabel="Root actions">
          <MenuSubmenu label="Level two">
            <MenuSubmenu label="Level three">
              <MenuSubmenu label="Level four">
                <MenuItem onClick={action}>Do action</MenuItem>
              </MenuSubmenu>
            </MenuSubmenu>
          </MenuSubmenu>
        </Menu>
      </Popover>
    )
  }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const button = (label: string) => [...document.querySelectorAll('button')].find((item) => item.textContent === label)
  try {
    await act(async () => root.render(<Example />))
    for (const label of ['Level two', 'Level three', 'Level four']) {
      const trigger = button(label)
      expect(trigger?.getAttribute('aria-haspopup')).toBe('menu')
      await act(async () => trigger?.click())
    }
    expect(document.querySelectorAll('[data-popover]')).toHaveLength(4)
    await act(async () => button('Do action')?.click())
    expect(action).toHaveBeenCalledTimes(1)
    expect(document.querySelectorAll('[data-popover]')).toHaveLength(3)
    await act(async () => container.click())
    expect(document.querySelectorAll('[data-popover]')).toHaveLength(0)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
