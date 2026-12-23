import type { Ref } from 'react'
import Icon from '@/Components/Icon/Icon'
import ToolbarButton from './ToolbarButton'

export default function LayoutRibbonButton({
  label,
  value,
  icon,
  open,
  active,
  anchor,
  onSelect,
}: {
  label: string
  value?: string
  icon: string
  open: boolean
  active?: boolean
  anchor: Ref<HTMLButtonElement>
  onSelect: () => void
}) {
  return (
    <ToolbarButton
      name={label}
      aria-label={label}
      aria-expanded={open}
      ref={anchor}
      onSelect={onSelect}
      aria-description={value}
      className="srn-layout-command aria-expanded:bg-info-backdrop"
    >
      <Icon type={icon} size="small" className="text-passive-0 shrink-0" />
      <span className="ms-1.5 flex min-w-0 flex-1 flex-col items-start whitespace-nowrap">
        <span className="max-w-full truncate text-xs leading-tight font-medium">{label}</span>
        {value && (
          <span title={value} className="text-passive-1 max-w-full truncate text-[11px] leading-tight">
            {value}
          </span>
        )}
      </span>
      {active && <span className="bg-info ms-1.5 h-1.5 w-1.5 shrink-0 rounded-full" aria-hidden="true" />}
      <Icon type="chevron-down" size="small" className="text-passive-0 ms-1.5 shrink-0" />
    </ToolbarButton>
  )
}
