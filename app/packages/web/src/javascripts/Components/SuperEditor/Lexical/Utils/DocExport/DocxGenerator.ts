/**
 * Structured DOCX (real OOXML) generator. Consumes the shared `DocBlock[]`
 * DocModel and emits a Word document via the installed `docx` v9 library
 * (`Packer.toBlob`). Unlike the removed altChunk hack, the output is genuine
 * WordprocessingML, so it opens faithfully in Word, LibreOffice, Google Docs and
 * Pages — not Word only.
 *
 * `docx` is loaded with a dynamic `import()` so it stays code-split (matching the
 * spreadsheet / PDF / zip.js precedent — heavy export libs load on demand).
 */
import { DocBlock, DocTableColumnWidth, Inline, ListModel } from './DocModel'
import { documentImageBounds, portableImageBox } from './imageGeometry'
import { blockHasEquation, makeDocxEquation } from './docxEquations'
import type { HeaderFooterAlign, PageNumberFormat } from '../../../Layout/layoutSettings'
import {
  PAGE_TOKEN,
  TOTAL_TOKEN,
  resolveFont,
  validatedPageGeometry,
  type HeaderFooterStyle,
  geometryColumnWidths,
  geometryMargins,
  noteLayoutToPageLayoutOptions,
  type PageLayoutOptions,
} from './PageLayoutOptions'
import { DEFAULT_COLUMN_GAP_MM } from '../../../Layout/layoutSettings'
import { sectionLayoutForFields, type SectionLayout } from '../../../Layout/sectionLayout'

export const DOCX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/** Formatting inherited from an enclosing block style / hyperlink onto text runs. */
interface InheritedRunStyle {
  bold?: boolean
  italic?: boolean
  color?: string
  fontSizePt?: number
  hyperlink?: boolean
}

type Docx = typeof import('docx')
type DocxParagraph = InstanceType<Docx['Paragraph']>
type DocxTable = InstanceType<Docx['Table']>
type DocxRunChild =
  | InstanceType<Docx['TextRun']>
  | InstanceType<Docx['ExternalHyperlink']>
  | InstanceType<Docx['ImageRun']>
  | InstanceType<Docx['Math']>

interface NumberingLevel {
  level: number
  format: string
  text: string
  alignment: string
  style: { paragraph: { indent: { left: number; hanging: number } } }
}

interface Ctx {
  imageBounds: ReturnType<typeof documentImageBounds>
  docx: Docx
  katex?: typeof import('katex').default
  numberingConfigs: { reference: string; levels: NumberingLevel[] }[]
  orderedRefCount: number
}

const IMAGE_TYPE_BY_MIME: Record<string, 'png' | 'jpg' | 'gif' | 'bmp'> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
}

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

const createOrderedNumbering = (ctx: Ctx): string => {
  const { LevelFormat, AlignmentType } = ctx.docx
  const reference = `ord-${ctx.orderedRefCount++}`
  const levels: NumberingLevel[] = []
  for (let level = 0; level < 9; level++) {
    levels.push({
      level,
      format: LevelFormat.DECIMAL,
      text: `%${level + 1}.`,
      alignment: AlignmentType.START,
      style: { paragraph: { indent: { left: (level + 1) * 720, hanging: 360 } } },
    })
  }
  ctx.numberingConfigs.push({ reference, levels })
  return reference
}

const makeTextRun = (
  ctx: Ctx,
  inline: Extract<Inline, { kind: 'text' }>,
  inherited?: InheritedRunStyle,
): DocxRunChild => {
  const { TextRun, ShadingType } = ctx.docx
  const opts: Record<string, unknown> = { text: inline.text }
  if (inline.bold || inherited?.bold) {
    opts.bold = true
  }
  if (inline.italic || inherited?.italic) {
    opts.italics = true
  }
  if (inline.underline) {
    opts.underline = {}
  }
  if (inline.strike) {
    opts.strike = true
  }
  if (inline.sub) {
    opts.subScript = true
  }
  if (inline.sup) {
    opts.superScript = true
  }
  const color = inline.color || inherited?.color
  if (color) {
    opts.color = color
  }
  if (inline.bgColor) {
    opts.shading = { type: ShadingType.CLEAR, color: 'auto', fill: inline.bgColor }
  }
  if (inline.code) {
    opts.font = 'Courier New'
  }
  if (inherited?.fontSizePt) {
    opts.size = Math.round(inherited.fontSizePt * 2)
  }
  if (inherited?.hyperlink) {
    opts.style = 'Hyperlink'
  }
  return new TextRun(opts)
}

