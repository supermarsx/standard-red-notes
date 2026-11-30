import { preparePrintSectionStyles } from './applyPrintSections'
import { normalizeNoteLayout } from './layoutSettings'

it('formats only the print snapshot and restores the default layout after a custom section', () => {
  const body = document.createElement('div')
  body.id = 'srn-print-body'
  body.innerHTML =
    '<p>Part one</p><div><div data-page-break="true" data-break-kind="section-next"></div></div>' +
    '<p>Part two</p><div data-page-break="true" data-break-kind="section-continuous"></div><p>Part three</p>'
  const marker = body.querySelector('[data-break-kind="section-next"]')!
  marker.setAttribute(
    'data-srn-section-print',
    JSON.stringify({
      pageSizeId: 'letter',
      orientation: 'landscape',
      marginId: 'custom',
      customMargin: '13mm 18mm',
      columns: 2,
    }),
  )
  const base = normalizeNoteLayout({})
  const css = preparePrintSectionStyles(body, base)
  expect(Array.from(body.children, (element) => element.textContent)).toEqual(['Part one', 'Part two', 'Part three'])
  expect(css).toContain('@page srn-section-1 { size: letter landscape; margin: 13mm 18mm; }')
  expect(css).toContain('page: srn-section-1;')
  expect(css).toContain('column-count: 2;')
  expect(css).not.toContain('@page srn-section-2')
  expect(preparePrintSectionStyles(body, base)).toBe(css)
})

it('leaves legacy notes, nested markers and invalid geometry markers in their existing flow', () => {
  const body = document.createElement('div')
  body.innerHTML =
    '<div><blockquote><div data-page-break="true" data-break-kind="section-next" data-srn-section-print="{}"></div></blockquote></div>' +
    '<div data-page-break="true" data-break-kind="section-next" data-srn-section-print="broken"></div>'
  const original = body.innerHTML
  expect(preparePrintSectionStyles(body, normalizeNoteLayout({}))).toBeUndefined()
  expect(body.innerHTML).toBe(original)
})
