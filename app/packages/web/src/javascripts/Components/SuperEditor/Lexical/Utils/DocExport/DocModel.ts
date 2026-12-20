import { $isPageBreakNode, type PageBreakKind } from '../../Nodes/PageBreakNode'
import i18n from '@/Internationalization/i18n'
import { loadExportTranslations, withExportLocale } from '../ExportLocale'
import type { SectionLayout } from '../../../Layout/sectionLayout'
/**
 * Shared intermediate document model for structured note export.
 *
 * Both the DOCX (`DocxGenerator`) and ODT (`OdtGenerator`) generators consume the
 * SAME `DocBlock[]` produced here by a single structured walk of the Lexical/Super
 * tree — no HTML string round-trip. This is the single source of truth for what a
 * note "is" when exported to a word-processor format.
 *
 * FIDELITY RULE — nothing is ever silently dropped. Every recognised block/inline
 * maps to a first-class model node; anything unrecognised falls back to its
 * `getTextContent()` (as a paragraph, or a code block for code-ish source nodes),
 * and unknown *container* nodes are recursed so their children survive. The
 * supported set mirrors the export mapping table in `.orchestration/plans/t46.md`.
 *
 * `superStringToDocModel()` is self-contained: it builds its own headless export
 * editor (`SuperExportNodes`) and replicates HeadlessSuperConverter's snfile→
 * inline/export file-node rewrite so embed behaviour (inline base64 / separate /
 * reference) is honoured identically — it does NOT reach into that class.
 */
import { createHeadlessEditor } from '@lexical/headless'
import {
  $getNodeByKey,
  $getRoot,
  $isElementNode,
  $isLineBreakNode,
  $isParagraphNode,
  $isTextNode,
  ElementNode,
  getTextDirection,
  LexicalNode,
} from 'lexical'
import { PrefKey, PrefValue, FileItem } from '@standardrednotes/snjs'
import { $isHeadingNode, $isQuoteNode } from '@lexical/rich-text'
import { $isListNode, $isListItemNode, ListNode, ListItemNode } from '@lexical/list'
import { $isCodeNode } from '@lexical/code'
import { $isLinkNode } from '@lexical/link'
import { $exportTextAlignment, $exportTextDirection, type TextDirection } from '../exportTextDirection'
import { $isTableNode, $isTableRowNode, $isTableCellNode, TableCellHeaderStates, TableNode } from '@lexical/table'
import {
  $getTableColumnWidthPolicies,
  $getTableHeaderSetting,
  $getTableWidthSetting,
  TableWidthMethod,
} from '../../Nodes/TableLayoutPolicy'
import { $isHorizontalRuleNode } from '@lexical/react/LexicalHorizontalRuleNode'
import { $dfs } from '@lexical/utils'
import BlocksEditorTheme from '../../Theme/Theme'
import { SuperExportNodes } from '../../Nodes/AllNodes'
import { $isInlineFileNode, $createInlineFileNode } from '../../../Plugins/InlineFilePlugin/InlineFileNode'
import { $isRemoteImageNode } from '../../../Plugins/RemoteImagePlugin/RemoteImageNode'
import { $createFileExportNode } from '../../Nodes/FileExportNode'
import { $isFileNode } from '../../../Plugins/EncryptedFilePlugin/Nodes/FileUtils'
import { parseFileName } from '@standardrednotes/utils'
import { $getChecklistDueAt, $getChecklistRecurrence, $isChecklistItemNode } from '../../Nodes/ChecklistItemNode'
import { checklistExportLabels } from '../../../Checklist/checklistSchedulePresentation'
import { $projectChecklistTotalsForPortableExport } from '../../../Checklist/ChecklistPortableExport'
import { $isMathNode } from '../../Nodes/MathNode'
import { $isInlineMathNode } from '../../Nodes/InlineMathNode'
import { getAttachmentExportCopy, type AttachmentExportCopy } from '@/Utils/localizedAttachmentExport'

/* ---------------------------------------------------------------- model types */

export type Align = 'left' | 'center' | 'right' | 'justify'

/** Normalised block-level styling derived from a styled node's inline CSS (t40). */
export interface BlockStyle {
  fontSizePt?: number
  bold?: boolean
  italic?: boolean
  /** 6-hex, no leading '#'. */
  color?: string
  spaceBeforeTwips?: number
  spaceAfterTwips?: number
}

