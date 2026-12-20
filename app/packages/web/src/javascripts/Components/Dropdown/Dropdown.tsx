import Icon from '@/Components/Icon/Icon'
import { DropdownItem } from './DropdownItem'
import { classNames } from '@standardrednotes/snjs'
import {
  Select,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectLabel,
  SelectPopover,
  SelectStoreProps,
  useSelectStore,
} from '@ariakit/react'
import { KeyboardKey } from '@standardrednotes/ui-services'

export type DropdownGroup = { id: string; label: string; items: readonly DropdownItem[] }

type DropdownProps = {
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  classNameOverride?: {
    wrapper?: string
    button?: string
    popover?: string
  }
  fullWidth?: boolean
  popoverPlacement?: SelectStoreProps['placement']
  showLabel?: boolean
  portal?: boolean
} & ({ items: readonly DropdownItem[]; groups?: never } | { groups: readonly DropdownGroup[]; items?: never })

const Dropdown = ({
  label,
  value,
  onChange,
  items,
  groups,
  disabled,
  fullWidth,
  classNameOverride = {},
  popoverPlacement,
  showLabel,
  portal = false,
}: DropdownProps) => {
  const select = useSelectStore({
    value,
    setValue: onChange,
    placement: popoverPlacement || 'top',
  })

  const isExpanded = select.useState('open')

  const currentItem =
    items?.find((item) => item.value === value) ??
    groups?.flatMap((group) => group.items).find((item) => item.value === value)

  const renderItem = (item: DropdownItem) => (
    <SelectItem
      className="group text-text hover:bg-contrast hover:text-foreground [&[data-active-item]]:bg-info [&[data-active-item]]:text-info-contrast flex min-w-0 cursor-pointer items-center overflow-hidden bg-transparent px-3 py-1.5 text-sm"
      key={item.value}
      value={item.value}
      disabled={item.disabled}
    >
      {item.icon ? (
        <div className="me-3 flex shrink-0">
          <Icon type={item.icon} className={item.iconClassName ?? ''} size="small" />
        </div>
      ) : null}
      <div className="truncate text-base lg:text-sm">{item.label}</div>
    </SelectItem>
  )

  return (
    <div
      className={classNameOverride.wrapper}
      onKeyDown={(event) => {
        if (event.key === KeyboardKey.Escape && isExpanded) {
          event.stopPropagation()
          select.hide()
        }
      }}
    >
      <SelectLabel className={!showLabel ? 'sr-only' : ''} store={select}>
        {label}
      </SelectLabel>
      <Select
        className={classNames(
          'border-passive-3 bg-default text-foreground md:translucent-ui:bg-transparent flex w-full max-w-full min-w-55 items-center justify-between rounded border px-3.5 py-1.5 text-sm',
          disabled && 'opacity-50',
          classNameOverride.button,
          !fullWidth && 'md:w-fit',
        )}
        store={select}
        disabled={disabled}
      >
        <div className="flex min-w-0 items-center overflow-hidden">
          {currentItem?.icon ? (
            <div className="me-2 flex shrink-0">
              <Icon type={currentItem.icon} className={currentItem.iconClassName ?? ''} size="small" />
            </div>
          ) : null}
          <div className="truncate text-base lg:text-sm">{currentItem?.label}</div>
        </div>
        <Icon type="chevron-down" size="normal" className={isExpanded ? 'rotate-180' : ''} />
      </Select>
      <SelectPopover
        store={select}
        className={classNames(
          'z-dropdown-menu border-passive-3 bg-default max-h-[var(--popover-available-height)] w-[var(--popover-anchor-width)] overflow-y-auto rounded border py-1 [backdrop-filter:var(--popover-backdrop-filter)]',
          classNameOverride.popover,
        )}
        portal={portal}
      >
        {groups
          ? groups.map((group) => (
              <SelectGroup key={group.id} className="border-border border-t pt-1 first:border-t-0 first:pt-0">
                <SelectGroupLabel className="text-passive-0 px-3 py-1 text-xs font-semibold">
                  {group.label}
                </SelectGroupLabel>
                {group.items.map(renderItem)}
              </SelectGroup>
            ))
          : items?.map(renderItem)}
      </SelectPopover>
    </div>
  )
}

export default Dropdown
