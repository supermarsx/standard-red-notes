/**
 * The touch-screen half of checklist rows lives in CSS, which jsdom cannot lay
 * out, so this compiles lists.scss and asserts on the rules themselves. The
 * behaviour was verified in WebKit with iPhone emulation; these guard the rules
 * against being "tidied" away, and against leaking onto desktop layouts.
 */
import { join } from 'path'
import { compile } from 'sass'

const STYLESHEET = join(__dirname, '..', 'Lexical', 'Theme', 'lists.scss')
const TOUCH_MEDIA = '@media (hover: none) and (pointer: coarse)'

const css = () => compile(STYLESHEET).css
/** The touch subline: a shell with a visible due date (badges do not make one). */
const SUBLINE = '> .checklist-due-shell:has(> .checklist-due-label:not([hidden]))'
/** The badges, positioned against the row. */
const BADGES = '> .checklist-due-shell > .checklist-item-indicators'

/** The body of the touch-screen media block. */
function touchBlock(): string {
  const source = css()
  const start = source.indexOf(TOUCH_MEDIA)
  expect(start).toBeGreaterThan(-1)
  let depth = 0
  for (let index = source.indexOf('{', start); index < source.length; index++) {
    if (source[index] === '{') {
      depth++
    } else if (source[index] === '}' && --depth === 0) {
      return source.slice(start, index + 1)
    }
  }
  throw new Error('unterminated media block')
}

/** Every `selector { declarations }` rule in a block, flattened. */
function rules(block: string): { selector: string; body: string }[] {
  const inner = block.slice(block.indexOf('{') + 1, block.lastIndexOf('}'))
  return [...inner.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector.trim(),
    body,
  }))
}

/** Comments in the stylesheet survive compilation and can lead a declaration. */
const declares = (body: string, declaration: string) =>
  body
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(';')
    .some((part) => part.trim() === declaration)