export type Inline =
  | {
      kind: 'text'
      text: string
      equation?: string
      bold?: boolean
      italic?: boolean
      underline?: boolean
      strike?: boolean
      code?: boolean
      sub?: boolean
      sup?: boolean
      /** 6-hex, no '#'. */
      color?: string
      /** 6-hex, no '#'. */
      bgColor?: string
    }
  | { kind: 'link'; url: string; children: Inline[] }
  | { kind: 'image'; dataB64?: string; mime?: string; src?: string; alt?: string }
  | { kind: 'lineBreak' }

export interface ListItemModel {
  inlines: Inline[]
  direction?: TextDirection
  checked?: boolean
  children?: ListModel
  /**
   * TRUE for Lexical's text-less nesting wrapper, which is structure rather than
   * a row of the document.
   *
   * Lexical represents an indented row by wrapping it: `$handleIndent` copies the
   * indented list item, appends a new ListNode to the COPY, and moves the real
   * row inside it. The copy therefore has no text and no meaning of its own — but
   * it is a copy, so in a check list `getChecked()` reads `false` on it, and a
   * generator that renders every item emitted one empty `☐` per nesting level.
   *
   * A wrapper is hoisted into the preceding row's `children` wherever there is
   * one, so the usual document carries no wrapper item at all. It survives only
   * where there is no preceding row to carry the branch (indenting the FIRST row
   * of a list produces exactly that), and then this flag says: emit the nested
   * list, never a row.
   */
  wrapper?: true
}

export interface ListModel {
  ordered: boolean
  check: boolean
  items: ListItemModel[]
}

/** One column's width as a word-processor can express it, or null for automatic. */
export type DocTableColumnWidth = { kind: 'percent'; value: number } | { kind: 'px'; value: number } | null

/**
 * Table layout carried into DOCX / ODT.
 *
 * Header information is carried SEPARATELY from whether headers are styled
 * distinctly, because they are different things: `headerRowCount` /
 * `headerColumnCount` are structure (which the formats express as repeating
 * header rows, and which assistive technology depends on) while
 * `differentiatedHeaders` is only shading. Turning differentiation off must not
 * drop the structure.
 *
 * Only LEADING header rows/columns are expressed: that is what
 * `<table:table-header-rows>` and Word's repeat-header-row can represent.
 */
export type DocTableLayout = {
  readonly headerRowCount: number
  readonly headerColumnCount: number
  readonly differentiatedHeaders: boolean
  readonly widthMethod: TableWidthMethod
  readonly columnWidths: readonly DocTableColumnWidth[]
}

export type DocBlock =
  | {
      kind: 'paragraph'
      direction?: TextDirection
      style?: BlockStyle
      align?: Align
      indent?: number
      inlines: Inline[]
    }
  | {
      kind: 'heading'
      direction?: TextDirection
      level: 1 | 2 | 3 | 4 | 5 | 6
      align?: Align
      style?: BlockStyle
      inlines: Inline[]
    }
  | { kind: 'quote'; direction?: TextDirection; align?: Align; inlines: Inline[] }
  | { kind: 'list'; list: ListModel }
  | { kind: 'code'; language?: string; text: string; equation?: string }
  | { kind: 'table'; direction?: TextDirection; rows: DocBlock[][][]; layout?: DocTableLayout }
  | { kind: 'image'; dataB64?: string; mime?: string; src?: string; alt?: string }
  | { kind: 'hr' }
  | { kind: 'pageBreak'; breakKind?: PageBreakKind; sectionLayout?: SectionLayout }

export interface DocModelConfig {
  renderDiagrams?: boolean
  embedBehavior?: PrefValue[PrefKey.SuperNoteExportEmbedBehavior]
  getFileItem?: (id: string) => FileItem | undefined
  getFileBase64?: (id: string) => Promise<string | undefined>
  attachmentCopy?: AttachmentExportCopy
  /** Stable clock snapshot shared by every due-date projection in this document. */
  now?: number
  locale?: string
}

type DocWalkContext = { now: number; attachmentCopy: AttachmentExportCopy; locale?: string }

/* ------------------------------------------------------------- css utilities */

const parseCssDeclarations = (style: string | undefined): Record<string, string> => {
  const out: Record<string, string> = {}
  if (!style) {
    return out
  }
  for (const declaration of style.split(';')) {
    const idx = declaration.indexOf(':')
    if (idx === -1) {
      continue
    }
    const property = declaration.slice(0, idx).trim().toLowerCase()
    const value = declaration.slice(idx + 1).trim()
    if (property && value) {
      out[property] = value
    }
  }
  return out
}

