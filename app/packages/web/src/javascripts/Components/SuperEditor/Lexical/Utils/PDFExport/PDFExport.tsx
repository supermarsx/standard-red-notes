import { $isPageBreakNode } from '../../Nodes/PageBreakNode'
import { $isFormFieldNode } from '../../../Form/FormFieldNode'
import { StyleSheet } from '@react-pdf/renderer'
import { $exportTextAlignment, $exportTextDirection, type TextDirection } from '../exportTextDirection'
import {
  $getRoot,
  $isElementNode,
  $isParagraphNode,
  $isLineBreakNode,
  $isTabNode,
  $isTextNode,
  LexicalEditor,
  LexicalNode,
  TextNode,
} from 'lexical'
import { $isLinkNode } from '@lexical/link'
import { $isHeadingNode, type HeadingNode, $isQuoteNode } from '@lexical/rich-text'
import { $isListNode, $isListItemNode, ListType } from '@lexical/list'
import { $isHorizontalRuleNode } from '@lexical/react/LexicalHorizontalRuleNode'
import {
  $getTableColumnIndexFromTableCellNode,
  $isTableNode,
  $isTableRowNode,
  $isTableCellNode,
  TableNode,
} from '@lexical/table'
import { $resolveTableLayout, type ResolvedTableLayout } from '../../Nodes/TableLayoutPolicy'
import { $isCodeHighlightNode, $isCodeNode } from '@lexical/code'
import { $isInlineFileNode } from '../../../Plugins/InlineFilePlugin/InlineFileNode'
import { $isRemoteImageNode } from '../../../Plugins/RemoteImagePlugin/RemoteImageNode'
import { $isCollapsibleContainerNode } from '../../../Plugins/CollapsiblePlugin/CollapsibleContainerNode'
import { $isCollapsibleContentNode } from '../../../Plugins/CollapsiblePlugin/CollapsibleContentNode'
import { $isCollapsibleTitleNode } from '../../../Plugins/CollapsiblePlugin/CollapsibleTitleNode'
import type { PDFDataNode, PDFWorkerInterface } from './PDFWorker.worker'
import { renderPDFInWorker } from './PDFWorkerClient'
import { withExportTimeout } from './exportTimeout'
import { PrefKey, PrefValue } from '@standardnotes/snjs'
import {
  FALLBACK_FONT_FAMILY,
  FALLBACK_FONT_SOURCE,
  FONT_ASSETS_BASE_PATH,
  FontFamily,
  MONOSPACE_FONT_FAMILY,
  getFontFamiliesFromLexicalNode,
} from './FontConfig'
import { getPDFColorForCodeHighlight } from './CodeHighlightColors'
import {
  geometryMargins,
  millimetersToPoints,
  validatedPageGeometry,
  type PageLayoutOptions,
} from '../DocExport/PageLayoutOptions'
import {
  PDF_BASE_FONT_SIZE,
  PDF_BLOCK_GAP,
  PDF_CODE_BLOCK_FONT_SIZE,
  PDF_CODE_TAB_SIZE,
  PDF_LINE_HEIGHT_MULTIPLIER,
  PDF_LIST_ITEM_GAP,
  PDF_PAGE_PADDING,
  PDF_QUOTE_INNER_GAP,
} from './PDFLayoutConstants'
import {
  $getChecklistDueAt,
  $getChecklistFlags,
  $getChecklistRecurrence,
  $isChecklistItemNode,
} from '../../Nodes/ChecklistItemNode'
import { checklistDueExportText } from '../../../Checklist/checklistDueDate'
import { checklistRecurrenceSummary } from '../../../Checklist/checklistRecurrence'

const PDF_SUPERSUBSCRIPT_FONT_SIZE = 9
const PDF_HEADING_SUPERSUBSCRIPT_SCALE = 0.75

const styles = StyleSheet.create({
  block: {
    gap: PDF_BLOCK_GAP,
  },
  wrap: {
    flexWrap: 'wrap',
  },
  row: {
    flexDirection: 'row',
  },
  column: {
    flexDirection: 'column',
  },
  listMarker: {
    flexShrink: 0,
    height: '100%',
    marginRight: 2,
  },
  collapsibleTitle: {
    backgroundColor: 'rgba(0,0,0,0.05)',
    paddingTop: 4,
    paddingBottom: 2,
    paddingHorizontal: 6,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
  },
  quote: {
    borderLeftWidth: 4,
    color: 'rgba(46, 46, 46)',
    borderLeftColor: '#72767e',
    paddingLeft: 12,
    paddingVertical: 4,
    gap: PDF_QUOTE_INNER_GAP,
  },
})