describe('checklist rows on touch screens (lists.scss)', () => {
  it('floats the schedule shell to the line end so the end of the text stays a caret position', () => {
    const shell = rules(touchBlock()).find(
      ({ selector, body }) =>
        selector.endsWith('> .checklist-due-shell') &&
        !selector.includes(':not([data-checklist-expanded])') &&
        declares(body, 'float: inline-end'),
    )
    expect(shell).toBeDefined()
    expect(shell?.selector).toContain('[contenteditable=true] .Lexical__listItemUnchecked')
    const row = rules(touchBlock()).find(({ body }) => declares(body, 'display: flow-root'))
    expect(row?.selector).toContain('.Lexical__listItemChecked:not(.Lexical__nestedListItem)')
  })

  it('collapses a row to one ellipsized line only while it is not expanded, focused or scheduling', () => {
    const collapsed = rules(touchBlock()).find(({ body }) => declares(body, 'text-overflow: ellipsis'))
    expect(collapsed).toBeDefined()
    expect(declares(collapsed!.body, 'white-space: nowrap')).toBe(true)
    expect(declares(collapsed!.body, 'overflow: hidden')).toBe(true)
    for (const guard of [
      ':not([data-checklist-expanded])',
      ':not(:focus-within)',
      ':not(:has(> .checklist-due-shell[data-checklist-schedule-open]))',
    ]) {
      expect(collapsed!.selector).toContain(guard)
    }
    // Read-only notes have no caret to expand a row with, so they never collapse.
    expect(collapsed!.selector.startsWith('[contenteditable=true] ')).toBe(true)
  })

  it('shows a due date as a full-width subline under the text, collapsed or expanded', () => {
    const block = rules(touchBlock())
    const subline = block.find(({ selector }) => selector.endsWith(SUBLINE))
    expect(subline).toBeDefined()
    // Not scoped to editable notes, and not to an expanded row: the date is always visible.
    expect(subline!.selector).not.toContain('contenteditable')
    expect(subline!.selector).not.toContain('data-checklist-expanded')
    expect(subline!.selector).toContain('.Lexical__listItemChecked:not(.Lexical__nestedListItem)')
    expect(subline!.selector).toContain('.Lexical__listItemUnchecked:not(.Lexical__nestedListItem)')
    for (const declaration of [
      'display: flex',
      // A float, not a block: decoration propagates into blocks and would strike a completed row's date.
      'float: inline-start',
      'clear: both',
      'width: 100%',
      // Aligned with the text: the row's own padding clears the checkbox.
      'margin-inline-start: 0',
    ]) {
      expect(declares(subline!.body, declaration)).toBe(true)
    }
    expect(subline!.body).not.toMatch(/display:\s*block/)
    // It must beat the editable rows' `float: inline-end` for the icon-only shell.
    const iconOnly = block.find(
      ({ selector, body }) => selector.endsWith('> .checklist-due-shell') && declares(body, 'float: inline-end'),
    )
    expect(iconOnly).toBeDefined()

    // One line: the date ellipsizes rather than wraps (an open schedule panel may wrap).
    const line = block.find(({ selector }) => selector.endsWith(`${SUBLINE}:not([data-checklist-schedule-open])`))
    for (const declaration of ['flex-wrap: nowrap', 'overflow: hidden', 'white-space: nowrap']) {
      expect(declares(line!.body, declaration)).toBe(true)
    }
    const label = block.find(({ selector }) => selector.endsWith(`${SUBLINE} > .checklist-due-label`))
    expect(declares(label!.body, 'text-overflow: ellipsis')).toBe(true)
    expect(declares(label!.body, 'min-width: 0')).toBe(true)

    const container = block.find(
      ({ selector, body }) =>
        selector.endsWith(':has(> .checklist-due-shell > .checklist-due-label:not([hidden]))') &&
        declares(body, 'display: flow-root'),
    )
    expect(container).toBeDefined()
    // Badges no longer make a subline.
    expect(
      block.some(({ selector }) => /:has\([^)]*checklist-due-label[^)]*checklist-item-indicators/.test(selector)),
    ).toBe(false)
  })

  it('shows the badges as icons only, on the first text line at the inline end, read-only notes included', () => {
    const block = rules(touchBlock())
    const badges = block.find(({ selector }) => selector.endsWith(BADGES) && !selector.includes('contenteditable'))
    expect(badges).toBeDefined()
    // Out of the line (never the non-editable inline at the line end that sends a touch caret to the next row).
    for (const declaration of [
      'position: absolute',
      'inset-block-start: 0',
      'inset-inline-end: 0.125rem',
      'height: var(--line-height)',
    ]) {
      expect(declares(badges!.body, declaration)).toBe(true)
    }
    const part = (name: string) =>
      block.find(({ selector }) => selector.endsWith(`${BADGES} > .checklist-item-badge${name}`))
    expect(declares(part(' > .checklist-item-badge-text')!.body, 'display: none')).toBe(true)
    expect(declares(part(' > .checklist-item-badge-icon')!.body, 'display: inline-flex')).toBe(true)
    expect(
      declares(part('[data-checklist-badge-count]::after')!.body, 'content: attr(data-checklist-badge-count)'),
    ).toBe(true)
    // Compact: no pill border or padding, text no larger than the date's.
    const badge = part('')!
    expect(declares(badge.body, 'border: 0')).toBe(true)
    expect(declares(badge.body, 'padding: 0')).toBe(true)
    expect(declares(badge.body, 'font-size: 0.75rem')).toBe(true)
  })

  it('reserves end padding for each icon so the text ellipsizes before them', () => {
    const block = rules(touchBlock())
    const padded = block.find(
      ({ selector, body }) =>
        selector.endsWith(':has(> .checklist-due-shell > .checklist-item-indicators)') &&
        body.includes('padding-inline-end: max('),
    )
    expect(padded).toBeDefined()
    for (const slot of ['--srn-badge-pin', '--srn-badge-flag', '--srn-badge-ticks']) {
      expect(padded!.body).toContain(`var(${slot})`)
      expect(block.some(({ body }) => declares(body, `${slot}: 0px`))).toBe(true)
    }
    const slot = (kind: string, declaration: string) =>
      block.find(
        ({ selector, body }) =>
          selector.endsWith(`> .checklist-due-shell > .checklist-item-indicators > ${kind})`) &&
          declares(body, declaration),
      )
    expect(slot('.checklist-item-badge--pin', '--srn-badge-pin: 1.125rem')).toBeDefined()
    expect(
      slot(':is(.checklist-item-badge--high, .checklist-item-badge--low)', '--srn-badge-flag: 1.125rem'),
    ).toBeDefined()
    expect(slot('.checklist-item-badge--personal', '--srn-badge-ticks: 2.25rem')).toBeDefined()
  })

  it('gives a row without a due date no subline, but keeps its badge icons while collapsed', () => {
    const block = rules(touchBlock())
    const collapsedShell = (suffix: string, declaration: string) =>
      block.find(
        ({ selector, body }) =>
          selector.includes(':not([data-checklist-expanded])') &&
          selector.endsWith(`> .checklist-due-shell:not(:has(> .checklist-due-label:not([hidden])))${suffix}`) &&
          declares(body, declaration),
      )
    expect(collapsedShell('', 'display: none')).toBeDefined()
    // No date but badges: the shell has no box, its positioned badges still show.
    expect(collapsedShell(':has(> .checklist-item-indicators)', 'display: contents')).toBeDefined()
    // A collapsed subline drops the controls' reserved box, so it is only as tall as the date.
    const controls = block.find(
      ({ selector, body }) =>
        selector.includes(':not([data-checklist-expanded])') &&
        selector.endsWith('> .checklist-due-shell > .checklist-due-controls') &&
        declares(body, 'display: none'),
    )
    expect(controls).toBeDefined()
    // The collapsed row no longer pulls the shell back inline onto the clipped line.
    expect(block.some(({ body }) => declares(body, 'float: none'))).toBe(false)
  })

  it('stops a double-tap from zooming', () => {
    const row = rules(touchBlock()).find(({ body }) => declares(body, 'touch-action: manipulation'))
    expect(row?.selector).toContain('.Lexical__listItemUnchecked:not(.Lexical__nestedListItem)')
  })

  it('suppresses the callout, and text selection only while a press is pending', () => {
    const block = rules(touchBlock())
    expect(block.some(({ body }) => declares(body, '-webkit-touch-callout: none'))).toBe(true)
    const pressing = block.find(({ body }) => declares(body, 'user-select: none'))
    expect(pressing?.selector).toContain('[data-checklist-pressing]')
    expect(declares(pressing!.body, '-webkit-user-select: none')).toBe(true)
  })

  it('leaves desktop layouts alone: nothing outside the touch block floats the shell', () => {
    const source = css()
    const outside = source.replace(touchBlock(), '')
    expect(outside).not.toMatch(/float:\s*inline-end/)
    expect(outside).not.toMatch(/float:\s*inline-start/)
    expect(outside).not.toMatch(/clear:\s*both/)
    expect(outside).not.toMatch(/flex-wrap:\s*nowrap/)
    // Desktop keeps the words: the icons never show, and the badges stay in the flow.
    const desktop = rules(`{${outside}}`)
    expect(
      desktop.some(({ selector, body }) => selector.includes('checklist-item-indicators') && /position:/.test(body)),
    ).toBe(false)
    expect(outside).not.toMatch(/--srn-badge-/)
    // A preceding comment can lead the selector text, so match its last line.
    const icon = desktop.find(({ selector }) => selector.split('\n').pop()?.trim() === '.checklist-item-badge-icon')
    expect(declares(icon!.body, 'display: none')).toBe(true)
    expect(
      desktop.some(
        ({ selector, body }) => selector.includes('checklist-item-badge-text') && /display:\s*none/.test(body),
      ),
    ).toBe(false)
    expect(outside).not.toMatch(/text-overflow:\s*ellipsis/)
  })
})
