import { Children, useId, useRef, useState, type ReactNode, type ComponentProps } from 'react'
import Menu from './Menu'
import MenuItem from './MenuItem'
import Popover from '../Popover/Popover'
import Icon from '../Icon/Icon'
import { inlineArrow } from '@/Hooks/useInterfaceRTL'

/** Utility groups stay keyboard-accessible without extending the parent context menu. */
export default function MenuSubmenu({
  label,
  icon = 'tune',
  children,
}: {
  label: string
  icon?: ComponentProps<typeof Icon>['type']
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const id = useId()
  if (!Children.toArray(children).length) {
    return null
  }
  const close = () => {
    setOpen(false)
    anchor.current?.focus()
  }
  return (
    <>
      <MenuItem
        ref={anchor}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className="md:!py-1"
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (inlineArrow(event.key) === 'end') {
            event.preventDefault()
            event.stopPropagation()
            setOpen(true)
          }
        }}
      >
        <Icon type={icon} className="text-neutral me-2 h-5 w-5 shrink-0" />
        <span>{label}</span>
        <Icon type="chevron-right" className="text-neutral ms-auto h-4 w-4 rtl:-scale-x-100" />
      </MenuItem>
      <Popover
        title={label}
        compactMenu
        open={open}
        togglePopover={close}
        anchorElement={anchor}
        side="inline-end"
        align="start"
        className="py-1"
        overrideZIndex="z-modal"
      >
        <Menu
          id={id}
          a11yLabel={label}
          role="menu"
          className="md:[&_[role=menuitem]]:!py-1"
          onClick={(event) => {
            const target =
              event.target instanceof Element
                ? event.target.closest<HTMLButtonElement>('button[role="menuitem"]')
                : null
            if (
              target &&
              target.closest('menu') === event.currentTarget &&
              !target.disabled &&
              target.getAttribute('aria-haspopup') !== 'menu'
            ) {
              close()
            }
          }}
          onKeyDown={(event) => {
            if (inlineArrow(event.key) === 'start' || event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              close()
            }
          }}
        >
          {children}
        </Menu>
      </Popover>
    </>
  )
}