const getListItemNode = ({
  children,
  value,
  listType,
  checked,
  direction,
}: {
  children: PDFDataNode[] | undefined
  value: number
  listType: ListType
  checked?: boolean
  direction: TextDirection
}): PDFDataNode => {
  const marker = listType === 'bullet' ? '\u2022' : `${value}.`

  return {
    type: 'View',
    style: direction === 'rtl' ? { flexDirection: 'row-reverse' } : styles.row,
    children: [
      listType === 'check'
        ? {
            type: 'View',
            style: {
              width: 14,
              height: 14,
              borderRadius: 2,
              borderWidth: 1,
              borderColor: checked ? '#086dd6' : '#000',
              backgroundColor: checked ? '#086dd6' : 'transparent',
              [direction === 'rtl' ? 'marginLeft' : 'marginRight']: 6,
            },
            children: checked
              ? [
                  {
                    type: 'Svg',
                    viewBox: '0 0 20 20',
                    fill: '#ffffff',
                    children: [
                      {
                        type: 'Path',
                        d: 'M17.5001 5.83345L7.50008 15.8334L2.91675 11.2501L4.09175 10.0751L7.50008 13.4751L16.3251 4.65845L17.5001 5.83345Z',
                      },
                    ],
                  },
                ]
              : undefined,
          }
        : {
            type: 'View',
            style: direction === 'rtl' ? [styles.listMarker, { marginRight: 0, marginLeft: 2 }] : styles.listMarker,
            children: [
              {
                type: 'Text',
                children: marker + ' ',
              },
            ],
          },
      {
        type: 'Text',
        style: {
          flex: 1,
          direction,
          textAlign: direction === 'rtl' ? 'right' : 'left',
          lineHeight: PDF_BASE_FONT_SIZE * PDF_LINE_HEIGHT_MULTIPLIER,
        },
        children,
      },
    ],
  }
}

const HEADING_FONT_SIZES = [1.625, 1.375, 1.125, 0.875, 0.625, 0.375]

const getFontSizeForHeading = (heading: HeadingNode) => {
  const level = parseInt(heading.getTag().slice(1))
  return (HEADING_FONT_SIZES[level - 1] ?? 1) * PDF_BASE_FONT_SIZE
}

const getPDFTextContent = (node: TextNode, isCodeNodeText: boolean): string => {
  if ($isTabNode(node) && isCodeNodeText) {
    return ' '.repeat(PDF_CODE_TAB_SIZE)
  }

  return node.getTextContent()
}

const getPDFTextFontFamily = (
  node: TextNode,
  fontFamilies: FontFamily[],
  useCustomFonts: boolean,
  isInlineCode: boolean,
  isCodeNodeText: boolean,
): FontFamily | FontFamily[] => {
  if (isCodeNodeText || isInlineCode) {
    return MONOSPACE_FONT_FAMILY
  }

  if (useCustomFonts) {
    const nodeFontFamilies = getFontFamiliesFromLexicalNode(node)
    fontFamilies.push(...nodeFontFamilies)
    return [...nodeFontFamilies, FALLBACK_FONT_FAMILY]
  }

  return FALLBACK_FONT_FAMILY
}

const getPDFTextFontSize = (
  isInlineCode: boolean,
  isCodeNodeText: boolean,
  isSuperscript: boolean,
  isSubscript: boolean,
  headingFontSize: number | undefined,
): number | undefined => {
  const baseFontSize = isInlineCode || isCodeNodeText ? PDF_CODE_BLOCK_FONT_SIZE : undefined

  if (isSuperscript || isSubscript) {
    if (headingFontSize) {
      return Math.max(PDF_SUPERSUBSCRIPT_FONT_SIZE, Math.round(headingFontSize * PDF_HEADING_SUPERSUBSCRIPT_SCALE))
    }
    return PDF_SUPERSUBSCRIPT_FONT_SIZE
  }

  return baseFontSize
}