/** Normalise a CSS colour to 6-hex WITHOUT '#', or undefined if not representable. */
export const normalizeHexColor = (value: string | undefined): string | undefined => {
  if (!value) {
    return undefined
  }
  const v = value.trim().toLowerCase()
  const hexMatch = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (hexMatch) {
    const hex = hexMatch[1]
    const full = hex.length === 3 ? hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2] : hex
    return full.toUpperCase()
  }
  const rgbMatch = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  if (rgbMatch) {
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, parseInt(n, 10)))
        .toString(16)
        .padStart(2, '0')
    return (toHex(rgbMatch[1]) + toHex(rgbMatch[2]) + toHex(rgbMatch[3])).toUpperCase()
  }
  return undefined
}

/** Best-effort CSS length → points (px/pt/em/rem/%; base 16px = 12pt). */
const cssLengthToPt = (value: string | undefined): number | undefined => {
  if (!value) {
    return undefined
  }
  const m = value.trim().match(/^(-?\d*\.?\d+)\s*(px|pt|em|rem|%)?$/)
  if (!m) {
    return undefined
  }
  const n = parseFloat(m[1])
  if (!isFinite(n)) {
    return undefined
  }
  switch (m[2]) {
    case 'pt':
      return n
    case 'em':
    case 'rem':
      return n * 12
    case '%':
      return (n / 100) * 12
    case 'px':
    default:
      return n * 0.75
  }
}

/** CSS length → twips (1pt = 20 twips). */
const cssLengthToTwips = (value: string | undefined): number | undefined => {
  const pt = cssLengthToPt(value)
  return pt == null ? undefined : Math.round(pt * 20)
}

const deriveBlockStyle = (styleString: string | undefined): BlockStyle | undefined => {
  const decl = parseCssDeclarations(styleString)
  if (Object.keys(decl).length === 0) {
    return undefined
  }
  const style: BlockStyle = {}
  const fontSizePt = cssLengthToPt(decl['font-size'])
  if (fontSizePt != null) {
    style.fontSizePt = fontSizePt
  }
  const weight = decl['font-weight']
  if (weight === 'bold' || weight === 'bolder' || (/^\d+$/.test(weight || '') && parseInt(weight, 10) >= 600)) {
    style.bold = true
  }
  if (decl['font-style'] === 'italic' || decl['font-style'] === 'oblique') {
    style.italic = true
  }
  const color = normalizeHexColor(decl['color'])
  if (color) {
    style.color = color
  }
  const before = cssLengthToTwips(decl['margin-top'])
  if (before != null) {
    style.spaceBeforeTwips = before
  }
  const after = cssLengthToTwips(decl['margin-bottom'])
  if (after != null) {
    style.spaceAfterTwips = after
  }
  return Object.keys(style).length > 0 ? style : undefined
}

const readBlockDirection = (node: ElementNode) => {
  const direction = $exportTextDirection(node)
  return { direction, align: $exportTextAlignment(node, direction) }
}

/* --------------------------------------------------------------- inline walk */

/**
 * Bound the structured export walk the same way the IMPORT side is bounded
 * (`DocImport/OdtConverter.ts` MAX_WALK_DEPTH). A hostile or broken Super note
 * with tens of thousands of nested lists/containers would otherwise overflow the
 * JS stack during the recursive walk. Because the walk runs on a plain array of
 * `DocBlock`/`Inline`, exceeding the cap TRUNCATES (we stop descending) rather
 * than throwing — the output degrades gracefully. Far deeper than any real doc.
 */
const MAX_WALK_DEPTH = 200

/**
 * Serialized Lexical node (as produced by `EditorState.toJSON`): an opaque record
 * that MAY carry a `children` array of nested serialized nodes. Used only by the
 * pre-load depth prune below.
 */
interface SerializedNodeLike {
  children?: unknown[]
  [key: string]: unknown
}

/**
 * Deepest serialized-tree level the export walk can ever emit from. A list chain
 * costs the walk two tree levels (ListNode → ListItemNode) per `MAX_WALK_DEPTH`
 * step — the walk's steepest descent — so `2 * MAX_WALK_DEPTH` bounds every node
 * the walk actually reads; the small margin absorbs the root/off-by-one.
 */
const PRUNE_TREE_DEPTH = MAX_WALK_DEPTH * 2 + 2

