/**
 * Structural specs for the t48 page-layout options threaded into the DOCX + ODT
 * generators: page numbering + running header/footer.
 *
 * Two axes per format:
 *  - options ON  → the package gains the expected OOXML/ODF parts (header/footer
 *    parts, page-number fields, section start / page-adjust);
 *  - options ABSENT → output is unchanged vs the t46 baseline (no header/footer
 *    parts, no master-styles) — proving the additive param is back-compatible and
 *    keeps t46-e2's no-options round-trip green.
 *
 * NOTE: real Word / LibreOffice RENDERING is unverifiable in this env. The bar is
 * structural XML assertions + well-formedness (DOMParser, no <parsererror>).
 */
import { installExportTestEnv } from './testEnvPolyfill'

installExportTestEnv()

import { buildDocxBlob } from './DocxGenerator'
import { buildOdtBlob } from './OdtGenerator'
import { DocBlock } from './DocModel'
import { PageLayoutOptions } from './PageLayoutOptions'

const model = (): DocBlock[] => [
  { kind: 'heading', level: 1, inlines: [{ kind: 'text', text: 'Body Heading' }] },
  { kind: 'paragraph', inlines: [{ kind: 'text', text: 'Body paragraph.' }] },
]

const OPTIONS: PageLayoutOptions = {
  pageNumber: { format: 'n-of-total', align: 'center', location: 'footer', startAt: 3 },
  header: { text: 'Doc Title {page}', align: 'left' },
  footer: { text: 'Confidential', align: 'right' },
}

/** t59: header + footer carrying the new per-band text style. */
const STYLED_OPTIONS: PageLayoutOptions = {
  header: { text: 'Doc Title {page}', align: 'left', fontId: 'serif', fontSizePt: 14, bold: true, color: '#ff0000' },
  footer: { text: 'Confidential', align: 'right', italic: true, underline: true },
}

/** Unzip helper: filename → text reader. */
const unzip = async (blob: Blob): Promise<Record<string, () => Promise<string>>> => {
  const zip = await import('@zip.js/zip.js')
  const { ZipReader, BlobReader, TextWriter } = zip
  const reader = new ZipReader(new BlobReader(blob))
  const entries = await reader.getEntries()
  const out: Record<string, () => Promise<string>> = {}
  for (const entry of entries) {
    const e = entry as unknown as { filename: string; getData?: (w: unknown) => Promise<string> }
    out[e.filename] = async () => (e.getData ? e.getData(new TextWriter()) : '')
  }
  await reader.close()
  return out
}

const assertWellFormedXml = (xml: string): void => {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  expect(doc.querySelector('parsererror')).toBeNull()
}

it('uses localized labels in DOCX and ODT while preserving live fields and their start value', async () => {
  const options: PageLayoutOptions = {
    pageNumber: { format: 'page-n', align: 'center', location: 'footer', startAt: 3 },
    pageNumberLabel: '{page}ページ',
  }
  const docx = await unzip(await buildDocxBlob(model(), options))
  const footer = await docx['word/footer1.xml']()
  expect(footer).toMatch(/PAGE.*ページ/s)
  expect(await docx['word/document.xml']()).toContain('w:start="3"')
  const odt = await unzip(await buildOdtBlob(model(), options))
  const styles = await odt['styles.xml']()
  assertWellFormedXml(styles)
  expect(styles).toContain('<text:page-number text:select-page="current" text:page-adjust="2"/>ページ')
})

describe('buildDocxBlob with page-layout options', () => {
  it('adds header1.xml / footer1.xml with page-number fields and a section start', async () => {
    const files = await unzip(await buildDocxBlob(model(), OPTIONS))

    expect(files['word/header1.xml']).toBeDefined()
    expect(files['word/footer1.xml']).toBeDefined()

    const headerXml = await files['word/header1.xml']()
    const footerXml = await files['word/footer1.xml']()
    const documentXml = await files['word/document.xml']()

    assertWellFormedXml(headerXml)
    assertWellFormedXml(footerXml)

    // Header carries the literal text and a live PAGE field (from the {page} token).
    expect(headerXml).toContain('Doc Title')
    expect(headerXml).toContain('PAGE')

    // Footer carries the static text AND the numbering band (n-of-total → PAGE + NUMPAGES).
    expect(footerXml).toContain('Confidential')
    expect(footerXml).toContain('PAGE')
    expect(footerXml).toContain('NUMPAGES')

    // Section references the header/footer and starts numbering at 3.
    expect(documentXml).toContain('headerReference')
    expect(documentXml).toContain('footerReference')
    expect(documentXml).toContain('w:pgNumType')
    expect(documentXml).toContain('w:start="3"')
  })

  it('is unchanged vs the t46 baseline when no options are passed (no header/footer parts)', async () => {
    const files = await unzip(await buildDocxBlob(model()))
    expect(files['word/header1.xml']).toBeUndefined()
    expect(files['word/footer1.xml']).toBeUndefined()

    const documentXml = await files['word/document.xml']()
    assertWellFormedXml(documentXml)
    expect(documentXml).not.toContain('headerReference')
    expect(documentXml).not.toContain('footerReference')
    // docx always emits an empty <w:pgNumType/>; the baseline just carries no
    // start override (that only appears when numbering opts in).
    expect(documentXml).not.toContain('w:start=')
    // Body content still present.
    expect(documentXml).toContain('Body Heading')
  })
})

