import { classNames } from '@standardrednotes/snjs'
import { ReactNode, useState, useRef, useEffect, useId, isValidElement } from 'react'
import { Tooltip, TooltipAnchor, TooltipOptions, useTooltipStore } from '@ariakit/react'
import { Slot } from '@radix-ui/react-slot'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import { getPositionedPopoverStyles } from '../Popover/GetPositionedPopoverStyles'
import { getAdjustedStylesForNonPortalPopover } from '../Popover/Utils/getAdjustedStylesForNonPortal'
import { useLongPressEvent } from '@/Hooks/useLongPress'
import { PopoverSide } from '../Popover/Types'
import { getScrollParent } from '@/Utils'
import { useTranslation } from 'react-i18next'
import { translateTooltip } from './translateTooltip'

const StyledTooltip = ({
  children,
  className,
  label,
  localizeLabel = true,
  showOnMobile = false,
  showOnHover = true,
  interactive = false,
  type = 'label',
  side,
  documentElement,
  closeOnClick = true,
  portal = true,
  ...props
}: {
  children: ReactNode
  label: NonNullable<ReactNode>
  localizeLabel?: boolean
  className?: string
  showOnMobile?: boolean
  showOnHover?: boolean
  interactive?: boolean
  type?: 'label' | 'description'
  side?: PopoverSide
  documentElement?: HTMLElement
  closeOnClick?: boolean
} & Partial<TooltipOptions>) => {
  const [forceOpen, setForceOpen] = useState<boolean | undefined>()
  const { i18n } = useTranslation()
  const translatedLabel = localizeLabel && typeof label === 'string' ? translateTooltip(label, i18n) : label
  const labelId = useId()
  const childProps = isValidElement<{ 'aria-label'?: string; 'aria-labelledby'?: string }>(children)
    ? children.props
    : undefined
  const providesLabel = type === 'label' && !childProps?.['aria-label'] && !childProps?.['aria-labelledby']

  const isMobile = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)
  const tooltip = useTooltipStore({
    timeout: isMobile && showOnMobile ? 100 : 500,
    hideTimeout: 0,
    skipTimeout: 0,
    open: forceOpen,
  })

  const anchorRef = useRef<HTMLElement>(null)
  const { attachEvents: attachLongPressEvents, cleanupEvents: cleanupLongPressEvents } = useLongPressEvent(
    anchorRef,
    () => {
      tooltip.show()
      setTimeout(() => {
        tooltip.hide()
      }, 2000)
    },
  )

  useEffect(() => {
    if (!isMobile || !showOnMobile) {
      return
    }

    attachLongPressEvents()

    return () => {
      cleanupLongPressEvents()
    }
  }, [attachLongPressEvents, cleanupLongPressEvents, isMobile, showOnMobile])

  const clickProps = isMobile
    ? {}
    : {
        onClick: () => {
          if (closeOnClick) {
            tooltip.hide()
          }
        },
      }

  useEffect(() => {
    const anchor = anchorRef.current
    if (!anchor) {
      return
    }

    const scrollParent = getScrollParent(anchor)
    if (!scrollParent) {
      return
    }

    const handleScroll = () => {
      tooltip.hide()
    }

    scrollParent.addEventListener('scroll', handleScroll)
    return () => {
      scrollParent.removeEventListener('scroll', handleScroll)
    }
  }, [tooltip])

  if (isMobile && !showOnMobile) {
    return <>{children}</>
  }

  return (
    <>
      {providesLabel && (
        <div id={labelId} hidden>
          {translatedLabel}
        </div>
      )}
      <TooltipAnchor
        {...clickProps}
        data-styled-tooltip-anchor=""
        aria-labelledby={providesLabel ? labelId : undefined}
        onBlur={() => setForceOpen(undefined)}
        store={tooltip}
        render={<Slot ref={anchorRef} />}
        showOnHover={showOnHover}
      >
        {children}
      </TooltipAnchor>
      <Tooltip
        tabIndex={undefined}
        autoFocusOnShow={!showOnHover}
        store={tooltip}
        className={classNames(
          'srn-tooltip-surface z-tooltip',
          'opacity-60 transition-opacity duration-75 [&[data-enter]]:opacity-100 [&[data-leave]]:opacity-60',
          'focus-visible:shadow-none focus-visible:outline-none',
          className,
        )}
        updatePosition={() => {
          const { popoverElement, anchorElement, open } = tooltip.getState()

          if (!interactive && popoverElement) {
            popoverElement.style.pointerEvents = 'none'
          }

          const documentElementForPopover = documentElement || document.querySelector('.main-ui-view')

          if (!popoverElement || !anchorElement || !documentElementForPopover || !open) {
            return
          }

          const anchorRect = anchorElement.getBoundingClientRect()
          const popoverRect = popoverElement.getBoundingClientRect()
          const documentRect = documentElementForPopover.getBoundingClientRect()

          const styles = getPositionedPopoverStyles({
            align: 'center',
            side: side || 'bottom',
            anchorRect,
            popoverRect,
            documentRect,
            disableMobileFullscreenTakeover: true,
            disableApplyingMobileWidth: true,
            offset: props.gutter ? props.gutter : 6,
          })

          if (!styles) {
            return
          }

          for (const [key, value] of Object.entries(styles)) {
            popoverElement.style.setProperty(key, value)
          }

          if (!portal) {
            const adjustedStyles = getAdjustedStylesForNonPortalPopover(
              popoverElement,
              styles,
              props.portalElement instanceof HTMLElement ? props.portalElement : undefined,
            )
            popoverElement.style.setProperty('--translate-x', adjustedStyles['--translate-x'])
            popoverElement.style.setProperty('--translate-y', adjustedStyles['--translate-y'])
          }
        }}
        {...props}
      >
        {translatedLabel}
      </Tooltip>
    </>
  )
}

export default StyledTooltip