const makeImageRun = (ctx: Ctx, image: Extract<Inline, { kind: 'image' }>): DocxRunChild => {
  const { ImageRun, TextRun, ExternalHyperlink } = ctx.docx
  if (image.dataB64 && image.mime) {
    const type = IMAGE_TYPE_BY_MIME[image.mime.toLowerCase()]
    if (type) {
      try {
        return new ImageRun({
          type,
          data: base64ToBytes(image.dataB64),
          transformation: portableImageBox(image.dataB64, ctx.imageBounds),
        } as ConstructorParameters<Docx['ImageRun']>[0])
      } catch {
        // fall through to the text/hyperlink representation
      }
    }
  }
  // Remote (URL-only) or unsupported image: link to it with alt text so nothing is lost.
  if (image.src) {
    return new ExternalHyperlink({
      link: image.src,
      children: [new TextRun({ text: image.alt || image.src, style: 'Hyperlink' })],
    })
  }
  return new TextRun({ text: image.alt ? `[${image.alt}]` : '[image]' })
}

const inlinesToRuns = (ctx: Ctx, inlines: Inline[], inherited?: InheritedRunStyle): DocxRunChild[] => {
  const { TextRun, ExternalHyperlink } = ctx.docx
  const runs: DocxRunChild[] = []
  for (const inline of inlines) {
    switch (inline.kind) {
      case 'text': {
        const equation =
          inline.equation !== undefined && ctx.katex
            ? makeDocxEquation(ctx.docx, ctx.katex, inline.equation, false)
            : undefined
        runs.push(equation ?? makeTextRun(ctx, inline, inherited))
        break
      }
      case 'link':
        runs.push(
          new ExternalHyperlink({
            link: inline.url,
            children: inlinesToRuns(ctx, inline.children, { ...inherited, hyperlink: true }) as InstanceType<
              Docx['TextRun']
            >[],
          }),
        )
        break
      case 'image':
        runs.push(makeImageRun(ctx, inline))
        break
      case 'lineBreak':
        runs.push(new TextRun({ break: 1 }))
        break
    }
  }
  return runs
}

const emitList = (ctx: Ctx, list: ListModel, level: number, inheritedOrderedRef?: string): DocxParagraph[] => {
  const { Paragraph, TextRun } = ctx.docx
  let ref = inheritedOrderedRef
  if (list.ordered && !ref) {
    ref = createOrderedNumbering(ctx)
  }
  const paragraphs: DocxParagraph[] = []
  for (const item of list.items) {
    if (item.wrapper) {
      // Lexical's nesting wrapper carries a branch, not a row. Rendering it put
      // one empty `☐` (or one empty bullet) in the document per nesting level.
      if (item.children) {
        paragraphs.push(...emitList(ctx, item.children, level + 1, list.ordered ? ref : undefined))
      }
      continue
    }
    const runs = inlinesToRuns(ctx, item.inlines)
    const rtl = item.direction === 'rtl'
    if (list.check) {
      const box = item.checked ? '☑ ' : '☐ '
      paragraphs.push(
        new Paragraph({
          children: [new TextRun({ text: box }), ...runs],
          bidirectional: rtl || undefined,
          indent: { [rtl ? 'right' : 'left']: (level + 1) * 360 },
        }),
      )
    } else if (list.ordered && ref) {
      paragraphs.push(
        new Paragraph({ children: runs, bidirectional: rtl || undefined, numbering: { reference: ref, level } }),
      )
    } else {
      paragraphs.push(new Paragraph({ children: runs, bidirectional: rtl || undefined, bullet: { level } }))
    }
    if (item.children) {
      paragraphs.push(...emitList(ctx, item.children, level + 1, list.ordered ? ref : undefined))
    }
  }
  return paragraphs
}