/**
 * Truncate a serialized editor-state tree so nothing is nested deeper than the
 * walk can emit from, BEFORE it is loaded via `parseEditorState`/`setEditorState`.
 *
 * WHY (this is the actual stack-overflow fix, not the walk's own depth guards):
 * `setEditorState`'s commit unconditionally computes the whole tree's text content
 * — Lexical's `triggerTextContentListeners` → `getEditorStateTextContent` →
 * `$getRoot().getTextContent()` — an UNBOUNDED recursion, independent of our walk.
 * On a pathologically deep note that overflows the JS stack at LOAD time, before
 * the depth-bounded walk (which truncates at `MAX_WALK_DEPTH`) ever runs. Dropping
 * descendants the walk would discard anyway makes the load itself safe and leaves
 * every real note (nesting far below the cap) byte-for-byte unchanged. It also
 * bounds the walk's own final-fallback `getTextContent()` on a deep UNKNOWN
 * container. The prune is ITERATIVE (an explicit stack) so it cannot itself
 * overflow on the very input it defends against.
 */
const pruneSerializedDepth = (state: unknown): unknown => {
  const root = (state as { root?: SerializedNodeLike } | null | undefined)?.root
  if (!root || !Array.isArray(root.children)) {
    return state
  }
  const stack: Array<{ node: SerializedNodeLike; depth: number }> = [{ node: root, depth: 0 }]
  while (stack.length > 0) {
    const { node, depth } = stack.pop() as { node: SerializedNodeLike; depth: number }
    const children = node.children
    if (!Array.isArray(children)) {
      continue
    }
    if (depth >= PRUNE_TREE_DEPTH) {
      // Past the deepest level the walk emits from: drop the subtree so the
      // load-time full-tree getTextContent stays shallow. A container truncated
      // here degrades exactly as the walk's own MAX_WALK_DEPTH guard would.
      node.children = []
      continue
    }
    for (const child of children) {
      if (child && typeof child === 'object') {
        stack.push({ node: child as SerializedNodeLike, depth: depth + 1 })
      }
    }
  }
  return state
}

/**
 * Cap on the decoded byte length of a single embedded (base64 data-URI) image.
 * A note can embed an arbitrarily large base64 image; both generators decode
 * `dataB64` into a `Uint8Array` of exactly that size (`base64ToBytes`), so an
 * unbounded image means an unbounded allocation / OOM on export. Past the cap the
 * image is DROPPED and its alt text is emitted as a plain text inline instead.
 */
const MAX_EMBEDDED_IMAGE_BYTES = 32 * 1024 * 1024

const CODE_ISH_TYPES = new Set(['mermaid', 'sql-query', 'gantt-chart', 'timing-diagram'])

const textInline = (node: LexicalNode): Inline => {
  // node is a TextNode here (guarded by caller)
  const textNode = node as unknown as {
    getTextContent: () => string
    hasFormat: (f: string) => boolean
    getStyle: () => string
  }
  const decl = parseCssDeclarations(textNode.getStyle())
  const inline: Extract<Inline, { kind: 'text' }> = {
    kind: 'text',
    text: textNode.getTextContent(),
  }
  if (textNode.hasFormat('bold')) {
    inline.bold = true
  }
  if (textNode.hasFormat('italic')) {
    inline.italic = true
  }
  if (textNode.hasFormat('underline')) {
    inline.underline = true
  }
  if (textNode.hasFormat('strikethrough')) {
    inline.strike = true
  }
  if (textNode.hasFormat('code')) {
    inline.code = true
  }
  if (textNode.hasFormat('subscript')) {
    inline.sub = true
  }
  if (textNode.hasFormat('superscript')) {
    inline.sup = true
  }
  const color = normalizeHexColor(decl['color'])
  if (color) {
    inline.color = color
  }
  const bg = normalizeHexColor(decl['background-color'])
  if (bg) {
    inline.bgColor = bg
  }
  return inline
}

/**
 * Turn a data-URI (or plain URL) `src` into an image inline. Base64 data-URIs are
 * size-capped at the single choke point through which both generators receive
 * `dataB64`: the decoded length is estimated (≈ 3/4 of the base64 length) and, past
 * `MAX_EMBEDDED_IMAGE_BYTES`, the image is dropped and its alt text returned as a
 * plain text inline — bounding both DOCX and ODT at once. Remote (URL-only) images
 * carry no `dataB64`, so they are never decoded here and pass through unbounded.
 */
