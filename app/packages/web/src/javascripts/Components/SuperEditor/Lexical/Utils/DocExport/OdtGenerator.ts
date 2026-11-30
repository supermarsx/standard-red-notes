/**
 * OpenDocument Text (.odt) generator. Consumes the shared `DocBlock[]` DocModel
 * and hand-builds a valid ODF package: `mimetype` (STORED/uncompressed and FIRST,
 * per the ODF spec), `content.xml`, `styles.xml`, `meta.xml`,
 * `META-INF/manifest.xml`, and any embedded `Pictures/*`. Opens in
 * LibreOffice/OpenOffice, Word and Google Docs.
 *
 * There is no small, maintained ODT lib worth a dependency — ODT is a
 * well-specified zip of XML — so this is hand-rolled and zipped with the
 * already-present `@zip.js/zip.js` (dynamic import; the mimetype-first/stored
 * requirement is met via the low-level `ZipWriter` with `{ level: 0 }`).
 */
import { DocBlock, DocTableLayout, Inline, ListModel } from './DocModel'
import type { HeaderFooterAlign, PageNumberFormat } from '../../../Layout/layoutSettings'
import {
  PAGE_TOKEN,
  TOTAL_TOKEN,
  resolveFont,
  validatedPageGeometry,
  type HeaderFooterStyle,
  geometryColumnWidths,
  geometryMargins,
  type PageLayoutOptions,
} from './PageLayoutOptions'
import { DEFAULT_COLUMN_GAP_MM } from '../../../Layout/layoutSettings'
import { documentImageBounds, portableImageBox } from './imageGeometry'

export const ODT_MIME_TYPE = 'application/vnd.oasis.opendocument.text'

// Control chars forbidden in XML 1.0 (U+0000–08, 0B, 0C, 0E–1F): not even
// representable as numeric character references, so they must be dropped — never
// emitted raw — or LibreOffice/Word/Google Docs reject the whole .odt. Tab (\t),
// newline (\n) and carriage return (\r) are the only legal C0 controls; keep them.
// eslint-disable-next-line no-control-regex
const XML_ILLEGAL_CONTROL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F]/g