const getPDFTextLineHeight = (isHeading: boolean, headingFontSize: number | undefined): string => {
  const size =
    isHeading && headingFontSize
      ? headingFontSize * PDF_LINE_HEIGHT_MULTIPLIER
      : PDF_BASE_FONT_SIZE * PDF_LINE_HEIGHT_MULTIPLIER

  return `${size}px`
}

const getPDFTextColor = (node: TextNode, parent: LexicalNode | null): string | undefined => {
  if ($isCodeHighlightNode(node) && $isCodeNode(parent)) {
    return getPDFColorForCodeHighlight(node.getHighlightType())
  }

  return undefined
}

const getPDFTextDecoration = (node: TextNode): 'underline' | 'line-through' | undefined => {
  if (node.hasFormat('underline')) {
    return 'underline'
  }
  if (node.hasFormat('strikethrough')) {
    return 'line-through'
  }
  return undefined
}

const isInsideTableHeaderCell = (node: LexicalNode): boolean => {
  return node.getParents().some((parent) => {
    return $isTableCellNode(parent) && parent.hasHeader()
  })
}

/**
 * Resolved table layouts, memoized per TableNode VERSION. Lexical hands out a new
 * node object for every version, so a WeakMap keyed on the instance is both
 * correct across edits and self-clearing — and it keeps the per-cell lookup from
 * re-walking the whole table map once per cell.
 */
const resolvedTableLayouts = new WeakMap<TableNode, ResolvedTableLayout>()

const $layoutForTable = (table: TableNode): ResolvedTableLayout => {
  const cached = resolvedTableLayouts.get(table)
  if (cached !== undefined) {
    return cached
  }
  const resolved = $resolveTableLayout(table)
  resolvedTableLayouts.set(table, resolved)
  return resolved
}

const $enclosingTableLayout = (node: LexicalNode): ResolvedTableLayout | null => {
  for (const parent of node.getParents()) {
    if ($isTableNode(parent)) {
      return $layoutForTable(parent)
    }
  }
  return null
}

/**
 * Whether a header cell should be STYLED as one. A table with differentiation
 * turned off still has header cells — `hasHeader()` is untouched — they are just
 * not shaded or bolded, exactly as on screen.
 */
const $isInsideDifferentiatedHeaderCell = (node: LexicalNode): boolean => {
  if (!isInsideTableHeaderCell(node)) {
    return false
  }
  return $enclosingTableLayout(node)?.differentiatedHeaders ?? true
}

/** CSS px are 1/96in and PDF points 1/72in, so a px width is 0.75pt. */
const pdfColumnWidth = (width: string | null | undefined): string | number | undefined => {
  if (width == null) {
    return undefined
  }
  if (width.endsWith('%')) {
    return width
  }
  const px = Number.parseFloat(width)
  return Number.isFinite(px) ? px * 0.75 : undefined
}

const getPDFTextDataNodeFromLexicalTextNode = (
  node: TextNode,
  parent: LexicalNode | null,
  fontFamilies: FontFamily[],
  useCustomFonts: boolean,
): PDFDataNode => {
  const isInlineCode = node.hasFormat('code')
  const isCodeNodeText = $isCodeNode(parent)
  const isHeading = $isHeadingNode(parent)
  const isSuperscript = node.hasFormat('superscript')
  const isSubscript = node.hasFormat('subscript')
  const headingFontSize = isHeading ? getFontSizeForHeading(parent) : undefined

  return {
    type: 'Text',
    children: getPDFTextContent(node, isCodeNodeText),
    style: {
      fontFamily: getPDFTextFontFamily(node, fontFamilies, useCustomFonts, isInlineCode, isCodeNodeText),
      fontWeight: node.hasFormat('bold') || isHeading || $isInsideDifferentiatedHeaderCell(node) ? 'bold' : 'normal',
      fontStyle: node.hasFormat('italic') ? 'italic' : 'normal',
      textDecoration: getPDFTextDecoration(node),
      backgroundColor: isInlineCode ? '#f1f1f1' : node.hasFormat('highlight') ? 'rgb(255,255,0)' : undefined,
      color: getPDFTextColor(node, parent),
      fontSize: getPDFTextFontSize(isInlineCode, isCodeNodeText, isSuperscript, isSubscript, headingFontSize),
      verticalAlign: isSuperscript ? 'super' : isSubscript ? 'sub' : undefined,
      lineHeight: getPDFTextLineHeight(isHeading, headingFontSize),
    },
  }
}