const dataUriToImageInline = (src: string, alt: string | undefined, imagePlaceholder: string): Inline => {
  const m = src.match(/^data:([^;,]+)?(;base64)?,(.*)$/s)
  if (m && m[2]) {
    const b64 = m[3]
    if (Math.floor((b64.length * 3) / 4) > MAX_EMBEDDED_IMAGE_BYTES) {
      return { kind: 'text', text: alt ? `[${alt}]` : imagePlaceholder }
    }
    return { kind: 'image', mime: m[1] || 'image/png', dataB64: b64, alt }
  }
  return { kind: 'image', src, alt }
}

/** Turn a single (possibly inline) node into zero or more Inline items. */
const nodeToInlines = (node: LexicalNode, context: DocWalkContext, depth = 0): Inline[] => {
  if ($isInlineMathNode(node)) {
    return [{ kind: 'text', text: node.getTextContent(), equation: node.getEquation() }]
  }
  if ($isTextNode(node)) {
    const text = node.getTextContent()
    return text.length > 0 ? [textInline(node)] : []
  }
  if ($isLineBreakNode(node)) {
    return [{ kind: 'lineBreak' }]
  }
  if ($isLinkNode(node)) {
    return [{ kind: 'link', url: node.getURL(), children: collectInlines(node, context, depth) }]
  }
  if ($isFileNode(node)) {
    return [{ kind: 'text', text: context.attachmentCopy.namedFile(node.getId()) }]
  }
  if ($isInlineFileNode(node)) {
    const src = (node as unknown as { __src: string }).__src
    const mime = (node as unknown as { __mimeType: string }).__mimeType
    const name = (node as unknown as { __fileName?: string }).__fileName
    if (mime.startsWith('image/')) {
      return [dataUriToImageInline(src, name, context.attachmentCopy.image)]
    }
    return [{ kind: 'text', text: name ? `[${name}]` : context.attachmentCopy.file }]
  }
  if ($isRemoteImageNode(node)) {
    const src = (node as unknown as { __src: string }).__src
    const alt = (node as unknown as { __alt?: string }).__alt
    return [{ kind: 'image', src, alt }]
  }
  if ($isElementNode(node)) {
    // Mark / Hashtag / Overflow and other inline containers: flatten their children.
    return collectInlines(node, context, depth)
  }
  const text = node.getTextContent()
  return text.length > 0 ? [{ kind: 'text', text }] : []
}

const collectInlines = (element: ElementNode, context: DocWalkContext, depth = 0): Inline[] => {
  if (depth >= MAX_WALK_DEPTH) {
    return []
  }
  const inlines: Inline[] = []
  for (const child of element.getChildren()) {
    inlines.push(...nodeToInlines(child, context, depth + 1))
  }
  return inlines
}

/* ----------------------------------------------------------------- list walk */

const listNodeToModel = (listNode: ListNode, context: DocWalkContext, depth = 0): ListModel => {
  const listType = listNode.getListType()
  const model: ListModel = {
    ordered: listType === 'number',
    check: listType === 'check',
    items: [],
  }
  // Truncate a pathologically deep list nest instead of overflowing the stack.
  if (depth >= MAX_WALK_DEPTH) {
    return model
  }
  for (const child of listNode.getChildren()) {
    if (!$isListItemNode(child)) {
      continue
    }
    const item = child as ListItemNode
    const grandChildren = item.getChildren()
    // Lexical's own nesting wrapper: a list item whose every child is a nested
    // list holds no row of its own. This is the same discriminator
    // `$isChecklistItemNode` uses, widened to bullet and numbered lists, which
    // get the identical wrapper from `$handleIndent`. An EMPTY list item (no
    // children at all) is a real row the user can still type into.
    const isNestingWrapper = grandChildren.length > 0 && grandChildren.every($isListNode)
    const inlines: Inline[] = []
    let sublist: ListModel | undefined
    for (const grandChild of grandChildren) {
      if ($isListNode(grandChild)) {
        sublist = listNodeToModel(grandChild, context, depth + 1)
      } else {
        inlines.push(...nodeToInlines(grandChild, context, depth))
      }
    }
    if (isNestingWrapper) {
      // A wrapper contributes its branch and never a row, so this `continue` is
      // unconditional. The branch is hoisted onto the row it was created behind,
      // which is what the user sees on screen and what both DOCX and ODT express
      // natively; only a wrapper with no row to hoist onto — the FIRST item of a
      // list, indented — stays in the model, flagged so nothing renders it.
      if (sublist) {
        const previous = model.items[model.items.length - 1]
        if (previous && !previous.children && !previous.wrapper) {
          previous.children = sublist
        } else {
          model.items.push({ inlines: [], children: sublist, wrapper: true })
        }
      }
      continue
    }
    const checked = item.getChecked()
    const dueAt = $isChecklistItemNode(item) ? $getChecklistDueAt(item) : undefined
    if (dueAt) {
      const labels = checklistExportLabels(
        dueAt,
        Boolean(checked),
        $getChecklistRecurrence(item),
        context.now,
        undefined,
        context.locale,
      )
      if (labels.length) {
        inlines.push({
          kind: 'text',
          text: ` - ${labels.join(' · ')}`,
          italic: true,
        })
      }
    }
    const itemModel: ListItemModel = { inlines, direction: $exportTextDirection(item) }
    if (checked != null) {
      itemModel.checked = checked
    }
    if (sublist) {
      itemModel.children = sublist
    }
    model.items.push(itemModel)
  }
  return model
}