const xmlEscape = (text: string): string =>
  text
    .replace(XML_ILLEGAL_CONTROL_CHARS, '')
    .replace(/[<>&]/g, (c) => (c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&amp;'))

const attrEscape = (text: string): string =>
  text.replace(/[<>&"]/g, (c) => (c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' : '&quot;'))

/**
 * Defensive cap mirroring DocModel's `MAX_EMBEDDED_IMAGE_BYTES` choke point. The
 * DocModel walk already drops oversized data-URI images before they reach here, so
 * this only guards a direct caller that bypasses the model — an oversized base64
 * string decodes to nothing (empty Uint8Array) rather than an unbounded allocation.
 */
const MAX_EMBEDDED_IMAGE_BYTES = 32 * 1024 * 1024

const base64ToBytes = (b64: string): Uint8Array => {
  const clean = b64.trim()
  if (Math.floor((clean.length * 3) / 4) > MAX_EMBEDDED_IMAGE_BYTES) {
    return new Uint8Array(0)
  }
  if (typeof atob === 'function') {
    const binary = atob(clean)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    return bytes
  }
  return new Uint8Array(Buffer.from(clean, 'base64'))
}

const PICTURE_EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
}

interface Picture {
  path: string
  bytes: Uint8Array
  mime: string
}

/** Accumulates automatic styles + pictures while producing the body XML. */
class OdtBuilder {
  constructor(private imageBounds = documentImageBounds()) {}
  // Map from a style signature to its generated style name (dedup).
  private readonly textStyles = new Map<string, string>()
  private readonly paraStyles = new Map<string, string>()
  private textStyleXml: string[] = []
  private paraStyleXml: string[] = []
  /** Per-column width styles, one per column that declares a width. */
  private colStyleXml: string[] = []
  /** The single shaded cell style used by differentiated headers, if needed. */
  private cellStyleXml: string[] = []
  pictures: Picture[] = []
  private textCounter = 0
  private paraCounter = 0
  private pictureCounter = 0
  private needsLists = false

  private registerTextStyle(inline: Extract<Inline, { kind: 'text' }>): string {
    const props: string[] = []
    if (inline.bold) {
      props.push('fo:font-weight="bold"')
    }
    if (inline.italic) {
      props.push('fo:font-style="italic"')
    }
    if (inline.underline) {
      props.push(
        'style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"',
      )
    }
    if (inline.strike) {
      props.push('style:text-line-through-style="solid"')
    }
    if (inline.code) {
      props.push('style:font-name="Courier New" fo:font-family="&apos;Courier New&apos;"')
    }
    if (inline.sub) {
      props.push('style:text-position="sub 58%"')
    }
    if (inline.sup) {
      props.push('style:text-position="super 58%"')
    }
    if (inline.color) {
      props.push(`fo:color="#${inline.color}"`)
    }
    if (inline.bgColor) {
      props.push(`fo:background-color="#${inline.bgColor}"`)
    }
    if (props.length === 0) {
      return ''
    }
    const signature = props.join(' ')
    const existing = this.textStyles.get(signature)
    if (existing) {
      return existing
    }
    const name = `T${++this.textCounter}`
    this.textStyles.set(signature, name)
    this.textStyleXml.push(
      `<style:style style:name="${name}" style:family="text"><style:text-properties ${signature}/></style:style>`,
    )
    return name
  }

  private registerParagraphStyle(
    block: Pick<Extract<DocBlock, { kind: 'paragraph' }>, 'style' | 'align' | 'direction' | 'indent'>,
    parent = 'Standard',
  ): string {
    const paraProps: string[] = []
    const textProps: string[] = []
    if (block.direction === 'rtl') {
      paraProps.push('style:writing-mode="rl-tb"')
    }
    if (block.align) {
      paraProps.push(`fo:text-align="${block.align === 'justify' ? 'justify' : block.align}"`)
    }
    if (block.indent) {
      paraProps.push(`fo:margin-${block.direction === 'rtl' ? 'right' : 'left'}="${(block.indent * 0.6).toFixed(2)}cm"`)
    }
    if (block.style?.spaceBeforeTwips != null) {
      paraProps.push(`fo:margin-top="${(block.style.spaceBeforeTwips / 20).toFixed(1)}pt"`)
    }
    if (block.style?.spaceAfterTwips != null) {
      paraProps.push(`fo:margin-bottom="${(block.style.spaceAfterTwips / 20).toFixed(1)}pt"`)
    }
    if (block.style?.fontSizePt != null) {
      textProps.push(`fo:font-size="${block.style.fontSizePt.toFixed(1)}pt"`)
    }
    if (block.style?.bold) {
      textProps.push('fo:font-weight="bold"')
    }
    if (block.style?.italic) {
      textProps.push('fo:font-style="italic"')
    }
    if (block.style?.color) {
      textProps.push(`fo:color="#${block.style.color}"`)
    }
    if (paraProps.length === 0 && textProps.length === 0) {
      return parent === 'Standard' ? '' : parent
    }
    const signature = `${parent}:p:${paraProps.join(' ')}|t:${textProps.join(' ')}`
    const existing = this.paraStyles.get(signature)
    if (existing) {
      return existing
    }
    const name = `P${++this.paraCounter}`
    this.paraStyles.set(signature, name)
    const paraPart = paraProps.length > 0 ? `<style:paragraph-properties ${paraProps.join(' ')}/>` : ''
    const textPart = textProps.length > 0 ? `<style:text-properties ${textProps.join(' ')}/>` : ''
    this.paraStyleXml.push(
      `<style:style style:name="${name}" style:family="paragraph" style:parent-style-name="${parent}">${paraPart}${textPart}</style:style>`,
    )
    return name
  }

  private registerPicture(dataB64: string, mime: string): string {
    const ext = PICTURE_EXT_BY_MIME[mime.toLowerCase()] || 'bin'
    const path = `Pictures/image${++this.pictureCounter}.${ext}`
    this.pictures.push({ path, bytes: base64ToBytes(dataB64), mime })
    return path
  }

  private imageXml(image: Extract<Inline, { kind: 'image' }>): string {
    if (image.dataB64 && image.mime) {
      const path = this.registerPicture(image.dataB64, image.mime)
      const name = `Image${this.pictureCounter}`
      const size = portableImageBox(image.dataB64, this.imageBounds)
      return (
        `<draw:frame draw:name="${name}" text:anchor-type="as-char" svg:width="${(size.width * 25.4) / 96}mm" svg:height="${(size.height * 25.4) / 96}mm" draw:z-index="0">` +
        `<draw:image xlink:href="${attrEscape(path)}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>` +
        '</draw:frame>'
      )
    }
    if (image.src) {
      return `<text:a xlink:type="simple" xlink:href="${attrEscape(image.src)}">${xmlEscape(image.alt || image.src)}</text:a>`
    }
    return xmlEscape(image.alt ? `[${image.alt}]` : '[image]')
  }

  private inlineToXml(inline: Inline): string {
    switch (inline.kind) {
      case 'text': {
        const name = this.registerTextStyle(inline)
        const escaped = xmlEscape(inline.text)
        return name ? `<text:span text:style-name="${name}">${escaped}</text:span>` : escaped
      }
      case 'link': {
        const inner = inline.children.map((c) => this.inlineToXml(c)).join('')
        return `<text:a xlink:type="simple" xlink:href="${attrEscape(inline.url)}">${inner}</text:a>`
      }
      case 'image':
        return this.imageXml(inline)
      case 'lineBreak':
        return '<text:line-break/>'
    }
  }

  private inlinesToXml(inlines: Inline[]): string {
    return inlines.map((i) => this.inlineToXml(i)).join('')
  }

  private listToXml(list: ListModel): string {
    this.needsLists = true
    const styleName = list.ordered ? 'Ln' : 'Lb'
    const items = list.items
      .map((item) => {
        const sub = item.children ? this.listToXml(item.children) : ''
        if (item.wrapper) {
          // Lexical's nesting wrapper carries a branch, not a row: it gets the
          // list item ODF needs to hold the nested list, and NO paragraph. The
          // paragraph used to print one empty `☐` per nesting level. An item
          // with nothing in it at all would be invalid ODF, so a wrapper whose
          // branch came back empty (a truncated walk) emits nothing.
          return sub ? `<text:list-item>${sub}</text:list-item>` : ''
        }
        const box = list.check ? (item.checked ? '☑ ' : '☐ ') : ''
        const style = this.registerParagraphStyle(item)
        const para = `<text:p${style ? ` text:style-name="${style}"` : ''}>${xmlEscape(box)}${this.inlinesToXml(item.inlines)}</text:p>`
        return `<text:list-item>${para}${sub}</text:list-item>`
      })
      .join('')
    return items ? `<text:list text:style-name="${styleName}">${items}</text:list>` : ''
  }

  blockToXml(block: DocBlock): string {
    switch (block.kind) {
      case 'paragraph': {
        const style = this.registerParagraphStyle(block)
        const attr = style ? ` text:style-name="${style}"` : ''
        return `<text:p${attr}>${this.inlinesToXml(block.inlines)}</text:p>`
      }
      case 'heading':
        return `<text:h text:style-name="${this.registerParagraphStyle(block, `Heading_20_${block.level}`)}" text:outline-level="${block.level}">${this.inlinesToXml(block.inlines)}</text:h>`
      case 'quote':
        return `<text:p text:style-name="${this.registerParagraphStyle(block, 'Quotation')}">${this.inlinesToXml(block.inlines)}</text:p>`
      case 'list':
        return this.listToXml(block.list)
      case 'code':
        return block.text
          .split(/\r?\n/)
          .map((line) => `<text:p text:style-name="Preformatted_20_Text">${xmlEscape(line)}</text:p>`)
          .join('')
      case 'table':
        return this.tableToXml(block.rows, block.layout, block.direction === 'rtl')
      case 'image':
        return `<text:p>${this.imageXml(block)}</text:p>`
      case 'hr':
        return '<text:p text:style-name="Horizontal_20_Line"/>'
      case 'pageBreak':
        if (block.breakKind === 'text-wrap') {
          return '<text:p/>'
        }
        return block.breakKind === 'section-continuous'
          ? ''
          : `<text:p text:style-name="${block.breakKind === 'column' || block.breakKind === 'section-column' ? 'ColumnBreak' : 'PageBreak'}"/>`
      default:
        return ''
    }
  }

  private tableToXml(rows: DocBlock[][][], layout?: DocTableLayout, rtl = false): string {
    const colCount = rows.reduce((max, row) => Math.max(max, row.length), 0)
    const columns = this.tableColumnsXml(Math.max(1, colCount), layout)
    const headerRowCount = layout?.headerRowCount ?? 0
    const headerColumnCount = layout?.headerColumnCount ?? 0
    // Shading is the only thing "differentiated headers" controls; the
    // `<table:table-header-rows>` structure below is emitted either way.
    const headerCellStyle = layout?.differentiatedHeaders === false ? undefined : this.headerCellStyleName()
    const rowXml = (cells: DocBlock[][], rowIndex: number): string => {
      const cellsXml = cells
        .map((cellBlocks, columnIndex) => {
          const inner = cellBlocks.map((b) => this.blockToXml(b)).join('') || '<text:p/>'
          const isHeaderCell = rowIndex < headerRowCount || columnIndex < headerColumnCount
          const styleAttr = isHeaderCell && headerCellStyle ? ` table:style-name="${headerCellStyle}"` : ''
          return `<table:table-cell${styleAttr} office:value-type="string">${inner}</table:table-cell>`
        })
        .join('')
      return `<table:table-row>${cellsXml}</table:table-row>`
    }
    const headerRowsXml = rows
      .slice(0, headerRowCount)
      .map((cells, index) => rowXml(cells, index))
      .join('')
    const bodyRowsXml = rows
      .slice(headerRowCount)
      .map((cells, index) => rowXml(cells, index + headerRowCount))
      .join('')
    const wrappedHeaderRows =
      headerRowsXml === '' ? '' : `<table:table-header-rows>${headerRowsXml}</table:table-header-rows>`
    return `<table:table table:style-name="${rtl ? 'TblRTL' : 'Tbl'}">${columns}${wrappedHeaderRows}${bodyRowsXml}</table:table>`
  }

  /**
   * `<table:table-column>` per column. A column with no width of its own collapses
   * back into the repeated no-style form, so an all-automatic table emits exactly
   * what it always did. Percentages become ODF relative widths (`N*`), pixels
   * become an absolute `style:column-width` in cm (1 px at 96dpi = 2.54/96 cm).
   */
  private tableColumnsXml(colCount: number, layout?: DocTableLayout): string {
    const widths = layout?.columnWidths ?? []
    if (!widths.some((width) => width !== null)) {
      return `<table:table-column table:number-columns-repeated="${colCount}"/>`
    }
    const parts: string[] = []
    for (let column = 0; column < colCount; column++) {
      const width = widths[column] ?? null
      if (width === null) {
        parts.push('<table:table-column/>')
        continue
      }
      const name = `TblCol${this.colStyleXml.length + 1}`
      const property =
        width.kind === 'percent'
          ? `style:rel-column-width="${Math.round(width.value)}*"`
          : `style:column-width="${((width.value * 2.54) / 96).toFixed(3)}cm"`
      this.colStyleXml.push(
        `<style:style style:name="${name}" style:family="table-column">` +
          `<style:table-column-properties ${property}/></style:style>`,
      )
      parts.push(`<table:table-column table:style-name="${name}"/>`)
    }
    return parts.join('')
  }

  /** Register (once) and name the shaded cell style used for differentiated headers. */
  private headerCellStyleName(): string {
    if (this.cellStyleXml.length === 0) {
      this.cellStyleXml.push(
        '<style:style style:name="TblHdrCell" style:family="table-cell">' +
          '<style:table-cell-properties fo:background-color="#f4f5f7"/></style:style>',
      )
    }
    return 'TblHdrCell'
  }

  /** Automatic styles block for content.xml (text/paragraph styles + list styles). */
  automaticStylesXml(): string {
    const listStyles = this.needsLists ? this.listStyleDefinitions() : ''
    const tableProperties =
      'table:border-model="collapsing" style:width="17cm" fo:margin-top="0.1cm" fo:margin-bottom="0.1cm"'
    const tableStyle =
      `<style:style style:name="Tbl" style:family="table"><style:table-properties ${tableProperties}/></style:style>` +
      `<style:style style:name="TblRTL" style:family="table"><style:table-properties ${tableProperties} style:writing-mode="rl-tb"/></style:style>`
    return `<office:automatic-styles>${this.textStyleXml.join('')}${this.paraStyleXml.join('')}${tableStyle}${this.colStyleXml.join('')}${this.cellStyleXml.join('')}${listStyles}</office:automatic-styles>`
  }

  private listStyleDefinitions(): string {
    const bulletLevels: string[] = []
    const numberLevels: string[] = []
    for (let level = 1; level <= 9; level++) {
      const indent = `<style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:margin-left="${(level * 0.6).toFixed(1)}cm" fo:text-indent="-0.6cm"/></style:list-level-properties>`
      bulletLevels.push(
        `<text:list-level-style-bullet text:level="${level}" text:bullet-char="•">${indent}</text:list-level-style-bullet>`,
      )
      numberLevels.push(
        `<text:list-level-style-number text:level="${level}" style:num-format="1" style:num-suffix=".">${indent}</text:list-level-style-number>`,
      )
    }
    return (
      `<text:list-style style:name="Lb">${bulletLevels.join('')}</text:list-style>` +
      `<text:list-style style:name="Ln">${numberLevels.join('')}</text:list-style>`
    )
  }
}

const CONTENT_NS = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"',
  'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"',
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
  'xmlns:xlink="http://www.w3.org/1999/xlink"',
  'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"',
].join(' ')

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles ${CONTENT_NS} office:version="1.2">
<office:styles>
<style:style style:name="Standard" style:family="paragraph" style:class="text"/>
<style:style style:name="Heading_20_1" style:display-name="Heading 1" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="28pt" fo:font-weight="bold"/></style:style>
<style:style style:name="Heading_20_2" style:display-name="Heading 2" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="22pt" fo:font-weight="bold"/></style:style>
<style:style style:name="Heading_20_3" style:display-name="Heading 3" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="18pt" fo:font-weight="bold"/></style:style>
<style:style style:name="Heading_20_4" style:display-name="Heading 4" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="15pt" fo:font-weight="bold"/></style:style>
<style:style style:name="Heading_20_5" style:display-name="Heading 5" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="13pt" fo:font-weight="bold"/></style:style>
<style:style style:name="Heading_20_6" style:display-name="Heading 6" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="12pt" fo:font-weight="bold"/></style:style>
<style:style style:name="Quotation" style:display-name="Quotation" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-left="1cm" fo:margin-right="1cm"/><style:text-properties fo:font-style="italic"/></style:style>
<style:style style:name="Preformatted_20_Text" style:display-name="Preformatted Text" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties style:font-name="Courier New" fo:font-family="&apos;Courier New&apos;"/></style:style>
<style:style style:name="Horizontal_20_Line" style:display-name="Horizontal Line" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:border-bottom="0.5pt solid #999999" fo:padding-bottom="0.05cm" fo:margin-top="0.1cm" fo:margin-bottom="0.1cm"/></style:style>
<style:style style:name="ColumnBreak" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:break-before="column"/></style:style>
<style:style style:name="PageBreak" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:break-before="page"/></style:style>
</office:styles>
</office:document-styles>`

/** ODF text-align keyword for a header/footer alignment. */
const odfTextAlign = (align: HeaderFooterAlign): string => {
  return align === 'left' ? 'start' : align === 'right' ? 'end' : 'center'
}

/** The three header/footer alignment paragraph styles (added only when options present). */
const HF_ALIGN_STYLES = (['left', 'center', 'right'] as HeaderFooterAlign[])
  .map(
    (align) =>
      `<style:style style:name="SRN_hf_${align}" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:text-align="${odfTextAlign(align)}"/></style:style>`,
  )
  .join('')

/** Distinct per-band style name used only when a band carries a text style. */
const HF_BAND_STYLE_NAME: Record<'header' | 'footer', string> = {
  header: 'SRN_hf_header',
  footer: 'SRN_hf_footer',
}

/** True when a band carries any text style beyond plain alignment. */
const hasBandStyle = (style: HeaderFooterStyle): boolean =>
  style.fontId != null ||
  style.fontSizePt != null ||
  style.bold === true ||
  style.italic === true ||
  style.underline === true ||
  style.color != null

/**
 * The `<style:text-properties>` body for a styled band. Underline maps to a single
 * solid underline (ODF's only form we offer); `color` is already `#rrggbb`.
 */
const odfBandTextProps = (style: HeaderFooterStyle): string => {
  const props: string[] = []
  const font = resolveFont(style.fontId).odf
  if (font) {
    props.push(`style:font-name="${font}" fo:font-family="&apos;${font}&apos;"`)
  }
  if (style.fontSizePt != null) {
    props.push(`fo:font-size="${style.fontSizePt}pt"`)
  }
  if (style.bold) {
    props.push('fo:font-weight="bold"')
  }
  if (style.italic) {
    props.push('fo:font-style="italic"')
  }
  if (style.underline) {
    props.push(
      'style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"',
    )
  }
  if (style.color) {
    props.push(`fo:color="${style.color}"`)
  }
  return props.join(' ')
}

/** The paragraph style a band references: a per-band styled one, else align-only. */
const hfParagraphStyleName = (
  location: 'header' | 'footer',
  section: { align: HeaderFooterAlign } & HeaderFooterStyle,
): string => (hasBandStyle(section) ? HF_BAND_STYLE_NAME[location] : `SRN_hf_${section.align}`)

/**
 * The `<style:style>` definition for a styled band (paragraph-properties align +
 * text-properties), or '' when the band has no style ⇒ it reuses the shared
 * align-only style and the output stays byte-identical to the pre-t59 baseline.
 */
const hfBandStyleDefinition = (
  location: 'header' | 'footer',
  section: { align: HeaderFooterAlign } & HeaderFooterStyle,
): string => {
  if (!hasBandStyle(section)) {
    return ''
  }
  return (
    `<style:style style:name="${HF_BAND_STYLE_NAME[location]}" style:family="paragraph" style:parent-style-name="Standard">` +
    `<style:paragraph-properties fo:text-align="${odfTextAlign(section.align)}"/>` +
    `<style:text-properties ${odfBandTextProps(section)}/>` +
    '</style:style>'
  )
}

/** A `<text:page-number>` field, offset by `startAt` (page 1 shows startAt). */
const odfPageNumberField = (startAt = 1): string => {
  const adjust = startAt !== 1 ? ` text:page-adjust="${startAt - 1}"` : ''
  return `<text:page-number text:select-page="current"${adjust}/>`
}

const ODF_PAGE_COUNT_FIELD = '<text:page-count/>'

/** Formatted page-number field content per format. */
const odfPageNumberContent = (format: PageNumberFormat, startAt: number): string => {
  const current = odfPageNumberField(startAt)
  switch (format) {
    case 'n':
      return current
    case 'n-of-total':
      return `${current} / ${ODF_PAGE_COUNT_FIELD}`
    case 'page-n':
    default:
      return `Page ${current}`
  }
}

/** Header/footer free text with `{page}`/`{total}` substituted for ODF fields. */
const odfHeaderFooterText = (text: string): string =>
  text
    .split(/(\{page\}|\{total\})/g)
    .filter((part) => part !== '')
    .map((part) => {
      return part === PAGE_TOKEN
        ? '<text:page-number text:select-page="current"/>'
        : part === TOTAL_TOKEN
          ? ODF_PAGE_COUNT_FIELD
          : xmlEscape(part)
    })
    .join('')

/** `<style:header>` / `<style:footer>` for one band, or '' when it carries nothing. */
const odfHeaderFooter = (location: 'header' | 'footer', options: PageLayoutOptions): string => {
  const section = location === 'header' ? options.header : options.footer
  const pageNumber = options.pageNumber && options.pageNumber.location === location ? options.pageNumber : undefined
  if (!section && !pageNumber) {
    return ''
  }
  const paragraphs: string[] = []
  if (section) {
    paragraphs.push(
      `<text:p text:style-name="${hfParagraphStyleName(location, section)}">${odfHeaderFooterText(section.text)}</text:p>`,
    )
  }
  if (pageNumber) {
    paragraphs.push(
      `<text:p text:style-name="SRN_hf_${pageNumber.align}">${odfPageNumberContent(pageNumber.format, pageNumber.startAt)}</text:p>`,
    )
  }
  return `<style:${location}>${paragraphs.join('')}</style:${location}>`
}

function buildPageColumns(geometry: NonNullable<PageLayoutOptions['geometry']>) {
  const sizing = geometry.columnSizing
  const gap = sizing?.gapMm ?? DEFAULT_COLUMN_GAP_MM
  const separator = sizing?.separator ? '<style:column-sep style:width="0.2mm" style:style="solid"/>' : ''
  const { left, right } = geometryMargins(geometry)
  const printable = geometry.widthMm - left - right
  const definitions = sizing?.weights.length
    ? geometryColumnWidths(geometry)
        .map((width, index) => {
          const start = index === 0 ? 0 : gap / 2
          const end = index === geometry.columns - 1 ? 0 : gap / 2
          // ODF column weights describe the entire column box, including its insets.
          const boxWidth = Math.max(1, Math.round(((width + start + end) / printable) * 65535))
          return `<style:column style:rel-width="${boxWidth}*" fo:start-indent="${start}mm" fo:end-indent="${end}mm"/>`
        })
        .join('')
    : ''
  const attributes = `fo:column-count="${geometry.columns}" fo:column-gap="${gap}mm"`
  return definitions || separator
    ? `<style:columns ${attributes}>${separator}${definitions}</style:columns>`
    : `<style:columns ${attributes}/>`
}

/**
 * The automatic-styles page-layout + master-styles block appended to styles.xml
 * when page-layout options are present. The master page is named "Standard" (the
 * default LibreOffice master page applied to the body), so its header/footer show
 * on every page. Absent options ⇒ this is never called ⇒ styles.xml is unchanged.
 */
const buildPageStylesInsertion = (options: PageLayoutOptions): string => {
  const geometry = options.geometry ? validatedPageGeometry(options.geometry) : undefined
  const properties = geometry
    ? `<style:page-layout-properties fo:page-width="${geometry.widthMm}mm" fo:page-height="${geometry.heightMm}mm" ${
        geometry.marginsMm
          ? Object.entries(geometryMargins(geometry))
              .map(([side, value]) => `fo:margin-${side}="${value}mm"`)
              .join(' ')
          : `fo:margin="${geometry.marginMm}mm"`
      } style:print-orientation="${geometry.widthMm > geometry.heightMm ? 'landscape' : 'portrait'}">${buildPageColumns(geometry)}</style:page-layout-properties>`
    : '<style:page-layout-properties/>'
  const pageLayout =
    '<style:page-layout style:name="SRNpm1">' +
    properties +
    '<style:header-style><style:header-footer-properties fo:min-height="0.4cm" fo:margin-bottom="0.2cm"/></style:header-style>' +
    '<style:footer-style><style:header-footer-properties fo:min-height="0.4cm" fo:margin-top="0.2cm"/></style:footer-style>' +
    '</style:page-layout>'
  const bandStyles =
    (options.header ? hfBandStyleDefinition('header', options.header) : '') +
    (options.footer ? hfBandStyleDefinition('footer', options.footer) : '')
  const automaticStyles = `<office:automatic-styles>${pageLayout}${HF_ALIGN_STYLES}${bandStyles}</office:automatic-styles>`
  const masterStyles =
    '<office:master-styles>' +
    '<style:master-page style:name="Standard" style:page-layout-name="SRNpm1">' +
    odfHeaderFooter('header', options) +
    odfHeaderFooter('footer', options) +
    '</style:master-page>' +
    '</office:master-styles>'
  return automaticStyles + masterStyles
}

/**
 * styles.xml for the package. Without options it returns the baseline `STYLES_XML`
 * const verbatim (byte-identical to the pre-t48 export). With options it appends
 * the automatic page-layout + master-styles carrying the header/footer, in the
 * ODF-required order (styles → automatic-styles → master-styles).
 */
const buildStylesXml = (options?: PageLayoutOptions): string => {
  if (!options) {
    return STYLES_XML
  }
  return STYLES_XML.replace(
    '</office:document-styles>',
    `${buildPageStylesInsertion(options)}</office:document-styles>`,
  )
}

const META_XML = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta ${CONTENT_NS} xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" office:version="1.2">
<office:meta><meta:generator>Standard Red Notes</meta:generator></office:meta>
</office:document-meta>`

const buildContentXml = (builder: OdtBuilder, bodyXml: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content ${CONTENT_NS} office:version="1.2">
${builder.automaticStylesXml()}
<office:body><office:text>${bodyXml}</office:text></office:body>
</office:document-content>`

const buildManifestXml = (pictures: Picture[]): string => {
  const pictureEntries = pictures
    .map(
      (p) =>
        `<manifest:file-entry manifest:full-path="${attrEscape(p.path)}" manifest:media-type="${attrEscape(p.mime)}"/>`,
    )
    .join('')
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
<manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="${ODT_MIME_TYPE}"/>
<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
${pictureEntries}
</manifest:manifest>`
}

/**
 * Build a valid .odt Blob from the shared DocModel. `options` is additive and
 * optional: when omitted styles.xml is byte-identical to the pre-t48 baseline;
 * when present it adds a running header/footer and/or page-number field via a
 * "Standard" master page + page-layout.
 */
export const buildOdtBlob = async (blocks: DocBlock[], options?: PageLayoutOptions): Promise<Blob> => {
  const builder = new OdtBuilder(documentImageBounds(options))
  const bodyXml = blocks.map((block) => builder.blockToXml(block)).join('')
  const contentXml = buildContentXml(builder, bodyXml)
  const manifestXml = buildManifestXml(builder.pictures)
  const stylesXml = buildStylesXml(options)

  const zip = await import('@zip.js/zip.js')
  const { ZipWriter, BlobWriter, TextReader, Uint8ArrayReader } = zip
  const writer = new ZipWriter(new BlobWriter(ODT_MIME_TYPE))

  // ODF spec: mimetype MUST be the first entry and STORED (uncompressed).
  await writer.add('mimetype', new TextReader(ODT_MIME_TYPE), { level: 0, dataDescriptor: false })
  await writer.add('content.xml', new TextReader(contentXml))
  await writer.add('styles.xml', new TextReader(stylesXml))
  await writer.add('meta.xml', new TextReader(META_XML))
  for (const picture of builder.pictures) {
    await writer.add(picture.path, new Uint8ArrayReader(picture.bytes))
  }
  await writer.add('META-INF/manifest.xml', new TextReader(manifestXml))

  const blob = (await writer.close()) as Blob
  return new Blob([blob], { type: ODT_MIME_TYPE })
}