const getPDFVerticalSpacer = (height: number = PDF_BASE_FONT_SIZE * PDF_LINE_HEIGHT_MULTIPLIER): PDFDataNode => ({
  type: 'View',
  style: { height },
})

export const getPDFDataNodeFromLexicalNode = (
  node: LexicalNode,
  fontFamilies: FontFamily[],
  useCustomFonts: boolean = false,
  now: number = Date.now(),
): PDFDataNode => {
  const parent = node.getParent()

  if ($isFormFieldNode(node)) {
    return { type: 'FormField', field: node.getField() }
  }

  if ($isPageBreakNode(node)) {
    const kind = node.getKind()
    if (kind === 'text-wrap') {
      return getPDFVerticalSpacer()
    }
    return kind === 'section-continuous' ? null : { type: 'View', break: true }
  }

  if ($isLineBreakNode(node)) {
    return {
      type: 'Text',
      children: '\n',
    }
  }

  if ($isTextNode(node)) {
    return getPDFTextDataNodeFromLexicalTextNode(node, parent, fontFamilies, useCustomFonts)
  }

  if ($isCodeNode(node)) {
    const children = node.getChildren()
    const lines: LexicalNode[][] = [[]]

    for (let i = 0, currentLine = 0; i < children.length; i++) {
      const child = children[i]

      if (!$isLineBreakNode(child)) {
        lines[currentLine].push(child)
      } else {
        lines.push([])
        currentLine++
      }
    }

    return {
      type: 'View',
      style: [
        styles.column,
        {
          backgroundColor: 'rgba(0,0,0,0.05)',
          padding: 12,
          borderRadius: 6,
          fontFamily: MONOSPACE_FONT_FAMILY,
          fontSize: PDF_CODE_BLOCK_FONT_SIZE,
        },
      ],
      children: lines.map((line) => {
        return {
          type: 'View',
          style: [styles.row, styles.wrap],
          children:
            line.length === 0
              ? [getPDFVerticalSpacer(PDF_CODE_BLOCK_FONT_SIZE * PDF_LINE_HEIGHT_MULTIPLIER)]
              : line
                  .map((child) => getPDFDataNodeFromLexicalNode(child, fontFamilies, useCustomFonts, now))
                  .filter((child): child is PDFDataNode => child != null),
        }
      }),
    }
  }

  if ($isInlineFileNode(node) || $isRemoteImageNode(node)) {
    if (!node.__src.startsWith('data:')) {
      return {
        type: 'View',
        style: styles.block,
        children: [
          {
            type: 'Link',
            src: node.__src,
            children: node.__src,
          },
        ],
      }
    }
    return {
      type: 'Image',
      src: node.__src,
    }
  }

  const children =
    $isElementNode(node) || $isTableNode(node) || $isTableCellNode(node) || $isTableRowNode(node)
      ? node.getChildren().map((child) => {
          return getPDFDataNodeFromLexicalNode(child, fontFamilies, useCustomFonts, now)
        })
      : undefined

  if ($isLinkNode(node)) {
    return {
      type: 'Link',
      src: node.getURL(),
      children,
    }
  }

  if ($isListItemNode(node)) {
    if (!$isListNode(parent)) {
      return null
    }

    const listType = parent.getListType()
    const direction = $exportTextDirection(node) ?? 'ltr'
    const nestedMargin = direction === 'rtl' ? { marginRight: 20 } : { marginLeft: 20 }

    const sourceChildren = node.getChildren()
    const labelChildren = (children ?? []).filter((_, index) => !$isListNode(sourceChildren[index]))
    const nestedListChildren = (children ?? []).filter((_, index) => $isListNode(sourceChildren[index]))
    if ($isChecklistItemNode(node)) {
      const dueAt = $getChecklistDueAt(node)
      const dueText = dueAt ? checklistDueExportText(dueAt, Boolean(node.getChecked()), now) : undefined
      const flags = $getChecklistFlags(node)
      const labels = [
        flags.pinned ? 'Pinned' : undefined,
        flags.priority !== 'normal' ? `${flags.priority === 'high' ? 'High' : 'Low'} priority` : undefined,
        dueText,
        checklistRecurrenceSummary($getChecklistRecurrence(node), true),
      ].filter(Boolean)
      if (labels.length) {
        const dueNode: PDFDataNode = {
          type: 'Text',
          style: { color: '#72767e', fontSize: 9 },
          children: ` - ${labels.join(' · ')}`,
        }
        labelChildren.push(dueNode)
      }
    }

    // Lexical represents indentation with a structural listitem whose only
    // children are nested lists. It is not a semantic row, so rendering the
    // ordinary list-item shell here would add an empty marker/checkbox and a
    // phantom line before the real nested task.
    if (labelChildren.length === 0 && nestedListChildren.length > 0) {
      return {
        type: 'View',
        style: [styles.column, nestedMargin],
        children: nestedListChildren,
      }
    }

    const parentRow = getListItemNode({
      children: labelChildren,
      listType,
      value: node.getValue(),
      checked: node.getChecked(),
      direction,
    })

    if (nestedListChildren.length > 0) {
      return {
        type: 'View',
        style: styles.column,
        children: [
          parentRow,
          {
            type: 'View',
            style: nestedMargin,
            children: nestedListChildren,
          },
        ],
      }
    }

    return parentRow
  }

  if ($isListNode(node)) {
    return {
      type: 'View',
      style: [
        styles.column,
        {
          gap: PDF_LIST_ITEM_GAP,
        },
      ],
      children,
    }
  }

  if ($isCollapsibleContentNode(node)) {
    return {
      type: 'View',
      style: [
        styles.block,
        styles.column,
        {
          padding: 6,
        },
      ],
      children,
    }
  }

  if ($isCollapsibleContainerNode(node)) {
    return {
      type: 'View',
      style: [
        styles.column,
        {
          backgroundColor: 'rgba(0,0,0,0.05)',
          borderRadius: 6,
        },
      ],
      children,
    }
  }

  if ($isParagraphNode(node) && node.getTextContent().length === 0) {
    return getPDFVerticalSpacer()
  }

  if ($isTableCellNode(node)) {
    const layout = $enclosingTableLayout(node)
    const differentiated = layout?.differentiatedHeaders ?? true
    // `columnWidths` is already null for every column under the `equal` method, so
    // the PDF falls back to the flex:1 equal share there, matching the screen.
    const columnWidth = pdfColumnWidth(layout?.columnWidths[$getTableColumnIndexFromTableCellNode(node)])
    return {
      type: 'View',
      style: {
        backgroundColor: node.hasHeader() && differentiated ? '#f4f5f7' : undefined,
        borderColor: '#e3e3e3',
        borderWidth: 1,
        ...(columnWidth === undefined ? { flex: 1 } : { width: columnWidth, flexGrow: 0, flexShrink: 0 }),
        paddingHorizontal: 8,
        paddingVertical: 6,
      },
      children,
    }
  }

  if ($isTableRowNode(node)) {
    return {
      type: 'View',
      style: $isTableNode(parent) && parent.getDirection() === 'rtl' ? { flexDirection: 'row-reverse' } : styles.row,
      children,
    }
  }

  if ($isTableNode(node)) {
    return {
      type: 'View',
      children,
    }
  }

  if ($isHorizontalRuleNode(node)) {
    return {
      type: 'View',
      style: {
        borderBottomWidth: 1,
        borderBottomColor: '#cccccc',
        marginVertical: 10,
        width: '100%',
      },
    }
  }

  if ($isElementNode(node)) {
    const direction = $exportTextDirection(node) ?? 'ltr'
    return {
      type: 'View',
      style: [
        styles.block,
        styles.row,
        styles.wrap,
        {
          fontSize: $isHeadingNode(node) ? getFontSizeForHeading(node) : undefined,
        },
        $isCollapsibleTitleNode(node) ? styles.collapsibleTitle : {},
        $isQuoteNode(node) ? styles.quote : {},
        $isQuoteNode(node) && direction === 'rtl'
          ? { borderLeftWidth: 0, paddingLeft: 0, borderRightWidth: 4, borderRightColor: '#72767e', paddingRight: 12 }
          : {},
      ],
      children: [
        {
          type: 'Text',
          style: {
            width: '100%',
            textAlign: $exportTextAlignment(node, direction) ?? (direction === 'rtl' ? 'right' : 'left'),
            direction,
          },
          children,
        },
      ],
    }
  }

  return {
    type: 'View',
    style: [styles.block, styles.row, styles.wrap],
    children: [{ type: 'Text', children: node.getTextContent() }],
  }
}

