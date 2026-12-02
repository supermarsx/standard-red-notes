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
      className="aria-expanded:bg-info-backdrop"
    >
      <Icon type={icon} size="small" className="text-passive-0 shrink-0" />
      <span className="ms-1.5 flex flex-col items-start whitespace-nowrap">
        <span className="text-xs leading-tight font-medium">{label}</span>
        {value && <span className="text-passive-1 text-[11px] leading-tight">{value}</span>}
      </span>
      {active && <span className="bg-info ms-1.5 h-1.5 w-1.5 shrink-0 rounded-full" aria-hidden="true" />}
      <Icon type="chevron-down" size="small" className="text-passive-0 ms-1.5 shrink-0" />
    </ToolbarButton>
  )
}