/* ---------------------------------------------------------------- block walk */

const headingLevel = (tag: string): 1 | 2 | 3 | 4 | 5 | 6 => {
  const n = parseInt(tag.replace(/[^0-9]/g, ''), 10)
  if (n >= 1 && n <= 6) {
    return n as 1 | 2 | 3 | 4 | 5 | 6
  }
  return 1
}

/** Turn a top-level (block) node into zero or more DocBlocks. Never drops content. */
const nodeToBlocks = (node: LexicalNode, context: DocWalkContext, depth = 0): DocBlock[] => {
  if ($isHeadingNode(node)) {
    return [
      {
        kind: 'heading',
        level: headingLevel(node.getTag()),
        ...readBlockDirection(node),
        style: deriveBlockStyle(node.getStyle()),
        inlines: collectInlines(node, context, depth),
      },
    ]
  }
  if ($isQuoteNode(node)) {
    return [{ kind: 'quote', ...readBlockDirection(node), inlines: collectInlines(node, context, depth) }]
  }
  if ($isListNode(node)) {
    return [{ kind: 'list', list: listNodeToModel(node, context, depth) }]
  }
  if ($isCodeNode(node)) {
    return [
      {
        kind: 'code',
        language: node.getLanguage() ?? undefined,
        text: node.getTextContent(),
      },
    ]
  }
  if ($isTableNode(node)) {
    const rows: DocBlock[][][] = []
    for (const rowNode of node.getChildren()) {
      if (!$isTableRowNode(rowNode)) {
        continue
      }
      const row: DocBlock[][] = []
      for (const cellNode of (rowNode as ElementNode).getChildren()) {
        if (!$isTableCellNode(cellNode)) {
          continue
        }
        row.push(buildBlocksFromChildren((cellNode as ElementNode).getChildren(), context, depth + 1))
      }
      rows.push(row)
    }
    return [{ kind: 'table', rows, direction: node.getDirection() ?? undefined, layout: $tableLayoutForExport(node) }]
  }
  if ($isHorizontalRuleNode(node)) {
    return [{ kind: 'hr' }]
  }
  if ($isPageBreakNode(node)) {
    const sectionLayout = node.getSectionLayout()
    return [{ kind: 'pageBreak', breakKind: node.getKind(), ...(sectionLayout ? { sectionLayout } : {}) }]
  }
  if ($isFileNode(node)) {
    return [{ kind: 'paragraph', inlines: [{ kind: 'text', text: context.attachmentCopy.namedFile(node.getId()) }] }]
  }
  if ($isInlineFileNode(node)) {
    const src = (node as unknown as { __src: string }).__src
    const mime = (node as unknown as { __mimeType: string }).__mimeType
    const name = (node as unknown as { __fileName?: string }).__fileName
    if (mime.startsWith('image/')) {
      const img = dataUriToImageInline(src, name, context.attachmentCopy.image)
      // Oversized data-URI images are dropped by the choke point above, which returns
      // a text inline instead — emit that as a paragraph rather than an image block.
      if (img.kind === 'image') {
        return [{ kind: 'image', dataB64: img.dataB64, mime: img.mime, src: img.src, alt: img.alt }]
      }
      return [{ kind: 'paragraph', inlines: [img] }]
    }
    return [{ kind: 'paragraph', inlines: [{ kind: 'text', text: name ? `[${name}]` : context.attachmentCopy.file }] }]
  }
  if ($isRemoteImageNode(node)) {
    const src = (node as unknown as { __src: string }).__src
    const alt = (node as unknown as { __alt?: string }).__alt
    return [{ kind: 'image', src, alt }]
  }
  if (node.getType() === 'file-export') {
    // A "separate"-embed file: reference it by (zippable) filename.
    const name = (node as unknown as { __name: string }).__name
    return [{ kind: 'paragraph', inlines: [{ kind: 'text', text: name }] }]
  }
  if ($isParagraphNode(node)) {
    return [
      {
        kind: 'paragraph',
        style: deriveBlockStyle(node.getStyle()),
        ...readBlockDirection(node),
        indent: node.getIndent() || undefined,
        inlines: collectInlines(node, context, depth),
      },
    ]
  }

  if ($isMathNode(node) || $isInlineMathNode(node)) {
    return [{ kind: 'code', text: node.getTextContent(), equation: node.getEquation() }]
  }

  // Code-ish exotic leaf nodes (mermaid / sql / diagrams): keep their
  // source as a code block so nothing is lost.
  if (CODE_ISH_TYPES.has(node.getType())) {
    return [{ kind: 'code', text: node.getTextContent() }]
  }

  // Unknown CONTAINER node (callout / collapsible / etc.): recurse children so
  // their structured content survives.
  if ($isElementNode(node) && node.getChildrenSize() > 0) {
    const nested = buildBlocksFromChildren(node.getChildren(), context, depth + 1)
    if (nested.length > 0) {
      return nested
    }
  }

  // Final fallback — never drop: emit the node's text as a paragraph.
  const text = node.getTextContent()
  return [{ kind: 'paragraph', inlines: [{ kind: 'text', text }] }]
}

