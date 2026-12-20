import { resolve } from 'node:path'
import { compile } from 'sass'
import { parse } from 'postcss'

// Inspect the compiled selectors rather than relying on jsdom's native picker
// support. The mounted toolbar and checklist tests cover actual portal roots.
const css = parse(compile(resolve(__dirname, 'Ribbon.scss')).css)

function declarations(selector: string, property?: string) {
  const styles: Record<string, string> = {}
  css.walkRules((rule) => {
    if (!rule.selector.includes(selector)) return
    if (property && !rule.some((node) => node.type === 'decl' && node.prop === property)) return
    rule.walkDecls((decl) => {
      styles[decl.prop] = decl.value
    })
  })
  return styles
}

describe('ribbon dropdown palette', () => {
  it('uses the app scheme for native and customizable menus without affecting unrelated selects', () => {
    expect(declarations('::picker(select)')).toMatchObject({
      appearance: 'base-select',
      'background-color': 'var(--sn-stylekit-background-color)',
      color: 'var(--sn-stylekit-foreground-color)',
    })
    expect(declarations('optgroup')).toMatchObject({
      'background-color': 'var(--sn-stylekit-background-color)',
      color: 'var(--sn-stylekit-foreground-color)',
    })
    css.walkRules((rule) => {
      if (rule.selector.includes('::picker(select)')) {
        expect(rule.selector).toContain('#super-mobile-toolbar')
        expect(rule.selector).toContain('.srn-ribbon-popup')
        expect(rule.parent?.type).toBe('atrule')
      }
    })
    expect(declarations('.srn-ribbon-popup')['color-scheme']).toContain('--sn-stylekit-theme-type')
  })

  it.each([':checked', 'aria-selected', 'aria-current', 'aria-checked', 'data-active-item'])(
    'pairs the selected background and foreground for %s',
    (state) => {
      expect(declarations(state, 'background-color')).toMatchObject({
        'background-color': 'var(--sn-stylekit-info-color)',
        color: 'var(--sn-stylekit-info-contrast-color)',
      })
    },
  )

  it('keeps focus visible and disabled items distinct', () => {
    expect(declarations('.srn-ribbon-popup :is(button, input, textarea):focus-visible').outline).toContain(
      '--sn-stylekit-info-color',
    )
    expect(declarations(':is(:disabled, [aria-disabled=true], [data-disabled])')).toMatchObject({
      color: 'var(--sn-stylekit-neutral-color)',
      cursor: 'not-allowed',
    })
  })
})
