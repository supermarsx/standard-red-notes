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

const declares = (body: string, declaration: string) => body.split(';').some((part) => part.trim() === declaration)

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
    expect(outside).not.toMatch(/text-overflow:\s*ellipsis/)
  })
})