/** Shading for a differentiated header cell — the same grey the PDF export uses. */
const DOCX_HEADER_SHADING = { fill: 'F4F5F7' } as const

/**
 * One CSS px at 96dpi is 0.75pt, and OOXML `dxa` is a twentieth of a point, so a
 * px width is 15 dxa. Percentages pass straight through as OOXML `pct`.
 */
const docxColumnWidth = (ctx: Ctx, width: DocTableColumnWidth) => {
  if (width === null) {
    return undefined
  }
  return width.kind === 'percent'
    ? { size: width.value, type: ctx.docx.WidthType.PERCENTAGE }
    : { size: Math.round(width.value * 15), type: ctx.docx.WidthType.DXA }
}

const blockToDocx = (ctx: Ctx, block: DocBlock): (DocxParagraph | DocxTable)[] => {
  const {
    Paragraph,
    TextRun,
    HeadingLevel,
    AlignmentType,
    Table,
    TableRow,
    TableCell,
    WidthType,
    BorderStyle,
    PageBreak,
  } = ctx.docx

  const alignmentOf = (align?: string) => {
    switch (align) {
      case 'center':
        return AlignmentType.CENTER
      case 'right':
        return AlignmentType.RIGHT
      case 'justify':
        return AlignmentType.JUSTIFIED
      case 'left':
        return AlignmentType.LEFT
      default:
        return undefined
    }
  }

  switch (block.kind) {
    case 'paragraph': {
      const inherited: InheritedRunStyle = {
        bold: block.style?.bold,
        italic: block.style?.italic,
        color: block.style?.color,
        fontSizePt: block.style?.fontSizePt,
      }
      const opts: Record<string, unknown> = {
        children: inlinesToRuns(ctx, block.inlines, inherited),
        bidirectional: block.direction === 'rtl' || undefined,
      }
      const alignment = alignmentOf(block.align)
      if (alignment) {
        opts.alignment = alignment
      }
      if (block.indent) {
        opts.indent = { [block.direction === 'rtl' ? 'right' : 'left']: block.indent * 720 }
      }
      if (block.style?.spaceBeforeTwips != null || block.style?.spaceAfterTwips != null) {
        opts.spacing = { before: block.style?.spaceBeforeTwips ?? 0, after: block.style?.spaceAfterTwips ?? 0 }
      }
      return [new Paragraph(opts)]
    }
    case 'heading': {
      const level = block.level
      const headingMap = [
        HeadingLevel.HEADING_1,
        HeadingLevel.HEADING_2,
        HeadingLevel.HEADING_3,
        HeadingLevel.HEADING_4,
        HeadingLevel.HEADING_5,
        HeadingLevel.HEADING_6,
      ]
      const inherited: InheritedRunStyle = { color: block.style?.color }
      const opts: Record<string, unknown> = {
        heading: headingMap[level - 1],
        bidirectional: block.direction === 'rtl' || undefined,
        children: inlinesToRuns(ctx, block.inlines, inherited),
      }
      const alignment = alignmentOf(block.align)
      if (alignment) {
        opts.alignment = alignment
      }
      return [new Paragraph(opts)]
    }
    case 'quote': {
      const side = block.direction === 'rtl' ? 'right' : 'left'
      return [
        new Paragraph({
          children: inlinesToRuns(ctx, block.inlines, { italic: true }),
          bidirectional: block.direction === 'rtl' || undefined,
          alignment: alignmentOf(block.align),
          indent: { [side]: 720 },
          border: { [side]: { style: BorderStyle.SINGLE, size: 12, space: 12, color: 'CCCCCC' } },
        }),
      ]
    }
    case 'list':
      return emitList(ctx, block.list, 0)
    case 'code': {
      if (block.equation !== undefined && ctx.katex) {
        const equation = makeDocxEquation(ctx.docx, ctx.katex, block.equation, true)
        if (equation) {
          return [new Paragraph({ children: [equation], alignment: ctx.docx.AlignmentType.CENTER })]
        }
      }
      const lines = block.text.split(/\r?\n/)
      return lines.map(
        (line) =>
          new Paragraph({
            children: [new TextRun({ text: line, font: 'Courier New' })],
            shading: { type: ctx.docx.ShadingType.CLEAR, color: 'auto', fill: 'F5F5F5' },
          }),
      )
    }
    case 'table': {
      const singleBorder = { style: BorderStyle.SINGLE, size: 1, color: '999999' }
      const layout = block.layout
      const headerRowCount = layout?.headerRowCount ?? 0
      const headerColumnCount = layout?.headerColumnCount ?? 0
      // Shading expresses "differentiated headers". When it is off the rows are
      // still marked `tableHeader`, so the header STRUCTURE survives either way.
      const headerShading = layout?.differentiatedHeaders === false ? undefined : DOCX_HEADER_SHADING
      const rows = block.rows.map(
        (cells, rowIndex) =>
          new TableRow({
            tableHeader: rowIndex < headerRowCount ? true : undefined,
            children: cells.map((cellBlocks, columnIndex) => {
              const isHeaderCell = rowIndex < headerRowCount || columnIndex < headerColumnCount
              return new TableCell({
                shading: isHeaderCell ? headerShading : undefined,
                width: docxColumnWidth(ctx, layout?.columnWidths?.[columnIndex] ?? null),
                children: (() => {
                  const cellChildren = cellBlocks.flatMap((b) => blockToDocx(ctx, b))
                  return cellChildren.length > 0 ? cellChildren : [new Paragraph({ children: [] })]
                })(),
              })
            }),
          }),
      )
      if (rows.length === 0) {
        return [new Paragraph({ children: [] })]
      }
      return [
        new Table({
          visuallyRightToLeft: block.direction === 'rtl' || undefined,
          // `content` shrink-wraps, every other method fills the measure — the
          // same distinction the editor makes.
          width:
            layout?.widthMethod === 'content'
              ? { size: 0, type: WidthType.AUTO }
              : { size: 100, type: WidthType.PERCENTAGE },
          // Word's fixed layout is what honours the per-column widths exactly.
          layout:
            layout?.widthMethod === 'fixed' || layout?.widthMethod === 'equal'
              ? ctx.docx.TableLayoutType.FIXED
              : ctx.docx.TableLayoutType.AUTOFIT,
          borders: {
            top: singleBorder,
            bottom: singleBorder,
            left: singleBorder,
            right: singleBorder,
            insideHorizontal: singleBorder,
            insideVertical: singleBorder,
          },
          rows,
        }),
      ]
    }
    case 'image': {
      return [new Paragraph({ children: [makeImageRun(ctx, block)] })]
    }
    case 'hr': {
      return [
        new Paragraph({
          children: [],
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, space: 1, color: '999999' } },
        }),
      ]
    }
    case 'pageBreak':
      if (block.breakKind === 'text-wrap') {
        const clearFloats = new ctx.docx.ImportedXmlComponent('w:br', { 'w:type': 'textWrapping', 'w:clear': 'all' })
        return [new Paragraph({ children: [new ctx.docx.TextRun({ children: [clearFloats] })] })]
      }
      return [
        new Paragraph({ children: [block.breakKind === 'column' ? new ctx.docx.ColumnBreak() : new PageBreak()] }),
      ]
    default:
      return []
  }
}

