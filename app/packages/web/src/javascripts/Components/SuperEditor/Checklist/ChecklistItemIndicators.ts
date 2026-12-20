import i18n from '@/Internationalization/i18n'
import labels from '@/Internationalization/Resources/en/checklistPanel'
import ribbonLabels from '@/Internationalization/Resources/en/ribbonAndChecklist'
import type { ChecklistFlags } from '../Lexical/Nodes/ChecklistItemNode'

const indicatorLabels = {
  ...labels,
  checklistPriority_high: ribbonLabels.checklistPriority_high,
  checklistPriority_low: ribbonLabels.checklistPriority_low,
}

/** These labels are also consumed by browser-owned tooltips outside React. */
export function checklistIndicatorLabel(key: keyof typeof indicatorLabels, count?: number): string {
  return i18n.isInitialized
    ? i18n.t(key, { ns: 'editor', count })
    : indicatorLabels[key].replace('{{count, number}}', String(count))
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/**
 * Touch screens show each badge as an icon only (lists.scss), on the row's text
 * line. The glyphs come from the app's icon set (`@standardrednotes/icons`
 * ic-pin-filled / ic-check-circle; the spec checks the paths still match). The
 * set has no flag, so priority keeps the ⚑ the full badge already uses, drawn
 * by CSS. The icon and the tick count are drawn without text nodes, so the
 * badges' textContent, which desktop shows, is unchanged.
 */
export const CHECKLIST_BADGE_ICON_PATHS = {
  pin: 'M13 10V4H13.75V2.5H6.25V4H7V10L4.5 11.5V13H9.4V17.5H10.6V13H15.5V11.5L13 10Z',
  personal:
    'M10 1.66666C5.41669 1.66666 1.66669 5.41666 1.66669 9.99999C1.66669 14.5833 5.41669 18.3333 10 18.3333C14.5834 18.3333 18.3334 14.5833 18.3334 9.99999C18.3334 5.41666 14.5834 1.66666 10 1.66666ZM10 16.6667C6.32502 16.6667 3.33335 13.675 3.33335 9.99999C3.33335 6.32499 6.32502 3.33332 10 3.33332C13.675 3.33332 16.6667 6.32499 16.6667 9.99999C16.6667 13.675 13.675 16.6667 10 16.6667ZM13.825 6.31666L8.33335 11.8083L6.17502 9.65832L5.00002 10.8333L8.33335 14.1667L15 7.49999L13.825 6.31666Z',
} as const

/** Every badge kind and how its touch icon is drawn: an icon-set path, or the CSS ⚑. */
export const CHECKLIST_BADGE_ICONS: Record<'pin' | 'high' | 'low' | 'personal', 'svg' | 'flag'> = {
  pin: 'svg',
  high: 'flag',
  low: 'flag',
  personal: 'svg',
}
type BadgeKind = keyof typeof CHECKLIST_BADGE_ICONS

function createBadgeIcon(kind: BadgeKind, label: string): HTMLSpanElement {
  const icon = document.createElement('span')
  icon.className = `checklist-item-badge-icon checklist-item-badge-icon--${CHECKLIST_BADGE_ICONS[kind]}`
  // Hidden on desktop (the words show there); on touch it is the badge's only
  // visible content, so it carries the badge's name.
  icon.setAttribute('role', 'img')
  icon.setAttribute('aria-label', label)
  if (CHECKLIST_BADGE_ICONS[kind] === 'svg') {
    const svg = document.createElementNS(SVG_NS, 'svg')
    svg.setAttribute('viewBox', '0 0 20 20')
    svg.setAttribute('focusable', 'false')
    svg.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS(SVG_NS, 'path')
    path.setAttribute('d', CHECKLIST_BADGE_ICON_PATHS[kind as keyof typeof CHECKLIST_BADGE_ICON_PATHS])
    svg.appendChild(path)
    icon.appendChild(svg)
  }
  return icon
}

/** The schedule shell is already noneditable and unmanaged by Lexical. */
export function syncChecklistItemIndicators(
  shell: HTMLElement,
  flags: ChecklistFlags,
  personalTicks: number | null,
): void {
  let indicators = shell.querySelector<HTMLElement>(':scope > [data-checklist-indicators]')
  if (!flags.pinned && flags.priority === 'normal' && personalTicks === null) {
    indicators?.remove()
    return
  }
  const signature = `${flags.pinned}:${flags.priority}:${personalTicks}:${i18n.language ?? ''}`
  if (indicators?.dataset.state === signature) {
    return
  }
  const badges: { kind: BadgeKind; text: string; label: string; count?: number }[] = []
  if (flags.pinned) {
    badges.push({
      kind: 'pin',
      text: checklistIndicatorLabel('checklistPanelPinned'),
      label: checklistIndicatorLabel('checklistPanelPinnedItem'),
    })
  }
  if (flags.priority !== 'normal') {
    const high = flags.priority === 'high'
    badges.push({
      kind: flags.priority,
      text: '⚑ ' + checklistIndicatorLabel(high ? 'checklistPanelPriorityHigh' : 'checklistPanelPriorityLow'),
      label: checklistIndicatorLabel(high ? 'checklistPriority_high' : 'checklistPriority_low'),
    })
  }
  if (personalTicks !== null) {
    badges.push({
      kind: 'personal',
      count: personalTicks,
      text: checklistIndicatorLabel('checklistPanelTickBadge', personalTicks),
      label: checklistIndicatorLabel('checklistPanelPersonalTicks', personalTicks),
    })
  }
  if (!indicators) {
    indicators = document.createElement('span')
    indicators.setAttribute('data-checklist-indicators', '')
    indicators.className = 'checklist-item-indicators'
    shell.prepend(indicators)
  }
  indicators.dataset.state = signature
  const label = badges.map((badge) => badge.label).join(' · ')
  indicators.setAttribute('aria-label', label)
  indicators.title = label
  indicators.replaceChildren(
    ...badges.map(({ kind, text, label, count }) => {
      const span = document.createElement('span')
      span.className = `checklist-item-badge checklist-item-badge--${kind}`
      span.setAttribute('aria-label', label)
      span.appendChild(createBadgeIcon(kind, label))
      const words = document.createElement('span')
      words.className = 'checklist-item-badge-text'
      words.textContent = text
      span.appendChild(words)
      if (count !== undefined) {
        // The bare number beside the touch icon, drawn by CSS so it adds no text.
        span.setAttribute(
          'data-checklist-badge-count',
          new Intl.NumberFormat(i18n.resolvedLanguage || undefined).format(count),
        )
      }
      return span
    }),
  )
}
