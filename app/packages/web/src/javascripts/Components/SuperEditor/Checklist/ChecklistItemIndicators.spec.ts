/**
 * Touch screens show each checklist badge as an icon only (lists.scss); desktop
 * shows the words. Both live in the same DOM, so this guards the icon half:
 * every kind has a glyph, the glyphs are the app icon set's, the icon carries
 * the badge's name, and none of it adds text that desktop would show.
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  CHECKLIST_BADGE_ICON_PATHS,
  CHECKLIST_BADGE_ICONS,
  syncChecklistItemIndicators,
} from './ChecklistItemIndicators'

const ICON_SET = join(__dirname, '..', '..', '..', '..', '..', '..', 'icons', 'src', 'Icons')

function render(pinned: boolean, priority: 'high' | 'normal' | 'low', ticks: number | null) {
  const shell = document.createElement('span')
  syncChecklistItemIndicators(shell, { version: 1, pinned, priority }, ticks)
  return shell.querySelector<HTMLElement>('[data-checklist-indicators]')
}

describe('checklist badge icons', () => {
  it('keeps the words desktop shows: the icons and the count add no text', () => {
    expect(render(true, 'high', 2)?.textContent).toBe('Pinned⚑ High☑ 2')
    expect(render(false, 'low', null)?.textContent).toBe('⚑ Low')
    expect(render(false, 'normal', null)).toBeNull()
  })

  it('gives every badge kind an icon with the badge name, and the tick badge its bare count', () => {
    const indicators = render(true, 'high', 12)!
    const badges = [...indicators.querySelectorAll<HTMLElement>('.checklist-item-badge')]
    expect(badges.map((badge) => badge.className)).toEqual([
      'checklist-item-badge checklist-item-badge--pin',
      'checklist-item-badge checklist-item-badge--high',
      'checklist-item-badge checklist-item-badge--personal',
    ])
    for (const badge of badges) {
      const icon = badge.querySelector('.checklist-item-badge-icon')!
      expect(icon.getAttribute('role')).toBe('img')
      expect(icon.getAttribute('aria-label')).toBeTruthy()
      expect(icon.getAttribute('aria-label')).toBe(badge.getAttribute('aria-label'))
      const kind = badge.className.split('--')[1] as keyof typeof CHECKLIST_BADGE_ICONS
      expect(icon.classList.contains(`checklist-item-badge-icon--${CHECKLIST_BADGE_ICONS[kind]}`)).toBe(true)
      if (CHECKLIST_BADGE_ICONS[kind] === 'svg') {
        expect(icon.querySelector('svg path')?.getAttribute('d')).toBeTruthy()
      }
      // Every text node sits in the words span (shown on desktop, hidden on touch).
      const walker = document.createTreeWalker(badge, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        expect(walker.currentNode.parentElement?.classList.contains('checklist-item-badge-text')).toBe(true)
      }
    }
    expect(badges[2].getAttribute('data-checklist-badge-count')).toBe('12')
    expect(badges[0].hasAttribute('data-checklist-badge-count')).toBe(false)
    expect(render(false, 'low', null)!.querySelector('.checklist-item-badge-icon--flag')).not.toBeNull()
  })

  it('maps every kind, and draws the svg kinds with the app icon set paths', () => {
    expect(Object.keys(CHECKLIST_BADGE_ICONS).sort()).toEqual(['high', 'low', 'personal', 'pin'])
    const svgKinds = Object.entries(CHECKLIST_BADGE_ICONS)
      .filter(([, icon]) => icon === 'svg')
      .map(([kind]) => kind)
      .sort()
    expect(Object.keys(CHECKLIST_BADGE_ICON_PATHS).sort()).toEqual(svgKinds)
    const source = { pin: 'ic-pin-filled.svg', personal: 'ic-check-circle.svg' } as const
    for (const [kind, file] of Object.entries(source)) {
      const svg = readFileSync(join(ICON_SET, file), 'utf8')
      expect(svg).toContain('viewBox="0 0 20 20"')
      expect(svg).toContain(`d="${CHECKLIST_BADGE_ICON_PATHS[kind as keyof typeof source]}"`)
    }
  })
})