const docxAlignment = (docx: Docx, align: HeaderFooterAlign) => {
  switch (align) {
    case 'left':
      return docx.AlignmentType.LEFT
    case 'right':
      return docx.AlignmentType.RIGHT
    default:
      return docx.AlignmentType.CENTER
  }
}

/**
 * The `TextRun` options a band's style contributes. Absent fields ⇒ empty opts ⇒
 * the run is byte-identical to the un-styled baseline. `color` drops its leading
 * `#` (docx wants a bare `rrggbb`); size is in half-points (pt × 2).
 */
const hfRunOpts = (style: HeaderFooterStyle): Record<string, unknown> => {
  const opts: Record<string, unknown> = {}
  const font = resolveFont(style.fontId).docx
  if (font) {
    opts.font = font
  }
  if (style.fontSizePt != null) {
    opts.size = Math.round(style.fontSizePt * 2)
  }
  if (style.bold) {
    opts.bold = true
  }
  if (style.italic) {
    opts.italics = true
  }
  if (style.underline) {
    opts.underline = {}
  }
  if (style.color) {
    opts.color = style.color.replace(/^#/, '')
  }
  return opts
}

/**
 * Turn a header/footer text (which may embed the `{page}`/`{total}` tokens) into
 * docx runs: literal spans become plain TextRuns; the tokens become PageNumber
 * fields (CURRENT / TOTAL_PAGES) so the live page number renders in Word. Every
 * run also carries the band's style opts (empty ⇒ unchanged baseline output).
 */
const headerFooterTextRuns = (
  docx: Docx,
  text: string,
  style: HeaderFooterStyle = {},
): InstanceType<Docx['TextRun']>[] => {
  const { TextRun, PageNumber } = docx
  const opts = hfRunOpts(style)
  const runs: InstanceType<Docx['TextRun']>[] = []
  for (const part of text.split(/(\{page\}|\{total\})/g)) {
    if (part === '') {
      continue
    }
    if (part === PAGE_TOKEN) {
      runs.push(new TextRun({ ...opts, children: [PageNumber.CURRENT] }))
    } else if (part === TOTAL_TOKEN) {
      runs.push(new TextRun({ ...opts, children: [PageNumber.TOTAL_PAGES] }))
    } else {
      runs.push(new TextRun({ ...opts, text: part }))
    }
  }
  return runs
}

/** Runs rendering a formatted page-number field per the configured format. */
const pageNumberRuns = (docx: Docx, format: PageNumberFormat): InstanceType<Docx['TextRun']>[] => {
  const { TextRun, PageNumber } = docx
  const current = new TextRun({ children: [PageNumber.CURRENT] })
  switch (format) {
    case 'n':
      return [current]
    case 'n-of-total':
      return [current, new TextRun(' / '), new TextRun({ children: [PageNumber.TOTAL_PAGES] })]
    case 'page-n':
    default:
      return [new TextRun('Page '), current]
  }
}

/** The paragraphs for a header or footer band (section text line + number line). */
const headerFooterParagraphs = (
  docx: Docx,
  location: 'header' | 'footer',
  options: PageLayoutOptions,
): DocxParagraph[] => {
  const { Paragraph } = docx
  const paragraphs: DocxParagraph[] = []
  const section = location === 'header' ? options.header : options.footer
  if (section) {
    paragraphs.push(
      new Paragraph({
        alignment: docxAlignment(docx, section.align),
        children: headerFooterTextRuns(docx, section.text, section),
      }),
    )
  }
  const pageNumber = options.pageNumber
  if (pageNumber && pageNumber.location === location) {
    paragraphs.push(
      new Paragraph({
        alignment: docxAlignment(docx, pageNumber.align),
        children: pageNumberRuns(docx, pageNumber.format),
      }),
    )
  }
  return paragraphs
}

function docxSectionSettings(
  docx: Docx,
  options: PageLayoutOptions | undefined,
  restartPageNumbering: boolean,
  separateBands: boolean,
) {
  const section: Record<string, unknown> = {}
  const headerParagraphs = options ? headerFooterParagraphs(docx, 'header', options) : []
  const footerParagraphs = options ? headerFooterParagraphs(docx, 'footer', options) : []
  // Word otherwise inherits a missing band from the preceding section.
  if (headerParagraphs.length || separateBands) {
    section.headers = {
      default: new docx.Header({ children: headerParagraphs.length ? headerParagraphs : [new docx.Paragraph('')] }),
    }
  }
  if (footerParagraphs.length || separateBands) {
    section.footers = {
      default: new docx.Footer({ children: footerParagraphs.length ? footerParagraphs : [new docx.Paragraph('')] }),
    }
  }
  if (options) {
    if (options.pageNumber || options.geometry) {
      const geometry = options.geometry ? validatedPageGeometry(options.geometry) : undefined
      const twips = (mm: number) => Math.round((mm * 1440) / 25.4)
      const landscape = geometry && geometry.widthMm > geometry.heightMm
      const sizing = geometry?.columnSizing
      const space = twips(sizing?.gapMm ?? DEFAULT_COLUMN_GAP_MM)
      const widths = geometry && sizing?.weights.length ? geometryColumnWidths(geometry) : []
      const availableTwips = geometry
        ? twips(geometry.widthMm) -
          twips(geometryMargins(geometry).left) -
          twips(geometryMargins(geometry).right) -
          space * (geometry.columns - 1)
        : 0
      let remainingTwips = availableTwips
      const columns = geometry
        ? {
            count: geometry.columns,
            equalWidth: widths.length === 0,
            space,
            ...(sizing?.separator ? { separate: true } : {}),
            ...(widths.length
              ? {
                  children: widths.map((width, index) => {
                    const columnsAfter = widths.length - 1 - index
                    const columnWidth = columnsAfter
                      ? Math.max(1, Math.min(remainingTwips - columnsAfter, twips(width)))
                      : remainingTwips
                    remainingTwips -= columnWidth
                    return new docx.Column({ width: columnWidth, space: columnsAfter ? space : 0 })
                  }),
                }
              : {}),
          }
        : undefined
      section.properties = {
        page: {
          ...(options.pageNumber && restartPageNumbering ? { pageNumbers: { start: options.pageNumber.startAt } } : {}),
          ...(geometry
            ? {
                size: {
                  width: twips(landscape ? geometry.heightMm : geometry.widthMm),
                  height: twips(landscape ? geometry.widthMm : geometry.heightMm),
                  orientation: landscape ? docx.PageOrientation.LANDSCAPE : docx.PageOrientation.PORTRAIT,
                },
                margin: {
                  top: twips(geometryMargins(geometry).top),
                  bottom: twips(geometryMargins(geometry).bottom),
                  left: twips(geometryMargins(geometry).left),
                  right: twips(geometryMargins(geometry).right),
                },
              }
            : {}),
        },
        ...(columns ? { column: columns } : {}),
      }
    }
  }
  return section
}

/** Build a real .docx (OOXML) Blob, preserving independent section geometry. */
export const buildDocxBlob = async (blocks: DocBlock[], options?: PageLayoutOptions): Promise<Blob> => {
  const [docx, katex] = await Promise.all([
    import('docx'),
    blocks.some(blockHasEquation) ? import('katex').then((module) => module.default) : undefined,
  ])
  const ctx: Ctx = { docx, katex, numberingConfigs: [], orderedRefCount: 0, imageBounds: documentImageBounds(options) }
  const sectionTypes = {
    'section-next': docx.SectionType.NEXT_PAGE,
    'section-column': docx.SectionType.NEXT_COLUMN,
    'section-continuous': docx.SectionType.CONTINUOUS,
    'section-even': docx.SectionType.EVEN_PAGE,
    'section-odd': docx.SectionType.ODD_PAGE,
  } as const
  const groups: {
    blocks: DocBlock[]
    type?: (typeof sectionTypes)[keyof typeof sectionTypes]
    layout?: SectionLayout
  }[] = [{ blocks: [] }]
  for (const block of blocks) {
    if (block.kind === 'pageBreak' && block.breakKind && Object.hasOwn(sectionTypes, block.breakKind)) {
      groups.push({
        blocks: [],
        type: sectionTypes[block.breakKind as keyof typeof sectionTypes],
        layout: block.sectionLayout,
      })
    } else {
      groups[groups.length - 1].blocks.push(block)
    }
  }
  const independentSections = groups.some(({ layout }) => layout !== undefined)
  const sections = groups.map(({ blocks: group, type, layout }, index) => {
    const sectionOptions = layout ? noteLayoutToPageLayoutOptions(sectionLayoutForFields(layout), true) : options
    const section = docxSectionSettings(docx, sectionOptions, index === 0 || Boolean(layout), independentSections)
    ctx.imageBounds = documentImageBounds(sectionOptions)
    const children = group.flatMap((block) => blockToDocx(ctx, block))
    return {
      ...section,
      ...(type ? { properties: { ...(section.properties as object | undefined), type } } : {}),
      children: children.length ? children : [new docx.Paragraph({ children: [new docx.TextRun({ text: '' })] })],
    }
  })
  const doc = new docx.Document({
    numbering: ctx.numberingConfigs.length > 0 ? { config: ctx.numberingConfigs } : undefined,
    sections,
  } as unknown as ConstructorParameters<Docx['Document']>[0])

  return docx.Packer.toBlob(doc)
}