/**
 * Project a table's structure and layout policy for the word-processor exports.
 *
 * Before this existed the table block carried neither widths NOR `th` information,
 * so DOCX emitted a 100%-wide table with no header row and ODT a 17cm one, and a
 * table whose first row was a header exported as a table with no header at all —
 * silently. Header structure is read from Lexical's own cell header states, which
 * the "differentiated headers" setting deliberately does not touch.
 */
const $tableLayoutForExport = (table: TableNode): DocTableLayout => {
  const rowNodes = table.getChildren().filter($isTableRowNode)
  const rowCells = rowNodes.map((rowNode) => (rowNode as ElementNode).getChildren().filter($isTableCellNode))

  let headerRowCount = 0
  for (const cells of rowCells) {
    if (cells.length === 0 || !cells.every((cell) => cell.hasHeaderState(TableCellHeaderStates.ROW))) {
      break
    }
    headerRowCount++
  }

  const columnCount = rowCells.reduce((widest, cells) => Math.max(widest, cells.length), 0)
  let headerColumnCount = 0
  for (let column = 0; column < columnCount; column++) {
    const every = rowCells.every((cells) => {
      const cell = cells[column]
      return cell !== undefined && cell.hasHeaderState(TableCellHeaderStates.COLUMN)
    })
    if (!every) {
      break
    }
    headerColumnCount++
  }

  const widthMethod = $getTableWidthSetting(table).method
  const policies = $getTableColumnWidthPolicies(table)
  // `equal` deliberately suspends per-column widths, exactly as it does on screen,
  // so the export cannot claim a width the layout is not using.
  const columnWidths: DocTableColumnWidth[] =
    widthMethod === 'equal'
      ? policies.map(() => null)
      : policies.map((policy) => {
          if (policy.unrecognised || policy.mode === 'auto' || policy.value === undefined) {
            return null
          }
          return policy.mode === 'percent'
            ? { kind: 'percent' as const, value: policy.value }
            : { kind: 'px' as const, value: policy.value }
        })

  return {
    headerRowCount,
    headerColumnCount,
    differentiatedHeaders: $getTableHeaderSetting(table).differentiated,
    widthMethod,
    columnWidths,
  }
}

const buildBlocksFromChildren = (children: LexicalNode[], context: DocWalkContext, depth = 0): DocBlock[] => {
  if (depth >= MAX_WALK_DEPTH) {
    return []
  }
  const blocks: DocBlock[] = []
  for (const child of children) {
    blocks.push(...nodeToBlocks(child, context, depth))
  }
  return blocks
}

/* ----------------------------------------------------- public entry: super → model */

