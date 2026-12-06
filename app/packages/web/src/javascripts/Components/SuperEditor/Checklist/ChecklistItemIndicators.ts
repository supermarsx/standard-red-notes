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
  const badges: { kind: string; text: string; label: string }[] = []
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
    ...badges.map(({ kind, text, label }) => {
      const span = document.createElement('span')
      span.className = `checklist-item-badge checklist-item-badge--${kind}`
      span.textContent = text
      span.setAttribute('aria-label', label)
      return span
    }),
  )
}