const getPDFDataNodesFromLexicalNodes = (
  nodes: LexicalNode[],
  fontFamilies: FontFamily[],
  useCustomFonts: boolean,
  now: number,
): PDFDataNode[] => {
  return nodes.map((node) => getPDFDataNodeFromLexicalNode(node, fontFamilies, useCustomFonts, now))
}

/**
 * Page widths in points (72dpi) sourced from PAGE_SIZES in
 * @react-pdf/layout/lib/index.js — verify against that file when upgrading the library.
 */
const PDF_PAGE_WIDTHS_PT: Record<PrefValue[PrefKey.SuperNoteExportPDFPageSize], number> = {
  A3: 841.89,
  A4: 595.28,
  LETTER: 612,
  LEGAL: 612,
  TABLOID: 792,
}
const PDF_PAGE_HEIGHTS_PT: Record<PrefValue[PrefKey.SuperNoteExportPDFPageSize], number> = {
  A3: 1190.55,
  A4: 841.89,
  LETTER: 792,
  LEGAL: 1008,
  TABLOID: 1224,
}

const getPDFContentWidth = (pageSize: PrefValue[PrefKey.SuperNoteExportPDFPageSize]): number => {
  return PDF_PAGE_WIDTHS_PT[pageSize] - 2 * PDF_PAGE_PADDING
}

