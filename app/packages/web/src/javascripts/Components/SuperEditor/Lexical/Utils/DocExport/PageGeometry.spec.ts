import { installExportTestEnv } from './testEnvPolyfill'
installExportTestEnv()
import type { ReactElement } from 'react'
import { buildDocxBlob } from './DocxGenerator'
import { buildOdtBlob } from './OdtGenerator'
import {
  marginLengthToMm,
  millimetersToPoints,
  noteLayoutToPageLayoutOptions,
  validatedPageGeometry,
} from './PageLayoutOptions'
import { normalizeNoteLayout, regionalPageSizeOptions } from '../../../Layout/layoutSettings'
import { normalizeSectionLayout } from '../../../Layout/sectionLayout'
import { renderPDFWithRuntime, PDFRendererRuntime } from '../PDFExport/PDFRendererCore'
import { PDF_PAGE_PADDING } from '../PDFExport/PDFLayoutConstants'

const geometry = { widthMm: 240, heightMm: 180, marginMm: 12.7, columns: 2 }
const xml = async (blob: Blob, filename: string) => {
  const { ZipReader, BlobReader, TextWriter } = await import('@zip.js/zip.js')
  const reader = new ZipReader(new BlobReader(blob))
  const entry = (await reader.getEntries()).find((entry) => entry.filename === filename)!
  if (!('getData' in entry) || !entry.getData) {
    throw new Error('Expected an exported XML file')
  }
  const value = await entry.getData(new TextWriter())
  await reader.close()
  return value
}

it('prioritizes paper sizes by region and keeps asymmetric physical margins', () => {
  expect(regionalPageSizeOptions('pt-PT', 'en-US')[0].id).toBe('a4')
  expect(regionalPageSizeOptions('en', 'en-US')[0].id).toBe('letter')
  expect(regionalPageSizeOptions('ja-JP')[1].id).toBe('jis-b5')
  const layout = normalizeNoteLayout({
    pageSizeId: 'jis-b5',
    orientation: 'landscape',
    marginId: 'custom',
    customMargin: '9mm 12mm 18mm 22mm',
  })
  expect(noteLayoutToPageLayoutOptions(layout, true)?.geometry).toMatchObject({
    widthMm: 257,
    heightMm: 182,
    marginsMm: { top: 9, right: 12, bottom: 18, left: 22 },
  })
})

it('writes real column and section breaks to Word exports', async () => {
  const blob = await buildDocxBlob([
    { kind: 'pageBreak', breakKind: 'column' },
    { kind: 'pageBreak', breakKind: 'text-wrap' },
    { kind: 'pageBreak', breakKind: 'section-column' },
    { kind: 'pageBreak', breakKind: 'section-odd' },
    { kind: 'pageBreak', breakKind: 'section-continuous' },
    { kind: 'pageBreak' },
  ])
  const document = await xml(blob, 'word/document.xml')
  expect(document).toContain('w:type="column"')
  expect(document).toContain('w:type="textWrapping"')
  expect(document).toContain('w:clear="all"')
  expect(document).toContain('w:val="nextColumn"')
  expect(document).toContain('w:val="oddPage"')
  expect(document).toContain('w:val="continuous"')
  expect(document).toContain('w:type="page"')
})

it('exports independent section geometry, bands and number restarts without leaking settings into later sections', async () => {
  const sectionLayout = normalizeSectionLayout({
    pageSizeId: 'letter',
    orientation: 'landscape',
    marginId: 'custom',
    customMargin: '12mm 15mm 16mm 18mm',
    columns: 2,
    header: { enabled: true, text: 'Appendix', align: 'right' },
    pageNumbering: { enabled: true, location: 'footer', format: 'n', align: 'center', startAt: 20 },
  })
  const blob = await buildDocxBlob(
    [
      { kind: 'pageBreak', breakKind: 'section-next', sectionLayout },
      { kind: 'pageBreak', breakKind: 'section-odd' },
    ],
    noteLayoutToPageLayoutOptions(normalizeNoteLayout({ pageSizeId: 'a4' }), true),
  )
  const doc = new DOMParser().parseFromString(await xml(blob, 'word/document.xml'), 'application/xml')
  const [base, appendix, later] = Array.from(doc.getElementsByTagName('w:sectPr'))
  expect(doc.querySelector('parsererror')).toBeNull()
  const orient = (section: Element) => section.getElementsByTagName('w:pgSz')[0].getAttribute('w:orient')
  expect([orient(base), orient(appendix), orient(later)]).toEqual(['portrait', 'landscape', 'portrait'])
  expect(appendix.getElementsByTagName('w:cols')[0].getAttribute('w:num')).toBe('2')
  expect(later.getElementsByTagName('w:cols')[0].getAttribute('w:num')).toBe('1')
  expect(appendix.getElementsByTagName('w:pgMar')[0].getAttribute('w:left')).toBe('1020')
  expect(appendix.getElementsByTagName('w:pgNumType')[0].getAttribute('w:start')).toBe('20')
  expect(later.getElementsByTagName('w:pgNumType')[0]?.hasAttribute('w:start')).not.toBe(true)
  expect(await xml(blob, 'word/header2.xml')).toContain('Appendix')
  expect(await xml(blob, 'word/header3.xml')).not.toContain('Appendix')
})

