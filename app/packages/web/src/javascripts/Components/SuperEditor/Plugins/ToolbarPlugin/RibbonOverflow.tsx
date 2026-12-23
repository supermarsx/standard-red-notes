import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'

type Group = { element: HTMLElement; label: string }
type Arrangement = { bar: HTMLElement; folded: Group[]; width: number }
const railWidth = 132

// Reserve one command column only when the original row would overflow.
// Folding from the end keeps familiar commands in place as the pane narrows.
export function ribbonCapacity(widths: number[], available: number, gap: number, reserve: number) {
  const total = widths.reduce((sum, w) => sum + w + gap, 0) - gap
  if (total <= available) {
    return widths.length
  }
  let used = reserve
  let count = 0
  for (const width of widths) {
    if (used + gap + width > available) {
      break
    }
    used += gap + width
    count++
  }
  return count
}

// Keep the actual groups mounted. They own selection, focus and popover anchors,
// and duplicating their controls would also duplicate editor subscriptions.
export default function RibbonOverflow({ panel }: { panel: RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation('editor')
  const [layout, setLayout] = useState<Arrangement>()
  const [open, setOpen] = useState<Group | 'more'>()
  const rail = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const host = panel.current
    if (!host || typeof ResizeObserver === 'undefined') {
      return
    }
    let bar: HTMLElement | undefined
    let groups: Group[] = []
    let previousWidth = -1
    let frame = 0
    const reset = () => {
      for (const { element } of groups) {
        element.removeAttribute('data-ribbon-fold')
      }
    }
    const measure = () => {
      frame = 0
      reset()
      const next = Array.from(host.querySelectorAll<HTMLElement>('.super-toolbar')).find(
        (el) => el.clientWidth && el.querySelector(':scope > .super-toolbar-group'),
      )
      if (next !== bar) {
        if (bar) {
          resize.unobserve(bar)
        }
        bar = next
        if (bar) {
          resize.observe(bar)
        }
      }
      setOpen(undefined)
      if (!bar) {
        setLayout(undefined)
        return
      }
      previousWidth = bar.clientWidth
      const style = getComputedStyle(bar)
      const gap = parseFloat(style.columnGap) || 0
      const available = previousWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      const width = Math.min(railWidth, Math.max(60, available))
      // Temporarily take the rail out of layout to measure the full row.
      bar.setAttribute('data-ribbon-measuring', '')
      const nodes = Array.from(bar.querySelectorAll<HTMLElement>(':scope > .super-toolbar-group'))
      groups = nodes
        .filter((el) => el.offsetWidth > 0)
        .map((element) => ({
          element,
          label: element.getAttribute('aria-label') || element.lastElementChild?.textContent || '…',
        }))
      const other = Array.from(bar.children).filter(
        (el) => el instanceof HTMLElement && el.offsetWidth && !el.classList.contains('super-toolbar-group'),
      )
      const extra = other.reduce((sum, el) => sum + el.getBoundingClientRect().width + gap, 0)
      const count =
        bar.scrollWidth <= bar.clientWidth
          ? groups.length
          : ribbonCapacity(
              groups.map((g) => Math.ceil(g.element.getBoundingClientRect().width)),
              available - extra,
              gap,
              width,
            )
      bar.removeAttribute('data-ribbon-measuring')
      const folded = groups.slice(count)
      if (!folded.length) {
        setLayout(undefined)
        return
      }
      for (const group of folded) {
        group.element.dataset.ribbonFold = 'closed'
      }
      bar.scrollLeft = 0
      setLayout({ bar, folded, width })
    }
    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(measure)
      }
    }
    const resize = new ResizeObserver(() => {
      if (!bar || bar.clientWidth !== previousWidth) {
        schedule()
      }
    })
    resize.observe(host)
    const changes = new MutationObserver((records) => {
      if (
        records.some((record) => {
          if (record.type === 'attributes') {
            return (record.target as Element).classList.contains('super-toolbar-group')
          }
          return [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)].some(
            (node) =>
              node instanceof HTMLElement &&
              (node.matches('.super-toolbar-group,.super-toolbar') || node.querySelector('.super-toolbar-group')),
          )
        })
      ) {
        schedule()
      }
    })
    changes.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-label'] })
    measure()
    document.fonts?.addEventListener('loadingdone', schedule)
    return () => {
      changes.disconnect()
      resize.disconnect()
      document.fonts?.removeEventListener('loadingdone', schedule)
      if (frame) {
        cancelAnimationFrame(frame)
      }
      reset()
    }
  }, [panel])

  useLayoutEffect(() => {
    if (!open) {
      return
    }
    const group = open === 'more' ? undefined : open.element
    if (group) {
      group.dataset.ribbonFold = 'open'
    }
    const closeOutside = (event: Event) => {
      const target = event.target
      if (
        !(target instanceof Element) ||
        rail.current?.contains(target) ||
        group?.contains(target) ||
        target.closest('[data-popover],[role="dialog"],[role="listbox"]')
      ) {
        return
      }
      setOpen(undefined)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return
      }
      event.stopPropagation()
      setOpen(undefined)
      trigger.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', closeOutside, true)
    document.addEventListener('focusin', closeOutside, true)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true)
      document.removeEventListener('focusin', closeOutside, true)
      document.removeEventListener('keydown', escape)
      if (group?.hasAttribute('data-ribbon-fold')) {
        group.dataset.ribbonFold = 'closed'
      }
    }
  }, [open])
  if (!layout) {
    return null
  }
  const { folded, bar, width } = layout
  const direct = folded.length <= 3 ? folded : folded.slice(0, 2)
  const more = t('ribbonMoreGroups', { defaultValue: 'More' })
  const control = (group: Group | 'more', index: number, nested = false) => {
    const label = group === 'more' ? more : group.label
    return (
      <button
        type="button"
        key={index}
        aria-expanded={open === group}
        title={label}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          if (!nested) {
            trigger.current = event.currentTarget
          }
          const keyboard = event.detail === 0
          setOpen(open === group ? undefined : group)
          if (keyboard && open !== group) {
            requestAnimationFrame(() => {
              const panel = group === 'more' ? rail.current?.querySelector('.srn-ribbon-more') : group.element
              panel
                ?.querySelector<HTMLElement>(
                  'button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]',
                )
                ?.focus({ preventScroll: true })
            })
          }
        }}
      >
        <span className="truncate">{label}</span>
        <Icon type="chevron-down" size="small" className="shrink-0" />
      </button>
    )
  }
  return createPortal(
    <div ref={rail} className="srn-ribbon-overflow" style={{ width }}>
      {direct.map((group, i) => control(group, i))}
      {direct.length < folded.length && control('more', direct.length)}
      {open === 'more' && (
        <div className="srn-ribbon-more" role="group" aria-label={more}>
          {folded.slice(2).map((group, i) => control(group, i, true))}
        </div>
      )}
    </div>,
    bar,
  )
}
