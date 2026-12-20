import { ComponentProps, ComponentPropsWithoutRef, forwardRef, MouseEventHandler, ReactNode, Ref } from 'react'
import Icon from '@/Components/Icon/Icon'
import { FOCUSABLE_BUT_NOT_TABBABLE } from '@/Constants/Constants'
import { classNames } from '@standardrednotes/utils'
import { PlatformedKeyboardShortcut } from '@standardrednotes/ui-services'
import { KeyboardShortcutIndicator } from '../KeyboardShortcutIndicator/KeyboardShortcutIndicator'
import MenuListItem from './MenuListItem'

export interface MenuItemProps extends ComponentPropsWithoutRef<'button'> {
  children: ReactNode
  onClick?: MouseEventHandler<HTMLButtonElement>
  onBlur?: (event: { relatedTarget: EventTarget | null }) => void
  className?: string
  icon?: ComponentProps<typeof Icon>['type']
  iconClassName?: string
  tabIndex?: number
  disabled?: boolean
  shortcut?: PlatformedKeyboardShortcut
}

const MenuItem = forwardRef(
  (
    {
      children,
      className = '',
      icon,
      iconClassName = 'w-6 h-6 md:w-5 md:h-5 text-neutral me-2',
      tabIndex,
      shortcut,
      disabled,
      ...props
    }: MenuItemProps,
    ref: Ref<HTMLButtonElement>,
  ) => {
    return (
      <MenuListItem>
        <button
          ref={ref}
          role="menuitem"
          tabIndex={typeof tabIndex === 'number' ? tabIndex : FOCUSABLE_BUT_NOT_TABBABLE}
          className={classNames(
            'flex w-full cursor-pointer border-0 bg-transparent px-3 py-2.5 text-start select-none md:py-1.5',
            'text-mobile-menu-item text-text enabled:hover:bg-passive-3 enabled:hover:text-foreground',
            'focus:bg-info-backdrop md:text-tablet-menu-item lg:text-menu-item focus:shadow-none',
            'disabled:cursor-not-allowed disabled:opacity-60',
            className,
            className.includes('items-') ? '' : 'items-center',
          )}
          disabled={disabled}
          {...props}
        >
          {shortcut && <KeyboardShortcutIndicator className="me-2" shortcut={shortcut} />}
          {icon ? <Icon type={icon} className={classNames('flex-shrink-0', iconClassName)} /> : null}
          {children}
        </button>
      </MenuListItem>
    )
  },
)

export default MenuItem