const createExportEditor = () =>
  createHeadlessEditor({
    namespace: 'BlocksEditor',
    theme: BlocksEditorTheme,
    editable: false,
    onError: (error: Error) => console.error(error),
    nodes: SuperExportNodes,
  })

/**
 * Replicate HeadlessSuperConverter's file-node rewrite so embed behaviour is
 * honoured identically before the walk. Mutates the editor in-place.
 */
const rewriteFileNodes = async (
  editor: ReturnType<typeof createExportEditor>,
  config: DocModelConfig,
): Promise<void> => {
  const embedBehavior = config.embedBehavior ?? 'reference'
  const { getFileItem, getFileBase64 } = config
  if (embedBehavior === 'reference' || !getFileItem) {
    return
  }
  const filenameCounts: Record<string, number> = {}
  const tasks: Promise<void>[] = []
  editor.getEditorState().read(() => {
    for (const { node: fileNode } of $dfs()) {
      if (!$isFileNode(fileNode)) {
        continue
      }
      const id = fileNode.getId()
      const fileItem = getFileItem(id)
      if (!fileItem) {
        continue
      }
      tasks.push(
        (async () => {
          if (embedBehavior === 'inline' && getFileBase64) {
            const base64 = await getFileBase64(id)
            if (!base64) {
              return
            }
            editor.update(
              () => {
                const target = $getNodeByKey(fileNode.getKey())
                if (target && $isFileNode(target)) {
                  target.replace($createInlineFileNode(base64, fileItem.mimeType, fileItem.name))
                }
              },
              { discrete: true },
            )
          } else {
            editor.update(
              () => {
                const target = $getNodeByKey(fileNode.getKey())
                if (!target || !$isFileNode(target)) {
                  return
                }
                filenameCounts[fileItem.name] =
                  filenameCounts[fileItem.name] == undefined ? 0 : filenameCounts[fileItem.name] + 1
                let name = fileItem.name
                if (filenameCounts[name] > 0) {
                  const { name: base, ext } = parseFileName(name)
                  name = `${base}-${fileItem.uuid}.${ext}`
                }
                target.replace($createFileExportNode(name, fileItem.mimeType))
              },
              { discrete: true },
            )
          }
        })(),
      )
    }
  })
  await Promise.all(tasks)
}

/**
 * Parse a Super (Lexical) note string and produce the shared DocModel by walking
 * the tree. Honours embed behaviour via `config` exactly as the other export
 * formats do.
 */
export const superStringToDocModel = async (superString: string, config: DocModelConfig = {}): Promise<DocBlock[]> => {
  if (!superString || superString.length === 0) {
    return []
  }
  const editor = createExportEditor()
  const locale = config.locale ?? i18n.resolvedLanguage ?? i18n.language
  await loadExportTranslations(locale)
  const context = {
    now: config.now ?? Date.now(),
    attachmentCopy: config.attachmentCopy ?? getAttachmentExportCopy(locale),
    locale,
  }
  // Prune pathological nesting BEFORE loading: setEditorState's commit walks the
  // whole tree's text content (Lexical-internal, unbounded), so a deep note would
  // overflow the stack here — before our depth-bounded walk runs. See
  // `pruneSerializedDepth`. Parsing the string to an object first is safe
  // (JSON.parse is iterative) and `parseEditorState` accepts the object directly.
  const serialized = pruneSerializedDepth(JSON.parse(superString))
  editor.setEditorState(editor.parseEditorState(serialized as Parameters<typeof editor.parseEditorState>[0]))
  await rewriteFileNodes(editor, config)
  if (config.renderDiagrams) {
    const { prepareDiagramExports } = await import('../PDFExport/diagramExport')
    await prepareDiagramExports(editor, undefined, undefined, undefined, locale)
  }
  editor.update(() => $projectChecklistTotalsForPortableExport(locale), { discrete: true })
  return editor
    .getEditorState()
    .read(() => withExportLocale(locale, () => buildBlocksFromChildren($getRoot().getChildren(), context)))
}

/**
 * Trivial DocModel for a plain / markdown (non-Super) note: one paragraph per
 * line, so these notes also produce a real .docx/.odt instead of falling back to
 * a text blob.
 */
export const buildPlainTextDocModel = (text: string): DocBlock[] => {
  const lines = text.split(/\r?\n/)
  return lines.map((line) => ({
    kind: 'paragraph',
    direction: getTextDirection(line) ?? undefined,
    inlines: line.length > 0 ? [{ kind: 'text', text: line }] : [],
  }))
}