describe('buildOdtBlob with page-layout options', () => {
  it('adds a Standard master-page + page-layout carrying header/footer and page-number fields', async () => {
    const files = await unzip(await buildOdtBlob(model(), OPTIONS))
    const stylesXml = await files['styles.xml']()

    assertWellFormedXml(stylesXml)
    expect(stylesXml).toContain('<office:master-styles>')
    expect(stylesXml).toContain('<style:master-page style:name="Standard"')
    expect(stylesXml).toContain('style:page-layout-name="SRNpm1"')
    expect(stylesXml).toContain('<style:page-layout style:name="SRNpm1">')
    expect(stylesXml).toContain('<style:header>')
    expect(stylesXml).toContain('<style:footer>')
    // Header literal + token → page-number field; footer numbering band → page-number + page-count.
    expect(stylesXml).toContain('Doc Title')
    expect(stylesXml).toContain('Confidential')
    expect(stylesXml).toContain('<text:page-number')
    expect(stylesXml).toContain('<text:page-count/>')
    // startAt 3 → page-adjust of 2 on the numbering field.
    expect(stylesXml).toContain('text:page-adjust="2"')
  })

  it('is unchanged vs the t46 baseline when no options are passed (no master-styles)', async () => {
    const files = await unzip(await buildOdtBlob(model()))
    const stylesXml = await files['styles.xml']()

    assertWellFormedXml(stylesXml)
    expect(stylesXml).not.toContain('<office:master-styles')
    expect(stylesXml).not.toContain('<style:master-page')
    expect(stylesXml).not.toContain('<style:header>')
    // The baseline styles.xml still has its named paragraph styles.
    expect(stylesXml).toContain('Heading_20_1')
  })
})

describe('t59 — styled header/footer bands', () => {
  it('DOCX: header/footer runs carry font, size (half-points), bold/italic/underline and color', async () => {
    const files = await unzip(await buildDocxBlob(model(), STYLED_OPTIONS))
    const headerXml = (await files['word/header1.xml']()).toLowerCase()
    const footerXml = (await files['word/footer1.xml']()).toLowerCase()

    assertWellFormedXml(await files['word/header1.xml']())
    assertWellFormedXml(await files['word/footer1.xml']())

    // Header: serif font (Times New Roman), 14pt → w:sz 28, bold, red.
    expect(headerXml).toContain('times new roman')
    expect(headerXml).toContain('w:val="28"')
    expect(headerXml).toContain('<w:b')
    expect(headerXml).toContain('w:color w:val="ff0000"')
    // Footer: italic + single underline.
    expect(footerXml).toContain('<w:i')
    expect(footerXml).toContain('<w:u')
  })

  it('ODT: styled bands get a per-band automatic paragraph style with text-properties', async () => {
    const files = await unzip(await buildOdtBlob(model(), STYLED_OPTIONS))
    const stylesXml = await files['styles.xml']()

    assertWellFormedXml(stylesXml)
    // Per-band style names, referenced by the band paragraphs.
    expect(stylesXml).toContain('<style:style style:name="SRN_hf_header"')
    expect(stylesXml).toContain('<style:style style:name="SRN_hf_footer"')
    expect(stylesXml).toContain('text:style-name="SRN_hf_header"')
    expect(stylesXml).toContain('text:style-name="SRN_hf_footer"')
    // Header text-properties: serif font, 14pt, bold, red.
    expect(stylesXml).toContain('style:font-name="Times New Roman"')
    expect(stylesXml).toContain('fo:font-size="14pt"')
    expect(stylesXml).toContain('fo:font-weight="bold"')
    expect(stylesXml).toContain('fo:color="#ff0000"')
    // Footer: italic + underline.
    expect(stylesXml).toContain('fo:font-style="italic"')
    expect(stylesXml).toContain('style:text-underline-style="solid"')
  })

  it('ODT: an UN-styled band still references the shared align-only style (back-compat)', async () => {
    const files = await unzip(await buildOdtBlob(model(), OPTIONS))
    const stylesXml = await files['styles.xml']()
    // OPTIONS bands carry no style ⇒ no per-band styles, only align-only refs.
    expect(stylesXml).not.toContain('SRN_hf_header')
    expect(stylesXml).not.toContain('SRN_hf_footer')
    expect(stylesXml).toContain('text:style-name="SRN_hf_left"')
    expect(stylesXml).toContain('text:style-name="SRN_hf_right"')
  })
})