it('maps custom and named page dimensions after orientation with physical margins and columns', () => {
  const layout = normalizeNoteLayout({
    pageSizeId: 'custom',
    customPageWidthMm: 180,
    customPageHeightMm: 240,
    orientation: 'landscape',
    marginId: 'custom',
    customMargin: '0.5in',
    columns: 2,
  })
  expect(noteLayoutToPageLayoutOptions(layout, true)?.geometry).toEqual(geometry)
  expect(
    noteLayoutToPageLayoutOptions(
      normalizeNoteLayout({ pageSizeId: 'letter', orientation: 'portrait', marginId: 'none' }),
      true,
    )?.geometry,
  ).toEqual({ widthMm: 215.9, heightMm: 279.4, marginMm: 0, columns: 1 })
  // Existing band-only call sites and direct generators retain their absent-geometry baseline.
  expect(noteLayoutToPageLayoutOptions(normalizeNoteLayout({}))).toBeUndefined()
})

it('converts absolute margin units and refuses unresolvable CSS or empty printable areas', () => {
  for (const value of ['25.4mm', '2.54cm', '1in', '72pt', '6pc', '96px'])
    expect(marginLengthToMm(value)).toBeCloseTo(25.4)
  expect(marginLengthToMm('0')).toBe(0)
  for (const value of ['10%', '1em', 'calc(1cm + 1px)', '1cm 2cm', '-1cm', '10'])
    expect(() => marginLengthToMm(value)).toThrow('page margin')
  expect(() => validatedPageGeometry({ ...geometry, marginMm: 100 })).toThrow('printable area')
  expect(() => validatedPageGeometry({ ...geometry, widthMm: Number.NaN })).toThrow('invalid')
  expect(() => validatedPageGeometry({ ...geometry, widthMm: 10, marginMm: 0, columns: 6 })).toThrow('columns')
})

it('writes exact oriented DOCX dimensions, all margins, text columns and page numbering together', async () => {
  const document = new DOMParser().parseFromString(
    await xml(
      await buildDocxBlob([], {
        geometry,
        pageNumber: { format: 'n', align: 'right', location: 'footer', startAt: 4 },
      }),
      'word/document.xml',
    ),
    'application/xml',
  )
  expect(document.querySelector('parsererror')).toBeNull()
  const twips = (value: number) => String(Math.round((value * 1440) / 25.4))
  const size = document.getElementsByTagName('w:pgSz')[0]
  expect(size.getAttribute('w:w')).toBe(twips(240))
  expect(size.getAttribute('w:h')).toBe(twips(180))
  expect(size.getAttribute('w:orient')).toBe('landscape')
  const margin = document.getElementsByTagName('w:pgMar')[0]
  for (const side of ['top', 'bottom', 'left', 'right']) expect(margin.getAttribute(`w:${side}`)).toBe('720')
  expect(document.getElementsByTagName('w:cols')[0].getAttribute('w:num')).toBe('2')
  expect(document.getElementsByTagName('w:pgNumType')[0].getAttribute('w:start')).toBe('4')
})

it('writes ODT physical page dimensions, margins and flowing text columns', async () => {
  const document = new DOMParser().parseFromString(
    await xml(await buildOdtBlob([], { geometry }), 'styles.xml'),
    'application/xml',
  )
  expect(document.querySelector('parsererror')).toBeNull()
  const properties = document.getElementsByTagName('style:page-layout-properties')[0]
  expect(properties.getAttribute('fo:page-width')).toBe('240mm')
  expect(properties.getAttribute('fo:page-height')).toBe('180mm')
  expect(properties.getAttribute('fo:margin')).toBe('12.7mm')
  expect(properties.getAttribute('style:print-orientation')).toBe('landscape')
  expect(document.getElementsByTagName('style:columns')[0].getAttribute('fo:column-count')).toBe('2')
})