type PDFImageNaturalDimensions = {
  width: number
  height: number
}

const walkPDFDataNodes = (nodes: PDFDataNode[], visitor: (node: NonNullable<PDFDataNode>) => void): void => {
  const visit = (node: PDFDataNode) => {
    if (!node) {
      return
    }
    visitor(node)
    if (Array.isArray(node.children)) {
      node.children.forEach(visit)
    }
  }
  nodes.forEach(visit)
}

const collectPDFImageSources = (nodes: PDFDataNode[]): string[] => {
  const sources = new Set<string>()
  walkPDFDataNodes(nodes, (node) => {
    if (node.type === 'Image' && typeof node.src === 'string') {
      sources.add(node.src)
    }
  })
  return [...sources]
}

const loadPDFImageDimensions = (src: string): Promise<PDFImageNaturalDimensions | null> => {
  return new Promise((resolve) => {
    const image = new window.Image()
    const finish = (value: PDFImageNaturalDimensions | null) => {
      clearTimeout(timer)
      image.onload = null
      image.onerror = null
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), 5_000)

    const resolveFromImage = () => {
      if (image.naturalWidth <= 0 || image.naturalHeight <= 0) {
        finish(null)
        return
      }
      finish({ width: image.naturalWidth, height: image.naturalHeight })
    }

    image.onload = () => {
      // Ensure the image is fully decoded before reading its natural size; otherwise
      // the PDF snapshot can be taken while dimensions are still 0 and the image
      // collapses to a tiny thumbnail.
      if (typeof image.decode === 'function') {
        image.decode().then(resolveFromImage, resolveFromImage)
      } else {
        resolveFromImage()
      }
    }
    image.onerror = () => finish(null)
    image.src = src
  })
}

/**
 * @react-pdf/renderer measures numeric width/height style values in PostScript points
 * (72 per inch), whereas the browser reports an image's natural size in CSS pixels
 * (96 per inch). Convert so the PDF honors the image's real size instead of mixing units.
 */
const CSS_PX_PER_INCH = 96
const PDF_POINTS_PER_INCH = 72
const cssPixelsToPDFPoints = (pixels: number): number => (pixels * PDF_POINTS_PER_INCH) / CSS_PX_PER_INCH

