import Popover from '@/Components/Popover/Popover'
import type { PopoverProps } from '@/Components/Popover/Types'

// The app places desktop popovers beside the toolbar or in a portal. Mobile
// sheets also forward className to the surface that contains the controls.
export default function RibbonPopover(props: PopoverProps) {
  return <Popover {...props} className={`srn-ribbon-popup ${props.className ?? ''}`} />
}