it('formats running PDF page tokens and the page-number label with the worker locale', async () => {
  type PageContext = { pageNumber: number; totalPages: number }
  type BandText = ReactElement<{ render: (context: PageContext) => string }>
  type Band = ReactElement<{ children: BandText }>
  type Page = ReactElement<{ children: Band[] }>
  const pdf = jest.fn((_document: ReactElement<{ children: Page }>) => ({
    toBlob: async () => new Blob(['%PDF-']),
  }))
  const runtime = {
    Document: 'Document',
    Page: 'Page',
    View: 'View',
    Text: 'Text',
    pdf,
  } as unknown as PDFRendererRuntime
  await renderPDFWithRuntime(runtime, [], 'A4', [], false, {
    pageNumberLocale: 'ar-EG',
    pageNumberLabel: 'الصفحة {page}',
    pageNumber: { format: 'page-n', align: 'center', location: 'footer', startAt: 123 },
    header: { text: 'Header {page} / {total}', align: 'left' },
  })

  const [header, footer] = pdf.mock.calls[0][0].props.children.props.children
  const context = { pageNumber: 2, totalPages: 8 }
  expect(header.props.children.props.render(context)).toBe('Header \u200e١٢٤\u200e / \u200e٨\u200e')
  expect(footer.props.children.props.render(context)).toBe('الصفحة ١٢٤')
})

it('exports uneven columns with a custom gap and a separator in DOCX and ODT', async () => {
  const sized = { ...geometry, columnSizing: { weights: [1, 2], gapMm: 8, separator: true } }
  const parser = new DOMParser()
  const word = parser.parseFromString(
    await xml(await buildDocxBlob([], { geometry: sized }), 'word/document.xml'),
    'application/xml',
  )
  const cols = word.getElementsByTagName('w:cols')[0]
  expect(cols.getAttribute('w:equalWidth')).toBe('false')
  expect(['true', '1']).toContain(cols.getAttribute('w:sep'))
  const wordColumns = Array.from(cols.getElementsByTagName('w:col'))
  const [first, second] = wordColumns.map((col) => Number(col.getAttribute('w:w')))
  expect(second / first).toBeCloseTo(2, 3)
  expect(Number(wordColumns[0].getAttribute('w:space'))).toBe(454)

  const odt = parser.parseFromString(
    await xml(await buildOdtBlob([], { geometry: sized }), 'styles.xml'),
    'application/xml',
  )
  expect(odt.querySelector('parsererror')).toBeNull()
  expect(odt.getElementsByTagName('style:column-sep')).toHaveLength(1)
  const odtColumns = Array.from(odt.getElementsByTagName('style:column'))
  expect(odtColumns[0].getAttribute('fo:end-indent')).toBe('4mm')
  expect(odtColumns[1].getAttribute('fo:start-indent')).toBe('4mm')
  const [firstBox, secondBox] = odtColumns.map(
    (col) => (parseInt(col.getAttribute('style:rel-width')!, 10) * 214.6) / 65535,
  )
  expect((secondBox - 4) / (firstBox - 4)).toBeCloseTo(2, 3)
})

it('passes exact physical page dimensions and margins through the PDF worker renderer; rejects unsupported flowing columns', async () => {
  let rendered: ReactElement<{ children: ReactElement<{ size: unknown; style: Record<string, number> }> }> | undefined
  const runtime = {
    Document: 'Document',
    Page: 'Page',
    View: 'View',
    Text: 'Text',
    pdf: (document: typeof rendered) => {
      rendered = document
      return { toBlob: async () => new Blob(['%PDF-']) }
    },
  } as unknown as PDFRendererRuntime
  await renderPDFWithRuntime(runtime, [], 'A4', [], false, { geometry: { ...geometry, columns: 1 } })
  expect(rendered!.props.children.props.size).toEqual({
    width: millimetersToPoints(240),
    height: millimetersToPoints(180),
  })
  expect(rendered!.props.children.props.style.paddingHorizontal).toBeCloseTo(36)
  expect(() => renderPDFWithRuntime(runtime, [], 'A4', [], false, { geometry })).toThrow(
    'does not support flowing text columns',
  )
  await renderPDFWithRuntime(runtime, [], 'LETTER', [])
  expect(rendered!.props.children.props.size).toBe('LETTER')
  expect(rendered!.props.children.props.style.paddingHorizontal).toBe(PDF_PAGE_PADDING)
})