const loadPDFImageDimensionsMap = async (sources: string[]): Promise<Map<string, PDFImageNaturalDimensions>> => {
  const entries = await Promise.all(sources.map(async (src) => [src, await loadPDFImageDimensions(src)] as const))

  const map = new Map<string, PDFImageNaturalDimensions>()
  for (const [src, dimensions] of entries) {
    if (dimensions) {
      map.set(src, dimensions)
    }
  }
  return map
}

const patchPDFImageStyles = (
  nodes: PDFDataNode[],
  contentWidth: number,
  contentHeight: number,
  imageDimensions: Map<string, PDFImageNaturalDimensions>,
): void => {
  walkPDFDataNodes(nodes, (node) => {
    if (node.type === 'Image' && typeof node.src === 'string') {
      const natural = imageDimensions.get(node.src)
      if (natural && natural.width > 0 && natural.height > 0) {
        // Convert the natural (pixel) size to points so it is comparable to the
        // page content width, then clamp to the page so wide images don't overflow.
        const intrinsicWidth = cssPixelsToPDFPoints(natural.width)
        const intrinsicHeight = cssPixelsToPDFPoints(natural.height)
        const scale = Math.min(1, contentWidth / intrinsicWidth, contentHeight / intrinsicHeight)
        const displayWidth = intrinsicWidth * scale
        // Always set an explicit height alongside the width. An image with only a
        // width (or no dimensions) inside a flex column can collapse to a tiny
        // thumbnail in @react-pdf/renderer, so we lock in the aspect ratio.
        node.style = { width: displayWidth, height: intrinsicHeight * scale }
      } else {
        // Dimensions could not be determined; fall back to full content width and
        // let the renderer derive the height from the decoded image's aspect ratio.
        node.style = { width: contentWidth, maxHeight: contentHeight, objectFit: 'contain' }
      }
    }
  })
}

const shouldUseCustomFonts = async () => {
  const controller = new AbortController()
  try {
    const response = await withExportTimeout(
      fetch(`${FONT_ASSETS_BASE_PATH}${FALLBACK_FONT_SOURCE}`, { method: 'HEAD', signal: controller.signal }),
      3_000,
      'PDF font check',
      () => controller.abort(),
    )
    return response.ok
  } catch {
    return false
  }
}

/** Return the generated PDF bytes directly; callers own the Blob lifecycle. */
export function $generatePDFFromNodes(
  editor: LexicalEditor,
  pageSize: PrefValue[PrefKey.SuperNoteExportPDFPageSize],
  options?: PageLayoutOptions,
  now: number = Date.now(),
  renderPDF: PDFWorkerInterface['renderPDF'] = renderPDFInWorker,
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    shouldUseCustomFonts()
      .then((useCustomFonts) => {
        editor.getEditorState().read(() => {
          const root = $getRoot()
          const nodes = root.getChildren()
          const fontFamilies: FontFamily[] = []
          const geometry = options?.geometry ? validatedPageGeometry(options.geometry) : undefined
          const contentWidth = geometry
            ? millimetersToPoints(geometry.widthMm - geometryMargins(geometry).left - geometryMargins(geometry).right)
            : getPDFContentWidth(pageSize)
          const bandReserve =
            (options?.header || options?.pageNumber?.location === 'header' ? 22 : 0) +
            (options?.footer || options?.pageNumber?.location === 'footer' ? 22 : 0)
          const contentHeight =
            (geometry
              ? millimetersToPoints(
                  geometry.heightMm - geometryMargins(geometry).top - geometryMargins(geometry).bottom,
                )
              : PDF_PAGE_HEIGHTS_PT[pageSize] - 2 * PDF_PAGE_PADDING) -
            bandReserve -
            PDF_BLOCK_GAP
          const pdfDataNodes = getPDFDataNodesFromLexicalNodes(nodes, fontFamilies, useCustomFonts, now)
          const imageSources = collectPDFImageSources(pdfDataNodes)

          void loadPDFImageDimensionsMap(imageSources)
            .then((imageDimensions) => {
              patchPDFImageStyles(pdfDataNodes, contentWidth, Math.max(1, contentHeight), imageDimensions)
              return renderPDF(pdfDataNodes, pageSize, [...new Set(fontFamilies)], useCustomFonts, options)
            })
            .then((blob) => {
              resolve(blob)
            })
            .catch((error) => {
              reject(error)
            })
        })
      })
      .catch((error) => {
        reject(error)
      })
  })
}
